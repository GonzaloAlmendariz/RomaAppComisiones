// Gate de movimiento: cada acción tiene respuesta, las cifras no cuentan al abrir y, al guardar, se ve primero la causa y después su
// consecuencia. Es el único gate que corre sin «reducir movimiento». También comprueba esa preferencia.

import { abrir, iniciar, terminar } from './comun.mjs';

const navegador = await iniciar();
const hallazgos = [];
let pruebas = 0;
const comprobar = (nombre, bien, detalle = '') => { pruebas += 1; if (!bien) hallazgos.push({ tipo: 'movimiento', ruta: nombre, detalle: String(detalle).slice(0, 300) }); };

// Anota desde el primer cuadro los valores por los que pasa cada cifra y cada barra.
const observar = () => {
  window.__pasos = new Map();
  // Una cifra de la liquidación se reconoce por su fila; las demás, por la región en que están.
  const nombre = (e) => (e.closest('.liq tr') ? `fila ${e.closest('tr').rowIndex} ${e.closest('tr').className}` : e.closest('[aria-label]')?.getAttribute('aria-label')?.slice(0, 40) ?? '');
  const mirar = () => {
    document.querySelectorAll('[data-cifra]').forEach((e, i) => {
      const k = `cifra ${i} ${nombre(e)}`;
      const v = window.__pasos.get(k) ?? [];
      if (v.at(-1)?.texto !== e.textContent) v.push({ texto: e.textContent, t: performance.now() });
      window.__pasos.set(k, v);
    });
    document.querySelectorAll('.medidor__relleno, .segmentada__tramo, .bala__relleno, .liq__barra, .barras__barra').forEach((e, i) => {
      const k = `barra ${i} ${e.className.split(' ')[0]}`;
      const ancho = Math.round(e.getBoundingClientRect().width);
      const padre = Math.round(e.parentElement.getBoundingClientRect().width);
      const v = window.__pasos.get(k) ?? [];
      const f = padre ? Math.round((ancho / padre) * 100) : 0;
      if (Math.abs((v.at(-1)?.f ?? -9) - f) > 1) v.push({ f, texto: `${f} %`, t: performance.now() });
      window.__pasos.set(k, v);
    });
    requestAnimationFrame(mirar);
  };
  requestAnimationFrame(mirar);
};
const pasos = (p) => p.evaluate(() => Object.fromEntries(window.__pasos));
const limpiar = (p) => p.evaluate(() => window.__pasos.clear());
const pagina = async (url, movimiento = 'no-preference') => {
  const x = await abrir(navegador, { url, antes: observar }, { movimiento });
  x.pagina.setDefaultTimeout(5000);
  return x;
};

const VISITAS = ['/inicio', '/resumen', '/revisar', '/vendedores', '/vendedores/21', '/vendedores?vista=montos'];
const visitar = async (url) => {
  const { pagina: p, contexto } = await pagina(url);
  const vistos = Object.entries(await pasos(p)).filter(([, v]) => v.length > 1);
  comprobar(`${url}: cifras y barras quietas al abrir`, !vistos.length, vistos.slice(0, 3).map(([k, v]) => `${k}: ${v.slice(0, 3).map((x) => x.texto).join(', ')}`).join(' | '));
  await contexto.close();
};

const primero = (o, prueba) => Object.entries(o).filter(([k, v]) => prueba(k) && v.length > 1).map(([, v]) => v[1].t).sort((a, b) => a - b)[0];

/** Al guardar un descuento: cambia su fila, después el subtotal y al final el total. */
const descuento = async () => {
  const { pagina: p, contexto } = await pagina('/vendedores/21?editar=descuentos');
  await p.getByLabel(/^Tarjeta Provis, hasta/).fill('100');
  await limpiar(p);
  await p.waitForTimeout(100);
  await p.getByRole('button', { name: 'Guardar cambios' }).click();
  await p.locator('.aviso').waitFor();
  await p.waitForTimeout(1600);
  const cambios = await pasos(p);
  const deFila = (tipo) => primero(cambios, (k) => k.startsWith('cifra') && k.includes(tipo));
  const [causa, subtotal, total] = [deFila('fila 2 '), deFila('--subtotal'), deFila('--total')];
  comprobar('descuento: causa, subtotal y total en orden', causa < subtotal && subtotal < total, `${causa} ${subtotal} ${total}`);
  const ultimo = Math.max(...Object.values(cambios).map((v) => v.at(-1).t));
  comprobar('descuento: la secuencia dura menos de 1 segundo', ultimo - causa < 1000, Math.round(ultimo - causa));
  comprobar('descuento: el aviso dice de cuánto a cuánto cambió', (await p.locator('.aviso .efecto__antes').count()) === 1 && (await p.locator('.aviso').innerText()).includes(await p.locator('.liq__fila--total .liq__monto').innerText()), await p.locator('.aviso').innerText());
  await contexto.close();
};

const reducido = async () => {
  const { pagina: p, contexto } = await pagina('/vendedores/21?editar=descuentos', 'reduce');
  await p.getByLabel(/^Tarjeta Provis, hasta/).fill('100');
  await limpiar(p);
  await p.waitForTimeout(100);
  await p.getByRole('button', { name: 'Guardar cambios' }).click();
  await p.locator('.aviso').waitFor();
  await p.waitForTimeout(600);
  const largos = Object.entries(await pasos(p)).filter(([k, v]) => k.startsWith('cifra') && v.length > 2);
  comprobar('movimiento reducido: cada cifra cambia de una vez', !largos.length, largos[0]?.[0]);
  await contexto.close();
};

/** Cada acción tiene respuesta: algo se anima, y termina en menos de 1 segundo. */
const respuestas = async (movimiento) => {
  const { pagina: p, contexto } = await pagina('/revisar', movimiento);
  const quieto = movimiento === 'reduce';
  // Con movimiento reducido puede cambiar la opacidad, pero nada se desplaza.
  const animadas = () => p.evaluate((q) => document.getAnimations().filter((a) => a.playState === 'running' && (!q || a.effect.getKeyframes().some((c) => c.transform && c.transform !== 'none'))).map((a) => a.effect.target?.className?.toString().slice(0, 40) ?? ''), quieto);
  const probar = async (nombre, accion, parte) => {
    await p.waitForTimeout(900);
    await accion();
    const vistas = [];
    for (let i = 0; i < 20 && !vistas.some((c) => c.includes(parte)); i += 1) { vistas.push(...await animadas()); await p.waitForTimeout(25); }
    const bien = quieto ? !vistas.length : vistas.some((c) => c.includes(parte));
    comprobar(`${nombre}: ${quieto ? 'sin movimiento si se pide reducirlo' : 'tiene respuesta'}`, bien, vistas.slice(0, 4).join(' | ') || 'nada se movió');
    if (quieto) return;
    await p.waitForTimeout(1300);
    comprobar(`${nombre}: el movimiento termina`, !(await animadas()).length, (await animadas()).join(' | '));
  };
  await probar('ordenar una tabla', () => p.getByRole('button', { name: 'Sobreprecio', exact: true }).click(), 'seleccionable');
  await probar('abrir un filtro', () => p.locator('.filtro-lista__boton').first().click(), 'filtro-lista');
  await probar('filtrar', () => p.getByRole('option', { name: /Bajo el precio real/ }).click(), 'seleccionable');
  await probar('abrir una venta', () => p.locator('tbody tr[data-index="1"]').click(), 'tabla__abrir');
  await probar('pasar a la compra siguiente, en el panel', () => p.getByRole('button', { name: 'Compra siguiente' }).click(), 'inspector__cuerpo');
  await probar('resolver una venta', () => p.getByRole('button', { name: 'Marcar como revisada' }).first().click(), 'aviso');
  await p.goto(`${new URL(p.url()).origin}/revisar?vista=completa&obs=SOBREPRECIO_NEGATIVO`);
  await p.locator('.compra__suma').waitFor();
  await probar('pasar a la compra siguiente', () => p.getByRole('button', { name: 'Compra siguiente' }).click(), 'compra__');
  await p.goBack();
  await p.locator('.riel').waitFor();
  await probar('cambiar de pantalla', () => p.locator('.riel').getByRole('link', { name: 'Vendedores' }).click(), 'encabezado');
  await probar('cambiar de periodo', async () => { await p.locator('.selector-periodo__boton').click(); await p.locator('.selector-periodo__lista li button').nth(1).click(); }, 'principal');
  await contexto.close();
};

/** Con el procesador 6 veces más lento, una pantalla con muchas ventas sigue respondiendo. */
const equipoLento = async () => {
  const { pagina: p, contexto } = await pagina('/revisar');
  const cdp = await contexto.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await p.evaluate(() => {
    window.__cuadros = [];
    let t = performance.now();
    const paso = (n) => { window.__cuadros.push(n - t); t = n; requestAnimationFrame(paso); };
    requestAnimationFrame(paso);
  });
  const medir = async (accion) => { await p.evaluate(() => { window.__cuadros.length = 0; }); await accion(); await p.waitForTimeout(700); return p.evaluate(() => [...window.__cuadros].sort((a, b) => b - a)); };
  const ordenar = await medir(() => p.getByRole('button', { name: 'Sobreprecio', exact: true }).click());
  const mediana = (c) => Math.round(c[Math.floor(c.length / 2)]);
  medidasLento = `ordenar: mediana ${mediana(ordenar)} ms por cuadro, el más largo ${Math.round(ordenar[0])} ms`;
  comprobar('equipo lento: el movimiento se ve continuo', mediana(ordenar) <= 34, medidasLento);
  await contexto.close();
};
let medidasLento = '';

await Promise.all([...VISITAS.map(visitar), reducido(), respuestas('no-preference'), respuestas('reduce')].map((x) => x.catch((e) => comprobar('el flujo termina', false, e.message))));
// Aparte, porque miden tiempos.
await descuento().catch((e) => comprobar('descuento: el flujo termina', false, e.message));
await equipoLento();
console.log(`Equipo lento, ${medidasLento}`);
await navegador.close();
terminar('qa:movimiento', hallazgos, { medidas: { comprobaciones: pruebas } });

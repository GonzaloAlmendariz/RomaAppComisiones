// Gate de la versión web: dos laptops contra el servidor real, sin cuenta de Cloudflare.
// Necesita "npm run web:local -- --limpio" abierto. Todo con datos inventados.
import { readFileSync } from 'node:fs';
import { lanzarChromium, terminar } from './comun.mjs';
import { crearAdministrador, servicioEn } from '../../src/nube/administrador.js';
import { archivo, SEMANA_1, SEMANA_2 } from './excel.mjs';

const BASE = process.env.QA_WEB ?? 'http://localhost:8787';
const administrador = crearAdministrador({ servicio: servicioEn(BASE), codigo: '00000-11111-22222-33333-44444' });
const [DNI, SOPORTE, CLAVE, OTRA] = ['40000001', '40000005', 'lluvia mesa tren azul', 'puente lana sol verde'];
const EXCEL = archivo('semana-1.xlsx', SEMANA_1);
const hallazgos = [];
let pruebas = 0;
const comprobar = (nombre, bien, detalle = '') => { pruebas += 1; if (!bien) hallazgos.push({ tipo: 'web', ruta: nombre, detalle: String(detalle).slice(0, 300) }); };

const situacion = await fetch(`${BASE}/api/estado`).then((r) => r.json()).catch(() => null);
if (!situacion || situacion.cuenta) {
  console.error(situacion ? 'El servidor ya tiene un DNI permitido. Usa «npm run web:local -- --limpio».' : `Sin servidor en ${BASE}. Usa «npm run web:local -- --limpio».`);
  process.exit(2);
}
const navegador = await lanzarChromium();
const foto = async (p, n) => { if (process.env.QA_CAPTURAS) { await p.waitForTimeout(400); await p.screenshot({ path: `${process.env.QA_CAPTURAS}/${n}.png` }); } };

async function laptop(nombre, ruta = '/') {
  const contexto = await navegador.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: process.env.QA_CAPTURAS ? 2 : 1, reducedMotion: 'reduce', locale: 'es-PE', timezoneId: 'America/Lima', acceptDownloads: true });
  await contexto.addInitScript(() => sessionStorage.setItem('romaapp:presentacion-vista', '1'));
  const p = await contexto.newPage();
  p.setDefaultTimeout(10000);
  // Una respuesta 4xx esperada y el corte de red a propósito también aparecen en la consola: se miran aparte.
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) comprobar(`consola de ${nombre}`, false, m.text()); });
  p.on('pageerror', (e) => comprobar(`error en ${nombre}`, false, e.message));
  await p.goto(BASE + ruta);
  return { contexto, p };
}
const campo = (p, n) => p.getByLabel(n, { exact: true });
const estado = (p, texto) => p.locator('.riel__guardado', { hasText: texto }).waitFor();
const titulo = (p, texto) => p.getByRole('heading', { level: 1, name: texto }).waitFor();
const ingresar = async (p, clave = CLAVE, dni = DNI) => { await campo(p, 'DNI').fill(dni); await campo(p, 'Clave').fill(clave); await p.getByRole('button', { name: 'Ingresar' }).click(); };
const paso = async (nombre, fn) => { try { const r = await fn(); comprobar(nombre, r !== false); } catch (e) { comprobar(nombre, false, e.message.split('\n')[0]); throw e; } };
const recordarNombre = async (p) => { const d = p.getByRole('dialog'); await d.waitFor(); await d.locator('input').first().fill('Marta Rojas'); await p.getByRole('button', { name: 'Continuar' }).click(); await d.getByRole('button', { name: /ahora no|omitir|después/i }).first().click(); await d.waitFor({ state: 'detached' }); };

try {
  await administrador.poner({ dni: DNI, clave: CLAVE });
  const { p: a, contexto: ca } = await laptop('trabajo');
  await paso('ingresa solo con un DNI permitido y su clave', async () => {
    await titulo(a, 'Ingreso');
    if (await a.locator('.ingreso input').count() !== 2 || await a.locator('.ingreso').getByText(/código|olvid/i).count()) return false;
    await campo(a, 'DNI').fill('40000009');
    await campo(a, 'Clave').fill(CLAVE);
    await a.getByRole('button', { name: 'Ingresar' }).click();
    await a.getByText('El DNI o la clave no son correctos').waitFor();
    await ingresar(a);
    await a.locator('.riel').waitFor();
    return true;
  });
  await paso('la bienvenida aparece una vez', () => recordarNombre(a));
  await paso('empieza vacía, dice qué cargar primero y no muestra datos de ejemplo', async () => {
    await a.getByRole('heading', { name: 'Primeros pasos' }).waitFor();
    await foto(a, '3-primeros-pasos');
    return await a.getByText(/demostración/i).count() === 0;
  });
  await paso('una carga queda en línea', async () => {
    await a.goto(`${BASE}/carga?periodo=2026-09`);
    await a.setInputFiles('.zona-archivo input', EXCEL);
    await a.locator('.resumen-cambios').first().waitFor();
    await a.getByRole('button', { name: 'Cargar 4 ventas' }).click();
    await estado(a, 'Guardado en línea');
    await foto(a, '3-guardado-en-linea');
  });

  const { p: b, contexto: cb } = await laptop('casa');
  await paso('en otra laptop rechaza una clave equivocada y entra con DNI y clave', async () => {
    await titulo(b, 'Ingreso');
    if (await b.locator('.ingreso input').count() !== 2) return false;
    await foto(b, '2-ingreso');
    await ingresar(b, 'otra clave cualquiera');
    await b.getByText('El DNI o la clave no son correctos').waitFor();
    await ingresar(b);
    await b.locator('.riel').waitFor();
    return true;
  });
  await paso('encuentra las ventas y el perfil de la otra laptop', async () => {
    await b.getByText('Marta Rojas').first().waitFor();
    if (await b.getByRole('dialog').count()) return false;
    await b.goto(`${BASE}/configuracion/datos?periodo=2026-09`);
    await b.getByText('2 periodos, 4 ventas').waitFor();
    await foto(b, '4-datos');
    return true;
  });
  await paso('recargar no pide la clave otra vez', async () => { await b.reload(); await b.locator('.riel').waitFor(); });

  await paso('un cambio aparece en la laptop abierta', async () => {
    await b.goto(`${BASE}/carga?periodo=2026-09`);
    await b.setInputFiles('.zona-archivo input', archivo('semana-2.xlsx', SEMANA_2));
    await b.locator('.resumen-cambios').waitFor();
    await b.locator('.carga__acciones .boton--primario').click();
    await b.locator('[data-recorrido="carga-anteriores"] tbody').getByText('semana-2.xlsx').first().waitFor();
    await estado(b, 'Guardado en línea');
    await a.evaluate(() => window.dispatchEvent(new Event('online')));
    await a.locator('[data-recorrido="carga-anteriores"] tbody').getByText('semana-2.xlsx').first().waitFor();
  });

  const revisar = async (p) => {
    await p.locator('.riel').getByRole('link', { name: /Por revisar/ }).click();
    await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
    await p.getByRole('button', { name: 'Excluir venta' }).click();
    await p.locator('.aviso').waitFor();
  };
  await paso('sin internet abre, guarda y dice que falta enviar', async () => {
    await b.evaluate(() => navigator.serviceWorker.ready);
    await cb.setOffline(true);
    await b.reload();
    await b.locator('.riel').waitFor();
    await revisar(b);
    await estado(b, 'pendiente de envío');
    await foto(b, '5-sin-internet');
  });
  await paso('con cambios en las dos, avisa y no reemplaza', async () => {
    await a.goto(`${BASE}/vendedores?vista=montos&periodo=2026-09`);
    await a.locator('[data-celda="0-3"]').fill('40');
    await a.locator('[data-celda="0-2"]').focus();
    await estado(a, 'Guardado en línea');
    await cb.setOffline(false);
    await b.evaluate(() => window.dispatchEvent(new Event('online')));
    await b.getByRole('button', { name: 'Comparar versiones' }).click();
    await b.locator('.panel .tabla-cambios').waitFor();
    await b.getByLabel('La que está en línea').check();
    await foto(b, '6-comparar-versiones');
  });
  await paso('la versión que no queda se descarga', async () => {
    const [descarga] = await Promise.all([b.waitForEvent('download'), b.getByRole('button', { name: 'Conservar versión' }).click()]);
    await estado(b, 'Guardado en línea');
    return descarga.suggestedFilename().includes('de esta laptop');
  });
  await paso('un borrador pasa a la otra laptop', async () => {
    await a.goto(`${BASE}/revisar?periodo=2026-09`);
    await a.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
    await a.getByRole('button', { name: 'Dejar en consulta' }).click();
    await campo(a, 'Pregunta').fill('¿Quién aprobó este precio?');
    await a.waitForResponse((r) => r.url().includes('/api/datos/extras/') && r.request().method() === 'POST', { timeout: 15000 });
    await b.goto(`${BASE}/revisar?periodo=2026-09`);
    await b.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
    await b.locator('.inspector').getByText(/borrador/i).first().waitFor();
  });
  await paso('restaura una copia en línea, sin carpeta, y conserva antes lo actual', async () => {
    await a.goto(`${BASE}/configuracion/datos?periodo=2026-09`);
    if (await a.getByText(/Elegir carpeta|Este equipo/).count()) return false;
    await a.evaluate(() => fetch('/api/copias', { method: 'POST' }));
    await revisar(a);
    await estado(a, 'Guardado en línea');
    const pendientes = () => a.locator('.riel').getByRole('link', { name: /Por revisar/ }).innerText();
    const antes = await pendientes();
    await a.goto(`${BASE}/configuracion/datos?periodo=2026-09`);
    await a.getByRole('button', { name: 'Restaurar una copia' }).click();
    const panel = a.getByRole('dialog');
    await panel.getByLabel('Copias en línea').selectOption({ index: 1 });
    await panel.locator('.tabla-cambios').waitFor();
    await foto(a, '9-restaurar');
    await panel.getByRole('button', { name: 'Restaurar copia' }).click();
    await panel.waitFor({ state: 'detached' });
    await estado(a, 'Guardado en línea');
    const copias = await a.evaluate(() => fetch('/api/copias').then((r) => r.json()));
    return copias.length === 2 && await pendientes() !== antes;
  });
  await paso('exporta los reportes con las reglas de seguridad de la página', async () => {
    await a.goto(`${BASE}/reportes?periodo=2026-09`);
    for (const formato of ['Excel', 'PDF']) await Promise.all([a.waitForEvent('download', { timeout: 30000 }), a.getByRole('button', { name: `Exportar a ${formato}` }).first().click()]);
  });

  await paso('acceso: laptops y registro con el DNI', async () => {
    await a.goto(`${BASE}/configuracion/acceso?periodo=2026-09`);
    await a.getByRole('table', { name: 'Laptops con acceso' }).getByText('(esta)').waitFor();
    await a.getByRole('table', { name: 'Registro de accesos' }).getByText(DNI).first().waitFor();
    await foto(a, '7-acceso');
    return await a.getByRole('button', { name: /clave|código/i }).count() === 0;
  });
  const { p: s, contexto: cs } = await laptop('soporte');
  await paso('soporte ve los datos y sus pruebas no se guardan', async () => {
    await administrador.poner({ dni: SOPORTE, clave: OTRA, soporte: true });
    await titulo(s, 'Ingreso');
    await ingresar(s, OTRA, SOPORTE);
    await s.getByText('Acceso de soporte, solo para ver.').waitFor();
    if (await s.getByRole('dialog').count() || /Marta|Responsable/.test(await s.locator('.riel__persona').innerText())) return false;
    await s.goto(`${BASE}/revisar?periodo=2026-09`);
    const pendientes = () => s.locator('.riel').getByRole('link', { name: /Por revisar/ }).innerText();
    const antes = await pendientes();
    await revisar(s);
    await s.getByText('Hay cambios de prueba en esta ventana').waitFor();
    const durante = await pendientes();
    await foto(s, '10-soporte');
    await s.getByRole('button', { name: 'Volver a los datos guardados' }).click();
    await s.getByText('Puedes hacer pruebas, no se guardan.').waitFor();
    return durante !== antes && await pendientes() === antes;
  });
  await paso('soporte descarga el Excel que se cargó en la otra laptop', async () => {
    await s.goto(`${BASE}/configuracion/datos?periodo=2026-09`);
    const fila = s.getByRole('table', { name: 'Excel elegidos' }).getByRole('row', { name: /semana-1/ });
    await fila.waitFor();
    await foto(s, '11-excel');
    const [d] = await Promise.all([s.waitForEvent('download'), fila.getByRole('button', { name: 'Descargar' }).click()]);
    return d.suggestedFilename() === 'semana-1.xlsx' && readFileSync(await d.path()).equals(EXCEL.buffer);
  });
  await paso('soporte ve el error de la otra laptop, sin datos de clientes', async () => {
    await a.evaluate(() => { window.dispatchEvent(new ErrorEvent('error', { error: new Error('Falla de prueba con "Marta Rojas" 40000001') })); });
    await a.waitForResponse((r) => r.url().endsWith('/api/errores'));
    await s.goto(`${BASE}/configuracion/acceso?periodo=2026-09`);
    const tabla = s.getByRole('table', { name: 'Registro de errores' });
    await tabla.getByText('Error: Falla de prueba con (texto) (número)').waitFor();
    await foto(s, '12-errores');
    await a.reload();
    await a.getByRole('table', { name: 'DNI permitidos' }).getByText(/^Soporte/).waitFor();
    return await a.getByRole('table', { name: 'Registro de errores' }).count() === 0;
  });
  await paso('un problema se reporta, soporte lo resuelve y la encargada lo ve resuelto', async () => {
    await a.goto(`${BASE}/revisar?periodo=2026-09`);
    const abrir = () => a.getByRole('button', { name: 'Reportar un problema' }).click();
    await abrir();
    const panel = a.getByRole('dialog', { name: 'Reportar un problema' });
    await panel.getByRole('button', { name: 'Enviar problema' }).click();
    await panel.getByText('Escribe qué pasó.').waitFor();
    // Lo escrito se conserva si el formulario se cierra sin enviar.
    await campo(panel, '¿Qué pasó?').fill('Corregí el precio de una venta y el total del vendedor no cambió.');
    await foto(a, '13-reportar');
    await panel.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await panel.waitFor({ state: 'detached' });
    await abrir();
    await panel.getByRole('switch', { name: 'No puedo seguir trabajando' }).click();
    await panel.getByRole('button', { name: 'Enviar problema' }).click();
    await panel.getByText('Problema enviado.').waitFor();
    await panel.getByText('Por resolver').waitFor();
    if (await campo(panel, '¿Qué pasó?').inputValue()) return false;
    await foto(a, '14-problema-enviado');
    await s.goto(`${BASE}/inicio?periodo=2026-09`);
    await s.getByRole('link', { name: '1 problema por resolver' }).click();
    const region = s.locator('.region', { has: s.getByRole('heading', { name: 'Problemas reportados' }) });
    await region.getByText('Impide trabajar').waitFor();
    if (await region.getByRole('link', { name: 'Abrir pantalla' }).getAttribute('href') !== '/revisar?periodo=2026-09') return false;
    if (await s.getByRole('button', { name: 'Reportar un problema' }).count()) return false;
    await foto(s, '15-problemas-soporte');
    await region.getByRole('button', { name: 'Marcar como resuelto' }).click();
    await region.getByText('1 problema resuelto').waitFor();
    await s.getByRole('link', { name: '1 problema por resolver' }).waitFor({ state: 'detached' });
    await panel.getByRole('button', { name: 'Cerrar', exact: true }).click();
    await abrir();
    await panel.getByText('Resuelto', { exact: true }).waitFor();
    return true;
  });
  await paso('un Excel que no se puede leer llega a soporte, con su original', async () => {
    await a.goto(`${BASE}/carga?periodo=2026-09`);
    const roto = { ...EXCEL, name: 'incompleto.xlsx', buffer: EXCEL.buffer.subarray(0, 200) };
    await Promise.all([a.waitForResponse((r) => r.url().endsWith('/api/errores')), a.setInputFiles('.zona-archivo input', roto)]);
    await a.getByText(/^No se pudo leer/).waitFor();
    // Elegido junto con uno correcto, también se anota.
    await a.goto(`${BASE}/carga?periodo=2026-09`);
    await Promise.all([a.waitForResponse((r) => r.url().endsWith('/api/errores')), a.setInputFiles('.zona-archivo input', [EXCEL, roto])]);
    await s.goto(`${BASE}/configuracion/acceso?periodo=2026-09`);
    await s.getByRole('table', { name: 'Registro de errores' }).getByText('Excel de ventas: no se pudo leer').nth(1).waitFor();
    await s.goto(`${BASE}/configuracion/datos?periodo=2026-09`);
    await s.getByRole('table', { name: 'Excel elegidos' }).getByRole('row', { name: /incompleto/ }).waitFor();
    return true;
  });
  await paso('soporte modifica solo después de permitirlo, y queda a su nombre', async () => {
    s.once('dialog', (d) => d.accept());
    await s.getByRole('button', { name: 'Permitir cambios' }).click();
    await s.getByText('Acceso de soporte con cambios permitidos.').waitFor();
    await s.goto(`${BASE}/inicio?periodo=2026-09`);
    await revisar(s);
    await estado(s, 'Guardado en línea');
    await s.goto(`${BASE}/historial?periodo=2026-09`);
    await s.locator('main').getByText('Soporte').first().waitFor();
  });
  await paso('al cambiar la clave desde la terminal, la anterior deja de servir', async () => {
    await administrador.poner({ dni: DNI, clave: OTRA });
    await b.goto(`${BASE}/configuracion/acceso?periodo=2026-09`);
    await titulo(b, 'Ingreso');
    await ingresar(b);
    await b.getByText('El DNI o la clave no son correctos').waitFor();
    await ingresar(b, OTRA);
    await b.locator('.riel').waitFor();
  });
  await paso('cerrar sesión pide la clave y conserva los datos cifrados', async () => {
    await b.goto(`${BASE}/configuracion/acceso?periodo=2026-09`);
    await b.getByRole('button', { name: 'Cerrar sesión' }).click();
    await titulo(b, 'Ingreso');
    const texto = await b.evaluate(async () => {
      const bd = await new Promise((ok) => { const r = indexedDB.open('romaapp-web', 1); r.onsuccess = () => ok(r.result); });
      const todo = await new Promise((ok) => { const r = bd.transaction('todo').objectStore('todo').getAll(); r.onsuccess = () => ok(r.result); });
      bd.close();
      return todo.map((v) => (v instanceof Uint8Array ? new TextDecoder('latin1').decode(v) : JSON.stringify(v))).join('\n') + JSON.stringify({ ...localStorage });
    });
    return !/lineas|vendedores|Marta|40000001/.test(texto);
  });
  await Promise.all([ca.close(), cb.close(), cs.close()]);
} catch (e) { if (!hallazgos.length) comprobar('recorrido', false, e.message); }
await navegador.close();
terminar('qa:web', hallazgos, { medidas: { comprobaciones: pruebas } });

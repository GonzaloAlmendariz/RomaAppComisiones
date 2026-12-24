// Gate de la versión web: dos laptops contra el servidor real, sin cuenta de Cloudflare.
// Necesita "npm run web:local -- --limpio" abierto. Todo con datos inventados.
import { lanzarChromium, terminar } from './comun.mjs';
import { archivo, SEMANA_1, SEMANA_2 } from './excel.mjs';

const BASE = process.env.QA_WEB ?? 'http://localhost:8787';
const ALTA = '00000-11111-22222-33333-44444';
const [DNI, CLAVE, OTRA] = ['40000001', 'lluvia mesa tren azul', 'puente lana sol verde'];
const hallazgos = [];
let pruebas = 0;
const comprobar = (nombre, bien, detalle = '') => { pruebas += 1; if (!bien) hallazgos.push({ tipo: 'web', ruta: nombre, detalle: String(detalle).slice(0, 300) }); };

const situacion = await fetch(`${BASE}/api/estado`).then((r) => r.json()).catch(() => null);
if (!situacion || situacion.cuenta) {
  console.error(situacion ? 'El servidor ya tiene una cuenta. Usa «npm run web:local -- --limpio».' : `Sin servidor en ${BASE}. Usa «npm run web:local -- --limpio».`);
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
const ingresar = async (p, clave = CLAVE) => { await campo(p, 'DNI').fill(DNI); await campo(p, 'Clave').fill(clave); await p.getByRole('button', { name: 'Ingresar' }).click(); };
const paso = async (nombre, fn) => { try { const r = await fn(); comprobar(nombre, r !== false); } catch (e) { comprobar(nombre, false, e.message.split('\n')[0]); throw e; } };
const recordarNombre = async (p) => { const d = p.getByRole('dialog'); await d.waitFor(); await d.locator('input').first().fill('Marta Rojas'); await p.getByRole('button', { name: 'Continuar' }).click(); await d.getByRole('button', { name: /ahora no|omitir|después/i }).first().click(); await d.waitFor({ state: 'detached' }); };

try {
  const { p: a, contexto: ca } = await laptop('trabajo', `/#cuenta=${ALTA}`);
  await paso('con el enlace, la cuenta se crea solo con DNI y clave', async () => {
    await titulo(a, 'Creación de la cuenta');
    if (await a.locator('.ingreso input').count() !== 2 || a.url().includes(ALTA)) return false;
    await campo(a, 'DNI').fill(DNI);
    await campo(a, 'Clave nueva').fill('corta');
    await a.getByRole('button', { name: 'Crear cuenta' }).click();
    await a.getByText('Faltan 3 caracteres').waitFor();
    await campo(a, 'Clave nueva').fill(CLAVE);
    await foto(a, '1-crear-cuenta');
    await a.getByRole('button', { name: 'Crear cuenta' }).click();
    await a.locator('.riel').waitFor();
    return true;
  });
  await paso('la bienvenida aparece una vez', () => recordarNombre(a));
  await paso('una carga queda en línea', async () => {
    await a.goto(`${BASE}/carga?periodo=2026-09`);
    await a.setInputFiles('.zona-archivo input', archivo('semana-1.xlsx', SEMANA_1));
    await a.locator('.resumen-cambios').first().waitFor();
    await a.getByRole('button', { name: 'Empezar con datos propios' }).click();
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
    await b.getByText('1 periodo, 4 ventas').waitFor();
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
    await p.locator('tbody tr[data-index="0"]').click();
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
    await a.locator('tbody tr[data-index="0"]').click();
    await a.getByRole('button', { name: 'Dejar en consulta' }).click();
    await campo(a, 'Pregunta').fill('¿Quién aprobó este precio?');
    await a.waitForResponse((r) => r.url().includes('/api/datos/extras/') && r.request().method() === 'POST', { timeout: 15000 });
    await b.goto(`${BASE}/revisar?periodo=2026-09`);
    await b.locator('tbody tr[data-index="0"]').click();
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

  await paso('acceso: laptops, registro y cambio de clave', async () => {
    await a.goto(`${BASE}/configuracion/acceso?periodo=2026-09`);
    await a.getByRole('table', { name: 'Laptops con acceso' }).getByText('(esta)').waitFor();
    await foto(a, '7-acceso');
    await a.getByRole('button', { name: 'Cambiar clave' }).click();
    const panel = a.getByRole('dialog');
    await panel.getByLabel('Clave actual', { exact: true }).fill(CLAVE);
    await panel.getByLabel('Clave nueva', { exact: true }).fill(OTRA);
    await panel.getByRole('button', { name: 'Cambiar clave' }).click();
    await a.getByText('La clave cambió').waitFor();
  });
  let codigo = '';
  await paso('crea otro código de recuperación, lo imprime y no sigue sin confirmarlo', async () => {
    await a.getByRole('button', { name: 'Crear código de recuperación' }).click();
    const panel = a.getByRole('dialog');
    await panel.getByLabel('Clave', { exact: true }).fill(OTRA);
    await panel.getByRole('button', { name: 'Crear código' }).click();
    codigo = (await panel.locator('[data-codigo]').innerText()).trim();
    await a.emulateMedia({ media: 'print' });
    const bien = (await a.locator('.hoja-codigo').innerText()).includes(codigo) && await a.locator('.riel').isHidden();
    await a.emulateMedia({ media: 'screen' });
    const seguir = panel.getByRole('button', { name: 'Terminar' });
    if (!bien || !await seguir.isDisabled()) return false;
    await panel.getByLabel('El código está impreso o anotado').check();
    await seguir.click();
    return /^([0-9A-Z]{5}-){4}[0-9A-Z]{5}$/.test(codigo);
  });
  await paso('la clave anterior deja de servir en la otra laptop', async () => {
    await b.goto(`${BASE}/configuracion/acceso?periodo=2026-09`);
    await titulo(b, 'Ingreso');
    await ingresar(b);
    await b.getByText('El DNI o la clave no son correctos').waitFor();
  });
  await paso('repone una clave olvidada con el código', async () => {
    await b.getByRole('button', { name: 'Olvidé la clave' }).click();
    await campo(b, 'Código de recuperación').fill(codigo);
    await campo(b, 'Clave nueva').fill(CLAVE);
    await foto(b, '8-clave-olvidada');
    await b.getByRole('button', { name: 'Cambiar clave' }).click();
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
  await Promise.all([ca.close(), cb.close()]);
} catch (e) { if (!hallazgos.length) comprobar('recorrido', false, e.message); }
await navegador.close();
terminar('qa:web', hallazgos, { medidas: { comprobaciones: pruebas } });

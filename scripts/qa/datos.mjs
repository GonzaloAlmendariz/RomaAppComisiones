// Gate de datos: recorre en el navegador la carga de ventas y el guardado, en la hora de Lima.
// Comprueba que nada se pierde al recargar, que una segunda carga no repite ventas ni pisa
// correcciones, y que un fallo de escritura se dice en lugar de mostrar «Guardado».

import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import leerExcel from 'read-excel-file/node';
import { BASE, iniciar, terminar } from './comun.mjs';
import { archivo, archivoDeComisiones, SEMANA_1, SEMANA_2, sinCeros } from './excel.mjs';

const navegador = await iniciar();
const hallazgos = [];
let pruebas = 0;
const comprobar = (nombre, bien, detalle = '') => { pruebas += 1; if (!bien) hallazgos.push({ tipo: 'datos', ruta: nombre, detalle: String(detalle) }); };

const contexto = await navegador.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'es-PE', timezoneId: 'America/Lima' });
await contexto.addInitScript(() => {
  sessionStorage.setItem('romaapp:presentacion-vista', '1');
  localStorage.setItem('romaapp:bienvenida', 'vista');
});
const pagina = await contexto.newPage();
pagina.on('pageerror', (e) => comprobar('error en consola', false, e.message));
const cuerpo = (p = pagina) => p.locator('body').innerText();
const cuenta = async (rotulo) => Number((await pagina.locator('.resumen-cambios > div', { hasText: rotulo }).locator('strong').innerText()).replace(/\D/g, ''));
const guardado = (p = pagina) => p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor({ timeout: 5000 });
// Un archivo se suma a los ya elegidos: se cancela antes, para comparar cada uno por separado.
const elegir = async (a) => { const cancelar = pagina.locator('.carga__acciones').getByRole('button', { name: 'Cancelar' }); if (await cancelar.count()) await cancelar.click(); await pagina.setInputFiles('.zona-archivo input', a); await pagina.locator('.resumen-cambios, .error').first().waitFor(); };

try {
  // Datos propios y primera carga.
  await pagina.goto(`${BASE}/carga?periodo=2026-09`);
  await elegir(archivo('semana-1.xlsx', SEMANA_1));
  await pagina.getByRole('button', { name: 'Empezar con datos propios' }).click();
  comprobar('datos propios', !(await cuerpo()).includes('son de demostración'), 'sigue el aviso de demostración');
  comprobar('fechas', (await cuerpo()).includes('del 22 de agosto al 1 de setiembre'), await pagina.locator('.zona-archivo').innerText());
  comprobar('primera carga: nuevas', (await cuenta('Nuevas')) === 4, await cuenta('Nuevas'));
  await pagina.getByRole('button', { name: 'Cargar 4 ventas' }).click();
  await guardado();
  await pagina.reload();
  comprobar('recargar conserva las ventas', await pagina.locator('.informacion .nota', { hasText: '4 ventas cargadas' }).waitFor({ timeout: 5000 }).then(() => true, () => false));

  // El mismo archivo otra vez.
  await elegir(archivo('semana-1.xlsx', SEMANA_1));
  comprobar('mismo archivo: ya cargadas', (await cuenta('Ya cargadas')) === 4, await cuenta('Ya cargadas'));
  comprobar('mismo archivo: botón apagado con motivo', await pagina.getByRole('button', { name: 'Cargar ventas' }).isDisabled() && (await cuerpo()).includes('ya tiene todas las ventas'));

  // Códigos convertidos en número y dos descargas unidas: nada se suma otra vez.
  await elegir(archivo('sin-ceros.xlsx', SEMANA_1.map(sinCeros)));
  comprobar('códigos sin ceros: ya cargadas', (await cuenta('Ya cargadas')) === 4 && (await cuenta('Nuevas')) === 0, await cuenta('Nuevas'));
  await elegir(archivo('unidas.xlsx', [...SEMANA_1, ...SEMANA_1]));
  comprobar('descargas unidas: las copias no cuentan', (await cuenta('Nuevas')) === 0 && (await cuerpo()).includes('4 filas repiten una venta'), await cuenta('Nuevas'));
  await pagina.getByRole('switch', { name: 'Contar una sola vez las filas repetidas' }).click();
  comprobar('descargas unidas: se pueden contar', (await cuenta('Nuevas')) === 4, await cuenta('Nuevas'));

  // Corrección a mano y segunda semana.
  await pagina.goto(`${BASE}/revisar?periodo=2026-09`);
  // La venta está dentro de la compra de su cliente: se abre la compra y después el producto.
  await pagina.locator('tbody tr[data-index="0"]').click();
  const producto = pagina.locator('.inspector .compra__producto', { hasText: 'CERAMICA' }).first();
  await producto.waitFor();
  if (await producto.locator('a').count()) await producto.locator('a').click();
  await pagina.locator('.compra__producto--actual', { hasText: 'CERAMICA' }).waitFor();
  await pagina.getByRole('button', { name: /Corregir/ }).first().click();
  await pagina.locator('.inspector input').first().fill('18,50');
  await pagina.getByRole('button', { name: /Guardar corrección/ }).click();
  await guardado();
  await pagina.goto(`${BASE}/carga?periodo=2026-09`);
  await elegir(archivo('semana-2.xlsx', SEMANA_2));
  const cifras = [await cuenta('Nuevas'), await cuenta('Con cambios'), await cuenta('Ya cargadas'), await cuenta('Ausentes')];
  comprobar('segunda semana', cifras.join() === '2,1,2,1', cifras);
  comprobar('avisa la corrección que se conserva', (await cuerpo()).includes('se conserva'));
  comprobar('separa la venta de otro periodo', /Del 22 de setiembre al 21 de octubre[^\n]*\s+Se abre al cargar/.test(await cuerpo()), await cuerpo());
  comprobar('propone señalar la ausente, sin excluirla', await pagina.getByRole('radio', { name: 'Pasar a Por revisar' }).isChecked());
  await pagina.locator('.segmentado').getByText('Excluir', { exact: true }).click();
  await pagina.getByRole('button', { name: 'Cargar 5 ventas en 2 periodos' }).click();
  await guardado();
  const leerPeriodo = (id = '2026-09') => pagina.evaluate((periodo) => new Promise((ok) => {
    indexedDB.open('romaapp').onsuccess = (e) => { e.target.result.transaction('piezas').objectStore('piezas').get(`periodo:${periodo}`).onsuccess = (r) => ok(r.target.result); };
  }), id);
  let p = await leerPeriodo();
  const siguiente = await leerPeriodo('2026-10');
  comprobar('la venta de otro periodo queda en el suyo', siguiente?.lineas.map((l) => l.numero).join() === '0000007', JSON.stringify(siguiente?.lineas));
  const ceramica = p.lineas.find((l) => l.numero === '0000002');
  comprobar('sin repetidas', p.lineas.length === 6, p.lineas.length);
  comprobar('corrección conservada', ceramica.correccion?.precioReal === 1850 && ceramica.precioVenta === 2200, JSON.stringify(ceramica.correccion));
  comprobar('excluida la que ya no figura', p.lineas.find((l) => l.numero === '0000004').excluida === true);

  // Deshacer toda la carga.
  await pagina.locator('.aviso').getByRole('button', { name: 'Deshacer' }).click();
  await guardado();
  p = await leerPeriodo();
  comprobar('deshacer la carga', p.lineas.length === 4 && p.cargas.length === 1, p.lineas.length);

  // Archivo con un dato ilegible: su venta ya estaba cargada, conserva sus datos y las demás se comparan.
  await elegir(archivo('con-errores.xlsx', [SEMANA_1[0], { ...SEMANA_1[1], Cantidad: 'veinte' }]));
  await pagina.getByText('1 venta ya cargada tiene un dato que no se entiende').click();
  await pagina.locator('.tabla-cambios').waitFor();
  comprobar('errores con celda, columna y corrección', /[A-Z]3\s+Cantidad\s+La cantidad no es un número: "veinte"\. Escribe solo la cifra/.test(await cuerpo()), await pagina.locator('.tabla-cambios').innerText());

  comprobar('las demás ventas se comparan', (await cuenta('Ya cargadas')) === 1 && (await cuenta('Ausentes')) === 1, await cuenta('Ausentes')); // la 0000004; la ilegible no se cuenta como ausente

  // Encabezados con otro nombre: se leen igual y se dice cuáles.
  const otros = { cdVend: 'Código de vendedor', FPago: 'Forma de pago', NroDoc: 'Número de documento' };
  const renombrar = (v) => Object.fromEntries(Object.entries(v).map(([c, x]) => [otros[c] ?? c, x]));
  await elegir(archivo('otros-nombres.xlsx', SEMANA_1.map(renombrar), Object.keys(renombrar(SEMANA_1[0]))));
  comprobar('nombres equivalentes: las mismas ventas', (await cuenta('Ya cargadas')) === 4 && (await cuenta('Nuevas')) === 0, await cuenta('Nuevas'));
  comprobar('nombres equivalentes: se informan', (await cuerpo()).includes('"Forma de pago" es FPago'));

  // Plantilla de cuotas: se descarga con los vendedores y se pega tal cual en la tabla.
  await pagina.goto(`${BASE}/vendedores?periodo=2026-09&vista=montos`);
  const [plantilla] = await Promise.all([pagina.waitForEvent('download'), pagina.getByRole('button', { name: 'Descargar plantilla' }).click()]);
  const [hojaCuotas] = await leerExcel(await plantilla.path());
  comprobar('plantilla de cuotas: vendedores del periodo', hojaCuotas.data[0].join() === 'Código,Vendedor,Cuota nivel 1,Cuota nivel 2' && hojaCuotas.data.some((f) => f[0] === '02'), JSON.stringify(hojaCuotas.data.slice(0, 3)));
  const copiado = hojaCuotas.data.filter((f) => f[0]).map((f, i) => (i ? [f[0], f[1], 100000 + i, '200,000.50'] : f).join('\t')).join('\n');
  await pagina.locator('.celda-monto').nth(3).evaluate((el, t) => { const d = new DataTransfer(); d.setData('text/plain', t); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }, copiado);
  await guardado();
  const cuotas = (await leerPeriodo()).config.cuotas['02'];
  comprobar('plantilla de cuotas pegada: cada monto en su lugar', cuotas?.[0] > 10000000 && cuotas?.[1] === 20000050, JSON.stringify(cuotas));
  await pagina.goto(`${BASE}/carga?periodo=2026-09`);

  // Dos ventanas: lo que guarda una se ve en la otra.
  const otra = await contexto.newPage();
  await otra.goto(`${BASE}/carga?periodo=2026-09`);
  await otra.setInputFiles('.zona-archivo input', archivo('semana-2.xlsx', SEMANA_2));
  await otra.getByRole('switch', { name: /del 22 de setiembre/ }).click();
  await otra.getByRole('button', { name: 'Cargar 4 ventas', exact: true }).click();
  await guardado(otra);
  await pagina.locator('.informacion .nota', { hasText: '6 ventas cargadas' }).waitFor({ timeout: 5000 }).catch(() => comprobar('dos ventanas', false, 'la primera no recibió los cambios'));
  await otra.close();

  // Copia y restauración.
  await pagina.goto(`${BASE}/configuracion/datos`);
  const [descarga] = await Promise.all([pagina.waitForEvent('download'), pagina.getByRole('button', { name: 'Descargar copia' }).click()]);
  const copia = await readFile(await descarga.path());
  comprobar('copia con las ventas', JSON.parse(gunzipSync(copia)).datos.periodos[0].lineas.length === 6);

  // Fallo de escritura: se dice, se conserva y se reintenta.
  await pagina.evaluate(() => { window.__put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function falla() { try { this.transaction.abort(); } catch { /* ya anulada */ } }; });
  await pagina.locator('.selector-periodo__boton').click();
  await pagina.getByRole('button', { name: /Abrir periodo/ }).click();
  await pagina.locator('.riel__guardado--falla').waitFor({ timeout: 5000 });
  comprobar('fallo a la vista', !(await pagina.locator('.riel__pie').innerText()).includes('Guardado'));
  await pagina.evaluate(() => { IDBObjectStore.prototype.put = window.__put; });
  await pagina.getByRole('button', { name: 'Reintentar' }).click();
  await guardado();
  await pagina.reload();
  comprobar('periodo abierto y guardado tras reintentar', (await pagina.locator('.selector-periodo__nombre').innerText()).includes('22 de setiembre'), await pagina.locator('.selector-periodo__nombre').innerText());

  await pagina.goto(`${BASE}/configuracion/datos?restaurar=1`);
  await pagina.setInputFiles('.panel input[type=file]', { name: 'copia.json.gz', mimeType: 'application/gzip', buffer: copia });
  await pagina.locator('.panel').getByRole('button', { name: 'Restaurar copia' }).click();
  await pagina.locator('.panel').waitFor({ state: 'detached' }); // antes se descarga lo actual
  await guardado();
  await pagina.reload();
  comprobar('copia restaurada', (await pagina.locator('.ficha').first().innerText()).includes('1 periodo, 6 ventas'), await pagina.locator('.ficha').first().innerText());

  // Reporte en Excel: se descarga, se abre y anuncia las reglas por confirmar.
  await pagina.goto(`${BASE}/reportes?periodo=2026-09`);
  const bajar = async (nombre) => {
    const [d] = await Promise.all([pagina.waitForEvent('download', { timeout: 60000 }), pagina.getByRole('button', { name: nombre }).click()]);
    return { nombre: d.suggestedFilename(), ruta: await d.path() };
  };
  const exportado = async () => {
    const d = await bajar('Exportar a Excel');
    return { nombre: d.nombre, hojas: await leerExcel(d.ruta) };
  };
  const general = await exportado();
  const enLista = (await pagina.locator('select').first().locator('option').count()) - 1;
  // Resumen, una por vendedor y, si hay más de uno, todas las ventas.
  comprobar('reporte general: una hoja por vendedor', general.hojas.length === enLista + (enLista > 1 ? 2 : 1) && /^Liquidación 2026-09.*provisional\.xlsx$/.test(general.nombre), `${general.nombre}, ${general.hojas.length} hojas`);
  comprobar('reporte general: provisional en cada hoja', general.hojas.every((h) => JSON.stringify(h.data).includes('Montos provisionales')));
  const pdf = await bajar('Exportar a PDF');
  comprobar('reporte en PDF', pdf.nombre.endsWith('.pdf') && (await readFile(pdf.ruta)).subarray(0, 5).toString() === '%PDF-', pdf.nombre);
  await pagina.goto(`${BASE}/reportes?periodo=2026-09&vendedor=02`);
  const deVendedor = await exportado();
  comprobar('reporte de un vendedor: solo lo suyo', deVendedor.hojas.length === 1 && deVendedor.hojas[0].sheet.startsWith('02 '), deVendedor.hojas.map((h) => h.sheet));

  // Lista de precios desde el Excel de comisiones y reglas provisionales.
  await pagina.goto(`${BASE}/productos?periodo=2026-09&inicial=1`);
  await pagina.setInputFiles('.panel .zona-archivo input', archivoDeComisiones('comisiones.xlsx'));
  await pagina.locator('.resumen-cambios').waitFor();
  const lista = [await cuenta('Nuevos'), await cuenta('Por confirmar')];
  comprobar('lista inicial: antes de aplicar', lista.join() === '3,1', lista);
  await pagina.getByRole('button', { name: 'Agregar 3 productos' }).click();
  await guardado();
  p = await leerPeriodo();
  const fragua = p.productos.find((x) => x.codigo === '9200001');
  comprobar('lista inicial: precio sin recargo y las dos comisiones', [fragua.precioBase, fragua.comision1, fragua.comision2].join() === '1000,50,80', JSON.stringify(fragua));
  await pagina.goto(`${BASE}/productos?periodo=2026-09&editar=9200003`);
  await pagina.getByRole('button', { name: 'Confirmar producto' }).click();
  await guardado();
  p = await leerPeriodo();
  comprobar('confirmar producto', !p.productos.some((x) => x.porConfirmar));
  for (const ruta of ['inicio', 'resumen', 'revisar', 'vendedores', 'vendedores/02']) {
    await pagina.goto(`${BASE}/${ruta}?periodo=2026-09`);
    comprobar(`reglas por confirmar a la vista: ${ruta}`, await pagina.locator('main .enlace-chip', { hasText: 'Reglas por confirmar' }).first().waitFor({ timeout: 5000 }).then(() => true, () => false));
  }
  await pagina.goto(`${BASE}/configuracion/reglas?periodo=2026-09`);
  await pagina.getByRole('button', { name: 'Confirmar reglas' }).click();
  await guardado();
  await pagina.goto(`${BASE}/resumen?periodo=2026-09`);
  await pagina.locator('h1').first().waitFor();
  comprobar('reglas confirmadas: sin aviso', !/por confirmar|provisional/i.test(await cuerpo()));

  // Pantallas con un periodo vacío: abren sin errores ni valores rotos.
  await pagina.locator('.selector-periodo__boton').click();
  await pagina.getByRole('button', { name: /Abrir periodo/ }).click();
  for (const ruta of ['inicio', 'resumen', 'revisar', 'vendedores', 'carga', 'reportes', 'configuracion/vendedores', 'productos', 'configuracion/reglas']) {
    await pagina.goto(`${BASE}/${ruta}?periodo=2026-10`);
    await pagina.locator('h1').first().waitFor();
    comprobar(`periodo vacío: ${ruta}`, !/undefined|NaN|null|Infinity/.test(await cuerpo()));
  }
} catch (e) {
  comprobar('recorrido interrumpido', false, e.message.split('\n').slice(0, 3).join(' '));
}
await navegador.close();
terminar('qa:datos', hallazgos, { medidas: { comprobaciones: pruebas } });

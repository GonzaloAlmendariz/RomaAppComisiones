// Gate de registro: recorre en el navegador cómo se corrige una venta, cómo se llenan los montos de los
// vendedores y qué devuelve «Deshacer». Usa los datos de demostración.

import { calcularPeriodo } from '../../src/domain/calculo.js';
import { datosDemo } from '../../src/domain/demo.js';
import { hojasDeExcelAnterior } from '../../src/domain/ejemplo.js';
import { abrir, conAvisos, iniciar, terminar } from './comun.mjs';
import { archivo, archivoDeComisiones, comisionesDeDosPeriodos, comunicadoConPromociones, conDosVersiones, conMarcaPR, excelAnterior, listaConDosPrecios, listaConPromocion, listaDelSiguiente, listaTitulada, listaConPrecioErrado, semanaConOculta, listaSinFecha, porArchivo, porHoja, venta } from './excel.mjs';

const navegador = await iniciar();
const hallazgos = [];
let pruebas = 0;
const comprobar = (nombre, bien, detalle = '') => { pruebas += 1; if (!bien) hallazgos.push({ tipo: 'registro', ruta: nombre, detalle: String(detalle).slice(0, 300) }); };
// Con varios cambios seguidos, los avisos anteriores se están cerrando: se espera a que quede solo el vigente.
const deshacer = async (p) => {
  await p.waitForFunction(() => document.querySelectorAll('.aviso').length === 1);
  await p.locator('.aviso').getByRole('button', { name: 'Deshacer' }).click();
};
const flujo = async (nombre, url, fn, opciones = {}) => {
  const { pagina, contexto, errores } = await abrir(navegador, { url, ...opciones });
  pagina.setDefaultTimeout(5000);
  try { await fn(pagina); } catch (e) { comprobar(`${nombre}: el flujo termina`, false, e.message); }
  comprobar(`${nombre}: sin errores en consola`, !errores.length, errores[0]);
  await contexto.close();
};

const corregirVenta = () => flujo('corregir', '/revisar?obs=SIN_PRECIO_REAL', async (p) => {
  const contador = async () => Number(await p.locator('.riel__contador').innerText());
  const antes = await contador();
  await p.locator('tbody tr[data-index="0"]').click();
  const venta = new URL(p.url()).searchParams.get('linea');
  await p.getByRole('button', { name: 'Corregir montos' }).click();
  const precio = p.getByLabel('Precio real', { exact: true });
  comprobar('el foco va al dato que falta', await precio.evaluate((e) => e === document.activeElement));
  await precio.pressSequentially('42,');
  comprobar('sin errores a mitad de lo escrito', !(await p.locator('.inspector .campo__error').count()));
  await precio.fill('4000000');
  comprobar('avisa un monto inusual', await p.locator('.campo__aviso').waitFor().then(() => true, () => false));
  await precio.fill('abc');
  await p.getByLabel('Comisión 1 por unidad').focus();
  comprobar('error al salir del campo', (await p.locator('.inspector .campo__error').count()) === 1);
  await precio.fill('12,50');
  comprobar('propone la lista de precios', await p.getByRole('radio', { name: /En la lista de precios/ }).isChecked());
  await p.locator('.efecto').waitFor();
  await p.getByRole('button', { name: 'Guardar en la lista' }).click();
  await p.locator('.aviso').waitFor();
  comprobar('completar la lista resuelve la venta abierta', antes - (await contador()) === 1, `${antes} a ${await contador()}`);
  await deshacer(p);
  await p.locator('.inspector form').waitFor();
  comprobar('deshacer devuelve los datos', (await contador()) === antes);
  comprobar('deshacer vuelve a la venta', new URL(p.url()).searchParams.get('linea') === venta);
  comprobar('deshacer devuelve lo escrito', (await p.getByLabel('Precio real', { exact: true }).inputValue()) === '12,50');
  await p.getByRole('radio', { name: 'Solo en esta venta' }).check();
  await p.getByLabel('Motivo (opcional)').fill('Precio autorizado');
  await p.getByRole('button', { name: 'Guardar corrección' }).click();
  await p.waitForFunction((v) => new URL(window.location.href).searchParams.get('linea') !== v, venta);
  comprobar('corrige solo esa venta', antes - (await contador()) === 1, `${antes} a ${await contador()}`);
  await p.goto(`${new URL(p.url()).origin}/revisar?periodo=2026-09&linea=${encodeURIComponent(venta)}`);
  await p.locator('.inspector').waitFor();
  comprobar('el motivo y la persona quedan en la venta', /Motivo: Precio autorizado[\s\S]*Marta Rojas/.test(await p.locator('.inspector').innerText()));
  // La compra sigue en la lista si le quedan otras ventas por revisar.
  await p.getByRole('button', { name: /^(Revisar la siguiente|Compra siguiente)$/ }).click();
  comprobar('sigue con la próxima venta', new URL(p.url()).searchParams.get('linea') !== venta);
});

const consultarVenta = () => flujo('consulta', '/revisar?obs=BAJO_PRECIO_MINIMO', async (p) => {
  await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  const contador = async () => Number(await p.locator('.riel__contador').innerText());
  const antes = await contador();
  await p.locator('tbody tr[data-index="0"]').click();
  const url = p.url();
  await p.getByRole('button', { name: 'Dejar en consulta' }).click();
  comprobar('propone a quién preguntar', (await p.getByLabel('A quién le preguntas').inputValue()) === 'Gerencia');
  await p.getByLabel('Pregunta', { exact: true }).fill('');
  await p.getByRole('button', { name: 'Guardar consulta' }).click();
  comprobar('no guarda una pregunta vacía', (await p.locator('.inspector .campo__error').count()) === 1);
  await p.getByLabel('Pregunta', { exact: true }).fill('¿Quién aprobó este precio?');
  await p.getByRole('button', { name: 'Guardar consulta' }).click();
  await p.waitForFunction((u) => window.location.href !== u, url);
  comprobar('consultar pasa a la siguiente venta y no resuelve ninguna', (await contador()) === antes);
  await p.getByRole('button', { name: 'Copiar 1 consulta' }).click();
  await p.getByText('Copiado').waitFor();
  const copiado = await p.evaluate(() => navigator.clipboard.readText());
  comprobar('copia la pregunta con los datos de la venta', /^Gerencia[\s\S]*Precio de venta S\/[\s\S]*¿Quién aprobó este precio\?$/.test(copiado), copiado);
  await p.goBack();
  await p.goto(url);
  await p.getByLabel('Respuesta').fill('Gerencia lo aprobó por correo');
  // Sin salir del campo: el clic en la acción guarda antes lo escrito.
  await p.getByRole('button', { name: 'Marcar como revisada' }).click();
  await p.waitForFunction((u) => window.location.href !== u, url);
  comprobar('decidir resuelve la venta', antes - (await contador()) === 1);
  // Recargar antes de que termine el guardado perdería la respuesta.
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  await p.goto(url);
  await p.locator('.consulta').waitFor();
  comprobar('la respuesta queda en la venta', /¿Quién aprobó[\s\S]*Marta Rojas[\s\S]*Gerencia lo aprobó por correo/.test(await p.locator('.consulta').innerText()));
});

/** Marca los dos productos de una compra, uno por uno. El segundo se abre solo. */
const marcarLosDos = async (p) => {
  const boton = p.locator('.inspector').getByRole('button', { name: 'Marcar como revisada' });
  await boton.click();
  await p.locator('.en-revision', { hasText: 'Producto 2 de 2' }).waitFor();
  await boton.click();
};

const actualizarVentas = () => flujo('actualización', '/carga', async (p) => {
  const cargar = async (nombre, ventas) => {
    await p.setInputFiles('.zona-archivo input', archivo(nombre, ventas));
    await p.locator('.efecto').waitFor();
    await p.locator('.carga__acciones .boton--primario').click();
    await p.locator('.informacion').waitFor();
  };
  // Una venta bajo el precio real: se revisa y luego cambia en SIEERP.
  const elena = { cdVend: '88', NOMBRE_VENDEDOR: 'ELENA RIOS CAMPOS' };
  const baja = venta({ NroDoc: '0000009', Precio: 17, ...elena });
  await cargar('semana-1.xlsx', [venta(elena), baja]);
  await p.getByRole('button', { name: /^Revisar \d+ ventas? de esta carga$/ }).click();
  await p.getByRole('heading', { level: 1, name: 'Por revisar' }).waitFor();
  await p.locator('tbody tr[data-index="0"]').click();
  comprobar('muestra solo lo que llegó con la carga', (await p.locator('tbody tr[data-index]').count()) === 1);
  comprobar('cada producto se decide por separado, con su sobreprecio', (await p.getByRole('button', { name: /^Marcar \d+ como revisados$/ }).count()) === 0
    && /Producto 1 de 2[\s\S]*Sobreprecio/.test(await p.locator('.en-revision').innerText()), await p.locator('.en-revision').innerText());
  comprobar('la tabla suma el sobreprecio de cada producto', (await p.locator('.compra__suma tbody tr').count()) === 2 && /Sobreprecio de la compra/.test(await p.locator('.compra__suma tfoot').innerText()));
  await marcarLosDos(p);
  await p.getByText(/Sin compras por revisar con el filtro Carga/).waitFor();
  await p.locator('.riel').getByRole('link', { name: /Carga de ventas/ }).click();
  await cargar('semana-2.xlsx', [venta(elena), { ...baja, Precio: 16, Total: 160 }]);
  await p.getByRole('button', { name: /^Revisar \d+ ventas? de esta carga$/ }).click();
  await p.getByRole('heading', { level: 1, name: 'Por revisar' }).waitFor();
  await p.locator('tbody tr[data-index="0"]').click();
  const texto = await p.locator('.inspector').innerText();
  comprobar('una venta revisada que cambia vuelve con el antes y el ahora', /Precio de venta\s+S\/\s17,00\s+S\/\s16,00[\s\S]*Cambio posterior a la revisión/.test(texto), texto);
});

const historialCargas = () => flujo('historial', '/carga', async (p) => {
  const filas = p.locator('[data-recorrido="carga-anteriores"] tbody tr');
  const cargar = async (i) => {
    await p.setInputFiles('.zona-archivo input', archivo(`ventas-${i}.xlsx`, [venta({ NroDoc: `000010${i}`, Precio: 17 })]));
    await p.locator('.carga__acciones .boton--primario').click();
    await filas.getByText(`ventas-${i}.xlsx`).waitFor();
  };
  const antes = Number(await p.locator('.riel__contador').innerText());
  for (let i = 1; i <= 6; i += 1) await cargar(i);
  const textos = await filas.allInnerTexts();
  comprobar('los archivos de un día van juntos, el último primero', textos.length === 7 && /6 archivos/.test(textos[0]) && /ventas-6/.test(textos[1]) && /ventas-1/.test(textos[6]), textos.join(' | '));
  await filas.first().getByRole('button', { name: /6 archivos/ }).first().click();
  comprobar('los archivos del día se pliegan', (await filas.count()) === 1, String(await filas.count()));
  await p.locator('.riel').getByRole('link', { name: /Por revisar/ }).click();
  await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').waitFor();
  comprobar('la venta de la carga que salió sigue por revisar', (await p.evaluate(() => document.querySelector('.riel__contador').textContent)) === String(antes + 6), await p.locator('.riel__contador').innerText());
  await p.goBack();
  await deshacer(p);
  await filas.getByText('5 archivos').waitFor();
  await p.getByRole('button', { name: /Deshacer la carga de 5 archivos/ }).click();
  const panel = p.getByRole('dialog', { name: 'Deshacer carga' });
  comprobar('el día completo se deshace junto', /5 ventas que trajo esta carga salen/.test(await panel.innerText()), await panel.innerText());
  await p.keyboard.press('Escape');
  await panel.waitFor({ state: 'detached' });
  // Desde un periodo cerrado, una fila abre las ventas del periodo en que entraron.
  await p.goto(`${new URL(p.url()).origin}/carga?periodo=2026-08`);
  await filas.first().click();
  await p.getByRole('heading', { level: 1, name: 'Por revisar' }).waitFor();
  await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').waitFor();
  comprobar('una carga abre su propio periodo', (await p.locator('tbody tr[data-index]').count()) === 1 && /4 productos más/.test(await p.locator('tbody tr[data-index]').innerText()) && !p.url().includes('2026-08'), p.url());
});

// La vista previa de deshacer una carga, lo que pasa con lo ya trabajado y su vuelta con otra carga.
const deshacerCarga = () => flujo('deshacer carga', '/carga', async (p) => {
  const historial = p.locator('[data-recorrido="carga-anteriores"] tbody');
  const cargar = async (nombre, ventas) => {
    await p.setInputFiles('.zona-archivo input', archivo(nombre, ventas));
    await p.locator('.carga__acciones .boton--primario').click();
    await historial.getByText(nombre).waitFor();
  };
  const boton = (nombre) => p.getByRole('button', { name: `Deshacer la carga de ${nombre}` });
  const panel = p.getByRole('dialog', { name: 'Deshacer carga' });
  const contador = () => p.locator('.riel__contador').innerText();
  const alInicio = await contador();
  const baja = venta({ NroDoc: '0000009', Precio: 17 });
  await cargar('semana-1.xlsx', [venta(), baja]);
  await p.getByRole('button', { name: /^Revisar \d+ ventas? de esta carga$/ }).click();
  await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
  await p.locator('.en-revision', { hasText: 'Producto 1 de 2' }).waitFor();
  await marcarLosDos(p);
  await p.getByText(/Sin compras por revisar con el filtro Carga/).waitFor();
  await p.locator('.riel').getByRole('link', { name: /Carga de ventas/ }).click();
  await cargar('semana-2.xlsx', [venta(), { ...baja, Precio: 16, Total: 160 }, venta({ NroDoc: '0000010' })]);

  await boton('semana-1.xlsx').press('Enter');
  comprobar('la carga anterior pide deshacer primero la posterior', /Después se cargó semana-2\.xlsx/.test(await panel.innerText()) && !(await panel.getByRole('button', { name: 'Deshacer carga' }).count()));
  await panel.getByRole('button', { name: 'Ver la carga posterior' }).click();
  await panel.locator('.efecto').waitFor();
  const previa = await panel.innerText();
  comprobar('la vista previa muestra lo que sale y lo que vuelve', /1\s+Salen\s+1\s+Con datos anteriores/.test(previa) && /Precio de venta\s+S\/\s16,00\s+S\/\s17,00/.test(previa) && /Vuelve a estar revisada/.test(previa), previa);
  await p.goBack();
  await panel.waitFor({ state: 'hidden' });
  comprobar('Atrás cierra la vista previa sin deshacer', (await historial.locator('tr').count()) === 3 && p.url().includes('/carga'));

  await boton('semana-2.xlsx').click();
  await panel.getByRole('button', { name: 'Deshacer carga' }).click();
  await historial.getByText('semana-2.xlsx').waitFor({ state: 'detached' });
  comprobar('la venta vuelve a sus datos y a estar revisada', (await contador()) === alInicio, await contador());

  await boton('semana-1.xlsx').click();
  await panel.locator('.efecto').waitFor();
  const conTrabajo = await panel.innerText();
  comprobar('avisa de las ventas que salen con decisiones', /2\s+Salen con decisiones/.test(conTrabajo) && /2 ventas que salen ya están revisadas/.test(conTrabajo), conTrabajo);
  await panel.getByRole('button', { name: 'Deshacer carga' }).click();
  await p.getByText('No hay archivos cargados').or(p.getByText('Las ventas de demostración no vienen de un archivo.')).waitFor();
  await cargar('otra-vez.xlsx', [venta(), baja]);
  comprobar('al cargarla de nuevo sigue revisada', (await contador()) === alInicio, await contador());

  await boton('otra-vez.xlsx').click();
  await panel.getByRole('button', { name: 'Deshacer carga' }).click();
  await deshacer(p);
  await historial.getByText('otra-vez.xlsx').waitFor();
  comprobar('el aviso devuelve la carga', (await historial.locator('tr').count()) === 1);
});

// Un archivo con ventas de dos periodos, una venta que deja de figurar y la decisión sobre ella.
const repartoYAusentes = () => flujo('reparto', '/carga', async (p) => {
  const elena = (NroDoc, x = {}) => venta({ NroDoc, cdVend: '88', NOMBRE_VENDEDOR: 'ELENA RIOS CAMPOS', ...x });
  const historial = p.locator('[data-recorrido="carga-anteriores"] tbody');
  const boton = p.locator('.carga__acciones .boton--primario');
  const cargar = async (nombre, ventas) => {
    await p.setInputFiles('.zona-archivo input', archivo(nombre, ventas));
    await p.locator('.efecto').waitFor();
  };
  await cargar('dos-periodos.xlsx', [elena('0000101'), elena('0000102'), elena('0000103', { Fecha: '2026-09-25' })]);
  const tabla = p.getByRole('table', { name: 'Periodos del archivo' });
  comprobar('muestra los dos periodos del archivo', (await tabla.locator('tbody tr').count()) === 2 && (await boton.innerText()) === 'Cargar 3 ventas en 2 periodos', await boton.innerText());
  await tabla.getByRole('switch').last().press('Space');
  comprobar('un periodo se puede dejar fuera', (await boton.innerText()) === 'Cargar 2 ventas' && /1 venta tiene fecha de otro periodo/.test(await p.locator('.pagina').innerText()), await boton.innerText());
  await tabla.getByRole('switch').last().click();
  await tabla.locator('tbody tr').last().click();
  comprobar('la fila muestra la comparación de su periodo', /Del 22 de setiembre al 21 de octubre/.test(await p.locator('[data-recorrido="carga-comparacion"]').innerText()));
  await boton.click();
  await historial.getByText('dos-periodos.xlsx').first().waitFor();
  comprobar('una carga por periodo en el historial', (await historial.locator('tr').count()) === 2);

  await cargar('sin-una.xlsx', [elena('0000101')]);
  comprobar('propone señalar la ausente', await p.getByRole('radio', { name: 'Pasar a Por revisar' }).isChecked());
  await boton.click();
  await p.getByRole('button', { name: /de esta carga/ }).click();
  await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
  const detalle = await p.locator('.inspector').innerText();
  comprobar('la ausente espera una decisión', /Ausente en el archivo/.test(detalle) && /0000102/.test(detalle), detalle);
  await p.locator('.compra__suma tbody tr').nth(1).click();
  await p.locator('.en-revision', { hasText: 'Producto 2 de 2' }).waitFor();
  await p.locator('.inspector').getByRole('button', { name: 'Excluir venta' }).click();
  await p.locator('tbody').getByText('Ausente en el archivo').waitFor({ state: 'detached' });
});

// La marca "PR" del Excel llega después que las ventas: se agrega sin repetirlas y se puede deshacer.
const marcaPR = () => flujo('marca PR', '/carga', async (p) => {
  const historial = p.locator('[data-recorrido="carga-anteriores"] tbody tr');
  const boton = p.locator('.carga__acciones .boton--primario');
  const elegir = async (sinMarca) => { await p.setInputFiles('.zona-archivo input', await conMarcaPR(sinMarca)); await p.locator('.carga__acciones').waitFor(); };
  await elegir(true);
  comprobar('sin la marca no se propone nada', (await p.locator('[data-recorrido="carga-provis"]').count()) === 0);
  await boton.click();
  await historial.first().waitFor();
  await elegir(false);
  const opcion = p.getByRole('switch', { name: /Marcar como Provis/ });
  comprobar('propone marcar las que tienen PR', (await opcion.getAttribute('aria-checked')) === 'true' && (await boton.innerText()) === 'Marcar 1 venta como Provis', await boton.innerText());
  await opcion.click();
  comprobar('sin la opción no queda nada por cargar', await boton.isDisabled());
  await opcion.click();
  await boton.click();
  await p.locator('.aviso').getByText(/1 marcada como Provis/).waitFor();
  await elegir(false);
  comprobar('al volver a cargar no se marca otra vez', (await p.locator('[data-recorrido="carga-provis"]').count()) === 0 && await boton.isDisabled());
  await p.getByRole('button', { name: 'Cancelar' }).click();
  await p.getByRole('button', { name: /^Deshacer la carga de comisiones-de-elena/ }).first().click();
  const panel = p.getByRole('dialog', { name: 'Deshacer carga' });
  comprobar('al deshacer se quita la marca', /1 venta deja de estar marcada como Provis/.test(await panel.innerText()), await panel.innerText());
});

const nombre = () => flujo('nombre', '/inicio', async (p) => {
  const titulo = p.getByRole('heading', { level: 1 });
  comprobar('sin nombre, el saludo está completo', (await titulo.innerText()) === 'Te damos la bienvenida', await titulo.innerText());
  await p.getByLabel('Nombre para el saludo').fill('Rosa Medina');
  await p.keyboard.press('Enter');
  await p.getByRole('heading', { level: 1, name: 'Te damos la bienvenida, Rosa' }).waitFor();
  comprobar('el nombre queda guardado en Perfil', (await p.evaluate(() => JSON.parse(localStorage.getItem('romaapp:perfil')).nombre)) === 'Rosa Medina');
}, { antes: () => localStorage.setItem('romaapp:perfil', JSON.stringify({ nombre: '', presentacion: false })) });

const bienvenida = () => flujo('bienvenida', '/inicio', async (p) => {
  const intro = p.locator('.intro');
  await p.getByLabel('¿Cómo te llamas?').fill('Rosa Medina');
  await p.keyboard.press('Enter');
  await p.getByRole('heading', { name: 'Mucho gusto, Rosa' }).waitFor();
  await p.getByRole('button', { name: 'Ver la guía de uso' }).click();
  await p.getByRole('heading', { level: 1, name: 'Guía de uso' }).waitFor();
  comprobar('la bienvenida queda como vista', (await p.evaluate(() => localStorage.getItem('romaapp:bienvenida'))) === 'vista');
  // Se vuelve a abrir desde el perfil y se omite con Esc sin perder el nombre escrito.
  await p.locator('.riel__persona-enlace').click();
  await p.getByRole('button', { name: 'Ver la bienvenida' }).click();
  await p.getByLabel('¿Cómo te llamas?').fill('Marta');
  await p.keyboard.press('Escape');
  await intro.waitFor({ state: 'detached' });
  comprobar('al omitir se conserva el nombre escrito', (await p.locator('.riel__persona-texto strong').innerText()) === 'Marta');
}, { antes: () => localStorage.removeItem('romaapp:bienvenida') });

const registrarVendedor = () => flujo('vendedor', '/revisar?obs=VENDEDOR_DESCONOCIDO', async (p) => {
  await p.locator('tbody tr[data-index="0"]').click();
  const url = p.url();
  await p.getByRole('button', { name: 'Registrar vendedor' }).click();
  comprobar('trae el código y el nombre', (await p.getByLabel('Código en SIEERP').inputValue()) === '99' && (await p.getByLabel('Nombre completo').inputValue()) === 'Vendedor No Registrado');
  await p.getByLabel('Nombre completo').fill('Rosa Medina');
  await p.locator('.panel__pie .boton--primario').click();
  await p.waitForURL(url);
  comprobar('vuelve a la venta, ya sin esa observación', !(await p.locator('.inspector').innerText()).includes('Vendedor sin registrar'));
  await deshacer(p);
  await p.locator('.panel').waitFor();
  comprobar('deshacer devuelve el formulario', (await p.getByLabel('Nombre completo').inputValue()) === 'Rosa Medina');
});

const montos = () => flujo('montos', '/vendedores?vista=montos', async (p) => {
  const celda = (f, c) => p.locator(`[data-celda="${f}-${c}"]`);
  const total = (f) => p.locator('.tabla--montos tbody tr').nth(f).locator('td').last().innerText();
  const pegar = (texto) => p.evaluate((t) => {
    const datos = new DataTransfer();
    datos.setData('text/plain', t);
    document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: datos, bubbles: true, cancelable: true }));
  }, texto);
  await celda(0, 0).waitFor();
  const codigos = (await p.locator('.tabla--montos tbody .nota').allInnerTexts()).filter((t) => t.startsWith('Código')).map((t) => t.replace('Código ', ''));
  const antes = await total(0);
  await celda(0, 4).fill('55,50');
  await celda(0, 4).press('Enter');
  comprobar('Enter baja a la siguiente fila', await celda(1, 4).evaluate((e) => e === document.activeElement));
  comprobar('el total cambia en la misma fila', (await total(0)) !== antes, antes);
  await deshacer(p);
  await p.waitForFunction(([v]) => document.querySelector('.tabla--montos tbody tr td:last-child').innerText === v, [antes]);
  await celda(0, 0).fill('999999999');
  await celda(1, 0).focus();
  comprobar('una cuota que se contradice no se guarda', (await p.locator('#montos-errores').innerText()).includes('sin guardar'));
  await celda(0, 1).fill('9999999999');
  await celda(1, 0).focus();
  comprobar('las dos cuotas se guardan juntas', !(await p.locator('#montos-errores').count()));
  await celda(2, 4).focus();
  await pegar(`${codigos[1]}\t-61,00\n${codigos[0].replace(/^0/, '')}\t-62,00\n98\t-63,00`);
  comprobar('pega según el código', (await celda(0, 4).inputValue()) === '62' && (await celda(1, 4).inputValue()) === '61', `${await celda(0, 4).inputValue()} ${await celda(1, 4).inputValue()}`);
  comprobar('dice qué código no se pegó', (await p.locator('.error').allInnerTexts()).some((t) => t.includes('98')));
});

const descuentos = () => flujo('descuentos', '/vendedores/02?editar=descuentos', async (p) => {
  await p.getByLabel('Descuento por celular', { exact: true }).fill('77');
  await p.getByRole('button', { name: 'Guardar cambios' }).click();
  await p.locator('.panel').waitFor({ state: 'detached' });
  await deshacer(p);
  await p.locator('.panel').waitFor();
  comprobar('deshacer devuelve los descuentos escritos', (await p.getByLabel('Descuento por celular', { exact: true }).inputValue()).startsWith('77'));
});

const continuidad = () => flujo('continuidad', '/vendedores/02?vista=lineas&estado=por-revisar', async (p) => {
  const abierta = () => new URL(p.url()).searchParams.get('linea');
  const productos = () => p.locator('tbody .celda-producto').allInnerTexts();
  await p.getByRole('button', { name: 'Precio de venta' }).click();
  const orden = await productos();
  await p.locator('tbody tr[data-index="0"]').click();
  await p.getByRole('button', { name: 'Venta siguiente' }).click();
  await p.locator('.inspector__navegacion', { hasText: 'Venta 2 de' }).waitFor();
  comprobar('«siguiente» es la fila de abajo, también con otro orden', (await p.locator('.inspector .compra__producto--actual strong').innerText()) === orden[1], `${orden.slice(0, 2).join(', ')}; abrió ${await p.locator('.inspector .compra__producto--actual strong').innerText()}`);
  const antes = abierta();
  await p.getByRole('button', { name: 'Marcar como revisada' }).click();
  await p.waitForFunction((v) => new URL(window.location.href).searchParams.get('linea') !== v, antes);
  comprobar('al resolver una venta del vendedor se abre la siguiente', Boolean(abierta()));
  await p.goBack();
  await p.locator('.inspector').waitFor({ state: 'detached' });
  comprobar('«Atrás» cierra el detalle y conserva el filtro', !abierta() && p.url().includes('estado=por-revisar'), p.url());
  await p.locator('tbody tr[data-index="0"]').click();
  await p.getByRole('button', { name: 'Cerrar detalle' }).click();
  await p.locator('.inspector').waitFor({ state: 'detached' });
  comprobar('cerrar el detalle no cambia de pantalla', p.url().includes('/vendedores/02') && p.url().includes('estado=por-revisar'), p.url());
});

const cuota = () => flujo('cuota', '/vendedores/14?editar=cuota', async (p) => {
  const total = async () => (await p.locator('.panel .efecto__fila').nth(1).locator('strong').innerText());
  const antes = await total();
  await p.getByText('Conceder nivel 2').click();
  // El total se calcula un instante después que el nivel.
  await p.locator('.panel .efecto__fila').nth(1).locator('.efecto__antes').waitFor();
  const despues = await total();
  comprobar('conceder un nivel muestra el total que resulta', despues !== antes, `${antes} ${despues}`);
  await p.getByLabel('Motivo').fill('Muy cerca de la cuota');
  await p.getByLabel('Confirmado por').fill('Gerencia');
  await p.locator('.panel__pie .boton--primario').click();
  await p.locator('.aviso').waitFor();
  await p.waitForTimeout(200);
  comprobar('el total guardado es el que se mostró', (await p.locator('.liq__fila--total .liq__monto').innerText()) === despues && (await p.locator('.aviso').innerText()).includes(despues), despues);
  await deshacer(p);
  await p.locator('.panel').waitFor();
  comprobar('deshacer devuelve la cuota escrita', (await p.getByLabel('Confirmado por').inputValue()) === 'Gerencia');
});

const teclado = () => flujo('gráficos con teclado', '/resumen', async (p) => {
  await p.locator('.barras__fila--accion').first().focus();
  await p.keyboard.press('Enter');
  await p.waitForURL(/\/revisar\?.*obs=/);
  await p.goBack();
  await p.locator('.cuota-fila').first().focus();
  await p.keyboard.press('Enter');
  comprobar('un vendedor del gráfico se abre con Enter', await p.waitForURL(/\/vendedores\/\d+/).then(() => true, () => false));
});

const inicio = () => flujo('inicio', '/inicio', async (p) => {
  await p.locator('.tarea__boton').first().waitFor();
  const tareas = await p.locator('.tarea__texto strong').allInnerTexts();
  comprobar('primero las ventas que faltan y el dato que afecta a más ventas', /^Cargar las ventas que faltan/.test(tareas[0]) && /comisión/.test(tareas[1]) && /^Revisar/.test(tareas.at(-2)), tareas.join(' | '));
  await p.locator('.tarea__boton').nth(1).click();
  await p.locator('tbody tr').first().click();
  await p.getByRole('button', { name: 'Completar producto' }).click();
  await p.locator('.panel').waitFor();
  comprobar('el foco va a la comisión que falta', await p.getByLabel(/^Comisión 1/).evaluate((e) => e === document.activeElement));
});

const borradores = () => flujo('borradores', '/revisar', async (p) => {
  const dialogos = [];
  p.on('dialog', (d) => { dialogos.push(d.message()); d.accept(); });
  const pregunta = p.getByLabel('Pregunta', { exact: true });
  const bloque = p.locator('.inspector .borrador');
  const abrir = async (i) => {
    await p.locator(`tbody tr[data-index="${i}"]`).click();
    await p.waitForFunction((n) => document.querySelector('.inspector__navegacion strong')?.textContent === n, String(i + 1));
  };
  await abrir(0);
  await p.getByRole('button', { name: 'Dejar en consulta' }).click();
  await pregunta.fill('¿Quién aprobó');
  await p.getByRole('button', { name: 'Cerrar detalle' }).click();
  await p.locator('.inspector').waitFor({ state: 'detached' });
  comprobar('la lista marca la venta con borrador', /Con borrador/.test(await p.locator('tbody tr[data-index="0"]').innerText()));
  await abrir(0);
  comprobar('cerrar el detalle conserva la pregunta', /¿Quién aprobó/.test(await bloque.innerText()));
  await bloque.getByRole('button', { name: 'Continuar' }).click();
  comprobar('continuar devuelve lo escrito', (await pregunta.inputValue()) === '¿Quién aprobó');
  await pregunta.fill('¿Quién aprobó este precio?');
  await p.goBack();
  await p.locator('.inspector').waitFor({ state: 'detached' });
  await p.reload();
  await abrir(0);
  comprobar('retroceder y volver a abrir la app conservan la pregunta', /¿Quién aprobó este precio\?/.test(await bloque.innerText()));

  await abrir(1);
  await p.getByRole('button', { name: 'Corregir montos' }).click();
  await p.getByLabel('Precio real', { exact: true }).fill('12,50');
  await p.getByRole('radio', { name: 'Solo en esta venta' }).check();
  await p.getByLabel('Motivo (opcional)').fill('Lo confirmó el vendedor');
  await p.reload();
  comprobar('una corrección a medias sobrevive al cierre', /12,50[\s\S]*Lo confirmó el vendedor/.test(await bloque.innerText()));
  const total = Number(await p.locator('.riel__contador').innerText());
  await p.locator('.filtro-lista__boton').first().click();
  await p.getByRole('option', { name: /Con borrador/ }).click();
  await p.waitForFunction(() => document.querySelectorAll('tbody tr[data-index]').length === 2);
  comprobar('un borrador no cambia los datos', Number(await p.locator('.riel__contador').innerText()) === total);
  await bloque.getByRole('button', { name: 'Continuar' }).click();
  await p.getByRole('button', { name: 'Guardar corrección' }).click();
  await p.locator('.aviso').waitFor();
  await p.waitForFunction(() => document.querySelectorAll('tbody tr[data-index]').length === 1);
  comprobar('guardar quita el borrador', (await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('romaapp:borradores'))).length)) === 1);
  await deshacer(p);
  await p.locator('.inspector form').waitFor();
  comprobar('deshacer devuelve lo escrito y su borrador', (await p.getByLabel('Motivo (opcional)').inputValue()) === 'Lo confirmó el vendedor' && (await p.getByText('Borrador a salvo').isVisible()));
  await p.getByRole('button', { name: 'Descartar borrador' }).click();
  await p.locator('.inspector form').waitFor({ state: 'detached' });
  comprobar('solo descartar pide confirmación', dialogos.length === 1 && (await bloque.count()) === 0, dialogos.join(' | '));

  // La respuesta de una consulta, sin salir del campo.
  await abrir(0);
  const venta = new URL(p.url()).searchParams.get('linea');
  await bloque.getByRole('button', { name: 'Continuar' }).click();
  await p.getByRole('button', { name: 'Guardar consulta' }).click();
  await p.locator('.aviso').waitFor();
  await p.goto(`${new URL(p.url()).origin}/revisar?linea=${encodeURIComponent(venta)}`);
  await p.getByLabel('Respuesta').fill('Gerencia, por correo');
  await p.reload();
  comprobar('una respuesta a medias vuelve a su campo', (await p.getByLabel('Respuesta').inputValue()) === 'Gerencia, por correo');
  await p.getByRole('button', { name: 'Marcar como revisada' }).click();
  await p.waitForFunction((v) => new URL(window.location.href).searchParams.get('linea') !== v, venta);
  await p.goto(`${new URL(p.url()).origin}/revisar?linea=${encodeURIComponent(venta)}`);
  await p.locator('.consulta').waitFor();
  comprobar('decidir guarda la respuesta escrita', /Gerencia, por correo/.test(await p.locator('.consulta').innerText()) && (await bloque.count()) === 0);

  // Los paneles de edición siguen la misma regla.
  await p.goto(`${new URL(p.url()).origin}/vendedores/02?editar=descuentos`);
  const monto = p.locator('.panel input').first();
  const vigente = await monto.inputValue();
  await monto.fill('42,00');
  await p.keyboard.press('Escape');
  await p.locator('.panel').waitFor({ state: 'detached' });
  await p.goto(`${new URL(p.url()).origin}/vendedores/02?editar=descuentos`);
  comprobar('un panel cerrado conserva lo escrito', (await monto.inputValue()) === '42,00' && await p.locator('.borrador-aviso').isVisible());
  await p.getByRole('button', { name: 'Descartar borrador' }).click();
  await p.locator('.panel').waitFor({ state: 'detached' });
  await p.goto(`${new URL(p.url()).origin}/vendedores/02?editar=descuentos`);
  comprobar('descartar vuelve al monto vigente', (await monto.inputValue()) === vigente);
});

const pantallaCompleta = () => flujo('pantalla completa', '/revisar', async (p) => {
  const caso = () => new URL(p.url()).searchParams.get('linea');
  const lugar = () => p.locator('.caso-navegacion__lugar').innerText();
  const cambia = (antes) => p.waitForFunction((v) => new URL(window.location.href).searchParams.get('linea') !== v, antes).then(() => p.waitForTimeout(500));
  // El lugar cambia cuando termina la entrada de la compra, y en un equipo ocupado tarda más que la dirección.
  const llega = (n) => p.waitForFunction((v) => document.querySelector('.caso-navegacion__lugar')?.textContent.startsWith(`Compra ${v} de`), n).catch(() => {});
  const pendientes = async () => Number(await p.locator('.caso-vendedores__avance strong').innerText());
  await p.getByRole('button', { name: 'Revisar en pantalla completa' }).click();
  await p.locator('.caso').waitFor();
  comprobar('ocupa toda la ventana', !(await p.locator('.riel').isVisible()));
  const [total, primero] = [await pendientes(), await p.locator('.caso__cabecera').innerText()];

  await p.keyboard.press('ArrowRight');
  await cambia(null);
  await llega(2);
  comprobar('la flecha del teclado pasa al siguiente', /^Compra 2 de/.test(await lugar()), await lugar());
  let antes = caso();
  const resueltos = await p.locator('.caso-pieza--listo').count();
  const cabecera = await p.locator('.caso__cabecera').boundingBox();
  await p.mouse.move(cabecera.x + 400, cabecera.y + 8);
  await p.mouse.down();
  await p.mouse.move(cabecera.x + 150, cabecera.y + 8, { steps: 8 });
  await p.mouse.up();
  await llega(3);
  comprobar('deslizar pasa al siguiente', /^Compra 3 de/.test(await lugar()), await lugar());
  antes = caso();
  await p.mouse.wheel(-200, 0);
  await llega(2);
  comprobar('el panel táctil vuelve al anterior', /^Compra 2 de/.test(await lugar()), await lugar());

  antes = caso();
  await p.getByRole('button', { name: /arcar como revisada/ }).first().click();
  await cambia(antes);
  comprobar('resolver abre la venta siguiente, primero la de la misma compra', /^Compra 2 de/.test(await lugar()) && (await pendientes()) === total - 1 && (await p.locator('.caso-pieza--listo').count()) === resueltos, await lugar());
  const siguiente = caso();
  await deshacer(p);
  await cambia(siguiente);
  comprobar('deshacer vuelve al mismo caso', caso() === antes && (await pendientes()) === total);

  await p.getByRole('button', { name: 'Corregir montos' }).click();
  await p.getByLabel('Precio real', { exact: true }).fill('12,50');
  await p.getByRole('button', { name: 'Compra siguiente' }).click();
  await cambia(antes);
  const otro = caso();
  await p.getByRole('button', { name: 'Compra anterior' }).click();
  await cambia(otro);
  comprobar('lo escrito queda como borrador al pasar de caso', /12,50/.test(await p.locator('.caso .borrador').innerText()) && (await p.locator('.caso-pieza--borrador').count()) === 1);
  await p.getByRole('button', { name: 'Compra siguiente' }).click();
  await cambia(antes);

  await p.locator('.caso-vendedor').nth(1).click();
  await p.waitForTimeout(500);
  comprobar('elegir un vendedor abre su primer caso', /^Compra 1 de/.test(await lugar()) && (await p.locator('.caso__cabecera').innerText()) !== primero);
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(500);
  comprobar('antes del primer caso está el último del vendedor anterior', (await p.locator('.caso-vendedor').first().getAttribute('aria-current')) === 'true');
  await p.keyboard.press('ArrowRight');
  await p.locator('.caso-cierre').waitFor();
  await p.getByRole('button', { name: /^Continuar con/ }).click();
  await p.locator('.caso').waitFor();
  comprobar('del fin de un vendedor se continúa con otro', (await p.locator('.caso-vendedor').nth(1).getAttribute('aria-current')) === 'true');

  // Las de "Datos para comparar" se abren aquí. Las de decisiones anteriores llevan a Vendedores.
  const comparar = p.locator('.comparaciones .comparar a');
  await p.getByRole('button', { name: 'Ver todo el detalle' }).click();
  await p.locator('.hoja__detalle').waitFor();
  comprobar('el detalle se abre con un botón, sin desplegables', (await p.locator('.caso details').count()) === 0 && await p.locator('.panel .hoja__detalle').isVisible());
  const temas = await p.locator('.hoja__detalle .segmentado label').count();
  for (let i = temas - 1; i >= 0; i--) {
    await p.locator('.hoja__detalle .segmentado label').nth(i).click();
    comprobar(`el tema ${i + 1} del detalle tiene contenido`, (await p.locator('.hoja__tema').innerText()).length > 40);
  }
  if (await comparar.first().isVisible()) {
    const de = caso();
    await comparar.first().click();
    // En un equipo lento la otra venta tarda más de medio segundo en abrirse.
    await p.waitForFunction((antes) => { const v = document.querySelector('.hoja__fila--actual')?.dataset.venta; return v && v !== antes; }, de);
  }
  const abierta = caso();
  await p.keyboard.press('Escape');
  await p.locator('.riel').waitFor();
  comprobar('Esc vuelve a la lista con la misma venta abierta', caso() === abierta && await p.locator('.inspector').isVisible(), p.url());
});

const ajusteConMotivo = () => flujo('ajuste con motivo', `/revisar?vista=completa&linea=${encodeURIComponent('010|BV|B001|0001019|9100002|1')}`, async (p) => {
  const panel = p.locator('.panel');
  // Ajuste del descuento: pide el motivo, mueve el pago, queda en los cambios de la compra y se puede quitar.
  await p.getByRole('button', { name: 'Ajustar el descuento' }).click();
  await panel.getByLabel('No descontar').check();
  await panel.getByRole('button', { name: 'Guardar ajuste' }).click();
  comprobar('sin motivo no se ajusta el descuento', await panel.getByText('Escribe por qué').isVisible());
  await panel.getByLabel('Motivo', { exact: true }).fill('Autorizado por gerencia');
  await panel.getByRole('button', { name: 'Guardar ajuste' }).click();
  await panel.waitFor({ state: 'detached' });
  comprobar('el ajuste se ve en la suma', /no se descuenta nada/i.test(await p.locator('.hoja__suma').innerText()));
  await p.getByRole('button', { name: /^\d+ cambios?$/ }).click();
  comprobar('los cambios de la compra dicen el motivo', await panel.locator('.cambios').getByText('Motivo: Autorizado por gerencia').isVisible());
  await panel.getByRole('button', { name: 'Cerrar', exact: true }).last().click();
  await panel.waitFor({ state: 'detached' });
  await p.getByRole('button', { name: 'Cambiar el ajuste' }).click();
  await panel.getByLabel(/^Descontar todo/).check();
  await panel.getByRole('button', { name: 'Guardar ajuste' }).click();
  await panel.waitFor({ state: 'detached' });
  comprobar('el ajuste se puede quitar', await p.getByRole('button', { name: 'Ajustar el descuento' }).isVisible());
  // Separar no pide motivo: se puede anotar después.
  await p.getByRole('button', { name: /^Separar/ }).last().click();
  await p.getByRole('button', { name: /^\d+ cambios$/ }).click();
  await panel.locator('li', { hasText: 'Documento separado' }).getByRole('button', { name: /^Anotar motivo/ }).click();
  await panel.getByLabel('Motivo', { exact: true }).fill('Era de otra entrega');
  await panel.getByRole('button', { name: 'Guardar motivo' }).click();
  comprobar('un cambio admite el motivo después', await panel.getByText('Motivo: Era de otra entrega').isVisible());
});

const compraCompleta = () => flujo('compra completa', '/revisar?vista=completa&obs=SOBREPRECIO_NEGATIVO', async (p) => {
  const caso = () => new URL(p.url()).searchParams.get('linea');
  const documentos = p.locator('.hoja tbody');
  const panel = p.locator('.panel');
  const titulo = () => p.locator('.compra__resultado h3').first().innerText();
  const antes = { titulo: await titulo(), documentos: await documentos.count() };
  comprobar('dice el resultado de la compra', /compensa|compensar/.test(antes.titulo), antes.titulo);
  comprobar('la suma está al pie, con lo que recibe el vendedor', /Suma del sobreprecio[\s\S]*El vendedor recibe/.test(await p.locator('.hoja__suma').innerText()));
  comprobar('la ficha dice de dónde sale el sobreprecio', /× S\/\s[\d\s,]+ (menos|más) = |al precio real/.test(await p.locator('.hoja__tarjeta--precio .hoja__resultado').innerText()));
  const enCentimos = (t) => Math.round(Number(t.replace('−', '-').replace(/[^\d,-]/g, '').replace(',', '.')) * 100);
  const deLasFilas = (await p.locator('.hoja__fila .hoja__sobreprecio').allInnerTexts()).map(enCentimos).reduce((a, b) => a + b, 0);
  comprobar('la suma es la de su columna', deLasFilas === enCentimos(await p.locator('.hoja__montos dd').first().innerText()), String(deLasFilas));
  // Orden de la hoja: cada monto bajo su encabezado, la suma bajo su columna y tres tarjetas iguales con los botones a la misma altura.
  const orden = await p.locator('.hoja').evaluate((h) => {
    const x = (sel, lado) => [...h.querySelectorAll(sel)].map((e) => { const c = getComputedStyle(e); const b = e.getBoundingClientRect(); return Math.round(lado === 'fin' ? b.right - parseFloat(c.paddingRight) : b[lado]); });
    const iguales = (xs) => xs.length > 0 && Math.max(...xs) - Math.min(...xs) <= 1;
    const columna = (n) => x(`.hoja__tabla :is(thead, .hoja__fila) > :nth-child(${n}), .hoja__tabla thead th:nth-child(${n})`, 'fin');
    return {
      columnas: [2, 3, 4, 5, 6].every((n) => iguales(columna(n))),
      suma: [[1, 5], [2, 6]].every(([m, n]) => iguales([...x(`.hoja__montos > :nth-child(${m})`, 'fin'), x(`.hoja__tabla thead th:nth-child(${n})`, 'fin')[0]])),
      tarjetas: h.querySelectorAll('.hoja__tarjeta').length === 3 && iguales(x('.hoja__tarjeta', 'width')) && iguales(x('.hoja__tarjeta', 'top')) && iguales(x('.hoja__resultado', 'top')) && iguales(x('.hoja__tarjeta .boton', 'bottom')),
      bordes: iguales([x('.hoja__tabla', 'left')[0], x('.hoja__tarjeta', 'left')[0]]) && iguales([x('.hoja__tabla', 'right')[0], x('.hoja__tarjeta', 'right')[2]]),
    };
  });
  comprobar('la hoja sigue una sola cuadrícula', Object.values(orden).every(Boolean), JSON.stringify(orden));
  comprobar('el producto muestra su regla y qué cubre la diferencia', await p.locator('.hoja__tarjeta .regla').isVisible() && await p.locator('.hoja__tarjeta .cobertura').isVisible());
  comprobar('cada tarjeta tiene su título', (await p.locator('.hoja__tarjeta > h3').allInnerTexts()).join() === 'Precio,Compensación,Qué revisar');
  const filas = await p.locator('.hoja__fila').count();
  comprobar('cada producto tiene su fila y su botón', filas > 1 && (await p.locator('.hoja__fila .hoja__estado button').count()) === filas, String(filas));
  await p.getByRole('button', { name: 'Unir con otra compra' }).click();
  await panel.waitFor();
  await panel.locator('.unir-compra__opcion').last().click();
  await panel.getByRole('button', { name: 'Unir compras' }).click();
  comprobar('otro cliente pide el motivo', await panel.getByText('Escribe el motivo').isVisible());
  const lugar = p.url();
  await panel.hover();
  await p.mouse.wheel(300, 0);
  await p.waitForTimeout(300);
  comprobar('deslizar en el panel no cambia de compra', p.url() === lugar && await panel.isVisible());
  await panel.locator('textarea').fill('Movilidad de una entrega');
  await panel.getByRole('button', { name: 'Unir compras' }).click();
  await panel.waitFor({ state: 'detached' });
  await p.locator('.hoja__documento', { hasText: 'Movilidad de una entrega' }).first().waitFor();
  comprobar('la compra unida sigue a la vista', (await documentos.count()) > antes.documentos);
  await p.waitForTimeout(600);
  comprobar('al unir, el resultado vuelve a la vista', await p.locator('.compra__resultado').evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  await p.locator('.hoja__documento', { hasText: 'Movilidad de una entrega' }).first().getByRole('button', { name: /^Separar/ }).click();
  await p.waitForFunction((n) => document.querySelectorAll('.hoja tbody').length === n, antes.documentos);
  comprobar('separarla devuelve el resultado anterior', (await titulo()) === antes.titulo);

  const venta = caso();
  await p.locator('.hoja__fila:not(.hoja__fila--actual) a').first().click();
  await p.waitForTimeout(500);
  comprobar('pasar a otro producto no desplaza la pantalla', await p.locator('.revision-completa').evaluate((e) => {
    for (let n = e; n; n = n.parentElement) if (n.scrollTop) return false;
    return e.getBoundingClientRect().bottom > innerHeight - 40;
  }));
  comprobar('otro producto se abre en la misma compra', caso() !== venta && (await documentos.count()) === antes.documentos, p.url());
  await p.keyboard.press('Escape');
  await p.locator('.inspector .compra').waitFor();
  comprobar('la lista abre la misma compra en el panel', (await p.locator('.inspector .compra__producto').count()) > 1);
});

// La lista es por compra: se resuelve todo lo de una antes de pasar a la siguiente.
const listaDeCompras = () => flujo('lista de compras', '/revisar', async (p) => {
  const actual = () => new URL(p.url()).searchParams.get('linea');
  const lugar = () => p.locator('.inspector__navegacion strong').innerText();
  await p.locator('tbody tr[data-index="0"]').click();
  const cliente = await p.locator('.inspector').innerText();
  comprobar('el panel dice el resultado de la compra', /precio real|compensa/i.test(cliente), cliente.slice(0, 200));
  const primera = actual();
  await p.locator('.inspector .accion-recomendada button').click();
  await p.waitForFunction((v) => new URL(location.href).searchParams.get('linea') !== v, primera);
  comprobar('al resolver una venta se sigue en la misma compra', (await lugar()) === '1' && (await p.locator('.inspector .compra__producto').count()) > 1, await lugar());
});

// Precio, comisión y datos de un producto se cambian encima de la revisión, sin perder el lugar ni lo escrito.
const productoEnRevision = (nombre, url, abrir) => () => flujo(`producto en ${nombre}`, url, async (p) => {
  const actual = () => new URL(p.url()).searchParams.get('linea');
  const panel = p.locator('.panel');
  const editar = p.getByRole('button', { name: 'Editar producto' });
  await abrir(p);
  await editar.click();
  await panel.waitFor();
  const venta = actual();
  await panel.getByLabel(/^Comisión 1/).fill('7,50');
  await p.waitForTimeout(700);
  await panel.getByRole('button', { name: 'Cerrar', exact: true }).last().click();
  await panel.waitFor({ state: 'detached' });
  comprobar('cerrar vuelve a la misma venta', actual() === venta, p.url());
  await editar.click();
  comprobar('lo escrito quedó como borrador', (await panel.getByLabel(/^Comisión 1/).inputValue()) === '7,50');
  await panel.getByLabel('Precio público (P3)').fill('480');
  await panel.getByRole('button', { name: 'Guardar cambios' }).click();
  await panel.waitFor({ state: 'detached' });
  comprobar('guardar sigue en la misma venta', actual() === venta, p.url());
  comprobar('la compra usa el precio nuevo', /480,00|504,00/.test(await p.locator('.compra__producto--actual, .hoja__fila--actual').innerText()), await p.locator('.compra__producto--actual, .hoja__fila--actual').innerText());
  await deshacer(p);
  await panel.waitFor();
  comprobar('deshacer devuelve el formulario', (await panel.getByLabel('Precio público (P3)').inputValue()).startsWith('480'));
});
const productoEnLista = productoEnRevision('la lista', '/revisar?obs=SIN_COMISION_CONFIGURADA', (p) => p.locator('tbody tr[data-index="0"]').click());
const productoEnCompleta = productoEnRevision('pantalla completa', '/revisar?vista=completa&obs=SIN_COMISION_CONFIGURADA', (p) => p.locator('.hoja').waitFor());

const obsequio = () => flujo('obsequio', '/revisar?vista=completa&obs=PRECIO_CERO', async (p) => {
  await p.getByRole('button', { name: 'Registrar como obsequio' }).click();
  await p.getByText(/^Registraste .* como obsequio/).waitFor();
  await deshacer(p);
  await p.getByRole('button', { name: 'Registrar como obsequio' }).waitFor();
  comprobar('un obsequio se registra y se deshace', true);
});

// La hoja en la laptop de la encargada, las preguntas sobre la compra y la búsqueda en el periodo.
const hojaYPreguntas = () => flujo('hoja y preguntas', '/revisar?vista=completa', async (p) => {
  await p.setViewportSize({ width: 1280, height: 560 });
  await p.locator('.hoja').waitFor();
  await p.waitForTimeout(600);
  const vistas = await p.locator('.hoja__cuerpo').evaluate((e) => { const c = e.getBoundingClientRect(); return [...e.querySelectorAll('.hoja__fila')].filter((f) => { const b = f.getBoundingClientRect(); return b.top >= c.top && b.bottom <= c.bottom + 1; }).length; });
  comprobar('en una laptop se ven tres productos y la ficha completa', vistas >= 3 && await p.locator('.hoja__ficha').evaluate((e) => e.scrollHeight <= e.clientHeight + 1), String(vistas));
  const actual = () => p.locator('.hoja__fila--actual').getAttribute('data-venta');
  const primera = await actual();
  await p.locator('.hoja__fila--actual').getByRole('button').focus();
  await p.keyboard.press('Enter');
  await p.waitForFunction((v) => document.querySelector('.hoja__fila--actual')?.dataset.venta !== v, primera);
  await p.waitForTimeout(200);
  comprobar('Enter acepta y deja listo el botón del siguiente', await p.evaluate(() => document.activeElement?.closest('.hoja__fila--actual') !== null && document.activeElement?.tagName === 'BUTTON'));
  const segunda = await actual();
  await p.locator('.hoja__fila:not(.hoja__fila--actual)').getByRole('button').last().click();
  await p.waitForTimeout(300);
  comprobar('aceptar otra fila no cambia la elegida', (await actual()) === segunda && (await p.locator('.hoja__fila .chip', { hasText: 'Revisado' }).count()) === 2);

  const panel = p.locator('.panel');
  const preguntar = async (texto) => { await panel.locator('input[type=search]').fill(texto); await p.waitForTimeout(500); return panel.locator('.respuestas').innerText(); };
  // Las preguntas son de la compra abierta.
  await p.keyboard.press('Control+k');
  await panel.waitFor();
  comprobar('propone preguntas de la compra', (await panel.locator('.respuesta__opciones button').count()) > 5 && /Boleta B001-0001034/.test(await panel.innerText()));
  comprobar('explica por qué queda así', /La compra se compensa[\s\S]*INODORO[\s\S]*Pago por la compra/.test(await preguntar('por qué queda así')));
  comprobar('la respuesta compara la compra y lleva una regla por producto', (await panel.locator('.comparacion').count()) === 1 && (await panel.locator('.regla').count()) > 1);
  await preguntar('qué cubre la diferencia');
  comprobar('dibuja qué cubre la diferencia', await panel.locator('.cobertura').first().isVisible());
  const griferia = await preguntar('de dónde sale el precio real de la griferia');
  comprobar('responde solo por el producto nombrado', /GRIFERIA[\s\S]*precio público/.test(griferia) && !/INODORO/.test(griferia), griferia);
  comprobar('avisa si el producto no está en la compra', /no está en esta compra/.test(await preguntar('comisión del tanque de agua')));
  comprobar('lleva a la guía si se pregunta cómo', /guía de uso/.test(await preguntar('cómo corrijo un precio')));
  const supuesto = await preguntar('qué pasa si llega a la cuota');
  comprobar('calcula el efecto de un cambio sin guardarlo', /Con el cambio[\s\S]*Pago de[\s\S]*No se guarda/.test(supuesto), supuesto);
  comprobar('no repite la pregunta respondida y ofrece las demás', !(await panel.getByRole('button', { name: '¿Qué pasa si llega a la cuota?' }).count()) && await panel.getByRole('button', { name: 'Ver todas las preguntas' }).isVisible());
  await panel.getByRole('button', { name: 'Ver todas las preguntas' }).click();
  comprobar('muestra las preguntas por grupo', (await panel.locator('.respuesta__grupos h4').count()) > 4);
  comprobar('dice qué dato no tiene', /no trae la hora/.test(await preguntar('a qué hora fue')));
  await preguntar('xilofono');
  await panel.getByRole('button', { name: 'Buscar en todo el periodo' }).click();
  await p.waitForTimeout(400);
  comprobar('sin respuesta, busca lo mismo en el periodo', /Sin resultados para "xilofono"/.test(await panel.locator('.respuestas').innerText()));
  comprobar('responde quién, por vendedor', /Bajo el precio real[\s\S]*Sin compensar/.test(await preguntar('¿quién vendió por debajo del precio real?')));
  await preguntar('luis bajo el precio real');
  await panel.getByRole('button', { name: /^Abrir la compra/ }).first().click();
  await panel.waitFor({ state: 'detached' });
  comprobar('abre la compra elegida', /Luis/.test(await p.locator('.caso-vendedor[aria-current]').innerText()));
  await p.getByRole('button', { name: 'Preguntar sobre esta compra' }).click();
  comprobar('lo preguntado de una compra no pasa a la siguiente', (await panel.locator('input[type=search]').inputValue()) === '');

  // Los enlaces de una respuesta siguen en el periodo que se revisa, aunque no sea el más reciente.
  await p.goto(`${new URL(p.url()).origin}/revisar?vista=completa&periodo=2026-08`);
  await p.getByRole('button', { name: 'Buscar en el periodo' }).click();
  await preguntar('cómo corrijo un precio');
  const guia = await panel.getByRole('link', { name: /^Ver los pasos/ }).first().getAttribute('href');
  await preguntar('cuánto gana rosa');
  await panel.getByRole('link', { name: 'Ver liquidación' }).click();
  await p.waitForURL(/\/vendedores\//);
  comprobar('las respuestas conservan el periodo', /periodo=2026-08/.test(guia) && /periodo=2026-08/.test(p.url()), `${guia} ${p.url()}`);
});

// En una laptop con la pantalla ampliada, el detalle conserva un alto legible y se llega al final con la rueda.
const ventanaBaja = () => flujo('ventana baja', '/productos?producto=9100018', async (p) => {
  await p.setViewportSize({ width: 1280, height: 480 });
  const cuerpo = p.locator('.inspector__cuerpo');
  await cuerpo.waitFor();
  const alto = (await cuerpo.boundingBox()).height;
  comprobar('el detalle conserva su alto', alto > 180, `${Math.round(alto)} px`);
  await p.locator('.encabezado').hover();
  await p.mouse.wheel(0, 2000);
  await p.waitForTimeout(300);
  const final = await p.locator('.inspector').boundingBox();
  comprobar('la pantalla baja hasta el final del detalle', final.y + final.height <= 480 && await p.evaluate(() => { const e = document.querySelector('.pagina'); return e.scrollTop > 0 && e.scrollHeight - e.scrollTop - e.clientHeight < 2; }), JSON.stringify(final));
});

const catalogo = () => flujo('catálogo', '/productos', async (p) => {
  const ficha = p.locator('.ficha-producto');
  const dato = (clave) => new URL(p.url()).searchParams.get(clave);
  await p.getByLabel('Buscar producto').fill('gris 60x120');
  await p.getByText('1 de 18 productos').waitFor();
  await p.locator('tbody tr[data-index="0"]').click();
  comprobar('la búsqueda acepta palabras en otro orden', dato('producto') === '9100001', p.url());
  await p.goBack();
  comprobar('Atrás cierra la ficha y conserva la búsqueda', !(await ficha.count()) && dato('q') === 'gris 60x120', p.url());
  await p.getByRole('button', { name: 'Quitar filtros' }).click();
  await p.getByText('18 productos', { exact: true }).waitFor();
  await p.locator('tbody tr[data-index="0"]').click();
  await ficha.getByText('Producto 1 de 18').waitFor();
  const primero = dato('producto');
  await p.getByRole('button', { name: 'Producto siguiente' }).click();
  await ficha.getByText('Producto 2 de 18').waitFor();
  comprobar('pasa al producto siguiente', dato('producto') !== primero);
  await ficha.getByRole('button', { name: 'Editar producto' }).click();
  await p.locator('.panel').getByLabel('Marca').fill('OTRA MARCA');
  await p.locator('.panel__pie .boton--primario').click();
  await p.locator('.panel').waitFor({ state: 'detached' });
  comprobar('al guardar se vuelve a la ficha', (await ficha.innerText()).includes('OTRA MARCA'));
  await deshacer(p);
  await p.locator('.panel').waitFor();
  comprobar('deshacer devuelve lo escrito en el producto', (await p.locator('.panel').getByLabel('Marca').inputValue()) === 'OTRA MARCA');
  await p.goto(`${new URL(p.url()).origin}/productos?periodo=2026-09&producto=9100001`);
  await ficha.locator('.ventas-producto a').first().click();
  await p.locator('.inspector[aria-label="Detalle de la compra"]').waitFor();
  comprobar('la ficha abre una de sus ventas', (await p.locator('.inspector').innerText()).includes('9100001'));
});

const vendedorPorVendedor = () => flujo('vendedor por vendedor', '/carga?periodo=2026-09', async (p) => {
  const elegir = (x) => p.setInputFiles('.zona-archivo input', x);
  const boton = p.locator('.carga__acciones .boton--primario');
  const texto = () => p.locator('[data-recorrido="carga-comparacion"]').innerText();
  await elegir(await porHoja());
  await boton.waitFor();
  comprobar('un libro con una hoja por vendedor se lee entero', (await boton.innerText()) === 'Cargar 3 ventas', await boton.innerText());
  comprobar('dice qué hojas leyó y qué columnas no usa', /hoja Ana \(2\), hoja Elena \(1\)/.test(await texto()) && /no se usan: Mi comisión, Pagado/.test(await texto()), await texto());
  comprobar('avisa de la fila oculta', /1 venta está en una fila u hoja oculta/.test(await texto()));
  await p.getByRole('switch', { name: 'Contar las ventas ocultas' }).click();
  comprobar('una fila oculta se puede dejar fuera', (await boton.innerText()) === 'Cargar 2 ventas', await boton.innerText());
  await p.getByRole('button', { name: 'Cancelar' }).click(); // sin cancelar, se suman a la lista
  await elegir(porArchivo());
  await p.locator('.zona-archivo').getByText('ana.xlsx y 1 archivo más').waitFor();
  comprobar('varios archivos se cargan juntos', (await boton.innerText()) === 'Cargar 3 ventas', await boton.innerText());
  await boton.click();
  await p.locator('.informacion').waitFor();
  // El de un solo vendedor no dice nada de las ventas de los demás.
  await elegir(porArchivo()[1]);
  await boton.waitFor();
  comprobar('el archivo de un vendedor no deja ausentes a los demás', /0\s+Ausentes/.test(await texto()) && !/El archivo es de todos los vendedores/.test(await texto()), await texto());
});

// Una fila oculta que se dejó fuera y una ausente que se dejó como estaba no se preguntan cada semana.
const decisionesDeLaCarga = () => flujo('decisiones de la carga anterior', '/carga?periodo=2026-09', async (p) => {
  const boton = p.locator('.carga__acciones .boton--primario');
  const texto = () => p.locator('[data-recorrido="carga-comparacion"]').innerText();
  const elegir = async (n) => { await p.setInputFiles('.zona-archivo input', await semanaConOculta(n)); await boton.waitFor(); };
  const cargar = async () => { await boton.click(); await p.locator('.informacion').waitFor(); };
  await elegir(1);
  await p.getByRole('switch', { name: 'Contar las ventas ocultas' }).click();
  await cargar();
  await elegir(2);
  comprobar('la fila oculta sigue fuera y dice desde cuándo', /1 venta oculta sigue fuera, como decidiste el/.test(await texto()) && !(await p.getByRole('switch', { name: 'Contar las ventas ocultas' }).count()), await texto());
  await p.getByText('Dejar como están', { exact: true }).click();
  await cargar();
  await p.reload();
  await elegir(3);
  comprobar('la ausente que se dejó como estaba no se pregunta', /ventas? ausentes? siguen? como estaban?, como decidiste el/.test(await texto()) && !(await p.locator('[data-recorrido="carga-ausentes"]').count()), await texto());
  await p.getByRole('button', { name: 'Decidir otra vez' }).last().click();
  await p.locator('[data-recorrido="carga-ausentes"]').waitFor();
  await p.getByRole('button', { name: 'Decidir otra vez' }).click();
  comprobar('las dos decisiones se pueden tomar otra vez', await p.getByRole('switch', { name: 'Contar las ventas ocultas' }).waitFor().then(() => true, () => false));
});

const archivoEnLaOtraVentana = () => flujo('archivo en la otra ventana', '/productos?periodo=2026-09&inicial=1', async (p) => {
  const panel = p.locator('.panel');
  await p.setInputFiles('.panel .zona-archivo input', await comunicadoConPromociones());
  await panel.getByRole('heading', { name: 'Cargar lista de precios' }).waitFor();
  await panel.locator('.resumen-cambios').waitFor();
  const texto = await panel.innerText();
  comprobar('una lista elegida donde va el Excel de comisiones se abre para aplicarla', /El archivo es una lista de precios/.test(texto) && /comunicado-97/.test(texto), texto);
  comprobar('con su fecha y sin marcar un error', (await panel.getByLabel('Rige desde').inputValue()) === '2026-09-10' && !(await panel.getByRole('alert').count()));
  await panel.getByRole('button', { name: /^Aplicar desde el 10/ }).click();
  await panel.waitFor({ state: 'detached' });
  await p.getByText('Aplicaste Lista 97').first().waitFor();
  await p.getByRole('button', { name: 'Cargar lista de precios' }).click();
  await panel.waitFor();
  comprobar('al abrir la ventana otra vez no queda el archivo anterior', !/comunicado-97/.test(await panel.innerText()));
  await p.setInputFiles('.panel .zona-archivo input', archivoDeComisiones('comisiones.xlsx'));
  await panel.getByRole('heading', { name: 'Completar con el Excel de comisiones' }).waitFor();
  await panel.getByRole('button', { name: 'Agregar 3 productos' }).waitFor();
  comprobar('el Excel de comisiones elegido donde va una lista completa los datos', /El archivo es el Excel de comisiones/.test(await panel.innerText()));
});

const listaEnCargaDeVentas = () => flujo('lista en carga de ventas', '/carga?periodo=2026-09', async (p) => {
  await p.setInputFiles('.zona-archivo input', await comunicadoConPromociones());
  await p.getByRole('button', { name: 'Abrirla en el catálogo' }).click();
  const panel = p.locator('.panel');
  await panel.locator('.resumen-cambios').waitFor();
  comprobar('una lista elegida en Carga de ventas se abre leída en el catálogo', /comunicado-97/.test(await panel.innerText()) && /\/productos/.test(p.url()), p.url());
});

const vendidosSinPrecio = () => flujo('vendidos sin precio', '/carga?periodo=2026-09', async (p) => {
  await p.setInputFiles('.zona-archivo input', archivo('sin-lista.xlsx', ['9100001', '9300001', '9300002', '9300003', '9300004'].map((Codigo, i) => venta({ NroDoc: `000090${i}`, Codigo, 'Descripcion del Articulo': `PRODUCTO SIN LISTA ${i}` }))));
  await p.locator('.carga__acciones .boton--primario').click();
  await p.waitForURL(/revisar/).catch(() => {});
  await p.locator('.riel').getByRole('link', { name: 'Catálogo de productos' }).click();
  const faltan = p.locator('[data-recorrido="sin-registrar"]');
  await faltan.locator('summary').click();
  const total = await faltan.locator('tbody tr').count();
  comprobar('el catálogo muestra todos los productos vendidos que faltan en la lista', total >= 4 && new RegExp(`${total} productos`).test(await faltan.locator('summary').innerText()), total);
  await p.getByRole('button', { name: 'Cargar lista de precios' }).click();
  await p.setInputFiles('.panel .zona-archivo input', await comunicadoConPromociones());
  const aviso = p.locator('[data-recorrido="lista-faltan"]');
  await aviso.waitFor();
  comprobar('al cargar una lista, dice por qué falta cada uno', /Esta lista no trae su código/.test(await aviso.innerText()), await aviso.innerText());
  await p.locator('.panel').getByRole('button', { name: 'Cancelar' }).click();
  await faltan.getByRole('button', { name: /^Registrar / }).first().click();
  comprobar('se registra desde el aviso', await p.locator('.panel').getByRole('heading', { name: 'Registrar producto' }).waitFor().then(() => true, () => false));
});

const listaConPromociones = () => flujo('lista con promociones', '/productos?periodo=2026-09&actualizar=1', async (p) => {
  const panel = p.locator('.panel');
  await p.setInputFiles('.panel .zona-archivo input', await comunicadoConPromociones());
  await panel.locator('.resumen-cambios').waitFor();
  const texto = await panel.innerText();
  comprobar('las promociones no se aplican y se muestran', /2 promociones no se aplican/.test(texto) && !/Sin precio/.test(texto), texto);
  comprobar('la fecha sale del comunicado', (await panel.getByLabel('Rige desde').inputValue()) === '2026-09-10');
  comprobar('una comisión vacía dice qué productos dejan de pagarla', /2 productos dejan de pagar comisión/.test(texto), texto);
  await panel.getByRole('switch', { name: /No pagar comisión/ }).click();
  comprobar('se puede conservar la comisión registrada', !/dejan? de pagar comisión/.test(await panel.innerText()));
  comprobar('las filas que comparten la comisión son un paquete', /1 paquete con una sola comisión/.test(texto) && /Comisión de S\/\s?6/.test(texto), texto);
  const cambian = () => panel.locator('.resumen-cambios').innerText();
  const antes = await cambian();
  await panel.getByText(/^Fila 18, /).click();
  comprobar('un producto repetido se aplica al elegir su fila', (await cambian()) !== antes, antes);
});

const precioDeUnProducto = () => flujo('precio de un producto', '/productos?periodo=2026-09&producto=9100001', async (p) => {
  const panel = p.locator('.panel');
  const ficha = p.locator('.ficha-producto');
  const abrirPanel = async () => { await ficha.getByRole('button', { name: 'Editar producto' }).click(); await panel.waitFor(); };
  const guardar = async () => { await panel.locator('.panel__pie .boton--primario').click(); await panel.waitFor({ state: 'detached' }); };
  const publico = panel.getByLabel('Precio público (P3)');
  await abrirPanel();
  await panel.getByText('El precio cambió desde una fecha').click();
  await publico.fill('99,90');
  await panel.locator('.panel__pie .boton--primario').click();
  comprobar('un precio nuevo pide su fecha', await panel.getByText('Elige la fecha desde la que rige.').isVisible());
  await panel.getByLabel('Rige desde').fill('2026-09-15');
  await panel.getByLabel('Comunicado o lista (opcional)').fill('Comunicado de prueba');
  await panel.getByRole('button', { name: 'Cerrar' }).last().click();
  await panel.waitFor({ state: 'detached' });
  await abrirPanel();
  comprobar('lo escrito en un precio nuevo se recupera al volver', (await publico.inputValue()) === '99,90' && (await panel.getByLabel('Rige desde').inputValue()) === '2026-09-15', await publico.inputValue());
  await guardar();
  await abrirPanel();
  const opciones = await panel.getByLabel('Precio por corregir').locator('option').allInnerTexts();
  comprobar('el precio nuevo se agrega a los del periodo', opciones.some((o) => /15.*99,90.*Comunicado de prueba/.test(o)), opciones.join(' | '));
  await publico.fill('98,90');
  await guardar();
  await deshacer(p);
  await panel.waitFor();
  comprobar('deshacer una corrección devuelve lo escrito', (await publico.inputValue()) === '98,90', await publico.inputValue());
  await guardar();
  await p.goto(`${new URL(p.url()).origin}/historial`);
  const texto = await p.locator('table').first().innerText();
  comprobar('el historial distingue la corrección y el cambio con fecha', texto.includes('Precio corregido') && texto.includes('Precio nuevo desde una fecha'), texto.slice(0, 200));
});

const confirmar = () => flujo('confirmar', '/productos?inicial=1', async (p) => {
  await p.setInputFiles('.panel .zona-archivo input', archivoDeComisiones('comisiones.xlsx'));
  await p.getByRole('button', { name: 'Agregar 3 productos' }).click();
  await p.locator('.panel').waitFor({ state: 'detached' });
  await p.goto(`${new URL(p.url()).origin}/productos?periodo=2026-09&filtro=por-confirmar`);
  const filas = p.locator('.tabla tbody tr.seleccionable');
  await filas.first().click();
  const texto = await p.locator('.ficha-producto').innerText();
  comprobar('la ficha dice de dónde salen los montos por confirmar', /Excel de comisiones/.test(texto), texto);
  // Con todos los datos se confirma de un clic. Si falta uno, primero se completa.
  await p.locator('.inspector__acciones .boton--primario').click();
  if (await p.locator('.panel').count()) {
    await p.locator('.panel').getByLabel(/^Comisión 1/).fill('1,00');
    await p.locator('.panel__pie .boton--primario').click();
  }
  await p.locator('.vacio').waitFor();
  comprobar('un producto confirmado sale de la lista', !(await filas.count()));
  await deshacer(p);
  await filas.first().waitFor();
});

const completarDosPeriodos = () => flujo('completar dos periodos', '/productos?periodo=2026-09', async (p) => {
  await conAvisos(p, { siguiente: true });
  await p.getByRole('button', { name: 'Completar con el Excel de comisiones' }).click();
  await p.setInputFiles('.panel .zona-archivo input', comisionesDeDosPeriodos('comisiones.xlsx'));
  const otro = p.locator('.panel').getByRole('checkbox');
  await otro.waitFor();
  comprobar('propone completar el otro periodo sin cerrar', (await otro.isChecked()) && /22 de setiembre/.test(await p.locator('.panel .casilla').innerText()), await p.locator('.panel .casilla').innerText());
  await p.getByRole('button', { name: 'Agregar productos en 2 periodos' }).click();
  await p.locator('.panel').waitFor({ state: 'detached' });
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  const precio = async (periodo) => {
    await p.goto(`${new URL(p.url()).origin}/productos?periodo=${periodo}&producto=9200009`);
    return p.locator('.ficha-producto').innerText();
  };
  const [antes, despues] = [await precio('2026-09'), await precio('2026-10')];
  comprobar('cada periodo recibe el precio de sus fechas', /20,00/.test(antes) && !/30,00/.test(antes) && /30,00/.test(despues), `${antes.slice(0, 200)} | ${despues.slice(0, 200)}`);
});

const devolverARevisar = () => flujo('devolver a revisar', '/revisar?obs=BAJO_PRECIO_MINIMO', async (p) => {
  const contador = async () => Number(await p.locator('.riel__contador').innerText());
  const antes = await contador();
  await p.locator('tbody tr[data-index="0"]').click();
  const url = p.url();
  comprobar('el panel dice de quién es la venta', /Vendedor: \S+ \S+/.test(await p.locator('.inspector__cabecera').innerText()));
  await p.getByRole('button', { name: 'Marcar como revisada' }).click();
  await p.waitForFunction((u) => window.location.href !== u, url);
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  // Mucho después, cuando ya no está el aviso con «Deshacer».
  await p.goto(url);
  await p.getByText('Se marcó como revisada').waitFor();
  comprobar('la venta revisada sale de la lista', (await contador()) === antes - 1, await contador());
  await p.getByRole('button', { name: 'Quitar revisión' }).click();
  await p.getByRole('button', { name: 'Marcar como revisada' }).waitFor();
  comprobar('una venta revisada vuelve a Por revisar', (await contador()) === antes, await contador());
});

const buscarVenta = () => flujo('buscar venta', '/vendedores/02?vista=lineas', async (p) => {
  const filas = p.locator('tbody tr[data-index]');
  await filas.first().waitFor();
  const documento = (await filas.first().locator('.nota').first().innerText()).split(' ').at(-1);
  await p.getByLabel('Buscar una venta').fill(documento);
  await p.getByRole('button', { name: 'Quitar filtros' }).waitFor();
  const textos = await filas.allInnerTexts();
  comprobar('encuentra una venta por su documento', textos.length > 0 && textos.every((t) => t.includes(documento)), textos.join(' | '));
  await p.getByLabel('Buscar una venta').fill('zzz');
  await p.getByText('Ninguna venta coincide con "zzz"').waitFor();
});

const primerDia = () => flujo('primer día', '/carga', async (p) => {
  const cuerpo = () => p.locator('main').innerText();
  await p.getByRole('button', { name: 'Empezar con datos propios' }).click();
  await p.getByText('Sin ventas cargadas').waitFor();
  await p.setInputFiles('.zona-archivo input', archivo('otro-periodo.xlsx', [venta()]));
  await p.locator('.resumen-cambios').waitFor();
  comprobar('un archivo de otro periodo dice dónde se carga', /Las ventas del archivo son del periodo del 22 de agosto al 21 de setiembre\.[\s\S]*que se abre al cargarlas/.test(await cuerpo()), await cuerpo());
  await p.locator('.riel').getByRole('link', { name: 'Inicio' }).click();
  await p.locator('.tarea').first().waitFor();
  comprobar('sin ventas no hay tareas completadas', !/completada/.test(await cuerpo()));
  await p.locator('.riel').getByRole('link', { name: 'Carga de ventas' }).click();
  await p.setInputFiles('.zona-archivo input', archivo('otro-periodo.xlsx', [venta()]));
  await p.getByRole('button', { name: 'Cargar 1 venta' }).click();
  await p.waitForURL(/periodo=2026-09/);
  await p.locator('.riel').getByRole('link', { name: 'Inicio' }).click();
  await p.locator('.tarea__boton', { hasText: 'lista de precios' }).click();
  await p.locator('.vacio').getByRole('button', { name: 'Cargar lista de precios' }).waitFor();
  comprobar('sin lista de precios se propone cargarla, no producto por producto', !(await p.getByRole('button', { name: 'Registrar producto' }).count()));
  await p.goBack();
  await p.locator('.tarea__boton', { hasText: 'cuota' }).click();
  await p.locator('.tabla--montos').waitFor();
  await p.goto(`${new URL(p.url()).origin}/vendedores/02?periodo=2026-09`);
  await p.getByRole('button', { name: 'Registrar cuota' }).click();
  comprobar('un vendedor sin cuota lleva a la tabla donde se registra', await p.locator('.tabla--montos').waitFor().then(() => true, () => false));
});

const historialCambios = () => flujo('historial de cambios', '/historial', async (p) => {
  await p.getByText('Sin cambios en el periodo').waitFor();
  const ir = (nombre) => p.locator('.riel').getByRole('link', { name: nombre }).click();
  await ir('Por revisar');
  await p.locator('tbody tr[data-index="0"]').click();
  await p.getByRole('button', { name: 'Excluir venta' }).click();
  await p.locator('.aviso').waitFor();
  await ir('Historial de cambios');
  const filas = p.getByRole('table', { name: 'Cambios del periodo' }).locator('tbody tr[data-index]');
  await filas.first().waitFor();
  comprobar('el cambio dice qué se hizo y quién', /Marta Rojas[\s\S]*Venta excluida/.test(await filas.first().innerText()), await filas.first().innerText());
  await deshacer(p);
  await p.waitForURL(/\/revisar/);
  // Sin recargar la página: lo deshecho puede seguir escribiéndose.
  await ir('Historial de cambios');
  comprobar('deshacer retira el cambio del historial', await p.getByText('Sin cambios en el periodo').waitFor().then(() => true, () => false));
  await ir('Vendedores');
  await p.getByRole('table', { name: 'Vendedores del periodo' }).locator('tbody tr', { hasText: 'Ana Torres Ruiz' }).click();
  await p.getByRole('button', { name: 'Editar descuentos' }).click();
  await p.getByLabel('Préstamo u otros gastos').fill('150');
  await p.getByRole('button', { name: 'Guardar cambios' }).click();
  await p.getByRole('link', { name: 'Ver cambios' }).click();
  await filas.first().waitFor();
  const texto = (await filas.first().innerText()).replace(/\s/g, ' ');
  comprobar('la ficha del vendedor abre solo sus cambios', (await filas.count()) === 1, await filas.count());
  comprobar('un descuento muestra el valor y cuánto movió el pago', /Préstamo u otros gastos: S\/ 150,00/.test(texto) && /−S\/ 150,00/.test(texto), texto);
  // Al centro de la fila está el botón del motivo.
  await filas.first().locator('td').first().click();
  comprobar('la fila abre lo que se cambió', new URL(p.url()).pathname === '/vendedores/02', p.url());
});

const pasoEntreVendedores = () => flujo('paso entre vendedores', '/vendedores/02?vista=lineas&estado=calculada&q=porcelanato', async (p) => {
  const paso = p.getByRole('group', { name: 'Paso entre vendedores' });
  const anterior = paso.getByRole('button', { name: /^Vendedor anterior/ });
  const siguiente = paso.getByRole('button', { name: /^Vendedor siguiente/ });
  const lugar = () => new URL(p.url());
  await paso.waitFor();
  const total = Number((await paso.innerText()).match(/de (\d+)/)[1]);
  const primero = await p.getByRole('heading', { level: 1 }).innerText();
  await pasar(siguiente);
  const consulta = lugar().searchParams;
  comprobar('conserva la vista y el filtro por estado', consulta.get('vista') === 'lineas' && consulta.get('estado') === 'calculada', p.url());
  comprobar('limpia la búsqueda del vendedor anterior', !consulta.get('q'), p.url());
  comprobar('muestra otro vendedor', (await p.getByRole('heading', { level: 1 }).innerText()) !== primero, primero);
  comprobar('el foco sigue en el botón', await siguiente.evaluate((b) => b === document.activeElement), 'sin foco');
  await p.goBack();
  await p.getByRole('heading', { level: 1, name: primero }).waitFor();
  comprobar('retroceder vuelve al vendedor anterior', lugar().pathname === '/vendedores/02', p.url());
  while (await anterior.isEnabled()) await pasar(anterior);
  const vistos = new Set([lugar().pathname]);
  while (await siguiente.isEnabled()) { await pasar(siguiente); vistos.add(lugar().pathname); }
  comprobar('recorre a todos los vendedores', vistos.size === total, `${vistos.size} de ${total}`);
  comprobar('en el último, el foco pasa al botón anterior', await anterior.evaluate((b) => b === document.activeElement), 'sin foco');

  // Lo escrito para un vendedor no aparece en otro.
  await p.getByRole('tab', { name: 'Liquidación' }).click();
  await p.getByRole('button', { name: 'Editar descuentos' }).click();
  await p.getByLabel('Préstamo u otros gastos').fill('77');
  await p.keyboard.press('Escape');
  await p.getByRole('dialog').waitFor({ state: 'detached' });
  await pasar(anterior);
  await p.getByRole('button', { name: 'Editar descuentos' }).click();
  const otro = await p.getByLabel('Préstamo u otros gastos').inputValue();
  comprobar('el borrador de un vendedor no pasa a otro', !otro.startsWith('77'), otro);

  async function pasar(boton) {
    // La dirección cambia antes que la pantalla: se espera al número del vendedor.
    const antes = await paso.locator('strong').innerText();
    await boton.click();
    await p.waitForFunction((v) => document.querySelector('.paso-vendedor strong')?.innerText !== v, antes);
  }
});

const locales = () => flujo('locales de los vendedores', '/configuracion/locales', async (p) => {
  const fila = (texto) => p.locator('tbody tr', { hasText: texto });
  await p.getByRole('button', { name: 'Revisar propuesta' }).click();
  comprobar('la propuesta marca a quien vende ahí y deja sin marcar una venta suelta',
    await p.getByRole('checkbox', { name: /Jorge Salas/ }).isChecked() && !(await p.getByRole('checkbox', { name: /Ana Torres/ }).isChecked()));
  await p.getByLabel('Nombre del local').fill('Tienda Norte');
  await p.getByRole('button', { name: 'Guardar locales' }).click();
  comprobar('un nombre repetido no se guarda', await p.getByText('Ya existe un local con ese nombre.', { exact: false }).isVisible());
  await p.getByLabel('Nombre del local').fill('Tienda del Sur');
  await p.getByRole('button', { name: 'Guardar locales' }).click();
  await fila('Tienda del Sur').waitFor();
  comprobar('el local propuesto queda con sus vendedores', (await fila('Tienda del Sur').innerText()).includes('2 vendedores'));
  comprobar('sin nada por asignar, la propuesta desaparece', !(await p.getByRole('button', { name: 'Revisar propuesta' }).count()));

  await p.getByRole('link', { name: 'Vendedores y cuotas' }).click();
  await p.getByRole('table', { name: 'Vendedores registrados' }).waitFor();
  await fila('Ana Torres').click();
  await p.getByRole('checkbox', { name: /Tienda del Sur/ }).check();
  await p.getByRole('button', { name: 'Guardar cambios' }).click();
  await p.getByRole('dialog').waitFor({ state: 'detached' });
  comprobar('un vendedor puede tener más de un local', (await fila('Ana Torres').innerText()).includes('Tienda Centro, Tienda del Sur'));
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  await p.reload();
  await fila('Ana Torres').waitFor();
  comprobar('los locales siguen al recargar', (await fila('Ana Torres').innerText()).includes('Tienda Centro, Tienda del Sur'));

  await p.getByRole('link', { name: 'Locales', exact: true }).click();
  await p.getByRole('table', { name: 'Locales registrados' }).waitFor();
  await fila('Tienda del Sur').click();
  await p.getByRole('button', { name: 'Quitar local' }).click();
  await fila('Tienda del Sur').waitFor({ state: 'detached' });
  await deshacer(p);
  await fila('Tienda del Sur').waitFor();
  comprobar('deshacer devuelve el local a sus vendedores', (await fila('Tienda del Sur').innerText()).includes('3 vendedores'));

  await p.locator('.riel').getByRole('link', { name: 'Historial de cambios' }).click();
  await p.getByRole('table', { name: 'Cambios del periodo' }).waitFor();
  const historial = await p.locator('tbody').innerText();
  comprobar('el historial registra el local y los locales del vendedor', historial.includes('Local registrado') && historial.includes('Locales: de Tienda Centro a Tienda Centro, Tienda del Sur'), historial);
});

const compararExcel = () => flujo('comparar con un Excel', '/vendedores?periodo=2026-09&vista=comparar', async (p) => {
  const datos = datosDemo('2026-09');
  const hojas = hojasDeExcelAnterior(calcularPeriodo(datos, datos.periodos.at(-1)));
  const elegir = (a) => p.setInputFiles('.zona-archivo input', a);
  const mensaje = p.locator('.comparar-excel__elegir [role="alert"]');
  await elegir(archivo('ventas.xlsx', [venta()]));
  await mensaje.waitFor();
  comprobar('un archivo sin pagos dice qué le falta', (await mensaje.innerText()).includes('"TOTAL A PAGAR"'), await mensaje.innerText());
  await elegir(await excelAnterior('otro-periodo.xlsx', hojas, -62));
  await mensaje.filter({ hasText: 'no tiene pagos del periodo' }).waitFor();
  comprobar('un Excel de otro periodo dice cuál trae', /Tiene del 22 de \w+ al 21 de \w+/.test(await mensaje.innerText()), await mensaje.innerText());
  await elegir(await excelAnterior('comisiones.xlsx', hojas));
  const resumen = p.locator('.comparar-excel__resumen');
  await resumen.waitFor();
  comprobar('primero dice cuántos pagos coinciden', /^\d+ de \d+ pagos coinciden\. Falta elegir en 2 vendedores\./.test(await resumen.innerText()), await resumen.innerText());
  const filas = p.getByRole('table', { name: 'Total de cada vendedor en la app y en el Excel' }).locator('tbody tr');
  const primeras = (await filas.allInnerTexts()).slice(0, 2).join(' ');
  comprobar('los que faltan elegir van primero, con su motivo', primeras.includes('Sin nivel en la app y nivel 1 en el Excel') && primeras.includes('Descuento por celular'), primeras);

  const panel = p.getByRole('dialog');
  const nivel = panel.locator('[data-tipo="nivel"]');
  const cifra = (t) => t.match(/−?S\/\s[\d\s]+,\d\d/)?.[0];
  await filas.filter({ hasText: 'en la app y nivel' }).click();
  await nivel.locator('.lado__resultado', { hasText: 'S/' }).first().waitFor();
  comprobar('nada viene elegido', !(await panel.locator('[aria-pressed="true"]').count()));
  const promesa = cifra(await nivel.locator('.lado').nth(1).innerText());
  await nivel.locator('.lado').nth(1).click();
  await panel.getByText('El total es el mismo en la app y en el Excel').waitFor();
  comprobar('el pago queda en el total que anunciaba la opción', cifra(await panel.locator('.barras-excel').innerText()) === promesa, promesa);
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  await nivel.getByRole('button', { name: 'Quitar lo elegido' }).click();
  await nivel.getByText('Por elegir').waitFor();
  await nivel.locator('.lado').first().click();
  await panel.getByText('Ya elegiste en todas sus diferencias').waitFor();

  await panel.getByRole('button', { name: /^Siguiente:/ }).click();
  await panel.locator('[data-tipo="monto:CELULAR"] .lado').nth(1).click();
  await panel.getByText('El total es el mismo en la app y en el Excel').waitFor();
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  await p.goto(`${new URL(p.url()).origin}/vendedores?periodo=2026-09&vista=comparar`);
  await p.getByText('del Excel de comisiones.', { exact: false }).first().waitFor();
  await p.getByRole('button', { name: 'Quitar lo elegido' }).click();
  await p.getByRole('button', { name: 'Quitar lo elegido' }).waitFor({ state: 'detached' });
  comprobar('sin el Excel a la vista también se puede quitar todo lo elegido', true);
});

const elegirConExcel = () => flujo('elegir en varias diferencias', '/vendedores?vista=comparar&ejemplo=1', async (p) => {
  const panel = p.getByRole('dialog');
  await p.getByRole('table', { name: 'Total de cada vendedor en la app y en el Excel' }).locator('tbody tr', { hasText: '2 diferencias' }).click();
  await panel.getByRole('button', { name: 'Usar el Excel', exact: true }).click();
  await panel.getByText('El total es el mismo en la app y en el Excel').waitFor();
  comprobar('un clic resuelve todas las diferencias de un vendedor', !(await panel.getByText('Por elegir', { exact: true }).count()));
  await p.keyboard.press('Escape');
  await p.getByText('Por motivo', { exact: true }).click();
  const motivos = p.getByRole('table', { name: 'Diferencias con el Excel por motivo' }).locator('tbody tr');
  comprobar('por motivo, primero lo que falta elegir', /por elegir/.test(await motivos.first().innerText()), await motivos.first().innerText());
  await motivos.filter({ hasText: '"PR"' }).click();
  await panel.locator('summary').first().click();
  await panel.locator('.eleccion-breve').first().getByRole('button', { name: 'Excel' }).click();
  await panel.getByText('Vale el Excel').waitFor();
  await p.getByRole('dialog').getByRole('link').first().click();
  await p.locator('.inspector').waitFor();
  await p.goBack();
  await motivos.first().waitFor();
  comprobar('al volver de la venta, la comparación sigue ahí', (await motivos.count()) > 2);
}, { antes: () => sessionStorage.setItem('romaapp:practica', '{}') });

const versiones = () => flujo('versiones de una venta', '/carga?periodo=2026-09', async (p) => {
  const cargarArchivo = async () => { await p.setInputFiles('.zona-archivo input', await conDosVersiones()); await p.locator('[data-recorrido="carga-comparacion"]').waitFor(); };
  await cargarArchivo();
  const aviso = await p.locator('[data-recorrido="carga-comparacion"]').innerText();
  comprobar('la carga dice qué venta trae dos versiones y en qué difieren', /1 venta figura más de una vez con datos distintos/.test(aviso) && /24,00[\s\S]*21,00/.test(aviso), aviso);
  await p.locator('.carga__acciones .boton--primario').click();
  await p.locator('.informacion').waitFor();
  const abrir = async () => { await p.goto(`${new URL(p.url()).origin}/revisar?periodo=2026-09&obs=VERSIONES`); await p.locator('tbody tr[data-index="0"]').click(); await p.locator('.inspector').waitFor(); };
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  await abrir();
  const detalle = await p.locator('.inspector').innerText();
  comprobar('las dos versiones se ven lado a lado', /Esta versión\s+Otra versión/.test(detalle) && /24,00/.test(detalle) && /21,00/.test(detalle) && /Hoja Anterior, fila 2, oculta/.test(detalle), detalle);
  comprobar('no se marca como revisada sin elegir', !(await p.locator('.inspector').getByRole('button', { name: 'Marcar como revisada' }).count()));
  comprobar('se puede contar las dos', await p.locator('.inspector').getByRole('button', { name: 'Contar las dos' }).isVisible());
  await p.locator('.inspector').getByRole('button', { name: 'Usar esta versión' }).click();
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  comprobar('al elegir una, ninguna sigue con ese motivo', await p.getByText(/Sin compras por revisar con el filtro/).isVisible());
  await p.goto(`${new URL(p.url()).origin}/carga?periodo=2026-09`);
  await cargarArchivo();
  comprobar('cargar otra vez el archivo respeta lo elegido', /^0\s+Nuevas/m.test(await p.locator('.resumen-cambios').innerText()) && /ya decidiste/.test(await p.locator('[data-recorrido="carga-comparacion"]').innerText()));
});

const listaDudosa = () => flujo('lista sin fecha', '/productos?periodo=2026-09&actualizar=1', async (p) => {
  const panel = p.locator('.panel');
  const aplicar = panel.locator('.panel__pie .boton--primario');
  await p.setInputFiles('.panel .zona-archivo input', listaConDosPrecios());
  await panel.locator('.error').waitFor();
  comprobar('dos columnas para un precio no se eligen solas', /"P3" \(columna E\) y "P3 NUEVO" \(columna F\)/.test(await panel.locator('.error').innerText()), await panel.locator('.error').innerText());
  await p.setInputFiles('.panel .zona-archivo input', listaSinFecha());
  await panel.locator('.resumen-cambios').waitFor();
  const texto = await panel.innerText();
  comprobar('sin fecha en el archivo, se pregunta', /Falta la fecha desde la que rige/.test(texto) && (await panel.getByLabel('Rige desde').inputValue()) === '' && await aplicar.isDisabled(), texto);
  comprobar('dice qué columna no usa', /1 columna no se usa: "P3 ANTERIOR"/.test(texto), texto);
  comprobar('dice qué pasa con el P2 que no viene', /El archivo no trae el precio de tienda \(P2\) de 1 producto, que conserva el registrado/.test(texto), texto);
  await panel.getByLabel('Rige desde').fill('2026-09-10');
  comprobar('con la fecha escrita se puede aplicar', await aplicar.isEnabled() && /10 de setiembre/.test(await aplicar.innerText()), await aplicar.innerText());
  await panel.getByLabel('Rige desde').fill('');
  await panel.getByRole('button', { name: 'Usar el inicio del periodo' }).click();
  comprobar('el periodo completo se elige a propósito', /Rige para todo el periodo/.test(await panel.innerText()) && await aplicar.isEnabled());
});

// Quien no tiene ventas recientes se confirma, y la marca se puede quitar.
const vendedorAtrasado = () => flujo('vendedor atrasado', '/carga?periodo=2026-09', async (p) => {
  const zona = p.locator('[data-recorrido="carga-vendedores"]');
  comprobar('dice quién no tiene ventas recientes', /2 vendedores no tienen ventas recientes\. Los demás llegan al 21 de setiembre/.test(await zona.innerText()), await zona.innerText());
  const elegido = p.waitForEvent('filechooser');
  await zona.getByRole('button', { name: 'Cargar el archivo de Ana Torres Ruiz' }).click();
  comprobar('"Cargar su archivo" abre la elección del Excel', Boolean(await elegido));
  await zona.getByRole('button', { name: 'Ana Torres Ruiz no vendió' }).click();
  await zona.getByText('1 vendedor no tiene ventas recientes').waitFor();
  await p.reload();
  await zona.locator('summary').click();
  await zona.getByRole('button', { name: 'Quitar "No vendió" de Ana Torres Ruiz' }).waitFor();
  comprobar('la marca se conserva al recargar', /Ana Torres Ruiz[\s\S]*No vendió/.test(await zona.innerText()), await zona.innerText());
  await zona.getByRole('button', { name: 'Quitar "No vendió" de Ana Torres Ruiz' }).click();
  await zona.getByText('2 vendedores no tienen ventas recientes').waitFor();
});

// Antes de aplicar una lista se ve qué ventas cambian y qué precio conviene comprobar.
const efectoDeLista = () => flujo('efecto de la lista', '/productos?periodo=2026-09&actualizar=1', async (p) => {
  const panel = p.locator('.panel');
  // Una venta ya revisada, de un producto que la lista cambia.
  await p.goto(`${new URL(p.url()).origin}/carga?periodo=2026-09`);
  await p.setInputFiles('.zona-archivo input', archivo('una-venta.xlsx', [venta({ NroDoc: '0000401', Fecha: '2026-08-24', Precio: 17, cdVend: '05', NOMBRE_VENDEDOR: 'LUIS PAREDES SOTO' })]));
  await p.locator('.carga__acciones .boton--primario').click();
  await p.getByRole('button', { name: /^Revisar \d+ ventas? de esta carga$/ }).click();
  await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
  await p.getByRole('button', { name: 'Marcar como revisada' }).click();
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  await p.goto(`${new URL(p.url()).origin}/productos?periodo=2026-09&actualizar=1`);
  await p.setInputFiles('.panel .zona-archivo input', listaConPrecioErrado());
  await panel.getByLabel('Rige desde').fill('2026-08-22');
  const efecto = panel.locator('[data-recorrido="lista-efecto"]');
  const dudas = panel.locator('[data-recorrido="lista-comprobar"]');
  await efecto.waitFor();
  comprobar('señala el precio que se aleja del actual y de lo vendido', /1 precio por comprobar[\s\S]*BLANCO FLEXIBLE[\s\S]*veces el actual[\s\S]*se vendió entre/.test(await dudas.innerText()), await dudas.innerText());
  const con = await efecto.innerText();
  comprobar('dice cuántas ventas cambian, de quién y cómo queda el total', /Cambia la comisión de \d+ ventas\.[\s\S]*Cambia el total de \d+ vendedor/.test(con) && /Resultado al aplicar/.test(con), con);
  await dudas.getByText('No, dejarlo fuera').click();
  await p.waitForFunction((t) => document.querySelector('[data-recorrido="lista-efecto"]')?.innerText !== t, con);
  comprobar('el producto que se deja fuera no cambia', (await panel.locator('.resumen-cambios strong').first().innerText()) === '1', await panel.locator('.resumen-cambios').innerText());
  comprobar('avisa la venta ya revisada que vuelve a Por revisar', /1 venta ya revisada vuelve a Por revisar/.test(await efecto.innerText()), await efecto.innerText());
  await panel.locator('.panel__pie .boton--primario').click();
  await panel.waitFor({ state: 'detached' });
  await p.goto(`${new URL(p.url()).origin}/revisar?periodo=2026-09&obs=CAMBIO_TRAS_REVISION`);
  await p.getByRole('table', { name: 'Compras por revisar' }).getByText('0000401').first().waitFor();
});

// Una lista que rige después se guarda, se propone en su periodo y se puede quitar completa.
const listaDespues = () => flujo('lista del periodo siguiente', '/productos?periodo=2026-09&actualizar=1', async (p) => {
  const panel = p.locator('.panel');
  const pie = panel.locator('.panel__pie .boton--primario');
  const origen = new URL(p.url()).origin;
  const guardado = () => p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  await p.setInputFiles('.panel .zona-archivo input', listaDelSiguiente());
  await panel.getByLabel('Rige desde').fill('2026-09-25');
  await panel.getByText('Todavía no está abierto').waitFor();
  comprobar('una lista posterior se guarda para su periodo', /Guardar para ese periodo/.test(await pie.innerText()) && !/ya tiene los precios/.test(await panel.innerText()), await panel.innerText());
  await pie.click();
  await p.locator('.banner', { hasText: 'está guardada para el periodo' }).waitFor();
  await guardado();
  await p.reload();
  comprobar('la lista guardada sigue al recargar', await p.locator('.banner', { hasText: 'está guardada para el periodo' }).waitFor().then(() => true, () => false));
  await p.goto(`${origen}/inicio?periodo=2026-09`);
  await p.locator('.selector-periodo').click();
  await p.getByText(/Abrir/).last().click();
  await p.locator('.selector-periodo', { hasText: 'octubre' }).waitFor(); // en un equipo lento, recargar antes perdería el periodo
  await guardado();
  await p.goto(`${origen}/inicio?periodo=2026-10`);
  await p.getByRole('button', { name: /^Aplicar / }).click();
  await panel.locator('.resumen-cambios').waitFor();
  comprobar('el Inicio la propone y se abre ya leída', (await panel.getByLabel('Rige desde').inputValue()) === '2026-09-25' && await pie.isEnabled(), await panel.innerText());
  await pie.click();
  await panel.waitFor({ state: 'detached' });
  comprobar('al aplicarla deja de estar pendiente', !(await p.locator('.banner', { hasText: 'todavía no se aplica' }).count()));
  await p.locator('[data-recorrido="listas-con-fecha"] summary').click();
  await p.getByRole('button', { name: /^Quitar / }).click();
  await panel.getByText('1 producto vuelve al precio').waitFor();
  await pie.click();
  await panel.waitFor({ state: 'detached' });
  comprobar('quitar una lista la retira del periodo', !(await p.locator('[data-recorrido="listas-con-fecha"]').count()));
  await deshacer(p);
  await p.locator('[data-recorrido="listas-con-fecha"]').waitFor();
});

// Varias listas a la vez: cada una con su grupo, se actualizan por separado y se ve cuál rige cada producto.
const variasListas = () => flujo('varias listas de precios', '/productos?periodo=2026-09&vista=listas', async (p) => {
  const panel = p.locator('.panel');
  const pie = panel.locator('.panel__pie .boton--primario');
  const vigentes = p.getByRole('table', { name: 'Listas de precios vigentes' });
  const fila = (nombre) => vigentes.locator('tr', { hasText: nombre });
  const cargar = async (...archivos) => {
    await p.locator('[data-recorrido="actualizar-lista"]').click();
    await p.setInputFiles('.panel .zona-archivo input', archivos);
    await panel.locator('.resumen-cambios').waitFor();
  };
  const [L, G] = [[['7100001', 'LIQUIDADO DEMO UNO', 10, 12], ['7100002', 'LIQUIDADO DEMO DOS', 20, 24]], [['7200001', 'GENERAL DEMO UNO', 30, 36], ['7200002', 'GENERAL DEMO DOS', 40, 48], ['7200003', 'GENERAL DEMO TRES', 50, 60]]];
  await cargar(await listaTitulada('comunicado 201.xlsx', 'LISTA DE LIQUIDACION', L), await listaTitulada('comunicado 202.xlsx', 'LISTA GENERAL', G));
  comprobar('una lista nueva propone su grupo y su nombre', await panel.getByLabel('Lista que se actualiza', { exact: true }).inputValue() === 'nueva' && await panel.getByLabel('Grupo').inputValue() === 'Liquidación' && /^Liquidación \d$/.test(await panel.getByLabel('Nombre de la lista').inputValue()), await panel.innerText());
  await panel.getByLabel('Rige desde').fill('2026-08-25');
  await pie.click();
  await panel.getByText('comunicado 202.xlsx').waitFor();
  await panel.locator('.resumen-cambios').waitFor();
  comprobar('la segunda lista elegida se abre después de la primera', await panel.getByLabel('Grupo').inputValue() === 'General', await panel.innerText());
  await panel.getByLabel('Rige desde').fill('2026-08-25');
  await pie.click();
  await panel.waitFor({ state: 'detached' });
  comprobar('cada lista queda con su versión', /Lista 201/.test(await fila('Liquidación 1').innerText()) && /Lista 202/.test(await fila('General 1').innerText()), await vigentes.innerText());

  // La versión nueva pierde un producto, suma otro y trae uno que ya está en la lista general.
  await cargar(await listaTitulada('comunicado 203.xlsx', 'LISTA QUE REEMPLAZA AL COMUNICADO 201', [L[0].with(3, 13), ['7100003', 'LIQUIDADO DEMO TRES', 5, 6], G[0].with(3, 33)]));
  comprobar('reconoce la lista que reemplaza', /reemplaza a la Lista 201, que es de Liquidación 1/.test(await panel.innerText()), await panel.innerText());
  await panel.getByLabel('Rige desde').fill('2026-09-05');
  comprobar('dice qué producto sale', /1 producto ya no viene en Liquidación 1/.test(await panel.innerText()), await panel.innerText());
  await panel.locator('[data-recorrido="lista-repetidos"]').getByText('General 1', { exact: true }).click();
  await pie.click();
  await panel.waitFor({ state: 'detached' });
  comprobar('actualizar una lista no cambia las demás', /Lista 203/.test(await fila('Liquidación 1').innerText()) && /Lista 202/.test(await fila('General 1').innerText()), await vigentes.innerText());
  comprobar('el calendario muestra las dos versiones', await p.locator('.calendario-listas__tramo', { hasText: /Lista 20[13]/ }).count() === 2);
  comprobar('los cambios dicen qué productos entran y salen', /Entran 2 y sale 1/.test(await p.getByRole('table', { name: 'Cambios de lista' }).innerText()), await p.getByRole('table', { name: 'Cambios de lista' }).innerText());
  await p.getByRole('tab', { name: 'Productos' }).click();
  const rige = async (codigo) => { await p.getByLabel('Buscar producto').fill(codigo); const f = p.locator('.tabla tbody tr', { hasText: codigo }); await f.waitFor(); return f.innerText(); };
  comprobar('el producto dice la lista y la versión que rige', /Liquidación 1[\s\S]*Lista 203/.test(await rige('7100001')), await rige('7100001'));
  comprobar('el que salió conserva su precio y lo dice', /Ya no viene en la lista[\s\S]*24,00/.test(await rige('7100002')), await rige('7100002'));
  comprobar('el que está en dos listas usa la elegida', /General 1[\s\S]*36,00/.test(await rige('7200001')), await rige('7200001'));

  // El nombre de una versión no se repite en otra lista, y una versión cargada aparte se puede pasar a su lista.
  await cargar(await listaTitulada('comunicado 202.xlsx', 'OTRA', [['7300001', 'OTRO DEMO', 1, 2]]));
  await panel.getByLabel('Lista que se actualiza', { exact: true }).selectOption('nueva');
  comprobar('una versión no puede llamarse como la de otra lista', await pie.isDisabled() && /Ese nombre ya es de una versión de General 1/.test(await panel.innerText()), await panel.innerText());

  // Si la última de varias se guarda para otro periodo, al volver a cargar no se abre otra vez.
  await p.setInputFiles('.panel .zona-archivo input', [await listaTitulada('comunicado 205.xlsx', 'OTRA', [['7300002', 'OTRO DEMO DOS', 1, 2]]), await listaTitulada('comunicado 206.xlsx', 'LISTA IMPORTADOS', [['7300003', 'IMPORTADO DEMO', 1, 2]])]);
  await panel.getByRole('button', { name: 'Pasar al siguiente' }).click();
  await panel.getByText('comunicado 206.xlsx').waitFor();
  await panel.locator('.resumen-cambios').waitFor();
  await panel.getByLabel('Rige desde').fill('2026-09-25');
  await pie.click();
  await panel.waitFor({ state: 'detached' });
  await p.locator('[data-recorrido="actualizar-lista"]').click();
  await panel.getByText('Elige o arrastra el Excel').waitFor();
  comprobar('una lista guardada no se vuelve a abrir', !/206/.test(await panel.innerText()), await panel.innerText());
});

// Un precio corregido a mano no se pierde al aplicar una lista, y la promoción se cita en la venta.
const listaYCorreccion = () => flujo('lista y precio corregido', '/productos?periodo=2026-09&editar=9100009', async (p) => {
  const panel = p.locator('.panel');
  const pie = panel.locator('.panel__pie .boton--primario');
  const origen = new URL(p.url()).origin;
  const guardado = () => p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  await panel.getByLabel('Precio por corregir').selectOption('');
  await panel.getByLabel(/^Precio público/).fill('21,30');
  await pie.click();
  await panel.waitFor({ state: 'detached' });
  await guardado();
  await p.goto(`${origen}/carga?periodo=2026-09`);
  await p.setInputFiles('.zona-archivo input', archivo('promo.xlsx', [venta({ NroDoc: '0000451', Fecha: '2026-08-24', Precio: 13, cdVend: '05', NOMBRE_VENDEDOR: 'LUIS PAREDES SOTO' })]));
  await p.locator('.carga__acciones .boton--primario').click();
  await guardado();
  await p.goto(`${origen}/productos?periodo=2026-09&actualizar=1`);
  await p.setInputFiles('.panel .zona-archivo input', await listaConPromocion());
  const corregidos = panel.locator('[data-recorrido="lista-corregidos"]');
  await corregidos.waitFor();
  comprobar('pregunta por el precio corregido', /corregiste S\/\s?21,30 y la lista trae S\/\s?20,00/.test(await corregidos.innerText()) && await corregidos.getByRole('radio', { name: 'El que corregí' }).isChecked(), await corregidos.innerText());
  await corregidos.getByText('El de la lista').click();
  await pie.click();
  await panel.waitFor({ state: 'detached' });
  await guardado();
  await p.goto(`${origen}/vendedores/05?periodo=2026-09&vista=lineas&q=0000451`);
  await p.locator('tbody tr[data-index="0"]').click();
  const cita = p.locator('[data-recorrido="promocion-venta"]');
  await cita.waitFor();
  comprobar('la venta dice con qué promoción coincide', /PROMOCIÓN DEMO/.test(await cita.innerText()) && /Lista 96/.test(await cita.innerText()), await cita.innerText());
});

// Varios archivos en una lista: uno dañado no detiene a los demás, y una fila ilegible queda pendiente hasta corregirla.
const archivosYFilas = () => flujo('varios archivos y filas dañadas', '/carga?periodo=2026-09', async (p) => {
  const guardado = () => p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  const origen = new URL(p.url()).origin;
  const elegir = (...archivos) => p.setInputFiles('.zona-archivo input', archivos);
  const cargar = p.locator('.carga__acciones .boton--primario');
  const lista = p.locator('[data-recorrido="carga-archivos"]');
  const de = (n, extra) => venta({ NroDoc: `000070${n}`, Fecha: '2026-09-02', ...extra });
  const mala = { cdVend: '05', NOMBRE_VENDEDOR: 'LUIS PAREDES SOTO', Cantidad: 'dos', Total: 42 };
  await elegir(archivo('ana.xlsx', [de(1), de(2)]));
  await cargar.waitFor();
  await elegir(archivo('luis.xlsx', [de(3, mala), de(4, { cdVend: '05', NOMBRE_VENDEDOR: 'LUIS PAREDES SOTO' })]), { name: 'notas.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('nada') });
  await lista.waitFor();
  await cargar.waitFor();
  comprobar('cada archivo se suma, y el dañado se señala', /2 de 3 archivos/.test(await lista.innerText()) && /notas\.xlsx[^]*No se carga/.test(await lista.innerText()), await lista.innerText());
  comprobar('la fila dañada queda pendiente y las demás se cargan', /queda pendiente/.test(await p.locator('[data-recorrido="carga-filas"]').innerText()) && /Cargar 3 ventas/.test(await cargar.innerText()), await cargar.innerText());
  await p.getByRole('button', { name: 'Quitar notas.xlsx' }).click();
  await lista.getByText('2 archivos se cargan juntos').waitFor();
  await cargar.click();
  await guardado();
  const pendientes = p.locator('[data-recorrido="filas-pendientes"]');
  await pendientes.waitFor();
  await p.goto(`${origen}/inicio?periodo=2026-09`);
  await p.getByText('Corregir 1 venta que no se pudo cargar').first().waitFor();
  await p.goto(`${origen}/carga?periodo=2026-09`);
  await elegir(archivo('luis.xlsx', [de(3, { ...mala, Cantidad: 2 })]));
  await cargar.click();
  await guardado();
  comprobar('al llegar corregida deja de estar pendiente', !(await pendientes.count()));
});

// Una columna con otro nombre se pregunta una vez, con una propuesta, y se recuerda.
const columnaPropia = () => flujo('columna con otro nombre', '/carga?periodo=2026-09', async (p) => {
  const cargar = p.locator('.carga__acciones .boton--primario');
  const con = (nombre, n) => { const { cdVend, ...v } = venta({ NroDoc: `000080${n}`, Fecha: '2026-09-03' }); const f = { ...v, Asesor: cdVend }; return archivo(nombre, [f], Object.keys(f)); };
  await p.setInputFiles('.zona-archivo input', con('asesor.xlsx', 1));
  const pregunta = p.locator('[data-recorrido="carga-columnas"]');
  await pregunta.waitFor();
  comprobar('propone la columna por su contenido', (await pregunta.locator('select').inputValue()) === 'Asesor', await pregunta.innerText());
  await pregunta.getByRole('button', { name: 'Usar estas columnas' }).click();
  await p.getByText('La columna "Asesor" se lee como código de vendedor').waitFor();
  await cargar.click();
  await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
  await p.reload();
  await p.setInputFiles('.zona-archivo input', con('asesor-2.xlsx', 2));
  await cargar.waitFor();
  comprobar('la semana siguiente ya no pregunta', !(await pregunta.count()) && /Cargar 1 venta/.test(await cargar.innerText()));
  await p.getByRole('button', { name: 'Cambiar columnas' }).click();
  await pregunta.waitFor();
});

// En grupos: todos los recorridos a la vez agotan el tiempo de espera.
await Promise.all([corregirVenta(), consultarVenta(), actualizarVentas(), historialCargas(), nombre(), bienvenida(), registrarVendedor()]);
await Promise.all([montos(), descuentos(), continuidad(), cuota(), teclado(), inicio(), catalogo(), ventanaBaja(), listaDeCompras(), productoEnLista(), productoEnCompleta(), confirmar(), completarDosPeriodos()]);
await Promise.all([devolverARevisar(), buscarVenta(), primerDia(), historialCambios()]);
await Promise.all([pantallaCompleta(), compraCompleta(), ajusteConMotivo(), hojaYPreguntas(), obsequio(), borradores(), pasoEntreVendedores(), deshacerCarga(), repartoYAusentes()]);
await Promise.all([precioDeUnProducto(), marcaPR(), vendedorPorVendedor(), decisionesDeLaCarga(), listaConPromociones(), locales()]);
await Promise.all([versiones(), listaDudosa(), vendedorAtrasado(), efectoDeLista(), compararExcel(), elegirConExcel()]);
await Promise.all([archivoEnLaOtraVentana(), listaEnCargaDeVentas(), vendidosSinPrecio(), listaDespues(), variasListas(), listaYCorreccion(), archivosYFilas(), columnaPropia()]);
await navegador.close();
terminar('qa:registro', hallazgos, { medidas: { comprobaciones: pruebas } });

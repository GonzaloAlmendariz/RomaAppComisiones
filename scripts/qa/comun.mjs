// Librería común de los gates visuales: rutas, apertura con datos de demostración,
// espera de reposo y reporte. Salidas: 0 verde, 1 hallazgos, 2 infraestructura ausente.

import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { calcularPeriodo } from '../../src/domain/calculo.js';
import { datosDemo } from '../../src/domain/demo.js';
import { MODULOS } from '../../src/navigation.js';
import { separar } from '../../src/store/almacen.js';
import * as m from '../../src/store/mutators.js';
import { archivo, archivoDeComisiones, archivoDeLista, comunicadoConPromociones, conMarcaPR, DIFICIL, listaDelSiguiente, listaTitulada, porHoja, SEMANA_1, SEMANA_2 } from './excel.mjs';

export const BASE = process.env.QA_BASE ?? 'http://localhost:5183';
const PERIODO = '2026-09';
const ENTRE_ANIOS = '2027-01';

/** Opciones de línea de comandos comunes. */
export function opciones(argv = process.argv.slice(2)) {
  const o = { json: false, ruta: null, ancho: null, alto: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--json') o.json = true;
    else if (argv[i] === '--ruta') o.ruta = argv[++i];
    else if (argv[i] === '--ancho') o.ancho = Number(argv[++i]);
    else if (argv[i] === '--alto') o.alto = Number(argv[++i]);
  }
  return o;
}

/** Con el panel del ajuste abierto, deja una parte del descuento a cargo de la empresa. */
async function ajustarCompra(p) {
  await p.getByLabel('Descontar una parte').check();
  await p.getByLabel('Monto que se descuenta').fill('2,00');
  await p.getByLabel('Motivo', { exact: true }).fill('Autorizado por gerencia');
  await p.getByRole('button', { name: 'Guardar ajuste' }).click();
  await p.getByRole('button', { name: 'Cambiar el ajuste' }).waitFor();
}

/** Reemplaza los datos guardados en el navegador y vuelve a abrir la pantalla. */
export async function escribirDatos(p, datos) {
  const { general, periodos } = separar(datos);
  await p.evaluate(([generales, lista]) => new Promise((ok, no) => {
    const r = indexedDB.open('romaapp', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('piezas');
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction('piezas', 'readwrite');
      const piezas = t.objectStore('piezas');
      const previa = piezas.get('general');
      previa.onsuccess = () => {
        const revision = (previa.result?.revision ?? 0) + 1;
        piezas.clear();
        piezas.put({ datos: generales, revision, guardado: new Date().toISOString() }, 'general');
        for (const x of lista) piezas.put(x, `periodo:${x.id}`);
      };
      t.oncomplete = () => { r.result.close(); ok(); };
      t.onabort = () => no(t.error);
    };
  }), [general, [...periodos.values()]]);
  await p.reload({ waitUntil: 'networkidle' });
}

/**
 * Deja el periodo de ejemplo sin ventas por revisar y vuelve a abrir la pantalla. Los datos se preparan aquí y se
 * escriben en el almacén del navegador, así que sirve también con el build, donde no existen los archivos de src.
 * enviado: ya en visto bueno. respuestas: { código: estado }. reglas: confirmadas.
 */
export async function dejarRevisado(p, { enviado = false, respuestas = {}, reglas = false, sinRevisar = false } = {}) {
  const inicial = datosDemo(PERIODO);
  const periodoDe = (d) => d.periodos.find((x) => x.id === PERIODO);
  let datos = m.todos(
    ...calcularPeriodo(inicial, periodoDe(inicial)).lineas.filter((l) => !sinRevisar || l.observaciones.length).map((l) => m.marcarRevisada(PERIODO, l.id)),
    ...(reglas ? [m.confirmarReglas(PERIODO)] : []), ...(enviado ? [m.cambiarEstadoPeriodo(PERIODO, 'en-visto-bueno')] : []),
  )(inicial);
  for (const l of calcularPeriodo(datos, periodoDe(datos)).liquidaciones) {
    const estado = respuestas[l.codigoVendedor] ?? respuestas.todos;
    if (estado) datos = m.registrarVistoBueno(PERIODO, l.codigoVendedor, { estado, fecha: '2026-09-23', total: l.totalAPagar, ...(estado === 'recibido' ? {} : { nota: 'Falta la venta del 5 de setiembre.' }) })(datos);
  }
  await escribirDatos(p, datos);
}

/**
 * Periodo de ejemplo con todos los avisos previos al cierre: cuotas copiadas, un vendedor que vendía sin cuota, otro
 * que ingresó a mitad del periodo, saldos en contra y montos fuera de lo habitual. listos: solo a uno le falta revisar.
 * siguiente: el periodo que sigue ya está abierto y tiene ventas de un solo vendedor.
 */
export async function conAvisos(p, { listos = false, siguiente = false, enviado = false } = {}) {
  const inicial = datosDemo(PERIODO);
  const actual = inicial.periodos.at(-1);
  const pendiente = listos ? calcularPeriodo(inicial, actual).lineas.find((l) => l.codigoVendedor === '14' && l.estado === 'por-revisar').id : null;
  let datos = m.todos(
    ...(listos || enviado ? actual.lineas.filter((l) => l.id !== pendiente).map((l) => m.marcarRevisada(PERIODO, l.id)) : []),
    m.fijarMonto(PERIODO, '05', 'CELULAR', 420000), m.confirmarReglas(PERIODO),
    m.fijarNota(PERIODO, '05', 'CELULAR', 'Equipo nuevo, según contrato'),
    ...(enviado ? [m.cambiarEstadoPeriodo(PERIODO, 'en-visto-bueno')] : []),
  )(inicial);
  const cambiar = (id, cambio) => { datos = { ...datos, periodos: datos.periodos.map((x) => (x.id === id ? cambio(x) : x)) }; };
  const sinCuotaDe = (x, codigo) => ({ ...x.config, cuotas: Object.fromEntries(Object.entries(x.config.cuotas).filter(([c]) => c !== codigo)) });
  cambiar('2026-08', (x) => ({ ...x, config: sinCuotaDe(x, '14'), ajustesCuota: { 14: { sinCuota: true } }, lineas: x.lineas.filter((l) => l.codigoVendedor !== '09') }));
  cambiar(PERIODO, (x) => ({ ...x, config: sinCuotaDe(x, '14'), cuotasDe: '2026-08', lineas: x.lineas.filter((l) => l.codigoVendedor !== '09' || l.fecha >= '2026-09-07') }));
  datos = { ...datos, vendedores: datos.vendedores.map((v) => (v.codigo === '09' ? { ...v, fechaIngreso: null } : v)) };
  if (siguiente) {
    datos = m.abrirPeriodo('2026-10')(datos);
    const ventas = datosDemo('2026-10').periodos.at(-1).lineas.filter((l) => l.codigoVendedor === '05' && l.fecha <= '2026-10-05');
    cambiar('2026-10', (x) => ({ ...x, estado: 'en-revision', lineas: ventas }));
  }
  await escribirDatos(p, datos);
}

/** Abre la app en la práctica. */
const practicando = () => sessionStorage.setItem('romaapp:practica', '{}');

/**
 * Rutas del contrato de navegación más escenarios que solo existen al interactuar.
 * «preparar» se ejecuta en la página después de cargar; «antes», al empezar a cargarla.
 */
export function rutas() {
  const base = MODULOS.filter((m) => m.id !== 'configuracion' && !m.soloWeb).map((m) => ({ id: m.id, url: m.ruta }));
  const escenarios = [
    { id: 'vendedor-liquidacion', url: '/vendedores/02' },
    { id: 'vendedor-ventas', url: '/vendedores/02?vista=lineas' },
    { id: 'vendedor-ventas-busqueda', url: '/vendedores/02?vista=lineas&q=porcelanato' },
    {
      id: 'productos-sin-lista', url: '/carga',
      preparar: async (p) => {
        await p.getByRole('button', { name: 'Empezar con datos propios' }).click();
        await p.locator('.riel').getByRole('link', { name: 'Catálogo de productos' }).click();
        await p.locator('.vacio').getByRole('button', { name: 'Cargar lista de precios' }).waitFor();
      },
    },
    {
      id: 'revisar-revisada', url: '/revisar?obs=BAJO_PRECIO_MINIMO',
      preparar: async (p) => {
        await p.locator('tbody tr[data-index="0"]').click();
        const url = p.url();
        await p.getByRole('button', { name: 'Marcar como revisada' }).click();
        await p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
        await p.goto(url);
        await p.getByRole('button', { name: 'Quitar revisión' }).waitFor();
      },
    },
    {
      id: 'historial-con-cambios', url: '/revisar?obs=SIN_PRECIO_REAL',
      preparar: async (p) => {
        await p.locator('tbody tr[data-index="0"]').click();
        await p.getByRole('button', { name: 'Corregir montos' }).click();
        await p.getByLabel('Precio real', { exact: true }).fill('41,50');
        await p.getByRole('radio', { name: 'Solo en esta venta' }).check();
        await p.getByLabel('Motivo (opcional)').fill('Precio autorizado por jefatura');
        const corregida = p.url();
        await p.getByRole('button', { name: 'Guardar corrección' }).click();
        await p.locator('.aviso').waitFor();
        // La siguiente es otra venta de la misma compra: se espera a que quede elegida.
        await p.waitForFunction((u) => window.location.href !== u, corregida);
        await p.locator('.compra__producto--actual', { hasNotText: 'NUEVO NEGRO' }).waitFor();
        await p.getByRole('button', { name: 'Excluir venta' }).click();
        await p.locator('.aviso', { hasText: 'Excluiste' }).waitFor();
        await p.locator('.riel').getByRole('link', { name: 'Vendedores' }).click();
        await p.getByRole('tab', { name: 'Cuotas y descuentos' }).click();
        for (const [celda, monto] of [['0-3', '55'], ['1-3', '60'], ['1-0', '90000']]) await p.locator(`[data-celda="${celda}"]`).fill(monto);
        await p.locator('[data-celda="2-3"]').focus();
        await p.locator('.riel').getByRole('link', { name: 'Historial de cambios' }).click();
        await p.locator('tbody tr[data-index="3"]').waitFor();
        await p.getByRole('button', { name: 'Cerrar aviso' }).click().catch(() => {});
      },
    },
    { id: 'historial-sin-resultados', url: '/historial?q=zzz' },
    { id: 'vendedor-calculo', url: '/vendedores/21?vista=calculo' },
    { id: 'vendedor-calculo-negativo', url: '/vendedores/02?vista=calculo' },
    { id: 'vendedor-calculo-un-paso', url: '/vendedores/21?vista=calculo&paso=4' },
    {
      id: 'vendedor-calculo-venta', url: '/vendedores/05?vista=calculo',
      preparar: async (p) => { await p.locator('.calculo tbody tr[data-index="0"]').click(); },
    },
    { id: 'vendedor-retirado', url: '/vendedores/30' },
    { id: 'reportes-vendedor', url: '/reportes?vendedor=21' },
    { id: 'reportes-cerrado', url: '/reportes', periodo: '2026-08' },
    { id: 'reportes-revisado', url: '/reportes', preparar: (p) => dejarRevisado(p) },
    { id: 'reportes-visto-bueno', url: '/reportes', preparar: (p) => dejarRevisado(p, { enviado: true, respuestas: { '02': 'consulta', '05': 'recibido', 14: 'sin-respuesta' } }) },
    { id: 'inicio-visto-bueno', url: '/inicio', preparar: (p) => dejarRevisado(p, { enviado: true, respuestas: { '05': 'recibido' } }) },
    {
      id: 'panel-respuesta', url: '/reportes', dialogo: true,
      preparar: async (p) => {
        await dejarRevisado(p, { enviado: true });
        await p.getByRole('button', { name: /^Otra respuesta de/ }).first().click();
        await p.getByRole('dialog').waitFor();
      },
    },
    { id: 'inicio-avisos', url: '/inicio', preparar: (p) => conAvisos(p) },
    { id: 'inicio-dos-periodos', url: '/inicio', periodo: '2026-10', preparar: (p) => conAvisos(p, { listos: true, siguiente: true }) },
    {
      id: 'inicio-sin-terminar', url: '/vendedores/05?editar=descuentos',
      preparar: async (p) => {
        await p.getByLabel('Descuento por celular', { exact: true }).fill('77');
        await p.keyboard.press('Escape');
        await p.locator('.panel').waitFor({ state: 'detached' });
        await p.locator('.riel').getByRole('link', { name: 'Inicio' }).click();
        await p.getByRole('region', { name: 'Trabajo sin terminar' }).waitFor();
      },
    },
    {
      id: 'carga-periodo-cerrado', url: '/carga',
      preparar: async (p) => {
        await p.setInputFiles('.zona-archivo input', archivo('agosto.xlsx', [{ ...SEMANA_1[0], NroDoc: '0009001', Fecha: '10/08/2026', cdVend: '21', NOMBRE_VENDEDOR: 'ROSA MEDINA PAZ' }]));
        await p.locator('.diferencias').waitFor();
      },
    },
    { id: 'montos-avisos', url: '/vendedores?vista=montos', preparar: (p) => conAvisos(p) },
    {
      id: 'montos-fecha-ingreso', url: '/vendedores?vista=montos',
      preparar: async (p) => { await conAvisos(p); await p.getByRole('button', { name: 'Sí, poner la fecha' }).click(); },
    },
    { id: 'reportes-avisos', url: '/reportes', preparar: (p) => conAvisos(p, { listos: true }) },
    { id: 'vendedor-nota', url: '/vendedores/05', preparar: (p) => conAvisos(p) },
    { id: 'panel-descuentos-nota', url: '/vendedores/05?editar=descuentos', dialogo: true, preparar: (p) => conAvisos(p) },
    {
      id: 'panel-cierre', url: '/reportes', dialogo: true,
      preparar: async (p) => {
        await dejarRevisado(p, { enviado: true, respuestas: { todos: 'recibido' }, reglas: true, sinRevisar: true });
        await p.getByRole('button', { name: 'Cerrar periodo' }).click();
        await p.getByRole('dialog').waitFor();
      },
    },
    {
      id: 'revisar-detalle', url: '/revisar',
      preparar: async (p) => { await p.locator('tbody tr[data-index="0"]').click(); },
    },
    {
      id: 'revisar-corregir', url: '/revisar?obs=SIN_PRECIO_REAL',
      preparar: async (p) => {
        await p.locator('tbody tr[data-index="0"]').click();
        await p.getByRole('button', { name: 'Corregir montos' }).click();
        await p.getByLabel('Precio real', { exact: true }).fill('4095');
      },
    },
    {
      id: 'revisar-borrador', url: '/revisar',
      preparar: async (p) => {
        await p.locator('tbody tr[data-index="0"]').click();
        await p.getByRole('button', { name: 'Dejar en consulta' }).click();
        await p.getByLabel('Pregunta', { exact: true }).fill('¿La boleta se corrigió después del 9 de setiembre?');
        await p.keyboard.press('Escape');
        await p.locator('.borrador').waitFor();
      },
    },
    {
      id: 'completa-borrador', url: '/revisar',
      preparar: async (p) => {
        await p.locator('tbody tr[data-index="0"]').click();
        await p.getByRole('button', { name: 'Dejar en consulta' }).click();
        await p.getByLabel('Pregunta', { exact: true }).fill('¿La boleta se corrigió después del 9 de setiembre?');
        await p.getByRole('button', { name: 'Ver en pantalla completa' }).click();
        await p.locator('.caso .borrador').waitFor();
      },
    },
    {
      id: 'completa-escribiendo', url: '/revisar?vista=completa',
      preparar: async (p) => {
        await p.getByRole('button', { name: 'Dejar en consulta' }).click();
        await p.getByLabel('Pregunta', { exact: true }).fill('¿Quién aprobó este precio?');
      },
    },
    { id: 'completa', url: '/revisar?vista=completa' },
    { id: 'completa-detalle', url: '/revisar?vista=completa', dialogo: true, preparar: async (p) => { await p.getByRole('button', { name: 'Ver todo el detalle' }).click(); await p.locator('.hoja__detalle').waitFor(); } },
    ...[['pago', 'Pago al vendedor'], ['calculo', 'Cálculo'], ['decisiones', 'Decisiones anteriores'], ['datos', 'Datos de la venta']].map(([id, tema]) => ({
      id: `completa-detalle-${id}`, dialogo: true, url: `/revisar?vista=completa&linea=${encodeURIComponent('003|FT|F001|0001045|9100012|1')}`,
      preparar: async (p) => { await p.getByRole('button', { name: 'Ver todo el detalle' }).click(); await p.locator('.hoja__detalle .segmentado').getByText(tema, { exact: true }).click(); },
    })),
    { id: 'completa-minimo', url: `/revisar?vista=completa&linea=${encodeURIComponent('003|FT|F001|0001038|9100001|1')}` },
    ...[
      ['pregunta-ideas', 'Preguntar sobre esta compra', ''], ['pregunta-porque', 'Preguntar sobre esta compra', 'por qué queda así'], ['pregunta-comision', 'Preguntar sobre esta compra', 'por qué la comisión es cero'],
      ['pregunta-cubre', 'Preguntar sobre esta compra', 'qué cubre la diferencia'], ['pregunta-boletas', 'Preguntar sobre esta compra', 'cuánto suma cada boleta'], ['pregunta-otras', 'Preguntar sobre esta compra', 'tiene otras compras'], ['pregunta-datos', 'Preguntar sobre esta compra', 'cómo se pagó'], ['pregunta-nada', 'Preguntar sobre esta compra', 'xilofono'],
      ['pregunta-estado', 'Preguntar sobre esta compra', 'está bien esta compra'], ['pregunta-cuota', 'Preguntar sobre esta compra', 'cuánto le falta para la cuota'], ['pregunta-supuesto', 'Preguntar sobre esta compra', 'qué pasa si llega a la cuota'], ['pregunta-rebaja', 'Preguntar sobre esta compra', 'cuánto descuento tuvo el cliente'],
      ['buscador-ejemplos', 'Buscar en el periodo', ''], ['buscador-quien', 'Buscar en el periodo', 'quién vendió por debajo del precio real'], ['buscador-ventas', 'Buscar en el periodo', 'compras de luis que no se compensan'],
      ['buscador-precio', 'Buscar en el periodo', 'a qué precio se vendió el porcelanato'], ['buscador-nada', 'Buscar en el periodo', 'cómo corrijo un xilofono'],
    ].map(([id, boton, texto]) => ({
      id, url: '/revisar?vista=completa', dialogo: true,
      preparar: async (p) => { await p.getByRole('button', { name: boton }).click(); await p.locator('.panel input[type=search]').fill(texto); await p.waitForTimeout(400); },
    })),
    {
      id: 'completa-unir', url: '/revisar?vista=completa&obs=SOBREPRECIO_NEGATIVO', dialogo: true,
      preparar: async (p) => { await p.getByRole('button', { name: 'Unir con otra compra' }).click(); await p.locator('.unir-compra__opcion').last().click(); await p.getByRole('button', { name: 'Unir compras' }).click(); },
    },
    ...[
      ['ajuste-abierto', async (p) => { await p.getByLabel('Descontar una parte').check(); }],
      ['ajuste-error', async (p) => { await p.getByLabel('No descontar').check(); await p.getByRole('button', { name: 'Guardar ajuste' }).click(); }],
      ['ajuste-guardado', ajustarCompra, false],
      ['cambios-compra', async (p) => { await ajustarCompra(p); await p.getByRole('button', { name: '1 cambio' }).click(); await p.locator('.cambios').waitFor(); }],
    ].map(([id, preparar, dialogo = true]) => ({
      id, url: `/revisar?vista=completa&linea=${encodeURIComponent('010|BV|B001|0001019|9100002|1')}`, dialogo,
      preparar: async (p) => { await p.getByRole('button', { name: 'Ajustar el descuento' }).click(); await preparar(p); },
    })),
    {
      id: 'historial-motivo', url: '/revisar?obs=SOBREPRECIO_NEGATIVO',
      preparar: async (p) => {
        await p.locator('tbody tr[data-index="0"]').click();
        await p.getByRole('button', { name: 'Excluir venta' }).click();
        await p.locator('.aviso', { hasText: 'Excluiste' }).waitFor();
        await p.getByRole('link', { name: 'Historial de cambios' }).click();
        await p.locator('.historial').getByRole('button', { name: 'Anotar motivo' }).first().click(); await p.locator('.historial').getByLabel('Motivo', { exact: true }).fill('El cliente pidió otra boleta');
      },
    },
    {
      id: 'revisar-compra', url: '/revisar?obs=SOBREPRECIO_NEGATIVO',
      preparar: async (p) => { await p.locator('tbody tr[data-index="0"]').click(); await p.locator('.inspector .compra__resultado').waitFor(); },
    },
    {
      id: 'revisar-producto', url: '/revisar?obs=SOBREPRECIO_NEGATIVO', dialogo: true,
      preparar: async (p) => { await p.locator('tbody tr[data-index="0"]').click(); await p.getByRole('button', { name: 'Editar producto' }).click(); await p.locator('.panel').waitFor(); },
    },
    { id: 'completa-precio-cero', url: '/revisar?vista=completa&obs=PRECIO_CERO' },
    { id: 'completa-bajo-precio', url: '/revisar?vista=completa&obs=SOBREPRECIO_NEGATIVO' },
    {
      id: 'practica-boleta-devuelta', url: '/revisar?obs=NOTA_DE_CREDITO', antes: practicando,
      preparar: async (p) => { await p.locator('tbody tr[data-index="0"]').click(); await p.locator('.inspector .compra__resultado').waitFor(); },
    },
    { id: 'completa-sin-precio', url: '/revisar?vista=completa&obs=SIN_PRECIO_REAL' },
    { id: 'completa-nota-credito', url: '/revisar?vista=completa&obs=NOTA_DE_CREDITO' },
    { id: 'completa-cerrado', url: '/revisar?vista=completa', periodo: '2026-08' },
    {
      id: 'completa-corregir', url: '/revisar?vista=completa&obs=SIN_COMISION_CONFIGURADA',
      preparar: async (p) => {
        await p.getByRole('button', { name: 'Corregir montos' }).click();
        await p.getByLabel('Comisión 1 por unidad', { exact: true }).fill('5');
      },
    },
    {
      id: 'completa-decidida', url: '/revisar?vista=completa',
      preparar: async (p) => {
        await p.getByRole('button', { name: 'Excluir venta' }).click();
        await p.locator('.hoja__fila', { hasText: 'Excluido' }).locator('a').click();
        await p.getByRole('button', { name: /[Ii]ncluir/ }).waitFor();
      },
    },
    {
      id: 'completa-fin-vendedor', url: '/revisar?vista=completa&obs=VENDEDOR_DESCONOCIDO',
      preparar: async (p) => { await p.getByRole('button', { name: 'Compra siguiente' }).click(); await p.locator('.caso-cierre').waitFor(); },
    },
    { id: 'montos', url: '/vendedores?vista=montos' },
    {
      id: 'montos-errores', url: '/vendedores?vista=montos',
      preparar: async (p) => { await p.locator('[data-celda="0-3"]').fill('cuarenta'); await p.locator('[data-celda="1-3"]').focus(); },
    },
    { id: 'montos-cerrado', url: '/vendedores?vista=montos', periodo: '2026-08' },
    { id: 'comparar-excel', url: '/vendedores?vista=comparar' },
    { id: 'practica-comparar', url: '/vendedores?vista=comparar&ejemplo=1', antes: practicando },
    {
      id: 'practica-comparar-detalle', url: '/vendedores?vista=comparar&ejemplo=1', dialogo: true, antes: practicando,
      preparar: async (p) => { await p.locator('[data-recorrido="comparar-tabla"] tbody tr', { hasText: '2 diferencias' }).click(); await p.locator('.panel .lado__resultado', { hasText: 'S/' }).first().waitFor(); await p.locator('.panel summary').first().click(); },
    },
    { id: 'practica-comparar-motivos', url: '/vendedores?vista=comparar&ejemplo=1&por=motivo', antes: practicando },
    { id: 'practica-comparar-motivo', url: '/vendedores?vista=comparar&ejemplo=1&por=motivo&motivo=provis', dialogo: true, antes: practicando },
    { id: 'periodo-cerrado', url: '/resumen', periodo: '2026-08' },
    { id: 'inicio-cerrado', url: '/inicio', periodo: '2026-08' },
    { id: 'inicio-sin-nombre', url: '/inicio', antes: () => localStorage.setItem('romaapp:perfil', JSON.stringify({ nombre: '', presentacion: false })) },
    { id: 'practica-guia', url: '/guia', antes: practicando },
    { id: 'guia-tarea', url: '/guia?tarea=revisar-venta' },
    { id: 'guia-sin-resultados', url: '/guia?q=zzz' },
    { id: 'guia-clara', url: '/guia?q=salió de vacaciones' },
    { id: 'guia-duda', url: '/guia?q=cambiar mi nombre&desde=/productos' },
    { id: 'guia-no-se-puede', url: '/guia?tarea=cerrar-periodo&desde=/reportes' },
    { id: 'practica-inicio', url: '/inicio', antes: practicando },
    { id: 'practica-revisar', url: '/revisar', antes: practicando },
    { id: 'practica-bajo-precio', url: '/revisar?obs=SOBREPRECIO_NEGATIVO&vendedor=02', antes: practicando },
    { id: 'practica-devoluciones', url: '/revisar?obs=NOTA_DE_CREDITO', antes: practicando },
    { id: 'practica-posibles-provis', url: '/vendedores/09?vista=lineas&estado=posibles-provis', antes: practicando },
    {
      id: 'practica-cliente-excluido', url: '/revisar?obs=CLIENTE_EXCLUIDO', antes: practicando,
      preparar: async (p) => { await p.locator('tbody tr[data-index="0"]').click(); await p.getByRole('button', { name: 'Anotar motivo' }).click(); },
    },
    { id: 'practica-completa-cliente', url: '/revisar?vista=completa&obs=CLIENTE_EXCLUIDO', antes: practicando },
    { id: 'practica-completa', url: '/revisar?vista=completa', antes: practicando },
    { id: 'practica-carga', url: '/carga?ejemplo=1', antes: practicando },
    { id: 'practica-datos', url: '/configuracion/datos', antes: practicando },
    { id: 'bienvenida', url: '/inicio', dialogo: true, antes: () => localStorage.removeItem('romaapp:bienvenida') },
    {
      id: 'bienvenida-guia', url: '/inicio', dialogo: true, antes: () => localStorage.removeItem('romaapp:bienvenida'),
      preparar: async (p) => { await p.getByRole('button', { name: 'Continuar' }).click(); await p.getByRole('button', { name: 'Ver la guía de uso' }).waitFor(); },
    },
    // Un periodo entre dos años tiene el nombre más largo. Sin ventas y con ellas.
    ...[...base, { id: 'montos', url: '/vendedores?vista=montos' }].flatMap(({ id, url }) => [
      { id: `sin-ventas-${id}`, url, periodo: ENTRE_ANIOS, preparar: (p) => escribirDatos(p, m.empezarConDatosPropios(ENTRE_ANIOS)()) },
      { id: `entre-anios-${id}`, url, periodo: ENTRE_ANIOS, preparar: (p) => escribirDatos(p, datosDemo(ENTRE_ANIOS)) },
    ]),
    { id: 'panel-descuentos', url: '/vendedores/02?editar=descuentos', dialogo: true },
    {
      id: 'panel-borrador', url: '/vendedores/02?editar=descuentos', dialogo: true,
      preparar: async (p) => { await p.locator('.panel input').first().fill('42'); await p.reload(); await p.locator('.borrador-aviso').waitFor(); },
    },
    { id: 'panel-cuota', url: '/vendedores/14?editar=cuota', dialogo: true },
    { id: 'panel-cuota-vacaciones', url: '/vendedores/21?editar=cuota', dialogo: true },
    { id: 'panel-vendedor', url: '/configuracion/vendedores?editar=05', dialogo: true },
    { id: 'panel-vendedor-nuevo', url: '/configuracion/vendedores?nuevo=1', dialogo: true },
    { id: 'panel-local', url: '/configuracion/locales?editar=local-1', dialogo: true },
    { id: 'panel-local-nuevo', url: '/configuracion/locales?nuevo=1', dialogo: true },
    { id: 'panel-propuesta-locales', url: '/configuracion/locales?propuesta=1', dialogo: true },
    { id: 'locales-sin-resultados', url: '/configuracion/locales?q=zzz' },
    { id: 'ficha-producto', url: '/productos?producto=9100001' },
    { id: 'ficha-producto-pendiente', url: '/productos?producto=9100018&filtro=sin-comision' },
    { id: 'ficha-producto-cerrado', url: '/productos?producto=9100001', periodo: '2026-08' },
    {
      id: 'productos-listas', url: '/productos',
      preparar: async (p) => { await p.locator('.lista-cabecera summary').click(); },
    },
    { id: 'productos-sin-resultados', url: '/productos?q=zzz&filtro=con-ventas' },
    { id: 'panel-producto', url: '/productos?editar=9100001', dialogo: true },
    {
      id: 'carga-comparacion', url: '/carga',
      preparar: async (p) => {
        await p.setInputFiles('.zona-archivo input', archivo('semana-1.xlsx', SEMANA_1));
        await p.locator('.carga__acciones .boton--primario').click();
        await p.setInputFiles('.zona-archivo input', archivo('semana-2.xlsx', SEMANA_2));
        await p.locator('.resumen-cambios').waitFor();
      },
    },
    {
      id: 'carga-informacion', url: '/carga',
      preparar: async (p) => {
        await p.setInputFiles('.zona-archivo input', archivo('semana-1.xlsx', [...SEMANA_1, { ...SEMANA_1[0], NroDoc: '0000009', Precio: 17, Total: 170 }]));
        await p.locator('.carga__acciones .boton--primario').click();
        await p.getByRole('button', { name: /de esta carga/ }).waitFor();
      },
    },
    {
      id: 'carga-historial', url: '/carga',
      preparar: async (p) => {
        for (let i = 1; i <= 6; i += 1) {
          await p.setInputFiles('.zona-archivo input', archivo(`ventas-${i}.xlsx`, [{ ...SEMANA_1[0], NroDoc: `000010${i}` }]));
          await p.locator('.carga__acciones .boton--primario').click();
          await p.locator('[data-recorrido="carga-anteriores"] tbody').getByText(`ventas-${i}.xlsx`).waitFor();
        }
      },
    },
    {
      id: 'revisar-ausente', url: '/carga',
      preparar: async (p) => {
        for (const [nombre, ventas] of [['semana-1.xlsx', [...SEMANA_1, { ...SEMANA_1[0], NroDoc: '0000019', cdVend: '88', NOMBRE_VENDEDOR: 'ELENA RIOS CAMPOS' }, { ...SEMANA_1[0], NroDoc: '0000018', cdVend: '88', NOMBRE_VENDEDOR: 'ELENA RIOS CAMPOS' }]],
          ['semana-2.xlsx', [{ ...SEMANA_1[0], NroDoc: '0000018', cdVend: '88', NOMBRE_VENDEDOR: 'ELENA RIOS CAMPOS' }]]]) {
          await p.setInputFiles('.zona-archivo input', archivo(nombre, ventas));
          await p.locator('.resumen-cambios').waitFor();
          await p.locator('.carga__acciones .boton--primario').click();
          await p.locator('[data-recorrido="carga-anteriores"] tbody').getByText(nombre).waitFor();
        }
        await p.getByRole('button', { name: /ventas? de esta carga/ }).click();
        await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
        await p.locator('.inspector').waitFor();
      },
    },
    {
      id: 'panel-deshacer-carga', url: '/carga',
      preparar: async (p) => {
        const historial = p.locator('[data-recorrido="carga-anteriores"] tbody');
        const cargar = async (nombre, ventas) => {
          await p.setInputFiles('.zona-archivo input', archivo(nombre, ventas));
          await p.locator('.efecto').waitFor();
          if (nombre === 'semana-2.xlsx') await p.getByRole('switch', { name: /del 22 de setiembre/ }).click();
          if (nombre === 'semana-2.xlsx') await p.locator('.segmentado').getByText('Excluir', { exact: true }).click();
          await p.locator('.carga__acciones .boton--primario').click();
          await historial.getByText(nombre).waitFor();
        };
        await cargar('semana-1.xlsx', SEMANA_1);
        await cargar('semana-2.xlsx', [...SEMANA_2, { ...SEMANA_1[0], NroDoc: '0000019', Precio: 17, Total: 170 }]);
        await p.getByRole('button', { name: /ventas? de esta carga/ }).click();
        await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
        await p.getByRole('button', { name: 'Marcar como revisada' }).click();
        await p.locator('.riel').getByRole('link', { name: /Carga de ventas/ }).click();
        await p.getByRole('button', { name: 'Deshacer la carga de semana-2.xlsx' }).click();
        await p.locator('.panel .efecto').waitFor();
        // El botón está abajo: al pulsarlo, la página queda desplazada bajo el panel.
        await p.locator('.pagina').evaluate((e) => { e.scrollTop = 0; });
      },
    },
    {
      id: 'revisar-consulta', url: '/revisar?obs=BAJO_PRECIO_MINIMO',
      preparar: async (p) => {
        await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
        await p.getByRole('button', { name: 'Dejar en consulta' }).click();
        await p.getByLabel('Pregunta', { exact: true }).waitFor();
      },
    },
    {
      id: 'revisar-en-consulta', url: '/revisar?obs=SOBREPRECIO_NEGATIVO',
      preparar: async (p) => {
        await p.getByRole('table', { name: 'Compras por revisar' }).locator('tbody tr[data-index="0"]').click();
        await p.getByRole('button', { name: 'Dejar en consulta' }).click();
        const venta = new URL(p.url()).searchParams.get('linea');
        await p.getByRole('button', { name: 'Guardar consulta' }).click();
        // Cuando se pasa a otro producto de la compra, se vuelve al que quedó en consulta.
        await p.waitForURL((u) => u.searchParams.get('linea') !== venta);
        await p.locator(`.compra__producto[data-venta="${venta}"] a`).click();
        await p.getByLabel('Respuesta').waitFor();
      },
    },
    {
      id: 'carga-archivos', url: '/carga',
      preparar: async (p) => {
        await p.setInputFiles('.zona-archivo input', [archivo('ana.xlsx', [SEMANA_1[0]]), archivo('luis.xlsx', [SEMANA_1[1], { ...SEMANA_1[2], NroDoc: '0000099', Cantidad: 'veinte' }]), { name: 'notas.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('nada') }]);
        await p.locator('.resumen-cambios').waitFor();
      },
    },
    {
      id: 'carga-columnas', url: '/carga',
      preparar: async (p) => {
        const filas = SEMANA_1.map(({ cdVend, ...v }) => ({ ...v, Tienda: cdVend }));
        await p.setInputFiles('.zona-archivo input', archivo('propia.xlsx', filas, Object.keys(filas[0])));
        await p.locator('[data-recorrido="carga-columnas"]').waitFor();
      },
    },
    {
      id: 'carga-errores', url: '/carga',
      preparar: async (p) => {
        await p.setInputFiles('.zona-archivo input', archivo('con-errores.xlsx', [SEMANA_1[0], { ...SEMANA_1[1], Cantidad: 'veinte' }]));
        await p.locator('.tabla-cambios').waitFor();
      },
    },
    {
      id: 'carga-avisos', url: '/carga',
      preparar: async (p) => {
        await p.getByRole('button', { name: 'Empezar con datos propios' }).click();
        await p.locator('.selector-periodo__boton').waitFor();
        await p.goto(`${new URL(p.url()).origin}/carga?periodo=2026-09`);
        await p.setInputFiles('.zona-archivo input', archivo('semana-1.xlsx', SEMANA_1));
        const abrir = p.getByRole('button', { name: 'Abrir periodo' });
        await p.locator('.resumen-cambios').waitFor();
        if (await abrir.count()) await abrir.click();
        await p.locator('.carga__acciones .boton--primario').click();
        await p.locator('.informacion').waitFor();
        await p.setInputFiles('.zona-archivo input', archivo('unidas.xlsx', DIFICIL));
        await p.locator('.resumen-cambios').waitFor();
      },
    },
    {
      id: 'panel-lista-dudosa', url: '/productos?actualizar=1',
      preparar: async (p) => {
        await p.setInputFiles('.panel .zona-archivo input', archivoDeLista('lista-60.xlsx'));
        await p.locator('.resumen-cambios').waitFor();
      },
    },
    { id: 'carga-cerrado', url: '/carga', periodo: '2026-08' },
    { id: 'panel-restaurar', url: '/configuracion/datos?restaurar=1', dialogo: true },
    {
      id: 'panel-lista-inicial', url: '/productos?inicial=1', dialogo: true,
      preparar: async (p) => {
        await p.setInputFiles('.panel .zona-archivo input', archivoDeComisiones('comisiones.xlsx'));
        await p.locator('.resumen-cambios').waitFor();
      },
    },
    { id: 'panel-lista', url: '/productos?actualizar=1', dialogo: true },
    {
      id: 'listas-aplicadas', url: '/productos',
      preparar: async (p) => { await p.locator('[data-recorrido="listas-con-fecha"] summary').click(); },
    },
    { id: 'listas-de-precios', url: '/productos?vista=listas' },
    { id: 'listas-de-precios-cerrado', url: '/productos?vista=listas&meses=12', periodo: '2026-08' },
    { id: 'panel-editar-lista', url: '/productos?vista=listas&editarLista=lista-1', dialogo: true },
    {
      id: 'panel-lista-en-dos', url: '/productos?actualizar=1', panel: true, // un producto de la lista está en otra
      preparar: async (p) => { await p.setInputFiles('.panel .zona-archivo input', await listaTitulada('comunicado 98.xlsx', 'LISTA GENERAL', [['9100009', 'PEGAMENTO 25KG DEMO GRIS', 16, 19], ['9900001', 'NUEVO DEMO', 5, 6]])); await p.locator('.panel').getByLabel('Rige desde').fill('2026-09-10'); await p.locator('[data-recorrido="lista-repetidos"]').waitFor(); },
    },
    {
      id: 'panel-quitar-lista', url: '/productos', dialogo: true,
      preparar: async (p) => { await p.locator('[data-recorrido="listas-con-fecha"] summary').click(); await p.getByRole('button', { name: /^Quitar / }).first().click(); await p.locator('.panel .efecto').waitFor(); },
    },
    {
      id: 'panel-lista-posterior', url: '/productos?actualizar=1', panel: true,
      preparar: async (p) => { await p.setInputFiles('.panel .zona-archivo input', listaDelSiguiente()); await p.locator('.panel').getByLabel('Rige desde').fill('2026-09-25'); await p.getByText('Todavía no está abierto').waitFor(); },
    },
    {
      id: 'carga-por-vendedor', url: '/carga',
      preparar: async (p) => { await p.setInputFiles('.zona-archivo input', await porHoja()); await p.locator('.resumen-cambios').waitFor(); },
    },
    {
      id: 'carga-marca-pr', url: '/carga',
      preparar: async (p) => { await p.setInputFiles('.zona-archivo input', await conMarcaPR()); await p.locator('[data-recorrido="carga-provis"] summary').click(); },
    },
    {
      id: 'panel-lista-promociones', url: '/productos?actualizar=1',
      preparar: async (p) => { await p.setInputFiles('.panel .zona-archivo input', await comunicadoConPromociones()); await p.locator('.resumen-cambios').waitFor(); await p.locator('.panel summary', { hasText: 'promociones no se aplican' }).click(); },
    },
    {
      id: 'panel-producto-cambio', url: '/productos?editar=9100001', dialogo: true,
      preparar: async (p) => { await p.locator('.panel').getByText('El precio cambió desde una fecha').click(); await p.locator('.panel').getByLabel('Precio público (P3)').fill('99,90'); },
    },
    { id: 'panel-formato-ventas', url: '/carga?formato=ventas', dialogo: true },
    { id: 'panel-formato-precios', url: '/carga?formato=precios', dialogo: true },
    { id: 'panel-formato-cuotas', url: '/carga?formato=cuotas', dialogo: true },
    {
      id: 'panel-lista-formato', url: '/productos?actualizar=1',
      preparar: async (p) => { await p.locator('.detalle-plegable--formato summary').click(); },
    },
  ];
  return [...base, ...escenarios];
}

/** Mide varias vistas a la vez: casi todo el tiempo de un gate es esperar a que la página quede quieta. */
export async function enParalelo(lista, medir, aLaVez = 4) {
  const pendientes = [...lista];
  await Promise.all(Array.from({ length: aLaVez }, async () => {
    while (pendientes.length) await medir(pendientes.shift());
  }));
}

export async function hayServidor() {
  try {
    const r = await fetch(`${BASE}/`);
    return r.ok;
  } catch {
    return false;
  }
}

// Sin idioma en el sistema, como en algunos contenedores, Chromium no admite tildes en el nombre de una
// descarga y la guarda como "download". En un equipo de escritorio no ocurre.
const { LC_ALL, LC_CTYPE, LANG } = process.env;
const env = process.platform === 'linux' && !(LC_ALL || LC_CTYPE || LANG) ? { ...process.env, LC_ALL: 'C.UTF-8' } : process.env;

/** Abre Chromium; en la nube, donde hay uno preinstalado de otra versión, usa ese. */
export async function lanzarChromium() {
  try {
    return await chromium.launch({ env });
  } catch (e) {
    const respaldo = process.env.QA_CHROMIUM ?? '/opt/pw-browsers/chromium';
    if (existsSync(respaldo)) return chromium.launch({ executablePath: respaldo, env });
    throw e;
  }
}

/** Abre el navegador o termina con código 2 si no hay servidor o navegador. */
export async function iniciar() {
  if (!(await hayServidor())) {
    console.error(`Sin servidor en ${BASE}. Levanta la app con «npm run dev».`);
    process.exit(2);
  }
  try {
    return await lanzarChromium();
  } catch (e) {
    console.error(`No se pudo abrir Chromium: ${e.message.split('\n')[0]}`);
    process.exit(2);
  }
}

/** Abre una ruta en un contexto limpio, con datos de demostración y sin presentación de entrada. */
export async function abrir(navegador, ruta, { ancho = 1440, alto = 900, movimiento = 'reduce' } = {}) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: alto }, reducedMotion: movimiento, locale: 'es-PE' });
  await contexto.addInitScript(() => {
    sessionStorage.setItem('romaapp:presentacion-vista', '1');
    localStorage.setItem('romaapp:perfil', JSON.stringify({ nombre: 'Marta Rojas', cargo: 'responsable', presentacion: false }));
    localStorage.setItem('romaapp:bienvenida', 'vista');
  });
  if (ruta.antes) await contexto.addInitScript(ruta.antes);
  const pagina = await contexto.newPage();
  const errores = [];
  pagina.on('pageerror', (e) => errores.push(e.message));
  pagina.on('console', (m) => { if (m.type() === 'error') errores.push(m.text()); });
  const sep = ruta.url.includes('?') ? '&' : '?';
  await pagina.goto(`${BASE}${ruta.url}${sep}periodo=${ruta.periodo ?? PERIODO}`, { waitUntil: 'networkidle' });
  await pagina.mouse.move(0, 0);
  await reposo(pagina);
  if (ruta.preparar) { await ruta.preparar(pagina); await reposo(pagina); }
  await pagina.mouse.move(0, 0);
  return { pagina, contexto, errores };
}

/** Espera a que la página quede quieta: espera corta y luego animaciones finitas terminadas (tope 3 s). */
export async function reposo(pagina) {
  await pagina.waitForTimeout(700);
  await pagina.waitForFunction(() => document.getAnimations()
    .filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming?.().endTime)).length === 0,
  null, { timeout: 3000 }).catch(() => {});
}

/** Imprime el resultado y sale con el código que corresponde. */
export function terminar(nombre, hallazgos, { json = false, medidas = {} } = {}) {
  if (json) {
    console.log(JSON.stringify({ gate: nombre, hallazgos, medidas }, null, 2));
  } else if (!hallazgos.length) {
    console.log(`${nombre}: sin hallazgos. ${Object.entries(medidas).map(([k, v]) => `${k}: ${v}`).join(', ')}`);
  } else {
    const porTipo = {};
    for (const h of hallazgos) porTipo[h.tipo] = (porTipo[h.tipo] ?? 0) + 1;
    console.log(`${nombre}: ${hallazgos.length} hallazgo(s). ${Object.entries(porTipo).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    for (const h of hallazgos.slice(0, 60)) console.log(`  [${h.tipo}] ${h.ruta}${h.viewport ? ` ${h.viewport}` : ''}: ${h.detalle}`);
    if (hallazgos.length > 60) console.log(`  y ${hallazgos.length - 60} más (usa --json para verlos todos)`);
  }
  process.exit(hallazgos.length ? 1 : 0);
}

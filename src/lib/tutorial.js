// Tutorial por tareas: cómo se hace en la app cada tarea que la encargada ya conoce. Se sigue sobre el
// mes de práctica (src/domain/practica.js), así que los pasos pueden cambiar datos sin riesgo.
// Para sumar una tarea, basta con agregarla aquí:
//   sirve(c)   si el mes de práctica, como está ahora, permite hacerla. Si no, se prepara uno nuevo
//   momento    en qué momento del mes empieza ese mes nuevo (MOMENTO). Por defecto, con ventas por revisar
// Un paso tiene:
//   modulo y consulta(c)  pantalla que se abre si el elemento aún no está a la vista
//   en                    elemento que se señala (data-recorrido)
//   pulsar                control que hace aparecer ese elemento, si no tiene dirección propia
// Si la persona hace lo que dice el paso y aparece el elemento siguiente, el tutorial avanza solo.

import { calcularPeriodo, ESTADO_LINEA } from '../domain/calculo.js';
import { situacionDelCierre } from '../domain/cierre.js';
import { SERIE_EJEMPLO } from '../domain/ejemplo.js';
import { datosPractica, MOMENTO } from '../domain/practica.js';

/** Lo que los pasos necesitan saber de un periodo. */
export function contextoTutorial(datos, periodo) {
  const calculo = calcularPeriodo(datos, periodo);
  const s = situacionDelCierre(periodo, calculo);
  return {
    periodo: periodo.id,
    abierto: periodo.estado !== 'cerrado',
    enviado: periodo.estado === 'en-visto-bueno',
    ventas: calculo.lineas.length,
    venta: calculo.lineas.find((l) => l.estado === ESTADO_LINEA.POR_REVISAR)?.id ?? null,
    vendedor: calculo.liquidaciones[0]?.codigoVendedor ?? null,
    ejemploCargado: periodo.lineas.some((l) => l.serie === SERIE_EJEMPLO),
    revisado: s.revisado,
    listo: s.listo,
  };
}

/**
 * Dónde se hace la tarea: el periodo a la vista si sirve, otro del mes de práctica o uno nuevo.
 * @returns {{ c, nuevos }} nuevos: datos que hay que poner antes de empezar, o null
 */
export function prepararTarea(tarea, datos, idPeriodo) {
  const [vista, otros] = [datos.periodos.filter((p) => p.id === idPeriodo), datos.periodos.filter((p) => p.id !== idPeriodo).reverse()];
  for (const p of [...vista, ...otros]) {
    const c = contextoTutorial(datos, p);
    if (!tarea.sirve || tarea.sirve(c)) return { c, nuevos: null };
  }
  const nuevos = datosPractica(tarea.momento);
  return { c: contextoTutorial(nuevos, nuevos.periodos.at(-1)), nuevos };
}

const conVentas = (c) => c.abierto && c.ventas > 0;
const conVenta = (c) => c.abierto && Boolean(c.venta);

export const GRUPOS_TUTORIAL = [
  { id: 'llegada', nombre: 'Cuando llega información' },
  { id: 'revision', nombre: 'Mientras revisas las ventas' },
  { id: 'liquidacion', nombre: 'Para armar las liquidaciones' },
  { id: 'cierre', nombre: 'Al empezar y al terminar un periodo' },
];

export const TAREAS_TUTORIAL = [
  {
    id: 'cargar-ventas', grupo: 'llegada', titulo: 'Cargar las ventas de SIEERP', resumen: 'Eliges el Excel descargado y la app separa lo nuevo de lo que ya estaba.', sirve: (c) => conVentas(c) && !c.ejemploCargado,
    pasos: [
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Elige el Excel de SIEERP', texto: 'Descarga las ventas en SIEERP desde el inicio del periodo y elige aquí el archivo, tal como sale. No hace falta quitar las que ya cargaste. Para practicar, haz clic en "Usar un archivo de ejemplo".' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '1' }), en: 'carga-resumen', titulo: 'Comprueba qué entra', texto: 'La app compara el archivo con lo que ya tenías. Mira cuántas ventas son nuevas y cuáles cambiaron. Las ya cargadas no se repiten.' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '1' }), en: 'carga-guardar', titulo: 'Guarda la carga', texto: 'Haz clic en el botón azul para guardar. Hasta entonces no cambia nada. Si te equivocas, usa "Deshacer" en el aviso que aparece abajo.' },
      { en: 'menu-revisar', modulo: 'carga', titulo: 'Sigue con las ventas por revisar', texto: 'El número indica cuántas ventas necesitan tu decisión. Las demás ya tienen su comisión calculada.' },
    ],
  },
  {
    id: 'actualizar-precios', grupo: 'llegada', titulo: 'Actualizar la lista de precios', resumen: 'Cargas el Excel de logística y cada venta usa el precio que regía en su fecha.', sirve: (c) => c.abierto,
    pasos: [
      { modulo: 'productos', en: 'actualizar-lista', titulo: 'Abre la actualización', texto: 'Cuando logística envíe una lista nueva, haz clic en este botón.' },
      { modulo: 'productos', consulta: () => ({ actualizar: '1' }), en: 'lista-archivo', titulo: 'Elige el Excel de logística', texto: 'Elige el archivo y confirma la fecha desde la que rige. Las ventas anteriores a esa fecha conservan su precio. Verás qué productos cambian antes de aplicar la lista.' },
      { modulo: 'productos', en: 'tabla-productos', titulo: 'Comprueba un precio', texto: 'Busca el producto y haz clic en él. Su ficha muestra el precio actual y las fechas en que cambió.' },
    ],
  },
  {
    id: 'revisar-venta', grupo: 'revision', titulo: 'Revisar una venta', resumen: 'Lees el motivo, comparas y decides. Después se abre la siguiente.', sirve: conVenta,
    pasos: [
      { modulo: 'revisar', en: 'tabla-revisar', titulo: 'Abre la primera venta', texto: 'Aquí están solo las ventas que necesitan tu decisión. Haz clic en "Revisar" en cualquier fila.' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'inspector', titulo: 'Lee el motivo', texto: 'El recuadro amarillo dice por qué está aquí y qué conviene hacer. Más abajo puedes comparar la venta con otras del mismo producto.' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Decide', texto: 'Si la venta está bien, "Marcar como revisada". Si un monto está mal, "Corregir montos". Si no corresponde comisión, "Excluir venta". Después se abre la siguiente.' },
      { modulo: 'revisar', en: 'ampliar', titulo: 'Revisa vendedor por vendedor', texto: 'Con este botón ves una venta a la vez, con todos sus datos, y pasas de un vendedor a otro.' },
    ],
  },
  {
    id: 'corregir-montos', grupo: 'revision', titulo: 'Corregir un precio o una comisión', resumen: 'Escribes el monto correcto y ves cuánto cambia el pago antes de guardar.', sirve: conVenta,
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Abre la corrección', texto: 'Con la venta abierta, haz clic en "Corregir montos".' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), pulsar: '[data-accion="corregir"] button', en: 'correccion', titulo: 'Escribe el monto correcto', texto: 'Al escribir, la app muestra cómo cambian la comisión y el total del vendedor. Elige si la corrección vale solo para esta venta o para toda la lista de precios, y guarda.' },
    ],
  },
  {
    id: 'dejar-consulta', grupo: 'revision', titulo: 'Dejar una venta en consulta', resumen: 'Anotas la pregunta en la venta y sigues con las demás.', sirve: conVenta,
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Abre la consulta', texto: 'Si necesitas preguntarle a alguien antes de decidir, haz clic en "Dejar en consulta".' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), pulsar: '[data-accion="consultar"] button', en: 'consulta', titulo: 'Anota la pregunta', texto: 'Elige a quién le preguntas y guarda. La app no envía el mensaje. Te da el texto con los datos de la venta para que lo copies.' },
      { modulo: 'revisar', en: 'motivos', titulo: 'Vuelve cuando te respondan', texto: 'La venta sigue por revisar. Búscala aquí con el motivo "En consulta", anota la respuesta y decide.' },
    ],
  },
  {
    id: 'registrar-vendedor', grupo: 'revision', titulo: 'Registrar un vendedor nuevo', resumen: 'Agregas su código de SIEERP y su cuota.',
    pasos: [
      { modulo: 'equipo', en: 'agregar', titulo: 'Abre el registro', texto: 'Está en Configuración, en la tuerca junto a tu nombre. Haz clic en este botón.' },
      { modulo: 'equipo', consulta: () => ({ nuevo: '1' }), en: 'datos-vendedor', titulo: 'Completa sus datos', texto: 'Escribe el código tal como figura en SIEERP, porque con él se reconocen sus ventas. Agrega su fecha de ingreso y su cuota, y guarda.' },
    ],
  },
  {
    id: 'consultar-cambios', grupo: 'revision', titulo: 'Consultar qué se cambió', resumen: 'Ves cada cambio con su fecha, el valor anterior, el nuevo y cuánto movió el pago.',
    pasos: [
      { modulo: 'historial', en: 'historial-tabla', titulo: 'Busca el cambio', texto: 'El más reciente está arriba. Cada fila dice qué había antes, qué hay ahora y cuánto cambió el pago. Haz clic en una fila para abrir la venta, el vendedor o el producto.' },
      { modulo: 'historial', en: 'historial-filtros', titulo: 'Filtra por tipo', texto: 'Elige un tipo de cambio para ver solo esos. También puedes buscar por documento, producto o motivo.' },
    ],
  },
  {
    id: 'cuotas-descuentos', grupo: 'liquidacion', titulo: 'Registrar cuotas y descuentos', resumen: 'Se llenan en una tabla, como en Excel. También puedes pegar un bloque copiado.', sirve: conVentas,
    pasos: [
      { modulo: 'vendedores', en: 'pestanas-lista', titulo: 'Abre la tabla de montos', texto: 'Haz clic en "Cuotas y descuentos".' },
      { modulo: 'vendedores', consulta: () => ({ vista: 'montos' }), en: 'montos', titulo: 'Escribe o pega los montos', texto: 'Funciona como una hoja de Excel: escribe, pasa con Enter o con las flechas, o pega un bloque copiado. Cada monto se guarda al salir de su celda y el total a pagar se actualiza en la última columna.' },
    ],
  },
  {
    id: 'dias-trabajados', grupo: 'liquidacion', titulo: 'Ajustar la cuota por días trabajados', resumen: 'Escribes los días y la app hace la regla de tres.', sirve: conVentas,
    pasos: [
      { modulo: 'vendedores', en: 'lista-vendedores', titulo: 'Abre al vendedor', texto: 'Haz clic en el vendedor que tuvo vacaciones o permisos.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'ajustar-cuota', titulo: 'Abre su cuota', texto: 'Haz clic en "Ajustar cuota".' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, editar: 'cuota' }), en: 'form-cuota', titulo: 'Escribe los días', texto: 'Anota los días que trabajó y el motivo. La cuota baja en la misma proporción. Aquí también puedes concederle un nivel si quedó muy cerca.' },
    ],
  },
  {
    id: 'comprobar-liquidacion', grupo: 'liquidacion', titulo: 'Comprobar la liquidación de un vendedor', resumen: 'Sigues el total a pagar hasta la venta de la que sale cada monto.', sirve: conVentas,
    pasos: [
      { modulo: 'vendedores', en: 'lista-vendedores', titulo: 'Abre al vendedor', texto: 'Haz clic en "Ver detalle" en su fila.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'liquidacion', titulo: 'Lee la liquidación', texto: 'Va en el mismo orden que tu Excel de comisiones: comisiones, retención, descuentos y total a pagar.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, vista: 'calculo' }), en: 'mapa-calculo', titulo: 'Revisa cada operación', texto: 'Si un monto no te cuadra, haz clic en su paso. Verás la operación completa con sus números, hasta llegar a cada venta.' },
    ],
  },
  {
    id: 'exportar-reportes', grupo: 'liquidacion', titulo: 'Exportar las liquidaciones', resumen: 'PDF para firmar el visto bueno o Excel con fórmulas.', sirve: conVentas,
    pasos: [
      { modulo: 'reportes', en: 'reporte-opciones', titulo: 'Elige de quién', texto: 'Deja "Todos los vendedores" o elige uno. Activa el detalle si quieres que el PDF incluya cada venta.' },
      { modulo: 'reportes', en: 'reporte-formatos', titulo: 'Elige el formato', texto: 'Usa el PDF para imprimir y firmar el visto bueno, y el Excel para revisar la fórmula de cada monto. Si quedan ventas por revisar, el documento sale marcado como borrador.' },
    ],
  },
  {
    id: 'visto-bueno', grupo: 'cierre', titulo: 'Registrar el visto bueno', resumen: 'Envías las liquidaciones y anotas la respuesta de cada vendedor.',
    sirve: (c) => c.abierto && c.revisado && !c.enviado, momento: MOMENTO.REVISADO,
    pasos: [
      { modulo: 'reportes', en: 'enviar-visto-bueno', titulo: 'Envía las liquidaciones', texto: 'Este botón aparece cuando ya no quedan ventas por revisar. Haz clic y entrega a cada vendedor su liquidación en PDF. La app no la envía.' },
      { modulo: 'reportes', pulsar: '[data-recorrido="enviar-visto-bueno"]', en: 'vistos-buenos', titulo: 'Anota cada respuesta', texto: 'Si el vendedor está de acuerdo, haz clic en "Registrar visto bueno". Si tiene una duda o no contesta, usa "Otra respuesta" y escribe la nota. Si después cambia su total, vuelve a quedar pendiente.' },
    ],
  },
  {
    id: 'cerrar-periodo', grupo: 'cierre', titulo: 'Cerrar el periodo', resumen: 'Los montos quedan fijos para el pago.',
    sirve: (c) => c.listo && c.enviado, momento: MOMENTO.RESPONDIDO,
    pasos: [
      { modulo: 'reportes', en: 'cerrar-periodo', titulo: 'Abre el cierre', texto: 'Se activa cuando todos los vendedores respondieron. Haz clic en "Cerrar periodo".' },
      { modulo: 'reportes', pulsar: '[data-recorrido="cerrar-periodo"] button', en: 'confirmar-cierre', titulo: 'Comprueba el total y confirma', texto: 'Mira el total a pagar y haz clic en "Cerrar periodo". Los montos ya no cambian. Si después hay que corregir algo, usa "Reabrir periodo" en esta misma pantalla.' },
    ],
  },
  {
    id: 'abrir-periodo', grupo: 'cierre', titulo: 'Abrir el periodo siguiente', resumen: 'El anterior queda guardado y puedes volver a verlo.',
    pasos: [
      { modulo: 'inicio', en: 'periodo', titulo: 'Abre la lista de periodos', texto: 'Haz clic en el periodo. Aquí también puedes volver a uno anterior.' },
      { modulo: 'inicio', pulsar: '.selector-periodo__boton[aria-expanded="false"]', en: 'abrir-periodo', titulo: 'Abre el que sigue', texto: 'Haz clic en "Abrir periodo" cuando empieces a trabajar las ventas siguientes. Hazlo solo cuando lo necesites.' },
    ],
  },
  {
    id: 'guardar-copia', grupo: 'cierre', titulo: 'Guardar una copia de los datos', resumen: 'Para recuperar todo si el equipo se daña.',
    pasos: [
      { modulo: 'datos', en: 'copia-automatica', titulo: 'Elige una carpeta', texto: 'La eliges una sola vez. Cada día con cambios, la app guarda ahí una copia. Usa un disco externo o la nube de la empresa. En la práctica el botón está apagado.' },
      { modulo: 'datos', en: 'copia-archivo', titulo: 'Descarga o recupera una copia', texto: '"Descargar copia" guarda todo en un archivo. Para volver a esos datos, usa "Restaurar una copia" y elige el archivo.' },
    ],
  },
];

/** Primera tarea que aún no se aprendió, empezando después de «desde». */
export function tareaSiguiente(hechas, desde = null) {
  const i = TAREAS_TUTORIAL.findIndex((t) => t.id === desde);
  return [...TAREAS_TUTORIAL.slice(i + 1), ...TAREAS_TUTORIAL.slice(0, i + 1)].find((t) => t.id !== desde && !hechas.includes(t.id)) ?? null;
}

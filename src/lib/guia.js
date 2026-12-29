// Guía de uso: cómo se hace en la app cada tarea que la encargada ya conoce. Se consulta en su pantalla y,
// si hace falta, se practica sobre el mes de ejemplo (src/domain/practica.js), donde se puede cambiar todo.
// Para sumar una tarea, basta con agregarla aquí:
//   dice       cómo la pediría ella, con sus palabras. Con esto y el título se la encuentra (buscarGuia.js)
//   corrige    qué se arregla con esta tarea, para cuando escribe que se equivocó en algo
//   falta(c)   por qué no se puede hacer ahora en el periodo, o null
//   sirve(c)   condición que solo importa al practicar
//   momento    si el mes de práctica no la permite, en qué momento empieza el que se prepara (MOMENTO)
//   sinPractica  solo se lee y se muestra en la app: en el mes de ejemplo no se puede hacer
// Un paso tiene:
//   titulo y texto        se leen en la guía sin ver la pantalla: el texto nombra el botón
//   practica              lo que solo hace falta decir al practicar
//   modulo y consulta(c)  pantalla que se abre si el elemento aún no está a la vista
//   en                    elemento que se señala (data-recorrido)
//   pulsar                control que hace aparecer ese elemento, si no tiene dirección propia
//   cambia                ese control cambia datos: fuera de la práctica solo lo pulsa la persona
// Si la persona hace lo que dice el paso y aparece el elemento siguiente, la práctica avanza sola.

import { casosParecidos } from '../domain/antecedentes.js';
import { saldosPorDescontar } from '../domain/avisosPago.js';
import { calcularPeriodo, ESTADO_LINEA } from '../domain/calculo.js';
import { compraCompleta, seAjusta } from '../domain/compras.js';
import { situacionDelCierre } from '../domain/cierre.js';
import { cuotasPorConfirmar } from '../domain/cuotasPorConfirmar.js';
import { hoyIso } from '../domain/periodo.js';
import { SERIE_EJEMPLO } from '../domain/ejemplo.js';
import { vendedoresBajoPrecio } from '../domain/gruposRevision.js';
import { productosDelPeriodo } from '../domain/listasPrecios.js';
import { OBS } from '../domain/observaciones.js';
import { posiblesProvis } from '../domain/posiblesProvis.js';
import { datosPractica, MOMENTO } from '../domain/practica.js';
import { tareasWeb } from './guiaWeb.js';

/** Lo que los pasos necesitan saber de un periodo. */
export function contextoTarea(datos, periodo) {
  const calculo = calcularPeriodo(datos, periodo);
  const s = situacionDelCierre(periodo, calculo);
  const productos = new Set(productosDelPeriodo(datos, periodo).map((p) => p.codigo));
  const pendientes = periodo.estado === 'cerrado' ? [] : calculo.lineas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR);
  return {
    periodo: periodo.id,
    abierto: periodo.estado !== 'cerrado',
    enviado: periodo.estado === 'en-visto-bueno',
    ventas: calculo.lineas.length,
    venta: calculo.lineas.find((l) => l.estado === ESTADO_LINEA.POR_REVISAR)?.id ?? null,
    ventaParaUnir: calculo.lineas.find((l) => l.estado === ESTADO_LINEA.POR_REVISAR && l.tipoDoc !== 'NC')?.id ?? null,
    vendedor: calculo.liquidaciones[0]?.codigoVendedor ?? null,
    ejemploCargado: periodo.lineas.some((l) => l.serie === SERIE_EJEMPLO),
    revisado: s.revisado,
    listo: s.listo,
    listos: s.listos,
    terminado: hoyIso() > periodo.hasta,
    faltanRespuestas: s.faltan,
    porRevisar: s.porRevisar,
    producto: calculo.lineas.find((l) => productos.has(l.codigoProducto))?.codigoProducto ?? null,
    carga: periodo.cargas?.at(-1)?.id ?? null,
    saldos: saldosPorDescontar(datos, periodo).length,
    cuotasPorConfirmar: cuotasPorConfirmar(datos, periodo).length,
    bajoLaCuota: calculo.liquidaciones.find((l) => l.cuotas?.length && !l.nivelCuota)?.codigoVendedor ?? null,
    hayAnterior: datos.periodos.length > 1,
    demo: Boolean(datos.demo) && !datos.practica,
    vendedorBajoPrecio: [...vendedoresBajoPrecio(pendientes).keys()].sort()[0] ?? null,
    ventaCliente: pendientes.find((l) => l.observaciones.includes(OBS.CLIENTE_EXCLUIDO))?.id ?? null,
    // Una venta de una compra que no se compensa y cuyo descuento se puede ajustar.
    get ventaPorDescontar() { return calculo.lineas.find((l) => l.sobreprecio < 0 && l.tipoDoc !== 'NC' && seAjusta(compraCompleta(calculo.lineas, l), calculo))?.id ?? null; },
    // Miran las ventas de todos los periodos: solo se leen si una tarea las necesita.
    get vendedorProvis() { return posiblesProvis(datos, periodo, calculo.lineas).map((p) => p.linea.codigoVendedor).sort()[0] ?? null; },
    get ventaParecida() { return pendientes.find((l) => casosParecidos(datos, periodo, l))?.id ?? null; },
  };
}

/**
 * Dónde se hace la tarea: el periodo a la vista si sirve, otro del mes de práctica o uno nuevo.
 * @returns {{ c, nuevos }} nuevos: datos que hay que poner antes de empezar, o null
 */
export function prepararTarea(tarea, datos, idPeriodo) {
  const [vista, otros] = [datos.periodos.filter((p) => p.id === idPeriodo), datos.periodos.filter((p) => p.id !== idPeriodo).reverse()];
  for (const p of [...vista, ...otros]) {
    const c = contextoTarea(datos, p);
    if (!tarea.falta?.(c) && (!tarea.sirve || tarea.sirve(c))) return { c, nuevos: null };
  }
  const nuevos = datosPractica(tarea.momento);
  return { c: contextoTarea(nuevos, nuevos.periodos.at(-1)), nuevos };
}

const abierto = (c) => (c.abierto ? null : 'El periodo está cerrado. Elige uno abierto o reábrelo en Reportes.');
const conVentas = (c) => abierto(c) ?? (c.ventas ? null : 'Todavía no hay ventas cargadas en este periodo.');
const conVenta = (c) => conVentas(c) ?? (c.venta ? null : 'No quedan ventas con observación por resolver. Una ya revisada se abre en Vendedores, en la pestaña "Ventas" de su vendedor.');
const conProducto = (c) => (c.producto ? null : 'Este periodo no tiene ventas de productos registrados.');

export const GRUPOS_GUIA = [
  { id: 'llegada', nombre: 'Cuando llega información' },
  { id: 'revision', nombre: 'Mientras revisas las ventas' },
  { id: 'catalogo', nombre: 'Vendedores y productos' },
  { id: 'liquidacion', nombre: 'Para armar las liquidaciones' },
  { id: 'cierre', nombre: 'Al empezar y al terminar un periodo' },
  { id: 'app', nombre: 'Tus datos y la app' },
];

const TAREAS = [
  {
    id: 'cargar-ventas', grupo: 'llegada', dice: ['subir el excel de ventas', 'importar las ventas de sieerp', 'meter el archivo nuevo', 'actualizar las ventas de la semana', 'cargar otra vez el archivo', 'tengo el reporte de ventas del sistema', 'jalar las ventas', 'pegar las ventas del excel', 'traer las boletas y facturas', 'agregar las ventas nuevas', 'cargar la data', 'dónde pongo el archivo', 'me pasaron las ventas', 'poner lo que bajé de sieerp', 'descargué el reporte de sieerp', 'falta una venta'],
    titulo: 'Cargar las ventas de SIEERP', resumen: 'Eliges el Excel descargado y la app separa lo nuevo de lo que ya estaba.', falta: abierto, sirve: (c) => c.ventas > 0 && !c.ejemploCargado,
    pasos: [
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Elige el Excel de SIEERP', texto: 'Descarga las ventas en SIEERP desde el inicio del periodo y elige el archivo en Carga de ventas, tal como sale. Puede tener columnas ocultas o agregadas por ti. No hace falta quitar las ventas que ya cargaste.', practica: 'Para practicar, haz clic en "Usar un archivo de ejemplo".' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '1' }), en: 'carga-resumen', titulo: 'Comprueba qué entra', texto: 'La app compara el archivo con lo que ya tenías. Mira cuántas ventas son nuevas y cuáles cambiaron. Las ya cargadas no se repiten.' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '1' }), en: 'carga-guardar', titulo: 'Guarda la carga', texto: 'Haz clic en el botón azul para guardar. Hasta entonces no cambia nada. Si te equivocas, usa "Deshacer" en el aviso que aparece abajo.' },
      { en: 'menu-revisar', modulo: 'carga', titulo: 'Sigue con las ventas por revisar', texto: 'El número junto a "Por revisar" indica cuántas ventas te faltan revisar. Todas tienen su comisión calculada, y las que tienen una observación necesitan tu decisión.' },
    ],
  },
  {
    id: 'actualizar-precios', grupo: 'llegada', corrige: ['lista', 'fecha'], dice: ['llegó una lista de precios nueva', 'logística mandó los precios', 'subieron los precios', 'comunicado de precios', 'cambiar todos los precios', 'cambió la lista de precios', 'el excel de logística', 'nueva lista desde una fecha', 'los precios están viejos', 'precios desactualizados'],
    titulo: 'Cargar la lista de precios', resumen: 'Cargas el Excel de logística y cada venta usa el precio que regía en su fecha.', falta: abierto,
    pasos: [
      { modulo: 'productos', en: 'actualizar-lista', titulo: 'Abre la carga de la lista', texto: 'La lista de precios va en Catálogo de productos y las ventas de SIEERP, en Carga de ventas. Cuando logística envíe una lista, haz clic en "Cargar lista de precios". Si eliges el archivo en la pantalla equivocada, la app te lo dice y lo abre donde corresponde.' },
      { modulo: 'productos', consulta: () => ({ actualizar: '1' }), en: 'lista-archivo', titulo: 'Elige el Excel de logística', texto: 'Elige el archivo y confirma la fecha desde la que rige. Si el archivo no la dice, escríbela. Los precios de promociones van aparte y no se aplican al producto. Las ventas anteriores a esa fecha conservan su precio. Antes de aplicarla ves cuántas ventas cambian de comisión, de qué vendedores y cómo queda el total. Hasta entonces no cambia nada. Si rige en un periodo que todavía no abres, la app la guarda y te la propone al abrirlo.' },
      { modulo: 'productos', en: 'tabla-productos', titulo: 'Comprueba un precio', texto: 'Busca el producto y haz clic en él. Su ficha muestra el precio actual y las fechas en que cambió.' },
    ],
  },
  {
    id: 'varias-listas', grupo: 'llegada', corrige: ['lista', 'grupo'], dice: ['tengo varias listas de precios', 'qué lista rige este producto', 'lista de liquidación', 'lista de importados', 'lista de exclusivos', 'lista general', 'qué listas están vigentes', 'desde cuándo rige cada lista', 'calendario de listas', 'actualizar solo una lista', 'un producto ya no viene en la lista', 'un producto está en dos listas'],
    titulo: 'Manejar varias listas de precios', resumen: 'Cada lista tiene su grupo, sus productos y su fecha, y se actualiza sin cambiar las demás.', falta: abierto,
    pasos: [
      { modulo: 'productos', consulta: () => ({ vista: 'listas' }), en: 'listas-vigentes', titulo: 'Mira qué listas rigen', texto: 'En Catálogo de productos, abre "Listas de precios". Ahí está la versión vigente de cada lista, con su grupo y la fecha desde la que rige. Con "Actualizar" cargas una versión nueva de esa lista y las demás no cambian.' },
      { modulo: 'productos', consulta: () => ({ actualizar: '1' }), en: 'lista-archivo', titulo: 'Carga una o varias listas', texto: 'Al elegir el archivo, la app propone qué lista actualiza y dice por qué. Si es una lista nueva, elige su grupo. También dice qué productos ya no vienen y cuáles están en otra lista, para que elijas cuál rige. Si eliges varios archivos, se abren uno por uno.' },
      { modulo: 'productos', consulta: () => ({ vista: 'listas' }), en: 'calendario-listas', titulo: 'Comprueba las fechas', texto: 'El calendario muestra, mes por mes, qué versión rigió en cada lista. Debajo está cada cambio con su fecha.' },
      { modulo: 'productos', en: 'tabla-productos', titulo: 'Busca un producto', texto: 'La columna "Lista que rige" dice de qué lista sale su precio. Si la versión nueva ya no lo trae, conserva el último precio y la app lo indica.' },
    ],
  },
  {
    id: 'quitar-lista', grupo: 'llegada', corrige: ['lista'], dice: ['apliqué la lista equivocada', 'quitar una lista de precios', 'deshacer una lista', 'me equivoqué de comunicado', 'volver a los precios de antes', 'cargué mal los precios', 'borrar una lista'],
    titulo: 'Quitar una lista aplicada por error', resumen: 'Los productos vuelven al precio que tenían antes de esa lista.', falta: abierto,
    pasos: [
      { modulo: 'productos', en: 'listas-con-fecha', titulo: 'Busca la lista', texto: 'En Catálogo de productos, abre "listas aplicadas en el periodo". Junto a cada una está "Quitar lista".' },
      { modulo: 'productos', en: 'tabla-productos', titulo: 'Comprueba antes de quitarla', texto: 'La app muestra cuántos productos vuelven a su precio anterior y cómo queda el total. Los precios que corregiste después se conservan.' },
    ],
  },
  {
    id: 'revisar-venta', grupo: 'revision', dice: ['qué hago con las ventas en amarillo', 'aprobar una venta', 'marcar como revisada', 'ventas pendientes', 'ventas con observación', 'dar por buena una venta', 'qué falta revisar', 'validar las ventas', 'dar el visto a una venta', 'el precio de venta es menor al mínimo', 'por qué me pide revisar esta venta', 'el vendedor me trajo la boleta que justifica'],
    titulo: 'Revisar una venta', resumen: 'Revisas cada producto de la compra con su sobreprecio. Después se abre la compra siguiente.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', en: 'tabla-revisar', titulo: 'Abre la primera compra', texto: 'En "Por revisar" están todas las compras del periodo. La columna "Observaciones" dice cuáles necesitan tu decisión. Haz clic en "Revisar" en cualquier fila.' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'inspector', titulo: 'Mira la compra', texto: 'Arriba está el sobreprecio de cada producto y la suma de la compra. Si el producto elegido tiene una observación, el recuadro amarillo dice cuál es y qué conviene hacer.' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Decide', texto: 'Si la venta está bien, "Marcar como revisada". Si un monto está mal, "Corregir montos". Si no corresponde comisión, "Excluir venta". Después se abre el producto siguiente.' },
      { modulo: 'revisar', en: 'ampliar', titulo: 'Revisa vendedor por vendedor', texto: 'Con "Revisar en pantalla completa" ves una compra a la vez, con una fila por producto y la suma al pie, y pasas de un vendedor a otro.' },
    ],
  },
  {
    id: 'corregir-montos', grupo: 'revision', corrige: ['precio', 'comisión', 'monto', 'venta', 'boleta'], dice: ['el precio está mal', 'la comisión salió mal', 'se equivocaron en el monto', 'cambiar la comisión de una venta', 'precio equivocado', 'sobreprecio negativo', 'poner el precio real correcto', 'cambiar un monto a mano', 'la venta tiene otro precio', 'escribir la comisión correcta', 'sale más comisión de la que toca', 'la comisión no es esa', 'la comisión de la boleta no es esa', 'puse un precio que no era'],
    titulo: 'Corregir un precio o una comisión', resumen: 'Escribes el monto correcto y ves cuánto cambia el pago antes de guardar.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Abre la corrección', texto: 'Con la venta abierta, haz clic en "Corregir montos".' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), pulsar: '[data-accion="corregir"] button', en: 'correccion', titulo: 'Escribe el monto correcto', texto: 'Al escribir, la app muestra cómo cambian la comisión y el total del vendedor. Elige si la corrección vale solo para esta venta o para toda la lista de precios, y guarda.' },
    ],
  },
  {
    id: 'dejar-consulta', grupo: 'revision', dice: ['preguntarle a alguien por una venta', 'estoy en duda con una venta', 'dejar para después', 'tengo una duda con una venta', 'consultar con gerencia', 'dejar pendiente una venta', 'necesito que gerencia me confirme una venta', 'anotar una pregunta', 'pedir aprobación de una venta', 'esperar confirmación', 'no estoy segura de esta venta'],
    titulo: 'Dejar una venta en consulta', resumen: 'Anotas la pregunta en la venta y sigues con las demás.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Abre la consulta', texto: 'Si necesitas preguntarle a alguien antes de decidir, haz clic en "Dejar en consulta".' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), pulsar: '[data-accion="consultar"] button', en: 'consulta', titulo: 'Anota la pregunta', texto: 'Elige a quién le preguntas y guarda. La app no envía el mensaje. Te da el texto con los datos de la venta para que lo copies.' },
      { modulo: 'revisar', en: 'motivos', titulo: 'Vuelve cuando te respondan', texto: 'La venta sigue por revisar. Búscala con la observación "En consulta", anota la respuesta y decide.' },
    ],
  },
  {
    id: 'registrar-vendedor', grupo: 'catalogo', dice: ['entró un vendedor nuevo', 'agregar a una persona al equipo', 'vendedor que no está en la lista', 'código no registrado', 'no reconoce a un vendedor', 'contratamos a alguien', 'alta de vendedor', 'sale un código que no conozco', 'incorporar un vendedor', 'tenemos un vendedor más', 'ingresó un practicante', 'falta un vendedor'],
    titulo: 'Registrar un vendedor nuevo', resumen: 'Agregas su código de SIEERP y su cuota.',
    pasos: [
      { modulo: 'equipo', en: 'agregar', titulo: 'Abre el registro', texto: 'En Configuración, la tuerca junto a tu nombre, haz clic en "Agregar vendedor".' },
      { modulo: 'equipo', consulta: () => ({ nuevo: '1' }), en: 'datos-vendedor', titulo: 'Completa sus datos', texto: 'Escribe el código tal como figura en SIEERP, porque con él se reconocen sus ventas. Agrega su fecha de ingreso y su cuota, y guarda.' },
    ],
  },
  {
    id: 'consultar-cambios', grupo: 'revision', dice: ['historial', 'quién cambió esto', 'qué modifiqué ayer', 'ver las correcciones que hice', 'por qué cambió el total', 'quién movió este dato', 'ver qué se corrigió en el mes', 'sustentar un cambio', 'auditar', 'quién tocó este monto', 'qué cosas modifiqué', 'qué se modificó en este periodo'],
    titulo: 'Consultar qué se cambió', resumen: 'Ves cada cambio con su fecha, el valor anterior, el nuevo y cuánto movió el pago.',
    pasos: [
      { modulo: 'historial', en: 'historial-tabla', titulo: 'Busca el cambio', texto: 'En Historial de cambios, el más reciente está arriba. Cada fila dice qué había antes, qué hay ahora y cuánto cambió el pago. Haz clic en una fila para abrir la venta, el vendedor o el producto.' },
      { modulo: 'historial', en: 'historial-filtros', titulo: 'Filtra por tipo', texto: 'Elige un tipo de cambio para ver solo esos. También puedes buscar por documento, producto o motivo.' },
      { modulo: 'historial', en: 'historial-motivo', titulo: 'Anota lo que falta explicar', texto: 'Con "Ajustes sin motivo" ves los cambios que mueven el pago y no dicen por qué se hicieron. Escribe el motivo en su fila, aunque el periodo esté cerrado.' },
    ],
  },
  {
    id: 'cuotas-descuentos', grupo: 'liquidacion', corrige: ['cuota', 'descuento', 'celular', 'préstamo', 'monto', 'adelanto', 'provis'], dice: ['poner las metas', 'descontar el celular', 'préstamo', 'adelanto', 'provis', 'descuentos del mes', 'pegar las cuotas del excel', 'cuánto debe vender cada uno', 'llenar las cuotas', 'le presté plata a un vendedor', 'poner los descuentos de todos', 'gastos de celular', 'pegar una columna de excel', 'falta la cuota de un vendedor', 'anotar las cuotas nuevas', 'subir la cuota', 'bajar la cuota'],
    titulo: 'Registrar cuotas y descuentos', resumen: 'Se llenan en una tabla, como en Excel. También puedes pegar un bloque copiado.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', en: 'pestanas-lista', titulo: 'Abre la tabla de montos', texto: 'En Vendedores, haz clic en "Cuotas y descuentos".' },
      { modulo: 'vendedores', consulta: () => ({ vista: 'montos' }), en: 'montos', titulo: 'Escribe o pega los montos', texto: 'Funciona como una hoja de Excel: escribe, pasa con Enter o con las flechas, o pega un bloque copiado. Cada monto se guarda al salir de su celda y el total a pagar se actualiza en la última columna.' },
    ],
  },
  {
    id: 'dias-trabajados', grupo: 'liquidacion', corrige: ['días', 'vacaciones'], dice: ['salió de vacaciones', 'faltó varios días', 'tuvo permiso', 'descanso médico', 'entró a mitad de mes', 'trabajó menos días', 'cuota proporcional', 'estuvo enfermo', 'entró a medio mes', 'se le baja la cuota por los días', 'licencia', 'proporcional a los días', 'entró el día 10', 'solo trabajó dos semanas', 'contar solo días laborables', 'sin contar los domingos'],
    titulo: 'Ajustar la cuota por días trabajados', resumen: 'Escribes los días y la app hace la regla de tres.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', en: 'lista-vendedores', titulo: 'Abre al vendedor', texto: 'En Vendedores, haz clic en el que tuvo vacaciones o permisos.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'ajustar-cuota', titulo: 'Abre su cuota', texto: 'Haz clic en "Ajustar cuota".' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, editar: 'cuota' }), en: 'form-cuota', titulo: 'Escribe los días', texto: 'Elige si se cuentan los días de calendario o los laborables. Anota los días que trabajó y el motivo. La cuota baja en la misma proporción. También puedes concederle un nivel si quedó muy cerca.' },
    ],
  },
  {
    id: 'comprobar-liquidacion', grupo: 'liquidacion', corrige: ['total', 'pago', 'cálculo', 'liquidación'], dice: ['de dónde sale este monto', 'cómo se calculó la comisión', 'no me cuadra el total', 'revisar el pago de un vendedor', 'ver cuánto le toca a un vendedor', 'la fórmula del cálculo', 'cuánto ganó un vendedor', 'explicarle a un vendedor su pago', 'ver las fórmulas', 'por qué le sale ese monto', 'cuánto comisionó', 'el excel me da otro resultado', 'por qué le sale tan poco', 'cómo saco la comisión de un vendedor', 'no entiendo cómo salió ese pago', 'cuánto le retuvieron'],
    titulo: 'Comprobar la liquidación de un vendedor', resumen: 'Sigues el total a pagar hasta la venta de la que sale cada monto.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', en: 'lista-vendedores', titulo: 'Abre al vendedor', texto: 'En Vendedores, haz clic en "Ver detalle" en su fila.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'liquidacion', titulo: 'Lee la liquidación', texto: 'Va en el mismo orden que tu Excel de comisiones: comisiones, retención, descuentos y total a pagar.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, vista: 'calculo' }), en: 'mapa-calculo', titulo: 'Revisa cada operación', texto: 'Si un monto no te cuadra, haz clic en su paso. Verás la operación completa con sus números, hasta llegar a cada venta.' },
    ],
  },
  {
    id: 'comparar-excel', grupo: 'liquidacion', dice: ['comparar con mi excel', 'ver si cuadra con mi excel', 'el excel me da otro total', 'comprobar que la app paga lo mismo que el excel', 'por qué no coincide con mi excel', 'comparar los pagos con los de antes', 'cotejar con mi hoja de comisiones', 'mi excel dice otro monto', 'la app paga igual que el excel', 'contrastar los totales con el excel anterior'],
    titulo: 'Comparar los pagos con un Excel anterior', resumen: 'Ves qué vendedores tienen el mismo total y por qué difieren los demás.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', consulta: () => ({ vista: 'comparar' }), en: 'comparar-archivo', titulo: 'Elige tu Excel de comisiones', texto: 'En Vendedores, haz clic en "Comparar con un Excel" y elige el archivo que tiene una hoja por vendedor. El archivo se compara con el periodo elegido.', practica: 'Para practicar, haz clic en "Usar un Excel de ejemplo".' },
      { modulo: 'vendedores', consulta: () => ({ vista: 'comparar', ejemplo: '1' }), en: 'comparar-tabla', titulo: 'Mira primero los que difieren', texto: 'Hay una fila por vendedor, con el total en la app, el total en el Excel, la diferencia y su motivo. Primero van los que tienen diferencias por elegir.' },
      { modulo: 'vendedores', consulta: (c) => ({ vista: 'comparar', ejemplo: '1', comparado: c.vendedor }), en: 'comparar-detalle', titulo: 'Abre el detalle', texto: 'Haz clic en "Ver detalle". Cada motivo muestra el dato de la app y el del Excel. Al pie, "Ver la liquidación completa" compara concepto por concepto.' },
    ],
  },
  {
    id: 'elegir-con-excel', grupo: 'liquidacion', dice: ['elegir si vale la app o el excel', 'usar el monto de mi excel', 'que valga mi excel', 'quedarme con el dato del excel', 'pagar lo que dice el excel', 'resolver las diferencias con el excel', 'dejar el monto de la app', 'usar mi comisión en vez de la de la app', 'quitar lo que elegí del excel', 'igualar la app con mi excel'],
    titulo: 'Elegir entre la app y el Excel', resumen: 'En cada diferencia decides qué dato vale y ves cuánto queda el pago.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', consulta: () => ({ vista: 'comparar' }), en: 'comparar-archivo', titulo: 'Elige tu Excel de comisiones', texto: 'En Vendedores, haz clic en "Comparar con un Excel" y elige el archivo.', practica: 'Para practicar, haz clic en "Usar un Excel de ejemplo".' },
      { modulo: 'vendedores', consulta: () => ({ vista: 'comparar', ejemplo: '1' }), en: 'comparar-tabla', titulo: 'Abre a un vendedor o un motivo', texto: 'Haz clic en una fila. Con "Por motivo" se juntan todos los vendedores que tienen la misma diferencia y eliges una sola vez.' },
      { modulo: 'vendedores', consulta: (c) => ({ vista: 'comparar', ejemplo: '1', comparado: c.vendedor }), en: 'comparar-detalle', titulo: 'Elige App o Excel', texto: 'Cada opción dice el total a pagar que resulta. Haz clic en la que vale. En "Ver las ventas y elegir una por una" puedes decidir distinto en cada venta. "Quitar lo elegido" devuelve el dato de antes.' },
    ],
  },
  {
    id: 'otro-vendedor', grupo: 'liquidacion', dice: ['pasar al siguiente vendedor', 'ir de un vendedor a otro', 'cambiar de vendedor sin volver a la lista', 'como las hojas del excel', 'ver las liquidaciones una por una', 'vendedor anterior'],
    titulo: 'Pasar de un vendedor a otro', resumen: 'Como al cambiar de hoja en el Excel.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', en: 'lista-vendedores', titulo: 'Abre a un vendedor', texto: 'En Vendedores, haz clic en "Ver detalle" en su fila.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'paso-vendedor', titulo: 'Usa las flechas', texto: 'Arriba a la derecha, las flechas abren al vendedor anterior o al siguiente. Se mantiene la misma pestaña, así puedes comparar.' },
    ],
  },
  {
    id: 'exportar-reportes', grupo: 'liquidacion', dice: ['imprimir las liquidaciones', 'sacar el pdf', 'bajar el excel', 'descargar el reporte', 'mandar a planilla', 'excel para contabilidad', 'bajar a excel', 'reporte para gerencia', 'generar los reportes', 'hoja para firmar', 'archivo para recursos humanos', 'necesito un excel para mi jefe', 'el pdf de un solo vendedor', 'hacer una tabla dinámica', 'mandar la liquidación por whatsapp'],
    titulo: 'Exportar las liquidaciones', resumen: 'PDF para firmar el visto bueno o Excel con fórmulas.', falta: conVentas,
    pasos: [
      { modulo: 'reportes', en: 'reporte-opciones', titulo: 'Elige de quién', texto: 'En Reportes, deja "Todos los vendedores" o elige uno. Activa el detalle si quieres que el PDF incluya cada venta.' },
      { modulo: 'reportes', en: 'reporte-formatos', titulo: 'Elige el formato', texto: 'Usa el PDF para imprimir y firmar el visto bueno, y el Excel como la hoja que antes armabas a mano: las ventas de cada vendedor con su Comisión 1 y 2, y la liquidación al pie, con fórmulas. Si quedan ventas con observación, el documento sale marcado como borrador. Queda en la carpeta que elegiste en Configuración, en "Reportes" de su periodo. Si no elegiste una, se descarga.' },
    ],
  },
  {
    id: 'visto-bueno', grupo: 'cierre', corrige: ['firmar', 'visto', 'respuesta'], dice: ['mandar a los vendedores para que aprueben', 'el vendedor ya firmó', 'registrar la conformidad', 'un vendedor reclamó', 'no está de acuerdo con su pago', 'ya terminé de revisar', 'qué sigue después de revisar', 'no me contestó el vendedor', 'enviar las liquidaciones', 'que firmen los vendedores', 'entregar las hojas para que firmen', 'falta que me contesten los vendedores', 'aprobaron su liquidación', 'ya me firmaron todos'],
    titulo: 'Registrar el visto bueno', resumen: 'Envías las liquidaciones y anotas la respuesta de cada vendedor.',
    falta: (c) => conVentas(c) ?? (!c.listos ? 'Todas las liquidaciones tienen observaciones por resolver.' : c.terminado || c.revisado ? null : 'El periodo todavía no termina y quedan observaciones por resolver.'),
    sirve: (c) => c.revisado && c.faltanRespuestas > 0, momento: MOMENTO.REVISADO,
    pasos: [
      { modulo: 'reportes', en: 'vistos-buenos', titulo: 'Entrega las que están listas', texto: 'Al terminar el periodo, en Reportes aparece cada vendedor con su total. Entrega su liquidación en PDF a quien no tenga observaciones por resolver, sin esperar a los demás. La app no la envía.' },
      { modulo: 'reportes', en: 'vistos-buenos', titulo: 'Anota cada respuesta', texto: 'Si el vendedor está de acuerdo, haz clic en "Registrar visto bueno". Si tiene una duda o no contesta, usa "Otra respuesta" y escribe la nota. Si después cambia su total, vuelve a quedar pendiente.' },
    ],
  },
  {
    id: 'cerrar-periodo', grupo: 'cierre', dice: ['terminar el mes', 'cerrar el mes', 'ya acabé con todo', 'dejar fijos los montos', 'dar por terminado el periodo', 'ya se pagó', 'bloquear el mes para que no cambie', 'ya está todo pagado'],
    titulo: 'Cerrar el periodo', resumen: 'Los montos quedan fijos para el pago.',
    falta: (c) => conVentas(c) ?? (c.porRevisar ? 'Todavía quedan ventas con observación.' : c.faltanRespuestas ? 'Todavía faltan respuestas de vendedores.' : c.listo ? null : 'Antes hay que confirmar las reglas de cálculo.'), momento: MOMENTO.RESPONDIDO,
    pasos: [
      { modulo: 'reportes', en: 'cerrar-periodo', titulo: 'Abre el cierre', texto: 'Cuando todos los vendedores respondieron, haz clic en "Cerrar periodo", en Reportes.' },
      { modulo: 'reportes', pulsar: '[data-recorrido="cerrar-periodo"] button', en: 'confirmar-cierre', titulo: 'Comprueba el total y confirma', texto: 'Mira el total a pagar y haz clic en "Cerrar periodo". Si quedan ventas sin revisar, cuotas pendientes o pagos por confirmar, aparecen aquí. Los montos ya no cambian. Si después hay que corregir algo, usa "Reabrir periodo" en esta misma pantalla.' },
    ],
  },
  {
    id: 'abrir-periodo', grupo: 'cierre', dice: ['empezar otro mes', 'abrir el mes nuevo', 'comenzar el siguiente periodo', 'pasar al siguiente mes', 'arrancar el mes'],
    titulo: 'Abrir el periodo siguiente', resumen: 'El anterior queda guardado y puedes volver a verlo.',
    pasos: [
      { modulo: 'inicio', en: 'periodo', titulo: 'Abre la lista de periodos', texto: 'Haz clic en el periodo, arriba en la barra lateral. Ahí también puedes volver a uno anterior.' },
      { modulo: 'inicio', pulsar: '.selector-periodo__boton[aria-expanded="false"]', en: 'abrir-periodo', titulo: 'Abre el que sigue', texto: 'Haz clic en "Abrir periodo" cuando empieces a trabajar las ventas siguientes. Hazlo solo cuando lo necesites.' },
    ],
  },
  {
    id: 'guardar-copia', grupo: 'app', dice: ['respaldo', 'backup', 'guardar todo por si se malogra la computadora', 'no quiero perder la información', 'copia de seguridad', 'dónde se guarda la información', 'sacar una copia', 'guardar en un usb', 'tengo miedo de perder todo'],
    titulo: 'Guardar una copia de los datos', resumen: 'Para recuperar todo si el equipo se daña.',
    pasos: [
      { modulo: 'datos', en: 'copia-automatica', titulo: 'Elige una carpeta', texto: 'En Configuración, Datos, eliges la carpeta una sola vez. Cada día con cambios, la app guarda ahí una copia con todo, también lo que dejaste escrito sin guardar. Usa un disco externo o la nube de la empresa.', practica: 'En la práctica el botón está apagado.' },
      { modulo: 'datos', en: 'copia-archivo', titulo: 'Descarga o recupera una copia', texto: '"Descargar copia" guarda todo en un archivo. Para volver a esos datos, usa "Restaurar una copia" y elige el archivo.' },
    ],
  },
  {
    id: 'encontrar-archivos', grupo: 'app', dice: ['dónde quedó el pdf que exporté', 'encontrar el excel que cargué', 'en qué carpeta están los reportes', 'buscar un reporte de otro mes', 'dónde están mis archivos', 'tener los archivos ordenados', 'abrir la carpeta de los archivos', 'volver a ver el excel original'],
    titulo: 'Encontrar los archivos de cada periodo', resumen: 'Los Excel que cargaste y los reportes quedan ordenados en tu carpeta.',
    pasos: [
      { modulo: 'datos', en: 'copia-automatica', titulo: 'Mira qué carpeta elegiste', texto: 'En Configuración, Datos, aparece su nombre. Si todavía no hay una, haz clic en "Elegir carpeta" antes de cargar ventas: los Excel que cargaste antes no se guardan ahí.', practica: 'En la práctica el botón está apagado.' },
      { modulo: 'datos', en: 'copia-automatica', titulo: 'Ábrela en tu computadora', texto: 'Cada periodo tiene su carpeta, que empieza con el año y el mes. Dentro, "Archivos cargados" tiene los Excel originales y "Reportes", los PDF y Excel que exportaste.' },
    ],
  },
  {
    id: 'confirmar-cuotas', grupo: 'liquidacion', dice: ['las cuotas siguen iguales', 'confirmar las cuotas', 'son las mismas cuotas del mes pasado', 'las cuotas se copiaron del periodo anterior', 'el vendedor sigue sin cuota', 'desde cuándo trabaja un vendedor'],
    titulo: 'Confirmar las cuotas del periodo', resumen: 'La app pregunta solo por las que conviene comprobar.', falta: (c) => conVentas(c) ?? (c.cuotasPorConfirmar ? null : 'No hay cuotas por confirmar en este periodo.'),
    pasos: [
      { modulo: 'vendedores', consulta: () => ({ vista: 'montos' }), en: 'cuotas-por-confirmar', titulo: 'Responde cada pregunta', texto: 'En Vendedores, "Cuotas y descuentos", arriba de la tabla está "Cuotas por confirmar". Pregunta si las cuotas del periodo anterior valen para este, si alguien sigue sin cuota y si alguien ingresó a mitad del periodo.' },
      { modulo: 'vendedores', consulta: () => ({ vista: 'montos' }), en: 'montos', titulo: 'Corrige la que cambió', texto: 'Escribe la cuota nueva en la tabla y después confirma las demás. Ninguna cuota cambia hasta que respondas.' },
    ],
  },
  {
    id: 'pagos-por-confirmar', grupo: 'cierre', sinPractica: true, dice: ['un pago me parece raro', 'un vendedor gana mucho más que antes', 'revisar los pagos antes de cerrar', 'el pago cambió mucho', 'comprobar que no haya un monto exagerado', 'puse un cero de más'],
    titulo: 'Confirmar los pagos distintos de lo habitual', resumen: 'La app compara a cada vendedor con sus periodos anteriores.', falta: conVentas,
    pasos: [
      { modulo: 'reportes', en: 'pagos-por-confirmar', titulo: 'Mira qué cambió', texto: 'En Reportes, "Pagos por confirmar" muestra solo los que cambiaron mucho, con el dato de ahora y el de antes. Si no aparece, ningún pago llama la atención o todavía no hay periodos cerrados para comparar.' },
      { modulo: 'reportes', en: 'pagos-por-confirmar', titulo: 'Corrige o confirma', texto: 'Con "Corregir" o "Ver ventas" vas al dato. Si el pago es correcto, haz clic en "Está bien". Se puede cerrar el periodo aunque quede alguno sin responder.' },
    ],
  },
  {
    id: 'nota-monto', grupo: 'liquidacion', dice: ['poner un comentario en una celda', 'anotar por qué se descuenta', 'escribir una nota en un descuento', 'explicar un descuento en el pdf', 'comentario en un monto', 'dejar escrito el motivo del préstamo'],
    titulo: 'Anotar el motivo de un descuento', resumen: 'Como un comentario en una celda. También lo ve el vendedor.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'descuentos', titulo: 'Abre los descuentos', texto: 'En Vendedores, abre al vendedor y haz clic en "Editar descuentos".' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, editar: 'descuentos' }), en: 'form-descuentos', titulo: 'Escribe la nota', texto: 'Al escribir un monto aparece su nota. Es opcional. Sale en la liquidación del vendedor, también en el PDF.' },
    ],
  },
  {
    id: 'comision-por-nivel', grupo: 'liquidacion', dice: ['ver la c1 y la c2', 'cuánto ganaría si llega al nivel 1', 'comisión 1 y comisión 2 de cada venta', 'cuánto sale con el nivel 2', 'todavía no llega a la cuota y quiero ver su comisión', 'la columna c2'],
    titulo: 'Ver cuánto ganaría con cada nivel', resumen: 'La Comisión 1 y la Comisión 2 de cada venta, antes de llegar a la cuota.', falta: (c) => conVentas(c) ?? (c.bajoLaCuota ? null : 'Todos los vendedores con cuota ya alcanzaron un nivel.'),
    pasos: [
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.bajoLaCuota, vista: 'lineas' }), en: 'comision-por-nivel', titulo: 'Mira la suma de cada nivel', texto: 'En Vendedores, abre a quien todavía no llega al nivel 1 y elige "Ventas". Arriba dice cuánto sumarían sus ventas con el nivel 1 y con el nivel 2.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.bajoLaCuota, vista: 'lineas' }), en: 'ventas-vendedor', titulo: 'Compara venta por venta', texto: 'Las columnas "Con nivel 1" y "Con nivel 2" muestran cada venta. Son una referencia: no cambian el total ni salen en el PDF.' },
    ],
  },
  // Cuando llega información
  {
    id: 'avisos-carga', grupo: 'llegada', dice: ['el archivo tiene filas repetidas', 'salieron ventas duplicadas', 'cambió una venta en sieerp', 'me sale un aviso al cargar', 'el archivo no es el correcto', 'contar dos veces la misma venta', 'dice que hay ventas repetidas'],
    titulo: 'Resolver los avisos de una carga', resumen: 'Filas repetidas y ventas que cambiaron en SIEERP.', falta: abierto, sirve: (c) => c.ventas > 0 && !c.ejemploCargado,
    pasos: [
      { modulo: 'carga', consulta: () => ({ ejemplo: '1' }), en: 'carga-comparacion', titulo: 'Lee cada aviso antes de guardar', texto: 'Después de elegir el archivo, la app separa lo que necesita tu atención. Las filas repetidas se cuentan una sola vez, salvo que lo desactives. Cada venta va al periodo de su fecha.' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '1' }), en: 'carga-guardar', titulo: 'Guarda solo si estás de acuerdo', texto: 'Las ventas que cambiaron en SIEERP conservan tu corrección y quedan por revisar. Si algo no te convence, haz clic en "Cancelar" y no se guarda nada.' },
    ],
  },
  {
    id: 'cargar-marca-pr', grupo: 'llegada', dice: ['cargar mi excel de comisiones con las PR', 'ya marqué las PR en mi excel', 'que la app lea las PR de mi excel', 'mi excel ya tiene la marca PR', 'pasar las PR del excel a la app', 'no quiero marcar otra vez las provis que ya puse en el excel', 'la columna OBS de mi excel'],
    titulo: 'Usar la marca PR de tu Excel', resumen: 'Las ventas que anotaste como PR se marcan como Provis al cargar.', falta: abierto, sirve: (c) => c.ventas > 0 && !c.ejemploCargado,
    pasos: [
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Elige tu Excel de comisiones', texto: 'En Carga de ventas, elige el Excel donde anotaste "PR" en las observaciones. Si sus ventas ya están cargadas, no se repiten y solo se agrega la marca.', practica: 'Para practicar, haz clic en "Usar un Excel de comisiones de ejemplo".' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '3' }), en: 'carga-provis', titulo: 'Revisa las ventas con PR', texto: 'La app lista las ventas con esa marca. Con "Marcar como Provis" activado, su comisión va aparte de la cuota. Si ya decidiste sobre una en la app, queda como la dejaste.' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '3' }), en: 'carga-guardar', titulo: 'Guarda la carga', texto: 'Haz clic en el botón azul para aplicarlo. Hasta entonces no cambia nada.' },
    ],
  },
  {
    id: 'elegir-version', grupo: 'llegada', sinPractica: true, dice: ['dos versiones de una misma venta', 'la misma boleta sale con dos precios', 'una venta figura con datos distintos', 'cuál de las dos versiones vale', 'el excel tiene la venta vieja y la nueva', 'una hoja oculta tenía ventas antiguas', 'dice versiones de una misma venta', 'la misma factura con otro total', 'elegir la versión correcta de una venta'],
    titulo: 'Elegir entre dos versiones de una venta', resumen: 'Las comparas lado a lado y eliges cuál vale, o cuentas las dos.', falta: abierto,
    pasos: [
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Mira el aviso al elegir el archivo', texto: 'Si el Excel trae una venta más de una vez con otro precio, total o estado, la comparación muestra los datos en que difieren. Al cargar, todas pasan a "Por revisar" y cuentan hasta que decidas.' },
      { modulo: 'revisar', en: 'motivos', titulo: 'Elige la que vale', texto: 'Tienen la observación "Versiones de una misma venta". Compáralas con SIEERP. En la correcta, haz clic en "Usar esta versión" y las demás se excluyen. Si son ventas distintas, "Contar las dos".' },
    ],
  },
  {
    id: 'cargar-por-vendedor', grupo: 'llegada', dice: ['bajar las ventas de un vendedor a la vez', 'cargar varios excel juntos', 'descargo las ventas vendedor por vendedor', 'tengo un excel por vendedor', 'subir varios archivos a la vez', 'un archivo para cada vendedor', 'mi excel tiene una hoja por vendedor', 'cargar las ventas de un solo vendedor', 'bajé las ventas por separado', 'juntar los archivos de los vendedores', 'elegir varios excel juntos', 'el excel tiene varias hojas'],
    titulo: 'Cargar las ventas vendedor por vendedor', resumen: 'Eliges varios archivos juntos o uno por uno. Los demás vendedores no cambian.', falta: abierto, sirve: (c) => c.ventas > 0 && !c.ejemploCargado,
    pasos: [
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Elige los archivos', texto: 'En Carga de ventas, elige varios Excel a la vez o arrástralos juntos. También sirve un libro con una hoja por vendedor. Si los cargas uno por uno, cada archivo se compara solo con las ventas de sus vendedores.', practica: 'Para practicar, haz clic en "Usar un archivo de ejemplo".' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '1' }), en: 'carga-resumen', titulo: 'Comprueba el total antes de guardar', texto: 'Las ventas de todos los archivos se suman en una sola comparación. Una venta que está en dos archivos se cuenta una vez.' },
    ],
  },
  {
    id: 'vendedor-atrasado', grupo: 'llegada', dice: ['me falta cargar un vendedor', 'falta el archivo de un vendedor', 'de quién me falta bajar las ventas', 'un vendedor no vendió esta semana', 'qué vendedor quedó atrás', 'hasta qué día está cargado cada vendedor', 'un vendedor está de vacaciones y no tiene ventas', 'ya cargué a todos los vendedores', 'cuál vendedor no he cargado', 'indicar que un vendedor no vendió', 'dice por confirmar en un vendedor'],
    titulo: 'Ver qué vendedor falta cargar', resumen: 'La app dice quién no tiene ventas recientes. Cargas su archivo o indicas que no vendió.', falta: abierto,
    pasos: [
      { modulo: 'carga', en: 'carga-vendedores', titulo: 'Mira quién quedó atrás', texto: 'En Carga de ventas, "Ventas por vendedor" muestra la última venta de quienes no llegan a la fecha de los demás. Con "Cargar su archivo" eliges su Excel. Si no vendió, haz clic en "No vendió".' },
    ],
  },
  {
    id: 'precio-por-comprobar', grupo: 'llegada', dice: ['vino un precio mal puesto en la lista', 'la lista trae un precio errado', 'el comunicado vino con un error', 'precio mal puesto en el comunicado', 'un precio de la lista está mal', 'el comunicado tiene un precio equivocado', 'no aplicar un producto de la lista', 'dejar fuera un producto del comunicado', 'dice precio por comprobar', 'un precio de la lista es demasiado alto', 'logística se equivocó en un precio', 'la lista tiene un cero de más'],
    titulo: 'Comprobar un precio de la lista nueva', resumen: 'La app señala el precio que se aleja de lo conocido. Lo confirmas o dejas fuera ese producto.', falta: abierto,
    pasos: [
      { modulo: 'productos', consulta: () => ({ actualizar: '1' }), en: 'lista-archivo', titulo: 'Elige el Excel de logística', texto: 'Si un precio se aleja mucho del actual, de lo vendido o del resto de la lista, figura en "Precios por comprobar" con el motivo. Compáralo con el comunicado y elige si se aplica o se deja fuera. El que se deja fuera conserva su precio.' },
      { modulo: 'productos', en: 'tabla-productos', titulo: 'Corrige el precio después', texto: 'Cuando logística confirme el precio correcto, busca el producto aquí, haz clic en él y escríbelo en su ficha.' },
    ],
  },
  {
    id: 'ver-formato', grupo: 'llegada', dice: ['qué columnas debe tener el excel', 'formato del archivo', 'cómo debe ser el excel', 'descargar una plantilla', 'qué datos necesita el archivo', 'plantilla de ventas', 'plantilla de precios', 'plantilla de cuotas', 'columnas distintas', 'qué columnas son obligatorias', 'ejemplo del archivo', 'no sé qué formato usar'],
    titulo: 'Ver el formato de cada archivo', resumen: 'Las columnas de ventas, precios y cuotas, con un ejemplo y su plantilla.',
    pasos: [
      { modulo: 'carga', en: 'carga-informacion', titulo: 'Elige el archivo', texto: 'En Carga de ventas, arriba, están los archivos que usa la app. Haz clic en "Ver formato" en el que necesites.' },
      { modulo: 'carga', consulta: () => ({ formato: 'ventas' }), en: 'formato-archivo', titulo: 'Compara las columnas', texto: 'Primero están las obligatorias y después las opcionales. El orden no importa y puedes tener otras columnas. "Descargar plantilla" te da un Excel con los títulos listos para llenar.' },
    ],
  },
  {
    id: 'filas-con-error', grupo: 'llegada', sinPractica: true, dice: ['una fila del archivo tiene un error', 'el excel no carga', 'error en el archivo', 'hay una fila mala en el excel', 'una celda tiene un dato que no se entiende', 'el archivo tiene errores', 'falta un dato en una fila del excel', 'cargar sin las filas malas', 'no me deja cargar el archivo', 'saltar una fila con error'],
    titulo: 'Resolver los errores de un archivo', resumen: 'La app dice qué celda corregir y permite cargar las demás ventas.', falta: abierto,
    pasos: [
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Carga las demás y corrige la celda después', texto: 'Si una fila tiene un dato que no se entiende, ves su celda y el motivo, y las demás ventas se cargan. Esa fila queda pendiente en Carga de ventas y en el Inicio. Corrígela en el Excel y vuelve a cargarlo, o descártala si no es una venta.' },
    ],
  },
  {
    id: 'varios-archivos', grupo: 'llegada', sinPractica: true, dice: ['cargar varios archivos a la vez', 'un excel por vendedor', 'juntar los archivos de los vendedores', 'subir los siete archivos juntos', 'quitar un archivo de la lista', 'elegí un archivo equivocado', 'uno de los archivos está dañado', 'sumar otro archivo'],
    titulo: 'Cargar varios archivos juntos', resumen: 'Cada archivo se suma a una lista y se cargan en un solo paso.', falta: abierto,
    pasos: [
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Elige los archivos', texto: 'Elige todos a la vez o uno por uno: cada uno se suma a la lista con su vendedor y sus ventas. Si uno no se puede leer, queda señalado y los demás se cargan. "Quitar" saca un archivo de la lista.' },
    ],
  },
  {
    id: 'columna-otro-nombre', grupo: 'llegada', sinPractica: true, dice: ['cambié el nombre de una columna', 'falta una columna en el excel', 'la columna tiene otro nombre', 'no reconoce una columna', 'mi excel tiene otros encabezados', 'elegí mal la columna'],
    titulo: 'Usar un Excel con columnas de otro nombre', resumen: 'La app pregunta una vez qué columna trae cada dato y lo recuerda.', falta: abierto,
    pasos: [
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Elige la columna de cada dato', texto: 'Si falta una columna con el nombre de SIEERP, la app busca otra que se le parezca y te pregunta. Al cargar, lo recuerda para los archivos siguientes. Si te equivocaste, usa "Cambiar columnas" en la comparación.' },
    ],
  },
  {
    id: 'varios-periodos', grupo: 'llegada', dice: ['hay ventas de otro mes en el archivo', 'el excel trae dos meses', 'cargar varios meses juntos', 'el archivo tiene ventas de varios periodos', 'el archivo trae boletas del mes pasado', 'un solo archivo con dos periodos', 'bajé las ventas de todo el año', 'ventas de setiembre y octubre en el mismo excel', 'cargar los meses atrasados', 'no quiero cargar uno de los meses del archivo'],
    titulo: 'Cargar un Excel con varios periodos', resumen: 'Eliges el archivo una vez y cada venta va al periodo de su fecha.', falta: abierto, sirve: (c) => c.ventas > 0 && !c.ejemploCargado,
    pasos: [
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Elige el Excel de SIEERP', texto: 'En Carga de ventas, elige el archivo tal como sale. No hace falta separarlo por meses ni cambiar de periodo.', practica: 'Para practicar, haz clic en "Usar un ejemplo con dos periodos".' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '2' }), en: 'carga-periodos', titulo: 'Mira qué recibe cada periodo', texto: 'En "Periodos del archivo" hay una fila por periodo. Haz clic en una para ver su comparación. Si no quieres cargar un periodo, apaga su interruptor en la columna "Cargar". "Elegir todos" los enciende juntos. Uno cerrado no cambia.' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '2' }), en: 'carga-guardar', titulo: 'Carga todos a la vez', texto: 'El botón azul dice cuántas ventas entran y en cuántos periodos. En el historial, cada periodo se puede deshacer por separado.' },
    ],
  },
  {
    id: 'ventas-ausentes', grupo: 'llegada', dice: ['siempre me pregunta por las mismas ventas', 'cambiar lo que decidí sobre las ventas ausentes', 'faltan ventas que antes estaban', 'ventas que ya no aparecen', 'una venta ya no está en sieerp', 'anularon una boleta que ya había cargado', 'ventas ausentes', 'desapareció una venta del archivo', 'el archivo trae menos ventas que antes', 'dice ausente en el archivo', 'ventas que ya no vienen en el excel', 'el excel vino incompleto', 'una venta que cargué ya no sale en sieerp', 'faltan ventas en el archivo nuevo'],
    titulo: 'Resolver las ventas que ya no vienen en el archivo', resumen: 'Decides si se quedan, si las revisas una por una o si se excluyen.', falta: abierto, sirve: (c) => c.ventas > 0 && !c.ejemploCargado,
    pasos: [
      { modulo: 'carga', consulta: () => ({ ejemplo: '2' }), en: 'carga-ausentes', titulo: 'Elige qué hacer con ellas', texto: 'Al elegir un archivo en Carga de ventas, la app lista las que cargaste antes y ya no figuran. Si el archivo está incompleto, elige "Dejar como están". Si no lo sabes, "Pasar a Por revisar". Si se anularon, "Excluir". Si eliges "Dejar como están", no se vuelve a preguntar mientras sigan sin figurar. Para cambiarlo, haz clic en "Decidir otra vez".' },
      { modulo: 'carga', consulta: () => ({ ejemplo: '2' }), en: 'carga-guardar', titulo: 'Guarda la carga', texto: 'Haz clic en el botón azul para aplicar lo que elegiste. Hasta entonces no cambia nada.' },
      { modulo: 'revisar', consulta: () => ({ obs: OBS.AUSENTE_EN_ARCHIVO }), en: 'motivos', titulo: 'Decide una por una', texto: 'Las que pasaste a "Por revisar" tienen la observación "Ausente en el archivo". Compruébalas en SIEERP. Si se anularon, usa "Excluir venta". Si siguen vigentes, "Marcar como revisada".' },
    ],
  },
  {
    id: 'deshacer-carga', grupo: 'llegada', sinPractica: true, corrige: ['archivo', 'excel', 'cargar'], dice: ['deshacer una carga', 'cargué el archivo equivocado', 'subí otro excel por error', 'quitar las ventas que cargué', 'borrar una carga', 'el archivo que puse estaba mal', 'eliminar el excel que cargué', 'cargué el mes que no era', 'volver a como estaba antes de cargar'],
    titulo: 'Deshacer una carga', resumen: 'Salen las ventas que trajo ese archivo y las demás recuperan sus datos.', falta: (c) => abierto(c) ?? (c.carga ? null : 'Este periodo no tiene cargas de archivos para deshacer.'),
    pasos: [
      { modulo: 'carga', en: 'carga-anteriores', titulo: 'Busca la carga', texto: 'En Carga de ventas, el historial está al final. Los archivos de un mismo día van juntos. Haz clic en "Deshacer" en la fila del día para quitarlos todos, o en la de un archivo para quitar solo ese.' },
      { modulo: 'carga', consulta: (c) => ({ deshacer: c.carga }), en: 'deshacer-carga', titulo: 'Mira qué cambia y confirma', texto: 'Antes de aplicarlo ves qué ventas salen y cuáles vuelven a sus datos anteriores. Lo que ya decidiste se recupera si la venta llega en otra carga. Si después cargaste otro archivo con ventas de los mismos vendedores, primero se deshace ese.' },
    ],
  },
  {
    id: 'historial-cargas', grupo: 'llegada', dice: ['qué archivo cargué', 'cuándo fue la última carga', 'hasta qué fecha tengo ventas', 'ver las cargas anteriores', 'ya cargué esta semana', 'qué día subí las ventas', 'cuándo cargué por última vez', 'de qué fecha es la información', 'qué excel ya había puesto'],
    titulo: 'Ver qué archivos se cargaron', resumen: 'Cada carga con su fecha, su periodo y lo que quedó por revisar.',
    pasos: [
      { modulo: 'carga', en: 'carga-informacion', titulo: 'Mira hasta qué fecha hay ventas', texto: 'En Carga de ventas, arriba, figuran la última carga de SIEERP y la última lista de precios.' },
      { modulo: 'carga', en: 'carga-anteriores', titulo: 'Busca la carga', texto: 'El historial guarda los cinco días de carga más recientes, con los archivos de cada día. Haz clic en "Revisar" para ver solo las ventas pendientes de esa carga.' },
    ],
  },
  {
    id: 'completar-lista', grupo: 'llegada', dice: ['pasar los precios de mi excel de comisiones', 'llenar la lista de precios por primera vez', 'no tengo precios cargados', 'traer comisiones del excel anterior', 'pasar mi excel de siempre', 'usar los precios que ya tengo en mi hoja'],
    titulo: 'Llenar la lista con tu Excel de comisiones', resumen: 'La app toma de ahí el precio y la comisión de cada producto.', falta: abierto,
    pasos: [
      { modulo: 'productos', en: 'completar-excel', titulo: 'Abre la carga de tu Excel', texto: 'En Catálogo de productos, haz clic en "Completar con el Excel de comisiones".' },
      { modulo: 'productos', consulta: () => ({ inicial: '1' }), en: 'lista-inicial', titulo: 'Elige el archivo', texto: 'Es el que tiene una hoja por vendedor. Los productos que ya tienen datos no se reemplazan. Los que dejan dudas quedan "Por confirmar". Si a otro periodo sin cerrar también le faltan precios, la app ofrece completarlo a la vez.' },
    ],
  },
  // Mientras se revisan las ventas
  {
    id: 'devolucion', grupo: 'revision', dice: ['el cliente devolvió la mercadería', 'nota de crédito', 'devolución', 'me devolvieron un producto', 'dos notas de crédito de la misma venta', 'la devolución resta comisión'],
    titulo: 'Revisar una devolución', resumen: 'La nota de crédito resta la comisión que pagó la venta. No se excluye.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', en: 'tabla-revisar', titulo: 'Abre la nota de crédito', texto: 'En "Por revisar", elige la observación "Nota de crédito" y haz clic en "Revisar". Verás la venta que devuelve y cuánta comisión resta.' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Confírmala', texto: 'Si corresponde a esa venta, haz clic en "Marcar como revisada". Si arriba dice que varias devoluciones coinciden con su venta, puedes marcarlas juntas. Excluye una nota solo si está repetida, porque excluida deja de restar.' },
    ],
  },
  {
    id: 'posibles-provis', grupo: 'revision', dice: ['encontrar las ventas provis', 'me falta marcar ventas provis', 'marcar varias provis a la vez', 'marcar todas las provis juntas', 'qué ventas pueden ser provis', 'posibles provis', 'buscar las PR del mes', 'no sé cuáles son provis'],
    titulo: 'Encontrar las ventas Provis que faltan marcar', resumen: 'La app propone ventas de productos que antes marcaste como Provis. Tú eliges cuáles lo son.',
    falta: (c) => abierto(c) ?? (c.vendedorProvis ? null : 'No hay ventas por proponer. La app las propone cuando ya marcaste otras ventas Provis del mismo producto.'),
    pasos: [
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedorProvis, vista: 'lineas', estado: 'posibles-provis' }), en: 'ventas-vendedor', titulo: 'Elige las que son Provis', texto: 'En Vendedores, abre al vendedor, entra a "Ventas" y elige "Posibles Provis". Debajo de cada producto dice por qué se propone. Marca la casilla de las que sí son Provis.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedorProvis, vista: 'lineas', estado: 'posibles-provis' }), en: 'grupo-provis', titulo: 'Confírmalas juntas', texto: 'Arriba ves cuánta comisión va a su tarjeta Provis. Haz clic en el botón azul para marcarlas. Si ninguna lo es, elige "Ninguna es Provis" y no se vuelven a proponer.' },
    ],
  },
  {
    id: 'bajo-precio-vendedor', grupo: 'revision', dice: ['aceptar juntas las ventas bajo el precio real', 'el vendedor compensó sus ventas más baratas', 'marcar juntas las ventas con sobreprecio en contra', 'muchas ventas por debajo del precio de un vendedor', 'revisar el sobreprecio en contra de un vendedor', 'aprobar todas las ventas más baratas de un vendedor'],
    titulo: 'Aceptar juntas las ventas bajo el precio real', resumen: 'Ves si las compras las compensaron y las marcas de una vez.',
    falta: (c) => conVenta(c) ?? (c.vendedorBajoPrecio ? null : 'Ningún vendedor tiene dos o más ventas bajo el precio real por revisar.'),
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ obs: OBS.SOBREPRECIO_NEGATIVO, vendedor: c.vendedorBajoPrecio }), en: 'motivos', titulo: 'Elige la observación y al vendedor', texto: 'En "Por revisar", elige la observación "Bajo el precio real" y a un vendedor.' },
      { modulo: 'revisar', consulta: (c) => ({ obs: OBS.SOBREPRECIO_NEGATIVO, vendedor: c.vendedorBajoPrecio }), en: 'grupo-bajo-precio', titulo: 'Lee el resultado y acepta', texto: 'La primera línea dice si sus compras las compensan o cuánto se le descontaría. Si estás de acuerdo, haz clic en el botón azul. Las que tienen una diferencia alta quedan aparte para verlas una por una.' },
    ],
  },
  {
    id: 'boleta-completa', grupo: 'revision', dice: ['ver la boleta completa', 'ver toda la boleta', 'qué más se vendió en la boleta', 'los otros productos de la boleta', 'ver la factura completa', 'un producto compensa a otro en la misma boleta', 'ver toda la compra del cliente', 'cuánto le queda al vendedor por esta venta', 'vendió un sol menos'],
    titulo: 'Ver la compra completa de un cliente', resumen: 'Ves todo lo que llevó ese día, en una o varias boletas, y si unos productos compensan a otros.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'inspector', titulo: 'Abre la compra', texto: 'Al abrir una fila ves todos los productos de la compra, con el precio de venta, el precio real y el sobreprecio de cada uno. Arriba dice si la compra se compensa.' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta, vista: 'completa' }), en: 'caso-compra', titulo: 'Revísala en pantalla completa', texto: 'Hay una fila por producto y la suma va debajo, en sus mismas columnas. Si son varios documentos, cada uno dice cuánto suma o resta. Haz clic en un producto para decidir sobre él.' },
    ],
  },
  {
    id: 'unir-compras', grupo: 'revision', dice: ['el cliente tiene dos boletas', 'juntar dos boletas', 'el cliente volvió otro día', 'compensar con otro cliente', 'la movilidad la cubre otro cliente', 'unir ventas del mismo cliente', 'separar una boleta de la compra'],
    titulo: 'Unir o separar compras', resumen: 'Decides qué documentos se compensan juntos.', falta: (c) => conVenta(c) ?? (c.ventaParaUnir ? null : 'Solo quedan notas de crédito con observación.'),
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.ventaParaUnir, vista: 'completa' }), en: 'unir-compra', titulo: 'Elige con qué compra se une', texto: 'La app ya junta las boletas de un cliente en el mismo día. Aquí puedes unir otra compra. Si es de otro cliente, escribe el motivo. El cambio queda en el historial y se puede deshacer.' },
    ],
  },
  {
    id: 'ajustar-descuento', grupo: 'revision', dice: ['no descontarle al vendedor', 'perdonar el descuento', 'gerencia autorizó el precio', 'descontar solo una parte', 'bajar el descuento de una compra', 'la empresa asume la diferencia', 'hacer una excepción'],
    titulo: 'Ajustar el descuento de una compra', resumen: 'Decides cuánto se descuenta por lo que la compra no compensa y anotas el motivo.',
    falta: (c) => conVenta(c) ?? (c.ventaPorDescontar ? null : 'Todas las compras se compensan.'),
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.ventaPorDescontar, vista: 'completa' }), en: 'ajustar-descuento', titulo: 'Decide cuánto se descuenta', texto: 'Haz clic aquí para descontar todo, una parte o nada. Lo que no se descuenta lo asume la empresa. Se pide el motivo y antes de guardar ves cuánto cambia el pago. Se puede cambiar o quitar después.' },
    ],
  },
  {
    id: 'cliente-excluido', grupo: 'revision', dice: ['compró un trabajador', 'venta a un trabajador', 'transferencia entre almacenes', 'el cliente es de la empresa', 'cliente con ventas excluidas', 'siempre excluyo a este cliente', 'este cliente sí cuenta'],
    titulo: 'Decidir sobre un cliente que ya excluiste', resumen: 'La app te avisa cuando vuelve a comprar. Tú decides si la venta cuenta.',
    falta: (c) => conVenta(c) ?? (c.ventaCliente ? null : 'No hay ventas con observación de clientes que hayas excluido antes.'),
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.ventaCliente }), en: 'antecedentes', titulo: 'Mira lo que excluiste', texto: 'Al abrir una venta con el motivo "Cliente con ventas excluidas", ves qué ventas suyas excluiste antes y por qué.' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.ventaCliente }), en: 'acciones-venta', titulo: 'Decide si cuenta', texto: 'Si es un trabajador o una transferencia, haz clic en "Excluir venta". Si es una venta normal, elige "Sí cuenta" y la app no vuelve a preguntar por ese cliente.' },
    ],
  },
  {
    id: 'decisiones-anteriores', grupo: 'revision', dice: ['qué hice la vez pasada con este producto', 'cómo resolví un caso parecido', 'ver casos parecidos', 'qué decidí antes', 'decisiones anteriores', 'ya había pasado antes con este producto'],
    titulo: 'Ver cómo resolviste casos parecidos', resumen: 'Lo que decidiste antes con el mismo producto y el mismo motivo.',
    falta: (c) => conVenta(c) ?? (c.ventaParecida ? null : 'Ninguna venta con observación tiene casos parecidos ya resueltos.'),
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.ventaParecida }), en: 'antecedentes', titulo: 'Lee lo que decidiste', texto: 'Al abrir una venta, "Decisiones anteriores" dice cuántos casos parecidos resolviste y cómo. Abre la lista para ver cada venta. Es solo una ayuda: tú decides.' },
    ],
  },
  {
    id: 'anotar-motivo', grupo: 'revision', dice: ['anotar por qué excluí una venta', 'poner un comentario en una venta', 'dejar escrito el motivo', 'escribir por qué la aprobé', 'agregar una nota a la venta', 'quién autorizó esta venta'],
    titulo: 'Anotar el motivo de una decisión', resumen: 'Es opcional. Queda guardado con la venta.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'motivo', titulo: 'Escribe el motivo', texto: 'Con la venta abierta, haz clic en "Anotar motivo", debajo de las decisiones. Elige uno de la lista o escribe el tuyo.' },
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Decide', texto: 'El motivo se guarda con la decisión que elijas. También puedes anotarlo o cambiarlo después, al abrir la venta en Vendedores.' },
    ],
  },
  {
    id: 'excluir-venta', grupo: 'revision', corrige: ['excluir'], dice: ['quitar una venta', 'borrar una venta', 'eliminar una boleta', 'esta venta no comisiona', 'factura anulada', 'volver a incluir una venta', 'no debería estar esta boleta', 'no contar una venta', 'anular una venta', 'la venta no es de este vendedor', 'esta venta no tiene que pagar comisión', 'la venta es de otro vendedor', 'pasar una venta a otro vendedor', 'borré una venta por error', 'borré una venta sin querer', 'es una transferencia entre locales'],
    titulo: 'Excluir una venta', resumen: 'Deja de sumar comisión, pero no se borra.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Excluye la venta', texto: 'Con la venta abierta, haz clic en "Excluir venta". Sirve para una venta anulada o que no corresponde.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, vista: 'lineas' }), en: 'ventas-vendedor', titulo: 'Inclúyela otra vez si hace falta', texto: 'La venta sigue en Vendedores, en la pestaña "Ventas" de su vendedor. Ábrela y haz clic en "Incluir venta".' },
    ],
  },
  {
    id: 'quitar-revision', grupo: 'revision', corrige: ['venta', 'revisar', 'excluir', 'anular', 'decisión', 'corrección', 'aprobar'], dice: ['marqué como revisada por error', 'cambiar una decisión', 'quitar una corrección', 'volver a revisar una venta', 'me arrepentí de lo que decidí', 'revisar de nuevo', 'cambié el precio por error', 'volver a poner como estaba una venta', 'revisé mal una venta', 'le di revisada y no debía'],
    titulo: 'Cambiar una decisión ya tomada', resumen: 'Quitas la revisión o la corrección de una venta.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, vista: 'lineas' }), en: 'filtros-ventas', titulo: 'Busca la venta', texto: 'En Vendedores, abre al vendedor y entra a "Ventas". Filtra por "Corregida" o busca su documento.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, vista: 'lineas' }), en: 'ventas-vendedor', titulo: 'Abre la venta y quita la decisión', texto: 'Haz clic en la venta. Según el caso, verás "Quitar revisión" o "Quitar corrección". La venta vuelve a calcularse y queda en "Por revisar".' },
    ],
  },
  {
    id: 'deshacer', grupo: 'revision', sinPractica: true, dice: ['me equivoqué', 'regresar lo que hice', 'control z', 'revertir', 'volver atrás', 'hice clic sin querer', 'ctrl z', 'borré algo por error', 'quiero que vuelva como estaba'],
    titulo: 'Deshacer lo último que hiciste', resumen: 'El aviso de abajo permite volver atrás.',
    pasos: [
      { modulo: 'inicio', titulo: 'Usa el aviso', texto: 'Después de cada cambio aparece un aviso abajo. Haz clic en "Deshacer" y la app vuelve a como estaba.' },
      { modulo: 'historial', en: 'historial-tabla', titulo: 'Si el aviso ya se cerró', texto: 'En Historial de cambios, haz clic en el cambio. Se abre la venta, el vendedor o el producto, para corregirlo ahí.' },
    ],
  },
  {
    id: 'pantalla-completa', grupo: 'revision', dice: ['ver las ventas en grande', 'revisar una por una', 'pasar de vendedor en vendedor', 'ver todos los datos de la venta', 'avanzar rápido con las ventas', 'ver una venta a la vez', 'ampliar la venta', 'pasar a la siguiente venta'],
    titulo: 'Revisar las ventas una por una', resumen: 'A pantalla completa y vendedor por vendedor.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', en: 'ampliar', titulo: 'Abre la pantalla completa', texto: 'En "Por revisar", haz clic en "Revisar en pantalla completa".' },
      { modulo: 'revisar', consulta: () => ({ vista: 'completa' }), en: 'caso-vendedores', titulo: 'Elige al vendedor', texto: 'Arriba ves cuántas ventas le faltan a cada uno. La revisión sigue con el siguiente cuando termines.' },
      { modulo: 'revisar', consulta: () => ({ vista: 'completa' }), en: 'caso-decision', titulo: 'Decide y sigue', texto: 'Las tres tarjetas dicen qué pasó con el precio, quién lo compensa y qué revisar. Si todo es correcto, haz clic en "Está bien" y se abre el producto que sigue. "Ver todo el detalle" abre el cálculo y otras ventas del producto.' },
    ],
  },
  {
    id: 'filtrar-revision', grupo: 'revision', dice: ['ver solo las ventas de un vendedor', 'ver solo un tipo de problema', 'ordenar por motivo', 'separar las que están bajo el precio mínimo', 'filtrar', 'agrupar las ventas parecidas', 'ver solo las que no tienen precio', 'marcar varias ventas a la vez', 'revisar todas las iguales juntas', 'vendió más barato que lo permitido'],
    titulo: 'Revisar por observación o por vendedor', resumen: 'Ves juntas las ventas que tienen el mismo problema.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', en: 'motivos', titulo: 'Elige la observación', texto: 'En "Por revisar", el filtro "Observaciones" muestra cuántas compras hay con cada una y cuántas no tienen ninguna. Al lado puedes elegir un vendedor o una carga.' },
      { modulo: 'revisar', en: 'tabla-revisar', titulo: 'Revisa ese grupo', texto: 'La lista queda solo con esas compras. Si varias son iguales, al abrir una aparece un botón para marcarlas juntas.' },
    ],
  },
  {
    id: 'respuesta-consulta', grupo: 'revision', corrige: ['consulta', 'respuesta'], dice: ['ya me contestaron', 'me respondieron la consulta', 'copiar las preguntas para enviarlas', 'ver lo que está en consulta', 'mandar todas las consultas juntas', 'gerencia ya me confirmó', 'anotar lo que me dijeron', 'copiar las consultas para el whatsapp'],
    titulo: 'Enviar las consultas y anotar la respuesta', resumen: 'Copias todas las preguntas juntas y cada respuesta queda en su venta.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', en: 'tabla-revisar', titulo: 'Copia las preguntas', texto: 'Si hay ventas en consulta, sobre la lista aparece un botón para copiar todas las preguntas. Pégalas en tu correo o en tu chat.' },
      { modulo: 'revisar', en: 'motivos', titulo: 'Anota la respuesta', texto: 'Filtra por la observación "En consulta", abre la venta, escribe la respuesta y decide. La respuesta queda guardada con la venta.' },
    ],
  },
  {
    id: 'retomar-borrador', grupo: 'revision', sinPractica: true, dice: ['se me cerró sin guardar', 'perdí lo que estaba escribiendo', 'seguir lo que dejé a medias', 'borrador', 'dónde quedó lo que escribí', 'no guardé los cambios', 'se cerró antes de guardar'],
    titulo: 'Retomar lo que dejaste escrito', resumen: 'Si cierras sin guardar, lo escrito queda como borrador.', falta: conVenta,
    pasos: [
      { modulo: 'inicio', en: 'sin-terminar', titulo: 'Mira el trabajo sin terminar', texto: 'El Inicio muestra lo que dejaste escrito sin guardar y las consultas sin respuesta. Haz clic en "Continuar". Si no aparece esa sección, no quedó nada pendiente.' },
      { modulo: 'revisar', en: 'motivos', titulo: 'Busca el borrador', texto: 'En "Por revisar", la compra dice "Con borrador". También puedes elegirlo en el filtro.' },
      { modulo: 'revisar', en: 'tabla-revisar', titulo: 'Continúa', texto: 'Abre la venta y haz clic en "Continuar". Si ya no lo necesitas, usa "Descartar borrador".' },
    ],
  },
  {
    id: 'preguntar-compra', grupo: 'revision', dice: ['preguntar sobre una compra', 'hacer una pregunta sobre una venta', 'resolver una duda de esta venta', 'por qué esta compra queda así', 'de dónde sale el precio real de esta venta', 'qué producto cubre la diferencia', 'por qué esta venta no tiene comisión', 'qué pasa si cambio el precio real'],
    titulo: 'Preguntar sobre una compra', resumen: 'Escribes una pregunta y se responde con los datos de esa compra.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta, vista: 'completa' }), en: 'preguntar', titulo: 'Pregunta sobre la compra', texto: 'Con la compra abierta, haz clic en "Preguntar sobre esta compra". Elige una de las preguntas o escribe la tuya, por ejemplo "qué cubre la diferencia" o "qué pasa si el precio real es 90". Si nombras un producto, la respuesta es solo de ese.' },
    ],
  },
  {
    id: 'preguntar-ventas', grupo: 'revision', dice: ['quién vendió por debajo del precio real', 'buscar en todas las ventas', 'buscar en todo el periodo', 'usar el buscador', 'compras que no se compensan'],
    titulo: 'Buscar en todas las ventas del periodo', resumen: 'Encuentras compras por cliente, producto, documento, fecha o situación.', falta: conVentas,
    pasos: [
      { modulo: 'revisar', en: 'buscador', titulo: 'Abre el buscador', texto: 'En "Por revisar", haz clic en "Buscar en el periodo". Escribe lo que recuerdes, por ejemplo "compras de Ana que no se compensan". Con "Abrir compra" vas a la que buscas.' },
    ],
  },
  {
    id: 'buscar-venta', grupo: 'revision', dice: ['encontrar una boleta', 'buscar una factura', 'ubicar la venta de un cliente', 'dónde está una venta', 'ver las ventas de un vendedor', 'no encuentro una venta', 'buscar por número de documento', 'qué compró un cliente', 'ventas de un cliente'],
    titulo: 'Buscar una venta', resumen: 'Por documento, producto o cliente.', falta: (c) => (c.ventas ? null : 'Todavía no hay ventas cargadas en este periodo.'),
    pasos: [
      { modulo: 'vendedores', en: 'lista-vendedores', titulo: 'Abre al vendedor', texto: 'En Vendedores, haz clic en el que hizo la venta.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, vista: 'lineas' }), en: 'filtros-ventas', titulo: 'Escribe lo que recuerdes', texto: 'En la pestaña "Ventas", busca por documento, producto o cliente. Basta con una parte del número.' },
    ],
  },
  // Vendedores y productos
  {
    id: 'editar-vendedor', grupo: 'catalogo', corrige: ['vendedor', 'nombre', 'fecha', 'ingreso'], dice: ['renunció un vendedor', 'se fue un vendedor', 'despedir', 'dar de baja', 'vendedor retirado', 'cambiar el nombre de un vendedor', 'corregir la fecha de ingreso', 'eliminar un vendedor', 'ya no trabaja con nosotros', 'baja de vendedor', 'fecha de salida', 'cesó un vendedor', 'se retiró un vendedor', 'alguien se fue de la empresa'],
    titulo: 'Cambiar los datos de un vendedor', resumen: 'Su nombre, su cuota, su ingreso o su salida.', falta: (c) => (c.vendedor ? null : 'Todavía no hay vendedores con ventas en este periodo.'),
    pasos: [
      { modulo: 'equipo', en: 'tabla-config', titulo: 'Busca al vendedor', texto: 'En Configuración, la tuerca junto a tu nombre, haz clic en el vendedor.' },
      { modulo: 'equipo', consulta: (c) => ({ editar: c.vendedor }), en: 'datos-vendedor', titulo: 'Cambia el dato', texto: 'Si ya no trabaja, elige "Retirado" y escribe su fecha de salida. Sus ventas anteriores se conservan y las posteriores quedan por revisar.' },
    ],
  },
  {
    id: 'registrar-local', grupo: 'catalogo', dice: ['poner los locales', 'agregar una tienda', 'abrieron un local nuevo', 'registrar los locales', 'poner las tiendas', 'cambiar el nombre de un local', 'cerraron una tienda', 'quitar un local', 'sucursales', 'punto de venta'],
    titulo: 'Registrar un local', resumen: 'Su nombre y su punto de venta en SIEERP.',
    pasos: [
      { modulo: 'locales', en: 'agregar-local', titulo: 'Abre el registro', texto: 'En Configuración, la tuerca junto a tu nombre, entra a "Locales" y haz clic en "Agregar local". Si arriba aparece "Revisar propuesta", ahí están los locales que ya figuran en tus ventas.' },
      { modulo: 'locales', consulta: () => ({ nuevo: '1' }), en: 'datos-local', titulo: 'Completa sus datos', texto: 'Escribe el nombre, marca su punto de venta en SIEERP y guarda. Para cambiarlo o quitarlo después, haz clic en su fila.' },
    ],
  },
  {
    id: 'locales-vendedor', grupo: 'catalogo', dice: ['elegir el local de un vendedor', 'en qué tienda trabaja un vendedor', 'cambiaron de tienda a un vendedor', 'un vendedor trabaja en dos locales', 'asignar locales a un vendedor', 'pasar a un vendedor a otro local', 'rotaron a un vendedor de tienda'],
    titulo: 'Elegir los locales de un vendedor', resumen: 'Uno o varios. No cambia su comisión ni su cuota.', falta: (c) => (c.vendedor ? null : 'Todavía no hay vendedores con ventas en este periodo.'),
    pasos: [
      { modulo: 'equipo', en: 'tabla-config', titulo: 'Busca al vendedor', texto: 'En Configuración, la tuerca junto a tu nombre, haz clic en el vendedor.' },
      { modulo: 'equipo', consulta: (c) => ({ editar: c.vendedor }), en: 'locales-vendedor', titulo: 'Marca sus locales', texto: 'Junto a cada local dice cuántas de sus ventas salieron de ahí. Marca los que correspondan y guarda.' },
    ],
  },
  {
    id: 'consultar-producto', grupo: 'catalogo', dice: ['cuánto cuesta un producto', 'cuánto comisiona un producto', 'ver el precio de un producto', 'cuánto se vendió de un producto', 'precio mínimo', 'dónde están los precios', 'buscar un producto', 'cuánto paga un producto', 'historial de precios de un producto', 'en cuánto está un producto', 'lista de productos', 'ver los precios', 'a cuánto está un producto'],
    titulo: 'Consultar un producto', resumen: 'Sus precios, su comisión, sus ventas y sus cambios.', falta: conProducto,
    pasos: [
      { modulo: 'productos', en: 'tabla-productos', titulo: 'Busca el producto', texto: 'En Catálogo de productos, escribe el código, la descripción o la marca y haz clic en el producto.' },
      { modulo: 'productos', consulta: (c) => ({ producto: c.producto }), en: 'ficha-producto', titulo: 'Lee su ficha', texto: 'Muestra cuánto comisiona en cada precio, cuánto se vendió en el periodo y cuándo cambió de precio.' },
    ],
  },
  {
    id: 'registrar-producto', grupo: 'catalogo', dice: ['llegó un producto nuevo', 'agregar un producto', 'el producto no está en la lista', 'código de producto desconocido', 'crear un artículo', 'poner un producto que acaba de llegar', 'sku nuevo', 'vendimos algo que no está en la lista de precios', 'un modelo que no figura en precios', 'falta un producto'],
    titulo: 'Registrar un producto nuevo', resumen: 'Su código, sus precios y su comisión.', falta: abierto,
    pasos: [
      { modulo: 'productos', en: 'agregar-producto', titulo: 'Abre el registro', texto: 'En Catálogo de productos, haz clic en "Agregar producto". Si ya se vendió, arriba aparece un aviso con "Registrar producto" y su código ya escrito.' },
      { modulo: 'productos', consulta: () => ({ nuevo: '1' }), en: 'form-producto', titulo: 'Completa sus datos', texto: 'Escribe el código tal como figura en SIEERP, el precio público y las comisiones. Al guardar, sus ventas se calculan otra vez.' },
    ],
  },
  {
    id: 'completar-producto', grupo: 'catalogo', dice: ['falta el precio de un producto', 'producto sin comisión', 'productos incompletos', 'sin precio real', 'poner la comisión que falta', 'confirmar productos', 'hay productos sin comisión', 'productos sin precio', 'qué productos me faltan llenar', 'comisiones vacías'],
    titulo: 'Completar los productos con datos pendientes', resumen: 'Los que no tienen precio, no tienen comisión o están por confirmar.', falta: abierto,
    pasos: [
      { modulo: 'productos', en: 'filtros', titulo: 'Muestra solo los incompletos', texto: 'En Catálogo de productos, abre el filtro "Mostrar" y elige uno de los "Datos por completar". Primero salen los más vendidos.' },
      { modulo: 'productos', consulta: (c) => ({ producto: c.producto }), en: 'ficha-producto', titulo: 'Completa y pasa al siguiente', texto: 'Abre el producto y haz clic en "Completar producto". Al guardar, se abre el siguiente de la lista.' },
    ],
  },
  {
    id: 'cambiar-producto', grupo: 'catalogo', corrige: ['precio', 'comisión', 'producto', 'lista'], dice: ['cambiar el precio de un solo producto', 'cambiar la comisión de un producto', 'este producto no paga comisión', 'no comisiona', 'editar un producto', 'subió el precio de un producto', 'la comisión de un producto está mal', 'corregir el precio en la lista', 'poner otra comisión a un producto', 'un producto que ya no comisiona', 'un producto cambió de precio desde una fecha', 'comunicado de un solo producto', 'cambiar un precio a partir de un día', 'el precio nuevo rige desde el lunes', 'un comunicado cambió el precio de un producto', 'este producto cuesta más desde el 15', 'el precio de un producto vino mal en la lista', 'la lista trajo un precio equivocado', 'corregir un precio de la lista de logística', 'puse un precio que no era'],
    titulo: 'Cambiar el precio o la comisión de un producto', resumen: 'Corriges un precio equivocado o registras uno nuevo desde una fecha.', falta: (c) => abierto(c) ?? conProducto(c),
    pasos: [
      { modulo: 'productos', consulta: (c) => ({ producto: c.producto }), en: 'ficha-producto', titulo: 'Abre el producto', texto: 'En Catálogo de productos, haz clic en el producto y después en "Editar producto".' },
      { modulo: 'productos', consulta: (c) => ({ producto: c.producto, editar: c.producto }), en: 'motivo-precio', titulo: 'Elige el motivo del cambio', texto: 'Si la lista lo trajo mal, elige "El precio registrado está mal" y escribe el correcto. Si subió o bajó, elige "El precio cambió desde una fecha" e indica el día. Las ventas anteriores conservan su precio. Si no lleva comisión, activa "No paga comisión".' },
      { modulo: 'productos', consulta: (c) => ({ producto: c.producto, editar: c.producto }), en: 'form-producto', titulo: 'Guarda el dato nuevo', texto: 'Antes de guardar ves cuánto cambia el pago. El valor anterior queda en Historial de cambios.' },
    ],
  },
  // Para armar las liquidaciones
  {
    id: 'descuentos-vendedor', grupo: 'liquidacion', corrige: ['descuento', 'bono'], dice: ['descontarle a un vendedor', 'agregar un descuento a una persona', 'bono', 'devolverle dinero a un vendedor', 'quitarle un monto a su pago', 'sumarle algo a un vendedor', 'el descuento de una sola persona'],
    titulo: 'Editar los descuentos de un vendedor', resumen: 'Desde su liquidación, con el total a la vista.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'descuentos', titulo: 'Abre los descuentos', texto: 'En Vendedores, abre al vendedor y haz clic en "Editar descuentos".' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, editar: 'descuentos' }), en: 'form-descuentos', titulo: 'Escribe los montos', texto: 'Cada concepto tiene su casilla. Escribe los montos sin signo. Abajo ves cómo cambia el total a pagar.' },
    ],
  },
  {
    id: 'venta-provis', grupo: 'revision', corrige: ['provis'], dice: ['venta provis', 'marcar como provis', 'producto con comisión provis', 'poner PR en una venta', 'la comisión provis', 'es de provis y salió a cero', 'pagar el provis', 'depósito en la tarjeta provis', 'provis aunque no llegue a la cuota', 'fue un regalo para el cliente', 'se entregó de regalo y salió a cero'],
    titulo: 'Marcar una venta Provis', resumen: 'Lleva su comisión completa, sin depender de la cuota y sin retención.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Marca la venta', texto: 'Abre la venta y haz clic en "Marcar Provis". Es lo que en el Excel anotabas como PR.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'liquidacion', titulo: 'Comprueba el depósito', texto: 'La app suma las ventas Provis del vendedor, hasta S/ 500, y muestra cuánto va a su tarjeta. Ese monto sale del total antes de la retención.' },
    ],
  },
  {
    id: 'comision-paquete', grupo: 'liquidacion', dice: ['comisión de un paquete', 'cómo se paga un combo', 'vendió la promoción completa', 'paquete incompleto', 'una sola comisión por varios productos', 'productos que se venden juntos'],
    titulo: 'Comprobar la comisión de un paquete', resumen: 'Un paquete completo lleva una sola comisión.', falta: conVenta,
    pasos: [
      { modulo: 'revisar', consulta: (c) => ({ linea: c.venta }), en: 'acciones-venta', titulo: 'Abre una venta del paquete', texto: 'Si sus productos están en el mismo documento, la app suma la comisión del paquete en una sola de esas ventas. Al abrir cualquiera se ve en cuál.' },
      { modulo: 'revisar', en: 'tabla-revisar', titulo: 'Revisa los incompletos', texto: 'Si falta un producto o las cantidades no coinciden, la venta queda en "Por revisar" con la observación "Paquete incompleto".' },
    ],
  },
  {
    id: 'vendedor-sin-cuota', grupo: 'liquidacion', dice: ['vendedor sin cuota', 'no tiene cuota', 'cuota x', 'no tiene meta', 'no le ponemos cuota', 'vende lo que quiera'],
    titulo: 'Liquidar a un vendedor sin cuota', resumen: 'Gana la Comisión 1 por cada venta.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', en: 'lista-vendedores', titulo: 'Abre al vendedor', texto: 'En Vendedores, haz clic en el que vende sin cuota.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'franja-vendedor', titulo: 'Indica que no tiene cuota', texto: 'Si no tiene montos en su cuota, en "Avance de cuota" aparece el botón "Vende sin cuota". Si los tiene, bórralos primero en "Cuotas y descuentos".' },
    ],
  },
  {
    id: 'compensar-sobreprecio', grupo: 'liquidacion', dice: ['vendió más barato', 'con qué se compensó', 'recuperar la diferencia con otros productos', 'vendió bajo el precio', 'por qué le descuentan', 'lo vendió más barato en un paquete', 'a quién se le descuenta el sobreprecio'],
    titulo: 'Ver cómo se compensó un precio más bajo', resumen: 'Qué productos de la compra cubrieron la diferencia y cuánto se descuenta.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'sobreprecio', titulo: 'Mira el sobreprecio', texto: 'En Vendedores, abre al vendedor. En "Sobreprecio del periodo" ves cuánto vendió por debajo del precio real, cuánto recuperó y cuánto se le descuenta.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, vista: 'calculo' }), en: 'mapa-calculo', titulo: 'Abre el paso Sobreprecio', texto: 'En la tabla de ese paso, cada venta más barata figura junto a las ventas que cubrieron su diferencia.' },
    ],
  },
  {
    id: 'pagar-lo-pendiente', grupo: 'liquidacion', dice: ['se le pagó de menos el mes pasado', 'faltó pagarle una comisión', 'pagar una diferencia de un mes cerrado', 'me equivoqué en un mes que ya cerré', 'reintegro de comisión', 'regularizar un pago anterior', 'llegaron ventas de un mes cerrado', 'una boleta que entró después del cierre'],
    titulo: 'Pagar una comisión pendiente de otro periodo', resumen: 'Se suma antes de la retención del 50 %.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'descuentos', titulo: 'Abre los descuentos', texto: 'En Vendedores, abre al vendedor y haz clic en "Editar descuentos".' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, editar: 'descuentos' }), en: 'form-descuentos', titulo: 'Escribe la comisión que faltó', texto: 'En "Comisión pendiente de otro periodo" escribe el monto completo. La app le aplica la retención y abajo ves el total a pagar.' },
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Si llegaron ventas después del cierre', texto: 'Carga el archivo en Carga de ventas. La app calcula cuánto le correspondía a cada vendedor con esas ventas y propone pagarlo en el periodo abierto. Puedes cambiar el monto o elegir "No pagar".' },
    ],
  },
  {
    id: 'descontar-saldo', grupo: 'liquidacion', dice: ['quedó en negativo', 'quedó debiendo el mes pasado', 'cobrarle lo que quedó debiendo', 'saldo negativo del periodo anterior', 'terminó en contra', 'arrastrar la deuda al mes siguiente'],
    titulo: 'Descontar el saldo en contra del periodo anterior', resumen: 'Cuando su total del periodo anterior quedó negativo.', falta: (c) => conVentas(c) ?? (c.saldos ? null : 'Nadie tiene un saldo en contra por descontar.'),
    pasos: [
      { modulo: 'vendedores', consulta: () => ({ vista: 'montos' }), en: 'saldos-por-descontar', titulo: 'Mira quién quedó en contra', texto: 'En Vendedores, "Cuotas y descuentos", la lista "Saldos por descontar" dice cuánto quedó debiendo cada uno. Haz clic en "Descontar" o en "No descontar".' },
      { modulo: 'vendedores', consulta: () => ({ vista: 'montos' }), en: 'montos', titulo: 'Descuenta solo una parte', texto: 'Si acordaron otro monto, escríbelo sin signo en la columna "Saldo anterior". Se resta después de la retención.' },
    ],
  },
  {
    id: 'reconocer-nivel', grupo: 'liquidacion', corrige: ['nivel'], dice: ['le faltó poco para la meta', 'casi llegó a la cuota', 'darle el nivel de cuota', 'hacer una excepción con la cuota', 'consideración', 'el gerente autorizó pagarle el nivel', 'igual páguele el nivel 2', 'no llegó por poco'],
    titulo: 'Reconocer un nivel de cuota por consideración', resumen: 'Cuando se quedó cerca y alguien lo autoriza.', falta: conVentas,
    pasos: [
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor }), en: 'ajustar-cuota', titulo: 'Abre su cuota', texto: 'En Vendedores, abre al vendedor y haz clic en "Ajustar cuota". Ahí figura cuánto le faltó.' },
      { modulo: 'vendedores', consulta: (c) => ({ codigo: c.vendedor, editar: 'cuota' }), en: 'form-cuota', titulo: 'Elige el nivel', texto: 'En "Nivel reconocido" elige el que corresponde, y escribe el motivo y quién lo confirmó. La diferencia en el pago se ve antes de guardar.' },
    ],
  },
  {
    id: 'ver-total', grupo: 'liquidacion', dice: ['cuánto hay que pagar este mes', 'total de comisiones', 'cómo va el mes', 'quién vendió más', 'quién va ganando', 'quién llegó a la meta', 'avance de las cuotas', 'gráficos', 'resumen del mes', 'cuánto se vendió', 'quién llegó a su cuota', 'ranking de vendedores', 'cuánto sale la planilla de comisiones'],
    titulo: 'Ver el total a pagar y cómo va el periodo', resumen: 'El total, el avance y la cuota de cada vendedor.', falta: (c) => (c.ventas ? null : 'Todavía no hay ventas cargadas en este periodo.'),
    pasos: [
      { modulo: 'resumen', en: 'cifras', titulo: 'Mira las cifras del periodo', texto: 'En Resumen del periodo están el total a pagar, cuánto falta revisar y cuánto se vendió.' },
      { modulo: 'resumen', en: 'cuotas', titulo: 'Compara a los vendedores', texto: 'Cada barra muestra cuánto avanzó un vendedor frente a su cuota.' },
      { modulo: 'resumen', en: 'liquidacion', titulo: 'Sigue la suma hasta el total', texto: 'Es la liquidación de todos los vendedores juntos, en el mismo orden que la de cada uno.' },
    ],
  },
  // Al empezar y al terminar un periodo
  {
    id: 'reabrir-periodo', grupo: 'cierre', corrige: ['cerrar', 'periodo'], dice: ['corregir algo de un mes cerrado', 'abrir otra vez el mes pasado', 'ya cerré y me falta algo', 'desbloquear el periodo', 'volver a abrir el periodo', 'cerré antes de tiempo', 'modificar un mes que ya pagué', 'tocar un mes cerrado'],
    titulo: 'Reabrir un periodo cerrado', resumen: 'Para corregir algo después del cierre.', falta: (c) => (c.abierto ? 'El periodo a la vista ya está abierto. Elige el periodo cerrado en la barra lateral.' : null),
    pasos: [
      { modulo: 'reportes', en: 'cerrar-periodo', titulo: 'Abre la reapertura', texto: 'Elige el periodo en la barra lateral y, en Reportes, haz clic en "Reabrir periodo".' },
      { modulo: 'reportes', pulsar: '[data-recorrido="cerrar-periodo"] button', en: 'confirmar-cierre', titulo: 'Confirma', texto: 'Los montos se calculan otra vez con los datos actuales y se borran los vistos buenos. Junto a cada total nuevo verás lo que se pagó en el cierre anterior. Al terminar, hay que pedirlos y cerrar de nuevo.' },
    ],
  },
  {
    id: 'cambiar-periodo', grupo: 'cierre', corrige: ['periodo'], dice: ['ver el mes pasado', 'ver un mes anterior', 'ir a otro mes', 'cambiar de mes', 'comparar con el mes anterior', 'las comisiones de meses anteriores', 'regresar a otro mes', 'consultar un periodo pasado'],
    titulo: 'Ver otro periodo', resumen: 'Todas las pantallas pasan al que elijas.', falta: (c) => (c.hayAnterior ? null : 'Por ahora hay un solo periodo.'),
    pasos: [
      { modulo: 'inicio', en: 'periodo', titulo: 'Elige el periodo', texto: 'Haz clic en el periodo, arriba en la barra lateral, y elige otro. Cada uno dice en qué estado está.' },
    ],
  },
  {
    id: 'reglas', grupo: 'cierre', corrige: ['regla', 'retención', 'tarjeta', 'porcentaje'], dice: ['cambiar el porcentaje de la tarjeta', 'recargo con tarjeta', 'cambiar la retención', 'confirmar las reglas', 'cómo calcula la app', 'los montos son provisionales', 'qué porcentaje se aplica con tarjeta', 'cuánto se retiene', 'cambiar la fórmula de la comisión', 'dice reglas provisionales', 'de cuánto es la retención'],
    titulo: 'Revisar las reglas de cálculo', resumen: 'El recargo por tarjeta, la retención y el orden de los conceptos.',
    pasos: [
      { modulo: 'reglas', en: 'reglas-calculo', titulo: 'Revisa los porcentajes', texto: 'En Configuración, "Reglas de cálculo", están los recargos y la retención. Si cambias uno, ves cuánto se mueve el pago antes de guardar.' },
      { modulo: 'reglas', en: 'reglas-pasos', titulo: 'Revisa el orden de los conceptos', texto: 'Así se llega de las comisiones al total a pagar. Si arriba dice "Reglas provisionales" y estás de acuerdo, haz clic en "Confirmar reglas".' },
    ],
  },
  // Tus datos y la app
  {
    id: 'restaurar-copia', grupo: 'app', corrige: ['copia'], dice: ['recuperar mis datos', 'se borró todo', 'pasar los datos a otra computadora', 'cambié de computadora', 'volver a una copia anterior', 'se malogró mi computadora', 'formatearon la máquina', 'usar la app en otra computadora', 'perdí toda la información'],
    titulo: 'Recuperar los datos de una copia', resumen: 'También sirve para pasar a otra computadora.',
    pasos: [
      { modulo: 'datos', en: 'copia-archivo', titulo: 'Abre la restauración', texto: 'En Configuración, "Datos", haz clic en "Restaurar una copia" y elige una fecha de la lista o el archivo, que está en "Copias de seguridad". En otra computadora, abre ahí la app y haz lo mismo.', practica: 'En la práctica el botón está apagado.' },
      { modulo: 'datos', en: 'copia-archivo', titulo: 'Compara antes de reemplazar', texto: 'La app muestra qué tienes ahora y qué trae la copia. Al confirmar, la app guarda primero una copia de lo actual y después lo reemplaza.' },
    ],
  },
  {
    id: 'datos-propios', grupo: 'app', sinPractica: true, dice: ['quitar los datos de ejemplo', 'empezar de verdad', 'usar mis propios datos', 'borrar la demostración', 'estos no son mis vendedores', 'quitar los datos falsos', 'borrar los datos de ejemplo'],
    titulo: 'Empezar con tus datos', resumen: 'Quitas la demostración y queda abierto el periodo actual.', falta: (c) => (c.demo ? null : 'La app ya trabaja con tus datos.'),
    pasos: [
      { modulo: 'carga', titulo: 'Quita la demostración', texto: 'En Carga de ventas, haz clic en "Empezar con datos propios". Se van los vendedores, precios y ventas de ejemplo.' },
      { modulo: 'productos', en: 'actualizar-lista', titulo: 'Carga la lista de precios', texto: 'En Catálogo de productos, haz clic en "Cargar lista de precios" y elige el Excel que envió logística. Lo que falte se puede completar con tu Excel de comisiones.' },
      { modulo: 'carga', en: 'carga-archivo', titulo: 'Carga las ventas', texto: 'Vuelve a Carga de ventas y elige el Excel de SIEERP. La app te propone registrar a los vendedores que encuentre.' },
    ],
  },
  {
    id: 'perfil', grupo: 'app', corrige: ['nombre', 'saludo'], dice: ['cambiar mi nombre', 'está mal mi nombre', 'cómo me llamo', 'cambiar el saludo', 'quitar la animación del inicio', 'ver otra vez la bienvenida', 'mi cargo', 'sale otro nombre', 'poner mi nombre', 'cambiar de usuario'],
    titulo: 'Cambiar tu nombre o la presentación', resumen: 'El saludo del Inicio usa tu nombre.',
    pasos: [
      { modulo: 'perfil', en: 'form-perfil', titulo: 'Abre tu perfil', texto: 'Haz clic en tu nombre, al pie de la barra lateral. Cambia tu nombre o tu cargo, decide si quieres la presentación al abrir la app y guarda.' },
    ],
  },
];

export const TAREAS_GUIA = import.meta.env?.MODE === 'web' ? tareasWeb(TAREAS) : TAREAS;

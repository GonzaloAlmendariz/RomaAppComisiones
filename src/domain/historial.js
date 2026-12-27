// Historial de cambios: qué se agrega a cada registro al guardar y cómo se lee después.
// Cada registro es { fecha, accion, ... }. Los que se guardaron antes de esta pantalla traen menos
// datos (sin persona, periodo ni montos anteriores): se muestran con lo que tienen. Funciones puras.

import { buscar } from './catalogo.js';
import { fechaHora, nombrePropio } from '../lib/formato.js';
import { localesDe, localesDelVendedor, vendedoresDelLocal } from './locales.js';
import { CAMPOS_VIGENCIA, preciosEnFecha, productosDelPeriodo } from './listasPrecios.js';

export const GRUPOS = Object.freeze([
  { id: 'ventas', nombre: 'Ventas' },
  { id: 'vendedores', nombre: 'Vendedores, cuotas y descuentos' },
  { id: 'productos', nombre: 'Productos y precios' },
  { id: 'carga', nombre: 'Carga y periodo' },
  { id: 'reglas', nombre: 'Reglas de cálculo' },
]);

const ACCIONES = {
  'corregir-linea': ['ventas', 'Venta corregida'],
  'quitar-correccion': ['ventas', 'Corrección quitada'],
  'marcar-revisada': ['ventas', 'Venta marcada como revisada'],
  'marcar-revisadas': ['ventas', 'Ventas marcadas como revisadas'],
  'aceptar-bajo-precio': ['ventas', 'Ventas bajo el precio real marcadas como revisadas'],
  'aceptar-devoluciones': ['ventas', 'Devoluciones marcadas como revisadas'],
  'cliente-cuenta': ['ventas', 'Cliente confirmado: sus ventas cuentan'],
  'unir-compras': ['ventas', 'Compras unidas'],
  'separar-compra': ['ventas', 'Documento separado de una compra'],
  'ajustar-descuento': ['ventas', 'Descuento de una compra ajustado'],
  'quitar-ajuste-descuento': ['ventas', 'Ajuste del descuento de una compra quitado'],
  'registrar-obsequio': ['ventas', 'Obsequio cubierto por su compra'],
  'anotar-motivo': ['ventas', 'Motivo anotado'],
  'quitar-revision': ['ventas', 'Revisión quitada'],
  'excluir-linea': ['ventas', 'Venta excluida'],
  'elegir-version': ['ventas', 'Versión de la venta elegida'],
  'contar-versiones': ['ventas', 'Versiones contadas como ventas distintas'],
  'incluir-linea': ['ventas', 'Venta incluida de nuevo'],
  'marcar-provis': ['ventas', 'Venta marcada como Provis'],
  'marcar-varias-provis': ['ventas', 'Ventas marcadas como Provis'],
  'descartar-provis': ['ventas', 'Posibles Provis descartadas'],
  'quitar-provis': ['ventas', 'Marca de venta Provis quitada'],
  'consultar-linea': ['ventas', 'Venta en consulta'],
  'responder-consulta': ['ventas', 'Respuesta registrada'],
  'quitar-consulta': ['ventas', 'Consulta quitada'],
  'editar-montos': ['vendedores', 'Cuotas y descuentos cambiados'],
  'editar-descuentos': ['vendedores', 'Descuentos cambiados'],
  'sin-cuota': ['vendedores', 'Vendedor sin cuota'],
  'confirmar-cuotas': ['vendedores', 'Cuotas confirmadas'],
  'confirmar-dias': ['vendedores', 'Periodo completo confirmado'],
  'confirmar-pago': ['vendedores', 'Pago confirmado'],
  'saldo-sin-descontar': ['vendedores', 'Saldo anterior sin descontar'],
  'diferencia-de-cierre': ['vendedores', 'Diferencia de un periodo cerrado'],
  'cuota-pendiente': ['vendedores', 'Cuota por registrar'],
  'ajustar-cuota': ['vendedores', 'Cuota ajustada'],
  'elegir-con-excel': ['vendedores', 'Diferencia con el Excel elegida'],
  'quitar-eleccion-excel': ['vendedores', 'Elección con el Excel quitada'],
  'quitar-elecciones-excel': ['vendedores', 'Elecciones con el Excel quitadas'],
  'registrar-vendedor': ['vendedores', 'Vendedor registrado'],
  'editar-vendedor': ['vendedores', 'Vendedor editado'],
  'registrar-local': ['vendedores', 'Local registrado'],
  'editar-local': ['vendedores', 'Local editado'],
  'quitar-local': ['vendedores', 'Local quitado'],
  'completar-producto': ['productos', 'Producto completado'],
  'registrar-producto': ['productos', 'Producto registrado'],
  'editar-producto': ['productos', 'Producto editado'],
  'corregir-precio': ['productos', 'Precio corregido'],
  'cambiar-precio': ['productos', 'Precio nuevo desde una fecha'],
  'confirmar-producto': ['productos', 'Producto confirmado'],
  'quitar-vigencia': ['productos', 'Lista de precios quitada de un producto'],
  'aplicar-lista-precios': ['productos', 'Lista de precios aplicada'],
  'editar-lista-precios': ['productos', 'Nombre o grupo de una lista de precios cambiado'],
  'quitar-lista-precios': ['productos', 'Lista de precios quitada'],
  'guardar-lista-precios': ['productos', 'Lista de precios guardada para otro periodo'],
  'descartar-lista-precios': ['productos', 'Lista de precios guardada, descartada'],
  'descartar-fila': ['carga', 'Fila con un dato dañado, descartada'],
  'lista-inicial': ['productos', 'Lista de precios completada con el Excel de comisiones'],
  'cargar-ventas': ['carga', 'Ventas cargadas'],
  'confirmar-carga': ['carga', 'Carga confirmada como completa'],
  'deshacer-carga': ['carga', 'Carga de ventas deshecha'],
  'sin-ventas': ['carga', 'Vendedor sin ventas confirmado'],
  'quitar-sin-ventas': ['carga', 'Confirmación de vendedor sin ventas quitada'],
  'abrir-periodo': ['carga', 'Periodo abierto'],
  'pasar-a-revision': ['carga', 'Periodo pasado a revisión'],
  'enviar-a-visto-bueno': ['carga', 'Periodo enviado a visto bueno'],
  'registrar-visto-bueno': ['carga', 'Respuesta del vendedor registrada'],
  'cerrar-periodo': ['carga', 'Periodo cerrado'],
  'reabrir-periodo': ['carga', 'Periodo reabierto'],
  'restaurar-copia': ['carga', 'Copia restaurada'],
  'editar-reglas': ['reglas', 'Reglas cambiadas'],
  'confirmar-reglas': ['reglas', 'Reglas confirmadas'],
  'actualizar-reglas': ['reglas', 'Reglas actualizadas con el cuestionario'],
};

// Dato guardado → nombre en pantalla y tipo de valor. Los conceptos de la liquidación traen su propio nombre.
const DATOS = {
  precioReal: ['Precio real', 'monto'],
  comision1: ['Comisión 1', 'monto'],
  comision2: ['Comisión 2', 'monto'],
  comisionProvis: ['Comisión Provis', 'monto'],
  precioBase: ['Precio público', 'monto'],
  precioTienda: ['Precio de tienda', 'monto'],
  precioMinimo: ['Precio mínimo', 'monto'],
  sinComision: ['No paga comisión', 'si-no'],
  codigo: ['Código', 'texto'],
  descripcion: ['Descripción', 'texto'],
  unidad: ['Unidad', 'texto'],
  linea: ['Línea de producto', 'texto'],
  marca: ['Marca', 'texto'],
  sap: ['Código SAP', 'texto'],
  nombre: ['Nombre', 'texto'],
  estado: ['Estado', 'texto'],
  fechaIngreso: ['Fecha de ingreso', 'fecha'],
  fechaSalida: ['Fecha de salida', 'fecha'],
  locales: ['Locales', 'texto'],
  puntos: ['Puntos de venta en SIEERP', 'texto'],
  cuota1: ['Cuota nivel 1', 'monto'],
  cuota2: ['Cuota nivel 2', 'monto'],
  dias: ['Días trabajados', 'numero'],
  diasBase: ['Días laborables del periodo', 'numero'],
  nivel: ['Nivel concedido', 'numero'],
  retencion: ['Retención', 'porcentaje'],
  total: ['Total a pagar', 'monto'],
  descuentoCompra: ['Descuento por la compra', 'monto'],
};
const CORRECCION = ['precioReal', 'comision1', 'comision2'];
const PRODUCTO = ['codigo', 'descripcion', 'unidad', 'linea', 'marca', 'sap', 'comisionProvis', ...CAMPOS_VIGENCIA];
const VENDEDOR = ['codigo', 'nombre', 'estado', 'fechaIngreso', 'fechaSalida', 'locales', 'cuota1', 'cuota2'];

/** Cambios hechos a mano que mueven lo que se paga: son los que conviene explicar. */
const AJUSTES = new Set(['corregir-linea', 'quitar-correccion', 'unir-compras', 'separar-compra', 'ajustar-descuento', 'quitar-ajuste-descuento', 'excluir-linea', 'incluir-linea',
  'elegir-version', 'contar-versiones', 'marcar-provis', 'marcar-varias-provis', 'quitar-provis', 'editar-montos', 'editar-descuentos', 'sin-cuota', 'saldo-sin-descontar', 'diferencia-de-cierre',
  'ajustar-cuota', 'elegir-con-excel', 'editar-producto', 'corregir-precio', 'cambiar-precio', 'quitar-vigencia', 'editar-reglas', 'reabrir-periodo']);

const DE_LA_COMPRA = new Set(['ajustar-descuento', 'quitar-ajuste-descuento']);

const valor = (x) => (x === undefined || x === '' ? null : x);

/** Datos que cambiaron entre dos objetos: [{ dato, antes, ahora }]. */
function diferencias(antes, ahora, datos) {
  return datos.map((dato) => ({ dato, antes: valor(antes?.[dato]), ahora: valor(ahora?.[dato]) }))
    .filter((c) => c.antes !== c.ahora && !(c.dato === 'sinComision' && !c.antes && !c.ahora));
}

const periodoCon = (datos, id) => datos.periodos.find((p) => p.id === id);

/** El elemento con ese código antes del cambio. Si el código cambió, es el que dejó de existir. */
function previo(antes, ahora, codigo) {
  const igual = antes.find((x) => x.codigo === codigo);
  if (igual || antes.length !== ahora.length) return igual;
  const vigentes = new Set(ahora.map((x) => x.codigo));
  return antes.find((x) => !vigentes.has(x.codigo));
}

function cambiosDeProducto(anterior, nuevos, idPeriodo, codigo) {
  const [antes, ahora] = [anterior, nuevos].map((d) => productosDelPeriodo(d, periodoCon(d, idPeriodo)));
  const [a, b] = [previo(antes, ahora, codigo), ahora.find((p) => p.codigo === codigo)];
  const cambios = diferencias(a, b, PRODUCTO);
  if (!a || !b || cambios.some((c) => CAMPOS_VIGENCIA.includes(c.dato))) return cambios;
  // Un cambio en un precio con fecha no toca los del inicio del periodo: se compara desde la primera fecha en que difieren.
  const fechas = [...new Set([a, b].flatMap((p) => (p.vigencias ?? []).map((v) => v.desde)))].sort();
  for (const f of fechas) {
    const conFecha = diferencias(preciosEnFecha(a, f), preciosEnFecha(b, f), CAMPOS_VIGENCIA);
    if (conFecha.length) return [...cambios, ...conFecha];
  }
  return cambios;
}

function cambiosDeVendedor(anterior, nuevos, idPeriodo, codigo) {
  const con = (datos, v) => {
    const [cuota1, cuota2] = periodoCon(datos, idPeriodo)?.config.cuotas?.[v?.codigo] ?? [];
    return v && { ...v, locales: localesDelVendedor(v, localesDe(datos)).map((l) => l.nombre).join(', '), cuota1, cuota2 };
  };
  return diferencias(con(anterior, previo(anterior.vendedores, nuevos.vendedores, codigo)),
    con(nuevos, nuevos.vendedores.find((v) => v.codigo === codigo)), VENDEDOR);
}

const localCon = (datos, id) => localesDe(datos).find((l) => l.id === id);

function cambiosDeLocal(anterior, nuevos, id) {
  const [a, b] = [anterior, nuevos].map((d) => { const l = localCon(d, id); return l && { nombre: l.nombre, puntos: l.puntos.join(', ') }; });
  return diferencias(a, b, ['nombre', 'puntos']);
}

function cambiosDeReglas(antes, ahora) {
  const de = ({ config }) => ({
    retencion: config.conceptos.find((c) => c.codigo === 'RETENCION')?.porcentaje,
    ...Object.fromEntries((config.recargos ?? []).map((r) => [`recargo:${r.nombre}`, r.porcentaje])),
  });
  const [a, b] = [de(antes), de(ahora)];
  return diferencias(a, b, [...new Set([...Object.keys(a), ...Object.keys(b)])]);
}

const idVenta = (e) => e.linea ?? e.lineas?.[0] ?? null;
/** El periodo de la venta. Si el mismo documento figura en varios, vale el periodo en el que se trabajaba. */
function periodoDeVenta(datos, id, idPeriodo) {
  const con = datos.periodos.filter((p) => p.lineas.some((l) => l.id === id));
  return (con.find((p) => p.id === idPeriodo) ?? con[0])?.id;
}

/**
 * Agrega a los registros nuevos lo que hace falta para entenderlos después: quién hizo el cambio, en qué
 * periodo, los valores anteriores y nuevos, y cuánto movió el pago.
 * @param persona   quien usa la app
 * @param idPeriodo periodo en el que se trabajaba
 * @param lineasAntes, lineasAhora Map(id → venta calculada), si se recalculó
 * @param efecto    { antes, despues } del total que se movió (efectoEnPagos), o null
 * @param vendedor  código del vendedor de ese total. Sin él, es el total del periodo.
 * @param vendedores Map(código → { antes, despues }) con el total a pagar de cada uno
 */
export function completarRegistros(anterior, nuevos, { persona = '', idPeriodo = null, lineasAntes, lineasAhora, efecto = null, vendedor = null, vendedores } = {}) {
  const previos = anterior.historial ?? [];
  const todos = nuevos.historial ?? [];
  // Solo se completa lo que se agregó al final.
  if (todos.length <= previos.length || previos.some((e, i) => e !== todos[i])) return nuevos;

  const completar = (e) => {
    const venta = idVenta(e);
    const id = e.periodo ?? (venta ? periodoDeVenta(nuevos, venta, idPeriodo) : null) ?? idPeriodo;
    const [pa, pn] = [periodoCon(anterior, id), periodoCon(nuevos, id)];
    let cambios = e.cambios ?? [];
    if (e.accion === 'corregir-linea' || e.accion === 'registrar-obsequio' || e.accion === 'quitar-correccion') cambios = lineasAhora ? diferencias(lineasAntes?.get(venta), lineasAhora.get(venta), CORRECCION) : [];
    else if (e.producto && pa && pn) cambios = cambiosDeProducto(anterior, nuevos, id, e.producto);
    else if (e.accion === 'editar-vendedor' || e.accion === 'registrar-vendedor') cambios = cambiosDeVendedor(anterior, nuevos, id, e.vendedor);
    else if (e.accion === 'editar-local' || e.accion === 'registrar-local') cambios = cambiosDeLocal(anterior, nuevos, e.local);
    else if (e.accion === 'editar-descuentos' && pn) cambios = diferencias(pa?.montos?.[e.vendedor], pn.montos?.[e.vendedor], Object.keys(e.montos)).filter((c) => (c.antes ?? 0) !== (c.ahora ?? 0));
    else if (e.accion === 'ajustar-cuota' && pn) cambios = diferencias(pa?.ajustesCuota?.[e.vendedor], pn.ajustesCuota?.[e.vendedor], ['dias', 'diasBase', 'nivel']);
    else if (e.accion === 'editar-reglas' && pa && pn) cambios = cambiosDeReglas(pa, pn);

    const consulta = ['consultar-linea', 'responder-consulta'].includes(e.accion) && pn?.lineas.find((l) => l.id === venta)?.consulta;
    const nota = e.accion === 'registrar-visto-bueno' ? pn?.vistosBuenos?.[e.vendedor]?.nota
      : consulta && (e.accion === 'consultar-linea' ? consulta.pregunta : consulta.respuesta);
    // El nombre queda en el registro: el local puede quitarse después.
    const local = e.local && (localCon(nuevos, e.local) ?? localCon(anterior, e.local));
    const loTenian = e.accion === 'quitar-local' ? vendedoresDelLocal(e.local, anterior.vendedores).map((v) => v.nombre) : [];
    // En un cambio de varios vendedores, el total de cada uno va por separado.
    const deCada = e.accion === 'editar-montos' && vendedores
      ? Object.fromEntries([...new Set(cambios.map((c) => c.vendedor))].map((v) => [v, vendedores.get(v)]).filter(([, t]) => t && t.antes !== t.despues))
      : null;
    return {
      ...e,
      ...(id ? { periodo: id } : {}),
      ...(e.persona || !persona ? {} : { persona }),
      ...(cambios.length ? { cambios } : {}),
      ...(nota ? { nota } : {}),
      ...(local ? { nombreLocal: local.nombre } : {}),
      ...(loTenian.length ? { loTenian } : {}),
      ...(efecto ? { efecto: { ...(vendedor ? { vendedor } : {}), antes: efecto.antes, despues: efecto.despues } } : {}),
      ...(deCada && Object.keys(deCada).length ? { efectos: deCada } : {}),
    };
  };
  return { ...nuevos, historial: [...previos, ...todos.slice(previos.length).map(completar)] };
}

/** Los datos cambiados con su nombre y el tipo de valor con que se muestran. */
function conNombre(cambios, conceptos) {
  return cambios.map(({ dato, antes = null, ahora = null }) => {
    const [nombre, tipo] = dato.startsWith('recargo:') ? [`Recargo con ${dato.slice(8)}`, 'porcentaje'] : DATOS[dato] ?? [conceptos.get(dato) ?? dato, 'monto'];
    return { dato, nombre, tipo, antes, ahora };
  });
}

/** Lo que solo se guardó como valor nuevo: el total que se cerró y los registros anteriores a esta pantalla. */
function cambiosAnteriores(e) {
  const nuevos = e.correccion ?? e.campos ?? e.montos ?? (e.total === undefined ? null : { total: e.total });
  return nuevos ? Object.entries(nuevos).filter(([, v]) => v !== null && v !== undefined).map(([dato, ahora]) => ({ dato, ahora })) : [];
}

function notasDe(e) {
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
  if (e.accion === 'cargar-ventas') {
    return [e.archivo && `Archivo ${e.archivo}.`, `${[plural(e.nuevas ?? 0, 'venta nueva', 'ventas nuevas'), e.cambiadas && plural(e.cambiadas, 'cambiada', 'cambiadas'), e.provis && plural(e.provis, 'marcada como Provis', 'marcadas como Provis'), e.excluidas && plural(e.excluidas, 'excluida', 'excluidas'), e.senaladas && plural(e.senaladas, 'ausente por revisar', 'ausentes por revisar')].filter(Boolean).join(', ')}.`];
  }
  if (e.accion === 'deshacer-carga') {
    return [e.archivo && `Archivo ${e.archivo}.`, [
      `${plural(e.retiradas, 'venta retirada', 'ventas retiradas')}`,
      e.restauradas && `${e.restauradas} con sus datos anteriores`,
      e.incluidas && plural(e.incluidas, 'incluida otra vez', 'incluidas otra vez'),
    ].filter(Boolean).join(', ').concat('.')];
  }
  if (e.accion === 'elegir-con-excel') return [`${e.motivo}: vale ${e.vale === 'excel' ? 'el Excel' : 'la app'}.`];
  if (e.accion === 'quitar-eleccion-excel') return [`${e.motivo}.`];
  if (e.accion === 'lista-inicial') return [e.archivo && `Archivo ${e.archivo}.`, e.nuevos !== undefined && `${plural(e.nuevos, 'producto nuevo', 'productos nuevos')}.`];
  if (e.accion === 'aplicar-lista-precios' || e.accion === 'guardar-lista-precios') return [e.archivo && `Archivo ${e.archivo}.`, e.siguientes && 'También en los periodos abiertos que siguen.'];
  if (e.accion === 'quitar-lista-precios') return [e.siguientes && 'También en los periodos abiertos que siguen.'];
  if (e.accion === 'quitar-vigencia') return [e.lista && `Lista quitada: ${e.lista}`];
  if (e.accion === 'cambiar-precio') return [e.lista && `Comunicado o lista: ${e.lista}`];
  if (e.accion === 'registrar-visto-bueno') return [{ recibido: 'Dio su visto bueno.', consulta: 'Tiene una consulta.', 'sin-respuesta': 'No respondió.' }[e.respuesta], e.nota];
  if (e.accion === 'quitar-local') return [e.loTenian && `Lo tenían: ${e.loTenian.join(', ')}.`];
  if (e.accion === 'reabrir-periodo') return ['Se borraron los vistos buenos. Lo pagado en el cierre se conserva.'];
  if (e.accion === 'restaurar-copia') return [e.copia && `Copia del ${fechaHora(e.copia)}. Lo registrado después de esa fecha está en la copia que se guardó antes de restaurar.`];
  if (e.accion === 'unir-compras') return [e.con && `Con ${e.con}${e.otroCliente ? ', de otro cliente' : ''}.`, e.motivo && `Motivo: ${e.motivo}`];
  if (e.accion === 'consultar-linea') return [e.nota && `Pregunta: ${e.nota}`];
  if (e.accion === 'responder-consulta') return [e.nota && `Respuesta: ${e.nota}`];
  return [
    e.detalle,
    e.motivo && `Motivo: ${e.motivo}`,
    e.motivoDias && `Motivo de los días: ${e.motivoDias}`,
    e.motivoNivel && `Motivo del nivel: ${e.motivoNivel}`,
    e.autorizadoPor && `Confirmado por ${e.autorizadoPor}`,
  ];
}

/**
 * El historial listo para mostrarse, del cambio más reciente al más antiguo. Un cambio de cuotas y
 * descuentos de varios vendedores se separa en una fila por vendedor.
 * @returns {{ id, fecha, persona, periodo, grupo, titulo, sobre: { nombre, detalle }|null, vendedor: string|null,
 *   cambios: { dato, nombre, tipo, antes, ahora }[], notas: string[],
 *   ventas: string[] (identificadores), ajuste: si es un cambio a mano que mueve el pago,
 *   motivo: { texto, persona, fecha, anteriores }|null (el que se anotó después), conMotivo: si se sabe por qué se hizo,
 *   efecto: { de: string|null, antes, despues }|null (de: de quién es el total, si no es el vendedor de la fila),
 *   destino: { modulo, ...consulta } }[]}
 */
export function leerHistorial(datos) {
  const ventas = new Map(datos.periodos.flatMap((p) => p.lineas.map((l) => [l.id, { ...l, periodo: p.id }])));
  const vendedores = new Map(datos.vendedores.map((v) => [v.codigo, v.nombre]));
  const conceptos = new Map(datos.periodos.flatMap((p) => p.config.conceptos.map((c) => [c.codigo, c.nombre])));
  const productos = new Map(datos.periodos.flatMap((p) => productosDelPeriodo(datos, p).map((x) => [x.codigo, x.descripcion])));
  const nombreVendedor = (codigo) => vendedores.get(codigo) ?? `Vendedor ${codigo}`;

  const filas = (datos.historial ?? []).flatMap((e, i) => {
    const [grupo, titulo] = ACCIONES[e.accion] ?? ['carga', 'Otro cambio'];
    const venta = ventas.get(idVenta(e)) ?? null;
    const base = {
      id: `${i}`, orden: i, fecha: e.fecha ?? '', persona: e.persona ?? '', periodo: e.periodo ?? venta?.periodo ?? null, grupo, titulo,
      sobre: null, vendedor: null, notas: notasDe(e).filter(Boolean), efecto: null,
      ventas: [...(e.lineas ?? [e.linea]), e.compraDe].filter(Boolean), ajuste: AJUSTES.has(e.accion), motivo: e.motivoAnotado ?? null,
      // El detalle de unos descuentos trae la nota de cada uno. La elección con el Excel guarda ahí el tipo de diferencia.
      conMotivo: Boolean(e.motivoAnotado || (e.accion !== 'elegir-con-excel' && (e.motivo || e.motivoDias || e.motivoNivel)) || e.detalle?.includes('Nota de ')),
    };
    const { periodo } = base;
    const cambios = (lista) => conNombre(lista, conceptos);

    if (e.accion === 'editar-montos') {
      return [...new Set((e.cambios ?? []).map((c) => c.vendedor))].map((codigo, n) => ({
        ...base, id: `${i}-${n}`, vendedor: codigo, sobre: { nombre: nombreVendedor(codigo), detalle: `Código ${codigo}` },
        cambios: cambios(e.cambios.filter((c) => c.vendedor === codigo)),
        efecto: e.efectos?.[codigo] ? { de: null, ...e.efectos[codigo] } : null,
        destino: { modulo: 'vendedores', codigo, periodo },
      }));
    }
    const deFila = e.vendedor ?? venta?.codigoVendedor;
    const efecto = e.efecto && { de: !e.efecto.vendedor ? 'periodo' : e.efecto.vendedor === deFila ? null : nombreVendedor(e.efecto.vendedor), antes: e.efecto.antes, despues: e.efecto.despues };
    const fila = { ...base, cambios: cambios(e.cambios ?? cambiosAnteriores(e)), efecto: efecto ?? null };
    if (idVenta(e)) {
      const varias = e.lineas?.length > 1;
      return [{
        ...fila,
        vendedor: venta?.codigoVendedor ?? null,
        sobre: venta
          ? { nombre: DE_LA_COMPRA.has(e.accion) ? `Compra de ${nombrePropio(venta.cliente) || 'un cliente sin nombre'}` : venta.descripcion, detalle: varias ? `${e.lineas.length} ventas` : `Documento ${venta.serie}-${venta.numero}, ${nombreVendedor(venta.codigoVendedor)}` }
          : { nombre: 'Venta que ya no está en los datos', detalle: '' },
        destino: venta ? { modulo: 'vendedores', codigo: venta.codigoVendedor, periodo, vista: 'lineas', linea: varias ? '' : venta.id } : { modulo: 'revisar', periodo },
      }];
    }
    if (e.producto) {
      return [{ ...fila, sobre: { nombre: productos.get(e.producto) ?? `Producto ${e.producto}`, detalle: `Código ${e.producto}`, ...(['corregir-precio', 'cambiar-precio'].includes(e.accion) && e.desde ? { desde: e.desde } : {}) },
        destino: { modulo: 'productos', periodo, ...(productos.has(e.producto) ? { producto: e.producto } : {}) } }];
    }
    if (e.vendedor) {
      const ficha = e.accion.endsWith('-vendedor');
      return [{ ...fila, vendedor: e.vendedor, sobre: { nombre: nombreVendedor(e.vendedor), detalle: `Código ${e.vendedor}` },
        destino: e.accion === 'registrar-visto-bueno' ? { modulo: 'reportes', periodo } : ficha ? { modulo: 'equipo', periodo, q: e.vendedor } : { modulo: 'vendedores', codigo: e.vendedor, periodo } }];
    }
    if (e.local) return [{ ...fila, sobre: { nombre: e.nombreLocal ?? 'Local', detalle: 'Local' }, destino: { modulo: 'locales', periodo } }];
    if (e.accion.endsWith('-lista-precios')) return [{ ...fila, sobre: { nombre: e.lista || 'Lista de precios', desde: e.desde ?? null }, destino: { modulo: 'productos', periodo } }];
    if (['enviar-a-visto-bueno', 'cerrar-periodo', 'reabrir-periodo'].includes(e.accion)) return [{ ...fila, destino: { modulo: 'reportes', periodo } }];
    return [{ ...fila, destino: { modulo: { productos: 'productos', reglas: 'reglas' }[grupo] ?? 'carga', periodo } }];
  });
  // La fecha decide. En el mismo instante, el último registrado va primero.
  return filas.sort((a, b) => b.fecha.localeCompare(a.fecha) || b.orden - a.orden);
}

/** Cambios de las ventas de una compra. El mismo documento puede figurar en dos periodos: solo cuentan los del suyo. */
export function cambiosDeLaCompra(datos, compra, idPeriodo) {
  const suyas = new Set(compra.ventas.map((l) => l.id));
  return leerHistorial(datos).filter((f) => f.periodo === idPeriodo && f.ventas.some((id) => suyas.has(id)));
}

/** Busca por documento, producto, vendedor, persona, tipo de cambio o motivo. */
export const buscarCambios = (filas, texto) => buscar(filas, texto, (f) => [f.titulo, f.sobre?.nombre, f.sobre?.detalle, f.persona, ...f.notas, f.motivo?.texto, ...f.cambios.map((c) => c.nombre)]);

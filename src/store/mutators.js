// Cada cambio al estado es una función pura (datos) => datos.
// La interfaz solo llama a mutate(mutador(...)).

import { claveDeDocumento, comprasDelPeriodo } from '../domain/compras.js';
import { calcularPeriodo, loRevisado } from '../domain/calculo.js';
import { congelar, situacionDelCierre } from '../domain/cierre.js';
import { CONCEPTO_DIFERENCIA } from '../domain/diferenciaCerrado.js';
import { elegir, quitarEleccion, ventasQueCambian } from '../domain/eleccionExcel.js';
import { conLista } from '../domain/gruposDeListas.js';
import { clavePunto, idsValidos, localesDe } from '../domain/locales.js';
import { anotarLista, conPromociones, llevarALosSiguientes, quitarLista } from '../domain/listasAplicadas.js';
import { nuevoPeriodoDesde, VERSION_DATOS } from '../domain/listasPrecios.js';
import { conArrastre, configPredeterminada } from '../domain/reglas.js';

/** Cambia un periodo. Un periodo cerrado no se modifica: primero hay que reabrirlo. */
const conPeriodo = (datos, idPeriodo, cambio) => ({
  ...datos,
  periodos: datos.periodos.map((p) => (p.id !== idPeriodo || p.estado === 'cerrado' ? p : cambio(p))),
});

/**
 * Guarda con qué motivos, precio y comisión se decidió sobre unas ventas, ya con la decisión puesta. Si después
 * cambian, por ejemplo por una lista nueva, el cálculo las devuelve a Por revisar.
 */
function conLoRevisado(datos, idPeriodo, ids) {
  const periodo = datos.periodos.find((p) => p.id === idPeriodo);
  if (!periodo?.config || periodo.estado === 'cerrado') return datos;
  const vistas = new Map(calcularPeriodo(datos, periodo).lineas.filter((l) => ids.has(l.id)).map((l) => [l.id, loRevisado(l)]));
  return conPeriodo(datos, idPeriodo, (p) => ({ ...p, lineas: p.lineas.map((l) => (vistas.has(l.id) ? { ...l, revision: vistas.get(l.id) } : l)) }));
}

/** Cambia varias ventas con la misma decisión. */
const conLineas = (datos, idPeriodo, ids, cambio) =>
  conPeriodo(datos, idPeriodo, (p) => ({ ...p, lineas: p.lineas.map((l) => (ids.has(l.id) ? cambio(l) : l)) }));

const sinRevision = ({ revision: _, ...l }) => l;

const conLinea = (datos, idPeriodo, idLinea, cambio) =>
  conPeriodo(datos, idPeriodo, (p) => ({ ...p, lineas: p.lineas.map((l) => (l.id === idLinea ? cambio(l) : l)) }));

/** Decidir sobre una venta cierra su consulta y confirma lo que señaló o marcó una carga. Queda como registro. */
const decidida = ({ marcaExcel: _, ...l }) => ({
  ...l,
  ...(l.consulta ? { consulta: { ...l.consulta, cerrada: true } } : {}),
  ...(l.cambio ? { cambio: { ...l.cambio, porConfirmar: false } } : {}),
  ...(l.falta ? { falta: { ...l.falta, porConfirmar: false } } : {}),
});

/** El motivo es de la decisión: si se quita, se va con ella. */
const sinMotivo = ({ motivoDecision: _, ...l }) => l;
const sinMarcaExcel = ({ marcaExcel: _, ...l }) => l;
const sinRespuestaDeCliente = ({ clienteCuenta: _, ...l }) => l;

/** lineas: identificador de una venta, o de varias que se marcan juntas. */
export const marcarRevisada = (idPeriodo, lineas, revisada = true) => (datos) => {
  const ids = new Set([lineas].flat());
  const marcadas = conLineas(datos, idPeriodo, ids, (l) => ({ ...sinRevision(decidida(revisada ? l : sinMotivo(sinRespuestaDeCliente(l)))), revisada }));
  return revisada ? conLoRevisado(marcadas, idPeriodo, ids) : marcadas;
};

/** La venta cuenta aunque se hayan excluido otras de su cliente. La app deja de preguntar por él. */
export const confirmarCliente = (idPeriodo, idLinea) => (datos) => conLoRevisado(
  conLinea(datos, idPeriodo, idLinea, (l) => ({ ...sinRevision(decidida(l)), revisada: true, clienteCuenta: true })), idPeriodo, new Set([idLinea]));

/** Por qué se decidió así: { motivo, persona, fecha }. Sin motivo se quita el que había. */
export const anotarMotivo = (idPeriodo, idLinea, detalle) => (datos) =>
  conLinea(datos, idPeriodo, idLinea, ({ motivoDecision: _, ...l }) => (detalle?.motivo ? { ...l, motivoDecision: detalle } : l));

/** Ventas que la app propuso como Provis y no lo son: no se vuelven a proponer. */
export const descartarProvis = (idPeriodo, ids) => (datos) =>
  conLineas(datos, idPeriodo, new Set(ids), (l) => ({ ...l, noProvis: true }));

/**
 * Una venta Provis lleva su comisión aparte de la cuota. Marcarla la da por revisada. Al quitarle la marca no se
 * vuelve a proponer, y tampoco la marca una carga posterior del mismo Excel.
 */
export const marcarProvis = (idPeriodo, lineas, provis = true) => (datos) => {
  const ids = new Set([lineas].flat());
  const marcadas = conLineas(datos, idPeriodo, ids, ({ provis: _, revision: __, noProvis: ___, ...l }) => (provis ? { ...decidida(l), provis, revisada: true } : { ...sinMotivo(sinMarcaExcel(l)), noProvis: true, revisada: false }));
  return provis ? conLoRevisado(marcadas, idPeriodo, ids) : marcadas;
};

/** consulta: { a, pregunta, persona, fecha }. Reemplaza a la anterior, si la había. */
export const consultarLinea = (idPeriodo, idLinea, consulta) => (datos) =>
  conLinea(datos, idPeriodo, idLinea, (l) => ({ ...l, consulta }));

export const responderConsulta = (idPeriodo, idLinea, respuesta) => (datos) =>
  conLinea(datos, idPeriodo, idLinea, (l) => ({ ...l, consulta: { ...l.consulta, respuesta } }));

export const quitarConsulta = (idPeriodo, idLinea) => (datos) =>
  conLinea(datos, idPeriodo, idLinea, ({ consulta: _, ...l }) => l);

const mismoGrupo = (l, { version }) => Boolean(version && l.version?.grupo === version.grupo);

/** Cambia las demás versiones de una venta, que pueden estar en otro periodo si traen otra fecha. */
const conVersiones = (datos, elegida, cambio) => datos.periodos.reduce((d, p) => (p.lineas.some((l) => mismoGrupo(l, elegida))
  ? conPeriodo(d, p.id, (x) => ({ ...x, lineas: x.lineas.map((l) => (mismoGrupo(l, elegida) ? cambio(l) : l)) })) : d), datos);

const lineaDe = (datos, idPeriodo, idLinea) => datos.periodos.find((p) => p.id === idPeriodo)?.lineas.find((l) => l.id === idLinea);
const descartar = (l) => ({ ...decidida(l), excluida: true, version: { ...l.version, porConfirmar: false, descartada: true } });
const sinDuda = ({ version: { descartada: _, ...version }, ...l }) => ({ ...l, version: { ...version, porConfirmar: false } });

/** Vale la versión de esta venta: las demás se excluyen. Sus otras observaciones siguen por decidir. */
export const elegirVersion = (idPeriodo, idLinea) => (datos) => {
  const elegida = lineaDe(datos, idPeriodo, idLinea);
  if (!elegida?.version) return datos;
  return conVersiones(datos, elegida, (l) => (l.version.n === elegida.version.n ? sinDuda(l) : descartar(l)));
};

/** No son versiones de una venta sino ventas distintas: cuentan todas las que no estén excluidas. */
export const contarVersiones = (idPeriodo, idLinea) => (datos) => {
  const elegida = lineaDe(datos, idPeriodo, idLinea);
  return elegida?.version ? conVersiones(datos, elegida, (l) => (l.excluida ? l : sinDuda(l))) : datos;
};

export const excluirLinea = (idPeriodo, idLinea, excluida = true) => (datos) => {
  const antes = lineaDe(datos, idPeriodo, idLinea);
  const con = conLinea(datos, idPeriodo, idLinea, ({ ausente: _, ...l }) => (excluida && l.version?.porConfirmar ? descartar(l) : { ...(excluida ? decidida(sinRespuestaDeCliente(l)) : sinMotivo(l)), excluida }));
  if (!antes?.version || (excluida ? !antes.version.porConfirmar : !antes.version.descartada)) return con;
  // Al excluir una versión, la duda termina si queda una sola. Al incluirla otra vez, vuelve.
  const quedan = new Set(con.periodos.flatMap((p) => p.lineas.filter((l) => mismoGrupo(l, antes) && !l.excluida).map((l) => l.version.n)));
  return conVersiones(con, antes, (l) => (l.excluida ? l : quedan.size > 1 ? { ...sinDuda(l), version: { ...sinDuda(l).version, porConfirmar: true } } : sinDuda(l)));
};

/**
 * correccion: { precioReal?, comision1?, comision2? } en céntimos; null quita ese campo.
 * detalle: { motivo?, persona?, fecha? } queda junto a la corrección para entenderla después.
 */
export const corregirLinea = (idPeriodo, idLinea, correccion, detalle = null) => (datos) => conLoRevisado(
  conLinea(datos, idPeriodo, idLinea, (l) => {
    const c = { ...(l.correccion ?? {}), ...correccion };
    // La comisión del Excel deja de valer con cualquier nivel si después se escribe otra.
    if ('comision1' in correccion || 'comision2' in correccion) delete c.fija;
    for (const k of Object.keys(c)) if (c[k] === null || c[k] === undefined) delete c[k];
    const { correccion: _, detalleCorreccion: previo, ...resto } = decidida(l);
    if (!Object.keys(c).length) return resto;
    const d = detalle ?? previo;
    return { ...resto, correccion: c, ...(d ? { detalleCorreccion: d } : {}) };
  }), idPeriodo, new Set([idLinea]));

/**
 * Completa o cambia montos de un producto en la lista del periodo, sin tocar lo demás.
 * desde: fecha de la lista que rige para la venta, si no es la del inicio del periodo.
 */
export const completarProducto = (idPeriodo, codigo, campos, desde = null) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => ({
    ...p,
    productos: (p.productos ?? datos.productos ?? []).map((x) => (x.codigo !== codigo ? x : desde
      ? { ...x, vigencias: x.vigencias.map((v) => (v.desde === desde ? { ...v, ...campos } : v)) }
      : { ...x, ...campos })),
  }));

export const quitarCorreccion = (idPeriodo, idLinea) => (datos) => conLoRevisado(
  conLinea(datos, idPeriodo, idLinea, ({ correccion: _, detalleCorreccion: __, ...resto }) => resto), idPeriodo, new Set([idLinea]));

/** Monto de un concepto de la liquidación para un vendedor (ej. CELULAR). */
export const fijarMonto = (idPeriodo, codigoVendedor, codigoConcepto, centimos) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => ({
    ...p,
    montos: { ...p.montos, [codigoVendedor]: { ...(p.montos?.[codigoVendedor] ?? {}), [codigoConcepto]: centimos } },
  }));

/** Un vendedor no vendió hasta esa fecha: { ultima: su última venta o null, hasta }. Sin datos, quita la marca. */
export const marcarSinVentas = (idPeriodo, codigo, marca = null) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => {
    const { [codigo]: _, ...resto } = p.sinVentas ?? {};
    return { ...p, sinVentas: marca ? { ...resto, [codigo]: marca } : resto };
  });

/** Nota de un descuento o de un monto a favor. Vacía la quita. */
export const fijarNota = (idPeriodo, codigoVendedor, codigoConcepto, texto) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => {
    const { [codigoConcepto]: _, ...suyas } = p.notas?.[codigoVendedor] ?? {};
    const limpia = String(texto ?? '').trim();
    return { ...p, notas: { ...p.notas, [codigoVendedor]: limpia ? { ...suyas, [codigoConcepto]: limpia } : suyas } };
  });

/**
 * Decide sobre las ventas que llegaron con su periodo ya cerrado: suma el monto al pago pendiente del periodo en
 * curso, con una nota que dice de dónde sale, y las recuerda para no volver a proponerlas. Con monto 0 no se paga.
 */
export const decidirDiferencia = (idPeriodo, { de, vendedor, ventas, monto, nota }) => (datos) => {
  const p = datos.periodos.find((x) => x.id === idPeriodo);
  if (!p || p.estado === 'cerrado') return datos;
  const previo = p.montos?.[vendedor]?.[CONCEPTO_DIFERENCIA] ?? 0;
  const notas = [p.notas?.[vendedor]?.[CONCEPTO_DIFERENCIA], nota].filter(Boolean).join(' ');
  return todos(
    ...(monto ? [fijarMonto(idPeriodo, vendedor, CONCEPTO_DIFERENCIA, previo + monto), fijarNota(idPeriodo, vendedor, CONCEPTO_DIFERENCIA, notas)] : []),
    (d) => conPeriodo(d, idPeriodo, (x) => ({ ...x, diferencias: [...(x.diferencias ?? []), { de, vendedor, ventas, monto }] })),
  )(datos);
};

/** Da por bueno un aviso del periodo con el valor que se vio (confirmados.js). */
export const confirmarAviso = (idPeriodo, clave, valor) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => ({ ...p, confirmados: { ...p.confirmados, [clave]: valor } }));

/**
 * Elige, ante unas diferencias con el Excel de comisiones, el dato de la app o el del Excel (eleccionExcel.js).
 * vale null quita la elección y vuelve a lo que había.
 */
export const elegirDelExcel = (idPeriodo, casos, vale, sello = {}) => (datos) => conLoRevisado(
  conPeriodo(datos, idPeriodo, (p) => (vale ? elegir(p, casos, vale, sello) : quitarEleccion(p, casos))), idPeriodo,
  ventasQueCambian(datos.periodos.find((p) => p.id === idPeriodo) ?? {}, casos, vale));

/**
 * Une documentos a una compra, para que se compensen juntos. detalle: { motivo?, persona?, fecha, otroCliente? }
 * documentos: claveDeDocumento() de cada uno. grupo: clave de la compra a la que van.
 */
export const unirACompra = (idPeriodo, documentos, grupo, detalle = {}) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => ({ ...p, compras: { ...p.compras, ...Object.fromEntries(documentos.map((d) => [d, { ...detalle, grupo }])) } }));

/**
 * Saca un documento de su compra: si se había unido a mano, vuelve a la que le toca; si no, queda solo. Lo que le toca
 * puede ser la misma compra (se separó y se volvió a unir), o su propia clave puede ser la de otros unidos a él: vale
 * la primera opción que lo saca.
 */
export const separarDeCompra = (idPeriodo, documento) => (datos) => conPeriodo(datos, idPeriodo, (p) => {
  const { [documento]: unido, ...compras } = p.compras ?? {};
  const venta = p.lineas.find((l) => claveDeDocumento(l) === documento);
  const claveCon = (c) => comprasDelPeriodo({ lineas: p.lineas, compras: c }).get(venta?.id);
  const actual = claveCon(p.compras);
  const sola = (grupo) => ({ ...compras, [documento]: { grupo } });
  const opciones = [...(unido ? [compras] : []), sola(documento), sola(`${documento}|sola`)];
  return { ...p, compras: opciones.find((c) => claveCon(c) !== actual) ?? opciones[0] };
});

/**
 * Ajusta cuánto se descuenta por lo que una compra no compensa. Lo demás lo asume la empresa.
 * detalle: { descontar, faltaba, motivo, persona, fecha } en céntimos; null vuelve al descuento completo.
 */
export const ajustarDescuento = (idPeriodo, compra, detalle) => (datos) => conPeriodo(datos, idPeriodo, (p) => {
  const { [compra]: _, ...descuentos } = p.descuentos ?? {};
  return { ...p, descuentos: detalle ? { ...descuentos, [compra]: { ...detalle, asume: detalle.faltaba - detalle.descontar } } : descuentos };
});

/**
 * Anota por qué se hizo un cambio que ya está en el historial, aunque el periodo esté cerrado: no modifica ningún monto.
 * El registro original no se toca y los motivos anteriores se conservan. indice: lugar del registro en el historial.
 */
export const anotarMotivoDelCambio = (indice, { texto, persona, fecha }) => (datos) => ({
  ...datos,
  historial: datos.historial.map((e, i) => (i !== indice ? e : {
    ...e, motivoAnotado: { texto, persona, fecha, anteriores: [...(e.motivoAnotado?.anteriores ?? []), ...(e.motivoAnotado ? [{ texto: e.motivoAnotado.texto, persona: e.motivoAnotado.persona, fecha: e.motivoAnotado.fecha }] : [])] },
  })),
});

/** Agrega una entrada al historial de cambios. */
export const registrar = (entrada, ahora = new Date().toISOString()) => (datos) => ({
  ...datos,
  historial: [...(datos.historial ?? []), { fecha: ahora, ...entrada }],
});

/** Compone varios mutadores en uno. */
export const todos = (...fns) => (datos) => fns.reduce((d, f) => f(d), datos);

/** Crea o actualiza un vendedor. Si cambia el código, se reemplaza el anterior. */
export const guardarVendedor = (vendedor, codigoOriginal = null) => (datos) => {
  const limpio = {
    codigo: String(vendedor.codigo).trim(),
    nombre: String(vendedor.nombre).trim(),
    estado: vendedor.estado === 'retirado' ? 'retirado' : 'activo',
    ...(vendedor.fechaIngreso ? { fechaIngreso: vendedor.fechaIngreso } : {}),
    ...(vendedor.estado === 'retirado' && vendedor.fechaSalida ? { fechaSalida: vendedor.fechaSalida } : {}),
  };
  const clave = codigoOriginal ?? limpio.codigo;
  const previo = datos.vendedores.find((v) => v.codigo === clave);
  const existe = Boolean(previo);
  // Sin «locales» quedan los que ya tenía.
  const locales = idsValidos(vendedor.locales ?? previo?.locales ?? [], localesDe(datos));
  if (locales.length) limpio.locales = locales;
  return {
    ...datos,
    vendedores: existe ? datos.vendedores.map((v) => (v.codigo === clave ? limpio : v)) : [...datos.vendedores, limpio],
  };
};

/** Locales de un vendedor: reemplaza los que tenía. */
export const elegirLocales = (codigo, ids) => (datos) => ({
  ...datos,
  vendedores: datos.vendedores.map((v) => {
    if (v.codigo !== codigo) return v;
    const { locales: _, ...resto } = v;
    const locales = idsValidos(ids, localesDe(datos));
    return locales.length ? { ...resto, locales } : resto;
  }),
});

/** Crea o actualiza un local: { id, nombre, puntos }. Un punto de venta pertenece a un solo local. */
export const guardarLocal = ({ id, nombre, puntos = [] }) => (datos) => {
  const limpio = { id, nombre: String(nombre).trim(), puntos };
  const suyos = new Set(puntos.map(clavePunto));
  const locales = localesDe(datos);
  const demas = (l) => (l.puntos.some((p) => suyos.has(clavePunto(p))) ? { ...l, puntos: l.puntos.filter((p) => !suyos.has(clavePunto(p))) } : l);
  return {
    ...datos,
    locales: locales.some((l) => l.id === id) ? locales.map((l) => (l.id === id ? limpio : demas(l))) : [...locales.map(demas), limpio],
  };
};

/** Quita un local y lo retira de los vendedores que lo tenían. */
export const quitarLocal = (id) => (datos) => {
  const sin = { ...datos, locales: localesDe(datos).filter((l) => l.id !== id) };
  return datos.vendedores.filter((v) => v.locales?.includes(id)).reduce((d, v) => elegirLocales(v.codigo, v.locales)(d), sin);
};

/** Cuotas de un vendedor en un periodo: [nivel1, nivel2] en céntimos; vacío las quita. */
export const fijarCuotas = (idPeriodo, codigo, cuotas) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => {
    const { [codigo]: _, ...resto } = p.config.cuotas;
    const lista = cuotas.filter((c) => c !== null && c !== undefined);
    return { ...p, config: { ...p.config, cuotas: lista.length ? { ...resto, [codigo]: lista } : resto } };
  });

/** Crea o actualiza un producto en la lista de precios de un periodo. No toca otros periodos. */
export const guardarProducto = (idPeriodo, producto, codigoOriginal = null) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => {
    const lista = p.productos ?? [];
    const clave = codigoOriginal ?? producto.codigo;
    const limpio = { ...producto, codigo: String(producto.codigo).trim(), descripcion: String(producto.descripcion).trim(), sinComision: Boolean(producto.sinComision) };
    delete limpio.porConfirmar; // guardar un producto es darlo por revisado
    const existe = lista.some((x) => x.codigo === clave);
    return { ...p, productos: existe ? lista.map((x) => (x.codigo === clave ? limpio : x)) : [...lista, limpio] };
  });

/** Reemplaza la lista de precios de un periodo (por ejemplo, al aplicar el archivo de logística). */
export const reemplazarProductos = (idPeriodo, productos, paquetes) => (datos) => conPeriodo(datos, idPeriodo, (p) => ({ ...p, productos, ...(paquetes ? { paquetes } : {}) }));

const conPeriodoEntero = (datos, periodo) => ({ ...datos, periodos: datos.periodos.map((p) => (p.id === periodo.id ? periodo : p)) });

/**
 * Aplica una lista de precios y anota qué cambió, para poder quitarla después.
 * lista: { lista, desde, archivo, codigos, rige }. siguientes: lleva el cambio también a los periodos abiertos que siguen.
 */
export const aplicarLista = (idPeriodo, { productos, paquetes, promociones = [] }, lista, { siguientes = false, ahora = new Date().toISOString() } = {}) => (datos) => {
  const antes = datos.periodos.find((p) => p.id === idPeriodo);
  if (!antes || antes.estado === 'cerrado') return datos;
  const con = conPromociones({ ...antes, productos, ...(paquetes ? { paquetes } : {}) }, promociones, lista);
  const cambios = [{ antes, periodo: anotarLista(antes, con, { ...lista, fecha: ahora }) }, ...(siguientes ? llevarALosSiguientes(datos, antes, con) : [])
    .map((x) => ({ antes: x.antes, periodo: anotarLista(x.antes, x.periodo, { ...lista, desde: x.antes.desde, fecha: ahora, heredada: true }) }))];
  return cambios.reduce((d, x) => conPeriodoEntero(d, x.periodo), datos);
};

/** Anota a qué lista de precios pertenece una versión, o cambia el nombre y el grupo de la lista (gruposDeListas.js). */
export const guardarListaDePrecios = (lista) => (datos) => conLista(datos, lista);

/** Quita una lista completa del periodo. Lo que cambió después de aplicarla se conserva (listasAplicadas.js). */
export const quitarListaDelPeriodo = (idPeriodo, { id, lista }, { siguientes = false } = {}) => (datos) => {
  const antes = datos.periodos.find((p) => p.id === idPeriodo);
  if (!antes || antes.estado === 'cerrado') return datos;
  const { periodo } = quitarLista(antes, id);
  return [periodo, ...(siguientes ? llevarALosSiguientes(datos, antes, periodo, { quitar: lista }).map((x) => x.periodo) : [])].reduce(conPeriodoEntero, datos);
};

/** Guarda una lista que rige en otro periodo, para aplicarla en él. Con el mismo id, reemplaza la anterior. */
export const guardarListaParaDespues = (lista) => (datos) => ({ ...datos, listasGuardadas: [...(datos.listasGuardadas ?? []).filter((l) => l.id !== lista.id), lista] });

export const quitarListaGuardada = (id) => (datos) => ({ ...datos, listasGuardadas: (datos.listasGuardadas ?? []).filter((l) => l.id !== id) });

/** Reglas del periodo: recargo por forma de pago y porcentaje de retención. */
export const guardarReglas = (idPeriodo, { recargos, retencion }) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => ({
    ...p,
    config: {
      ...p.config,
      recargos,
      conceptos: p.config.conceptos.map((c) => (c.tipo === 'porcentaje' && c.codigo === 'RETENCION' ? { ...c, porcentaje: retencion } : c)),
    },
  }));

/** Deja constancia de que la persona responsable confirmó las reglas del periodo. */
export const confirmarReglas = (idPeriodo) => (datos) => ({
  ...datos,
  periodos: datos.periodos.map((p) => (p.id !== idPeriodo ? p : { ...p, config: { ...p.config, porConfirmar: false } })),
});

/** Abre un periodo con las reglas y la lista de precios del anterior más cercano. No hace nada si ya existe. */
export const abrirPeriodo = (idPeriodo) => (datos) => {
  if (datos.periodos.some((p) => p.id === idPeriodo)) return datos;
  const anterior = datos.periodos.filter((p) => p.id < idPeriodo).at(-1) ?? datos.periodos[0];
  const nuevo = nuevoPeriodoDesde(anterior ?? { config: configPredeterminada() }, idPeriodo);
  return { ...datos, periodos: [...datos.periodos, nuevo].sort((a, b) => a.id.localeCompare(b.id)) };
};

export const cambiarEstadoPeriodo = (idPeriodo, estado) => (datos) => conPeriodo(datos, idPeriodo, (p) => ({ ...p, estado }));

/** respuesta: { estado, fecha, nota?, persona?, total }; null deja al vendedor pendiente. */
export const registrarVistoBueno = (idPeriodo, codigo, respuesta) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => {
    const { [codigo]: _, ...resto } = p.vistosBuenos ?? {};
    return { ...p, vistosBuenos: respuesta ? { ...resto, [codigo]: respuesta } : resto };
  });

/** Cierra el periodo y guarda sus montos ya calculados. Sin todo revisado y respondido, no hace nada. */
export const cerrarPeriodo = (idPeriodo, { fecha, persona = '' }) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => {
    const calculo = calcularPeriodo(datos, p);
    return situacionDelCierre(p, calculo).listo ? { ...p, estado: 'cerrado', cierre: { fecha, persona, resultado: congelar(calculo) } } : p;
  });

/**
 * Devuelve un periodo cerrado a revisión. Los montos pueden cambiar, así que los vistos buenos se borran. Lo que se
 * pagó queda en cierresAnteriores: la fecha, quién cerró y cada liquidación con su respuesta.
 */
export const reabrirPeriodo = (idPeriodo) => (datos) => ({
  ...datos,
  periodos: datos.periodos.map((p) => {
    if (p.id !== idPeriodo || p.estado !== 'cerrado') return p;
    const { cierre, vistosBuenos = {}, ...resto } = p;
    const pagado = cierre?.resultado && { fecha: cierre.fecha, persona: cierre.persona, liquidaciones: cierre.resultado.liquidaciones, vistosBuenos };
    return { ...resto, ...(pagado ? { cierresAnteriores: [...(p.cierresAnteriores ?? []), pagado] } : {}), estado: 'en-revision', config: { ...resto.config, conceptos: conArrastre(resto.config.conceptos) } };
  }),
});

/** Reemplaza todos los datos por un conjunto propio y vacío, con un periodo en carga. */
export const empezarConDatosPropios = (idPeriodo) => () =>
  abrirPeriodo(idPeriodo)({ version: VERSION_DATOS, demo: false, vendedores: [], periodos: [], historial: [] });

/** Pone los datos de una copia. El historial es el de la copia y termina con la restauración. */
export const restaurarCopia = ({ datos, creada }, persona = '') => () =>
  registrar({ accion: 'restaurar-copia', copia: creada, ...(persona ? { persona } : {}) })(datos);

/**
 * Ajustes de la cuota de un vendedor en un periodo: días trabajados y nivel concedido.
 * cambios: { dias?, diasBase?, motivoDias?, nivel?, motivoNivel? }; null quita ese dato.
 */
export const fijarAjusteCuota = (idPeriodo, codigo, cambios) => (datos) =>
  conPeriodo(datos, idPeriodo, (p) => {
    const a = { ...(p.ajustesCuota?.[codigo] ?? {}), ...cambios };
    for (const k of Object.keys(a)) if (a[k] === null || a[k] === undefined || a[k] === '') delete a[k];
    const { [codigo]: _, ...resto } = p.ajustesCuota ?? {};
    return { ...p, ajustesCuota: Object.keys(a).length ? { ...resto, [codigo]: a } : resto };
  });

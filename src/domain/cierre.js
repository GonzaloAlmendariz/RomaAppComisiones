// Visto bueno de los vendedores y cierre del periodo.
//
// periodo.vistosBuenos  { [codigo]: { estado, fecha, nota?, persona?, total } }
//   total es lo que el vendedor vio: si después cambia, su respuesta ya no vale y vuelve a quedar pendiente.
// periodo.cierre        { fecha, persona, resultado }
//   resultado guarda cada venta y cada liquidación ya calculadas. Un periodo cerrado las lee de ahí y no se
//   vuelve a calcular: ni una regla nueva, ni la ficha de un vendedor, ni una versión de la app cambian lo pagado.

import { sumar } from './dinero.js';

export const RESPUESTA = Object.freeze({ PENDIENTE: 'pendiente', RECIBIDO: 'recibido', CONSULTA: 'consulta', SIN_RESPUESTA: 'sin-respuesta' });

/** Respuestas con las que el periodo se puede cerrar. */
const RESUELTAS = new Set([RESPUESTA.RECIBIDO, RESPUESTA.SIN_RESPUESTA]);

/**
 * Respuesta de cada vendedor con algo que revisar: { codigo, nombre, total, estado, fecha, nota, totalAntes }.
 * totalAntes solo viene si el total cambió después de su respuesta.
 */
export function vistosBuenosDe(periodo, calculo) {
  return calculo.liquidaciones.filter((l) => l.vigentes > 0 || l.totalAPagar !== 0).map((l) => {
    const r = periodo.vistosBuenos?.[l.codigoVendedor];
    const base = { codigo: l.codigoVendedor, nombre: l.vendedor.nombre, total: l.totalAPagar, estado: RESPUESTA.PENDIENTE, fecha: null, nota: '' };
    if (!r) return base;
    // Una consulta sigue abierta aunque el total cambie: muchas veces cambia justamente por ella.
    if (r.total !== l.totalAPagar && r.estado !== RESPUESTA.CONSULTA) return { ...base, totalAntes: r.total };
    return { ...base, estado: r.estado, fecha: r.fecha, nota: r.nota ?? '', ...(r.total !== l.totalAPagar ? { totalAntes: r.total } : {}) };
  });
}

/** Situación del periodo para el paso siguiente: qué falta revisar, quién falta que responda y si se puede cerrar. */
export function situacionDelCierre(periodo, calculo) {
  const respuestas = vistosBuenosDe(periodo, calculo);
  const porRevisar = sumar(calculo.liquidaciones.map((l) => l.porRevisar));
  const faltan = respuestas.filter((r) => !RESUELTAS.has(r.estado)).length;
  const reglasPorConfirmar = Boolean(periodo.config.porConfirmar);
  return {
    respuestas, porRevisar, faltan, reglasPorConfirmar,
    revisado: calculo.lineas.length > 0 && porRevisar === 0,
    listo: respuestas.length > 0 && porRevisar === 0 && faltan === 0 && !reglasPorConfirmar,
  };
}

/** Lo que el cálculo agrega a cada venta. Se guarda una fila por venta, en el orden de las ventas del periodo. */
const CAMPOS = [
  'precioReal', 'precioMinimo', 'precioPublico', 'precioTienda', 'precioLista', 'comisionNivel', 'sinLista', 'sinComision', 'escalon',
  'recargo', 'listaPrecio', 'comision1', 'comision2', 'nivelComision', 'comisionUnidad', 'rebajaEscalon', 'comision', 'sobreprecio',
  'observaciones', 'estado', 'periodoOrigen', 'copiaDe', 'cambioDePrecio', 'provis', 'paquete', 'devolucion',
];

export const congelar = ({ lineas, liquidaciones }) => ({
  campos: CAMPOS,
  ventas: lineas.map((l) => CAMPOS.map((c) => l[c] ?? null)),
  liquidaciones,
});

/** El cálculo que se guardó al cerrar, o null si el periodo no está cerrado o se cerró sin guardarlo. */
export function calculoCongelado(periodo) {
  const r = periodo.estado === 'cerrado' ? periodo.cierre?.resultado : null;
  if (!r || r.ventas.length !== periodo.lineas.length) return null;
  return {
    lineas: periodo.lineas.map((l, i) => ({ ...l, ...Object.fromEntries(r.campos.map((c, j) => [c, r.ventas[i][j]])) })),
    liquidaciones: r.liquidaciones,
  };
}

// Un archivo de SIEERP puede traer ventas de varios periodos. Aquí se compara con cada uno, para cargarlo
// una sola vez y que cada venta quede en el periodo que le corresponde.

import { aplicarCarga, compararCarga, periodosDeVentas, ventasQueCambian } from './carga.js';

/** Con menos de esta parte del archivo, un periodo que no está abierto no se propone: suelen ser fechas mal escritas. */
const PARTE_PARA_ABRIR = 0.05;
/** Un archivo con más periodos que estos es un histórico: no se propone abrir los anteriores al primero que se usa en la app. */
const MESES_DE_ARCHIVO = 3;

/**
 * Compara el archivo con cada periodo del que trae ventas. Una venta que ya está cargada sigue en su
 * periodo, y una nueva va al de su fecha: ninguna queda en dos.
 * @param datos  con los periodos del archivo ya abiertos (abrirPeriodo), aunque todavía no se guarden
 * @param nuevos Set con los periodos que se abrirían al cargar
 * @returns [{ id, estado: 'abierto' | 'cerrado' | 'nuevo', comparacion, ventas, propuesto }] del más antiguo al más reciente
 *   ventas     del archivo que son de ese periodo
 *   propuesto  si conviene cargarlo sin que la persona lo pida
 */
export function repartirCarga(datos, lineas, { nuevos = new Set(), hoy = '9999-12-31', sinCargar } = {}) {
  const conFecha = new Set(periodosDeVentas(lineas).map((p) => p.id));
  const documentos = new Set(lineas.map((l) => l.numero.replace(/^0+/, '')));
  const anual = conFecha.size > MESES_DE_ARCHIVO;
  const primero = datos.periodos.filter((p) => !nuevos.has(p.id)).reduce((m, p) => (!m || p.desde < m ? p.desde : m), '');
  return datos.periodos
    .filter((p) => conFecha.has(p.id) || p.lineas.some((l) => documentos.has(l.numero.replace(/^0+/, ''))))
    .map((p) => {
      const comparacion = compararCarga(datos, p, lineas, { sinCargar });
      const ventas = lineas.length - comparacion.otrasFechas.length - comparacion.enOtroPeriodo.length;
      const estado = p.estado === 'cerrado' ? 'cerrado' : nuevos.has(p.id) ? 'nuevo' : 'abierto';
      const propuesto = estado === 'abierto' || (estado === 'nuevo' && !(anual && p.desde < primero) && p.desde <= hoy && ventas >= lineas.length * PARTE_PARA_ABRIR);
      return { id: p.id, estado, comparacion, ventas, propuesto };
    })
    .filter((x) => x.ventas > 0);
}

/**
 * Aplica el archivo a varios periodos como una sola carga. Cada periodo guarda su propio registro, para
 * poder deshacerlo por separado.
 * @param partes [{ id, comparacion, opciones }] opciones de aplicarCarga para ese periodo
 */
export const aplicarReparto = (partes, comunes = {}, ahora = new Date().toISOString()) => (datos) => {
  const conCambios = partes.filter((p) => ventasQueCambian(p.comparacion, p.opciones) || p.comparacion.informativas.length || p.opciones.filas?.length);
  const varios = conCambios.length > 1 ? { grupo: ahora } : {};
  // La fecha identifica la carga: cada periodo lleva un milisegundo más que el anterior.
  const momento = (i) => (i ? new Date(Date.parse(ahora) + i).toISOString() : ahora);
  return conCambios.reduce((d, { id, comparacion, opciones }, i) => aplicarCarga(id, comparacion, { ...comunes, ...opciones, ...varios }, momento(i))(d), datos);
};

// Calendario de las listas de precios: qué versión rigió en cada fecha de los últimos meses.
import { desplazarPeriodo, diasEntre, sumarDias } from './periodo.js';

const inicioDeMes = (mes) => `${mes}-01`;
const finDeMes = (mes) => sumarDias(inicioDeMes(desplazarPeriodo(mes, 1)), -1);

/**
 * Los últimos meses, hasta el mes en que termina el periodo o el de la última versión cargada, si es posterior.
 * @param cuantos cantidad de meses
 * @returns {{ desde, hasta, meses: [{ id, desde, hasta, inicio, ancho }], filas: [{ lista, tramos }] }}
 *   tramos: [{ version, inicio, ancho, empieza, sigue }] inicio y ancho en partes de 1 del calendario.
 *   empieza: la versión entró en vigor dentro del calendario. sigue: nada la reemplaza todavía
 */
export function calendarioDeListas(listas, periodo, cuantos) {
  const ultima = listas.flatMap((l) => l.versiones.map((v) => v.desde)).reduce((a, b) => (b > a ? b : a), periodo.hasta);
  const fin = ultima.slice(0, 7);
  const ids = Array.from({ length: cuantos }, (_, i) => desplazarPeriodo(fin, i - cuantos + 1));
  const [desde, hasta] = [inicioDeMes(ids[0]), finDeMes(fin)];
  const total = diasEntre(desde, hasta) + 1;
  const lugar = (iso) => diasEntre(desde, iso) / total;
  const tramo = (a, b) => ({ inicio: lugar(a), ancho: (diasEntre(a, b) + 1) / total });
  return {
    desde, hasta,
    meses: ids.map((id) => ({ id, desde: inicioDeMes(id), hasta: finDeMes(id), ...tramo(inicioDeMes(id), finDeMes(id)) })),
    filas: listas.map((lista) => ({
      lista,
      // Dos versiones del mismo día: rige la última que se cargó.
      tramos: lista.versiones.filter((v, i, todas) => todas[i + 1]?.desde !== v.desde && v.desde <= hasta && (!v.hasta || v.hasta >= desde))
        .map((version) => ({ version, empieza: version.desde >= desde, sigue: !version.hasta, ...tramo(version.desde > desde ? version.desde : desde, version.hasta && version.hasta < hasta ? version.hasta : hasta) })),
    })),
  };
}

/** Cada cambio de lista del calendario, del más reciente al más antiguo: [{ lista, version, anterior }]. */
export const cambiosDeLista = (listas, { desde, hasta }) => listas.flatMap((lista) => lista.versiones.map((version, i) => ({ lista, version, anterior: lista.versiones[i - 1] ?? null })))
  .filter(({ version }) => version.desde >= desde && version.desde <= hasta)
  .sort((a, b) => b.version.desde.localeCompare(a.version.desde) || a.lista.nombre.localeCompare(b.lista.nombre, 'es', { numeric: true }));

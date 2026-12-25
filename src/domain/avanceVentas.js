// Hasta qué fecha está cargado cada vendedor. Las ventas se descargan de SIEERP un vendedor a la vez: si falta el
// archivo de uno, la fecha del periodo no lo dice, porque la dan los demás.

import { diaDeCarga } from './carga.js';
import { diasEntre } from './periodo.js';

/** Días sin ventas que son habituales entre un vendedor y los demás, como un fin de semana largo. */
export const MARGEN_DIAS = 3;

export const AVANCE = Object.freeze({ POR_CONFIRMAR: 'por-confirmar', NO_VENDIO: 'no-vendio', AL_DIA: 'al-dia' });

/** La última carga que trajo ventas de cada vendedor: Map(código → fecha con hora). */
function ultimasCargas(periodo) {
  const m = new Map();
  const anotar = (codigo, cuando) => { if (cuando && cuando > (m.get(codigo) ?? '')) m.set(codigo, cuando); };
  for (const c of [...(periodo.descargas ?? []), ...(periodo.cargas ?? [])]) for (const v of c.vendedores ?? []) anotar(v, c.id);
  for (const l of periodo.lineas) anotar(l.codigoVendedor, l.carga);
  return m;
}

/**
 * Última venta y última carga de cada vendedor del periodo. Queda por confirmar quien está más de MARGEN_DIAS por
 * detrás de los demás, salvo que su archivo llegara el mismo día que el último: entonces se sabe que no vendió.
 * «No vendió» vale mientras no lleguen ventas suyas y los demás no avancen otra vez más que ese margen.
 * @returns {{ hasta: string|null, vendedores: { codigo, nombre, ultima: string|null, cargado: string|null, situacion }[], porConfirmar: number }}
 *   en orden: por confirmar primero, de la fecha más antigua a la más reciente
 */
export function avancePorVendedor(datos, periodo) {
  const ultimas = new Map();
  const nombres = new Map();
  for (const l of periodo.lineas) {
    if (l.fecha > (ultimas.get(l.codigoVendedor) ?? '')) ultimas.set(l.codigoVendedor, l.fecha);
    nombres.set(l.codigoVendedor, l.nombreVendedor);
  }
  const hasta = [...ultimas.values()].reduce((m, f) => (f > m ? f : m), '') || null;
  if (!hasta) return { hasta, vendedores: [], porConfirmar: 0 };

  const cargas = ultimasCargas(periodo);
  const reciente = [...cargas.values()].reduce((m, f) => (f > m ? f : m), '');
  const registrados = new Map(datos.vendedores.map((v) => [v.codigo, v]));
  const activos = datos.vendedores.filter((v) => v.estado !== 'retirado').map((v) => v.codigo);
  const atrasado = (fecha) => !fecha || diasEntre(fecha, hasta) > MARGEN_DIAS;

  const vendedores = [...new Set([...activos, ...ultimas.keys()])].map((codigo) => {
    const v = registrados.get(codigo);
    const ultima = ultimas.get(codigo) ?? null;
    const cargado = cargas.get(codigo) ?? null;
    const marca = periodo.sinVentas?.[codigo];
    const marcado = Boolean(marca && marca.ultima === ultima && !atrasado(marca.hasta));
    const salio = v?.estado === 'retirado' || (v?.fechaSalida && v.fechaSalida < hasta);
    const conSuArchivo = Boolean(cargado && diaDeCarga(cargado) === diaDeCarga(reciente));
    const situacion = marcado ? AVANCE.NO_VENDIO : atrasado(ultima) && !conSuArchivo && !salio ? AVANCE.POR_CONFIRMAR : AVANCE.AL_DIA;
    return { codigo, nombre: v?.nombre ?? nombres.get(codigo) ?? '', ultima, cargado, situacion };
  });
  const peso = (v) => (v.situacion === AVANCE.POR_CONFIRMAR ? 0 : 1);
  vendedores.sort((a, b) => peso(a) - peso(b) || (a.ultima ?? '').localeCompare(b.ultima ?? '') || a.nombre.localeCompare(b.nombre, 'es'));
  return { hasta, vendedores, porConfirmar: vendedores.filter((v) => v.situacion === AVANCE.POR_CONFIRMAR).length };
}

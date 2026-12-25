// Un periodo de comisión va del 22 de un mes al 21 del mes siguiente.
// Se identifica por el mes en que termina: «2026-01» = 22 dic 2025 al 21 ene 2026.
// Las fechas se manejan como texto ISO «AAAA-MM-DD» para no depender de zonas horarias.

export const DIA_INICIO = 22;

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
  'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

const dos = (n) => String(n).padStart(2, '0');

function partes(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? '');
  if (!m) throw new Error(`Fecha no válida: ${iso}`);
  return { anio: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) };
}

/** Nombre del mes de una fecha ISO. */
export const mesDe = (iso) => MESES[partes(iso).mes - 1];

/** Periodo que termina en el mes indicado. idPeriodo = «AAAA-MM». */
export function periodoPorId(idPeriodo) {
  const m = /^(\d{4})-(\d{2})$/.exec(idPeriodo ?? '');
  if (!m) throw new Error(`Periodo no válido: ${idPeriodo}`);
  const anio = Number(m[1]);
  const mes = Number(m[2]);
  const anioIni = mes === 1 ? anio - 1 : anio;
  const mesIni = mes === 1 ? 12 : mes - 1;
  return {
    id: idPeriodo,
    desde: `${anioIni}-${dos(mesIni)}-${DIA_INICIO}`,
    hasta: `${anio}-${dos(mes)}-${DIA_INICIO - 1}`,
  };
}

/** Periodo al que pertenece una fecha ISO. */
export function periodoDeFecha(iso) {
  const { anio, mes, dia } = partes(iso);
  if (dia < DIA_INICIO) return periodoPorId(`${anio}-${dos(mes)}`);
  return mes === 12 ? periodoPorId(`${anio + 1}-01`) : periodoPorId(`${anio}-${dos(mes + 1)}`);
}

export function fechaEnPeriodo(iso, periodo) {
  return iso >= periodo.desde && iso <= periodo.hasta;
}

/** «Del 22 de diciembre al 21 de enero»; el año solo si no es el de referencia. */
export function nombrePeriodo(periodo, anioActual = new Date().getFullYear()) {
  const d = partes(periodo.desde);
  const h = partes(periodo.hasta);
  const conAnio = h.anio !== anioActual || d.anio !== h.anio;
  const ini = `${d.dia} de ${MESES[d.mes - 1]}${conAnio && d.anio !== h.anio ? ` de ${d.anio}` : ''}`;
  const fin = `${h.dia} de ${MESES[h.mes - 1]}${conAnio ? ` de ${h.anio}` : ''}`;
  return `Del ${ini} al ${fin}`;
}

/**
 * El mismo nombre en dos líneas cortas, para el menú: «Del 22 de agosto» y «al 21 de setiembre».
 * Con año, el mes va abreviado: «Del 22 dic 2026» y «al 21 ene 2027».
 */
export function lineasPeriodo(periodo, anioActual = new Date().getFullYear()) {
  const [d, h] = [partes(periodo.desde), partes(periodo.hasta)];
  const conAnio = h.anio !== anioActual || d.anio !== h.anio;
  const dia = (x) => (conAnio ? `${x.dia} ${MESES[x.mes - 1].slice(0, 3)} ${x.anio}` : `${x.dia} de ${MESES[x.mes - 1]}`);
  return [`Del ${dia(d)}`, `al ${dia(h)}`];
}

/** Periodo siguiente o anterior: desplazar('2026-01', -1) → '2025-12'. */
export function desplazarPeriodo(idPeriodo, pasos) {
  const [a, m] = idPeriodo.split('-').map(Number);
  const total = a * 12 + (m - 1) + pasos;
  return `${Math.floor(total / 12)}-${dos((total % 12) + 1)}`;
}

/**
 * Fecha objetivo para terminar el cálculo: el día indicado (25 por defecto)
 * del mes siguiente al fin del periodo. Periodo 2026-09 (termina el 21 de setiembre) → 2026-10-25.
 */
export function fechaObjetivoCierre(periodo, dia = 25) {
  const [a, m] = periodo.hasta.split('-').map(Number);
  const anio = m === 12 ? a + 1 : a;
  const mes = m === 12 ? 1 : m + 1;
  return `${anio}-${dos(mes)}-${dos(dia)}`;
}

/** Días de calendario entre dos fechas ISO (positivo si hasta es posterior). */
export function diasEntre(desdeIso, hastaIso) {
  const ms = Date.parse(`${hastaIso}T12:00:00Z`) - Date.parse(`${desdeIso}T12:00:00Z`);
  return Math.round(ms / 86400000);
}

/** Fecha ISO desplazada en días: sumarDias('2026-09-30', 1) → '2026-10-01'. */
export function sumarDias(iso, dias) {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);
}

/** Fecha de hoy en ISO, en la zona horaria local. */
export function hoyIso(ahora = new Date()) {
  return `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;
}

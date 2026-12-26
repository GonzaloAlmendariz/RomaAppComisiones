// Formato de cifras y fechas en un solo lugar (docs/glosario.md).
// Pendiente con Finanzas: coma o punto decimal. Cambiar solo aquí.

const MILES = ' ';
const DECIMAL = ',';
const MENOS = '−';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre'];

function agrupar(entero) {
  return entero.replace(/\B(?=(\d{3})+(?!\d))/g, MILES);
}

/** Número con decimales fijos: 1234.5 → «1 234,50». */
export function numero(valor, decimales = 2) {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return '';
  const [e, d] = Math.abs(valor).toFixed(decimales).split('.');
  const texto = d ? `${agrupar(e)}${DECIMAL}${d}` : agrupar(e);
  return valor < 0 && Number(Math.abs(valor).toFixed(decimales)) !== 0 ? `${MENOS}${texto}` : texto;
}

/** Céntimos → «S/ 1 234,56» o «−S/ 120,00». */
export function soles(centimos) {
  if (centimos === null || centimos === undefined) return '';
  const t = `S/${MILES}${numero(Math.abs(centimos) / 100)}`;
  return centimos < 0 ? `${MENOS}${t}` : t;
}

/** Céntimos → «1 234,56», sin símbolo, para columnas de tabla. */
export function montoSinSimbolo(centimos) {
  return centimos === null || centimos === undefined ? '' : numero(centimos / 100);
}

/** Número con los decimales que tenga, hasta 4: 1.05 → «1,05», 8.6425 → «8,6425». Para mostrar un factor o una cantidad tal como se multiplica. */
export function exacto(valor) {
  const decimales = (String(Number(Math.abs(valor).toFixed(4))).split('.')[1] ?? '').length;
  return numero(valor, decimales === 1 ? 2 : decimales);
}

const UNIDADES = { MTK: 'm²', UND: 'und.', MTLIN: 'm lineal', BOLSA: 'bolsa' };

export function cantidad(valor, unidad) {
  const dec = Number.isInteger(valor) ? 0 : 2;
  const u = nombreUnidad(unidad);
  return `${numero(valor, dec)}${u ? ` ${u}` : ''}`;
}

/** Unidad de SIEERP como se lee: «MTK» → «m²». */
export function nombreUnidad(unidad) {
  return UNIDADES[unidad] ?? (unidad ? unidad.toLowerCase() : '');
}

/** 0.784 → «78 %». Lo que no llega a completarse nunca se lee «100 %»: 0.9968 → «99,7 %». */
export function porcentajeTexto(fraccion) {
  if (fraccion === null || fraccion === undefined) return '';
  if (fraccion < 1 && fraccion >= 0.995) return `${numero(Math.min(99.9, fraccion * 100), 1)}${MILES}%`;
  return `${numero(fraccion * 100, 0)}${MILES}%`;
}

/** «22 de agosto»; con año solo si no es el actual. */
export function fecha(iso, anioActual = new Date().getFullYear()) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-').map(Number);
  return `${d} de ${MESES[m - 1]}${a !== anioActual ? ` de ${a}` : ''}`;
}

/** «22 ago» para columnas estrechas; el año solo si no es el actual. */
export function fechaCorta(iso, anioActual = new Date().getFullYear()) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-').map(Number);
  return `${d} ${MESES[m - 1].slice(0, 3)}${a !== anioActual ? ` ${a}` : ''}`;
}

/** Singular o plural: plural(1, 'línea', 'líneas') → «1 línea». */
export function plural(n, uno, varios) {
  return `${numero(n, 0)} ${n === 1 ? uno : varios}`;
}

/** Para ejes de gráficos: céntimos → «S/ 25 mil», «S/ 1,2 millones». */
export function solesCompacto(centimos) {
  const soles = centimos / 100;
  const abs = Math.abs(soles);
  const signo = soles < 0 ? MENOS : '';
  if (abs >= 1_000_000) return `${signo}S/${MILES}${numero(abs / 1_000_000, 1)} mill.`;
  if (abs >= 1_000) return `${signo}S/${MILES}${numero(abs / 1_000, 0)} mil`;
  return `${signo}S/${MILES}${numero(abs, 0)}`;
}

const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e']);
/** «s.a.c», «e.i.r.l.», «sac», «srl». «sa» suelto no entra: puede ser parte de un nombre. */
const SOCIEDAD = /^((\p{L}\.)+\p{L}?\.?|sac|eirl|srl)$/u;

/** «ROSA MEDINA DE LA PAZ» → «Rosa Medina de la Paz». «TIENDA DEMO S.A.C.» → «Tienda Demo S.A.C.». Para nombres que vienen en mayúsculas de SIEERP. */
export function nombrePropio(texto = '') {
  return texto.trim().toLowerCase().split(/\s+/).filter(Boolean)
    .map((p, i) => (SOCIEDAD.test(p) ? p.toUpperCase() : i > 0 && MINUSCULAS.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1))).join(' ');
}

/** «A, B y C». */
export const enLista = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}`);

/** Frase corta de la situación de cuota: «Superó el nivel 2», «Le faltan S/ 23 mil para el nivel 1». */
export function textoCuota({ nivel, faltaPara, falta, concedido, faltaba }, { corto = false } = {}) {
  if (nivel === null) return corto ? 'sin cuota' : 'Sin cuota registrada';
  if (concedido) return corto ? `nivel ${concedido} concedido` : `Nivel ${concedido} concedido por consideración. Le faltaban ${solesCompacto(faltaba)}`;
  if (faltaPara === null) return corto ? `superó el nivel ${nivel}` : `Superó el nivel ${nivel}`;
  return corto ? `faltan ${solesCompacto(falta)} para el nivel ${faltaPara}` : `Le faltan ${solesCompacto(falta)} para el nivel ${faltaPara}`;
}

/** Instante ISO → «24 dic, 10:32» en la hora del equipo. */
export function fechaHora(instante) {
  if (!instante) return '';
  const d = new Date(instante);
  const dos = (n) => String(n).padStart(2, '0');
  return `${fechaCorta(`${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`)}, ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

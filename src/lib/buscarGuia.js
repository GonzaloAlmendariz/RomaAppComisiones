// Entiende qué quiere hacer la persona, escrito con sus palabras, y lo lleva a tareas de la guía. Son reglas
// fijas, sin IA ni conexión: compara palabras por su raíz y su sentido, tolera una letra cambiada y usa lo que
// se está haciendo para desempatar. Si una tarea destaca, la da por entendida. Si no, propone hasta tres.
// Para que entienda algo nuevo, se agrega una frase a «dice» en su tarea (guia.js) o una palabra a SENTIDOS.

import { ESTADO_LINEA } from '../domain/calculo.js';
import { tareasPendientes } from '../domain/analisis.js';
import { accionRecomendada, OBS } from '../domain/observaciones.js';
import { moduloDeRuta } from '../navigation.js';
import { TAREAS_GUIA } from './guia.js';
import { fecha, plural } from './formato.js';

/** Palabras que para esta app quieren decir lo mismo. La primera nombra el grupo. */
const SENTIDOS = [
  'cargar subir importar meter ingresar jalar traer',
  'quitar borrar eliminar sacar retirar',
  'corregir corrijo arreglar cambiar modificar editar actualizar ajustar',
  'mal equivocar confundir errar error incorrecto erroneo falla',
  'exportar descargar bajar imprimir pdf',
  'enviar mandar pasar entregar',
  'vendedor trabajador empleado asesor persona personal gente',
  'producto articulo item mercaderia',
  'boleta factura documento comprobante ticket',
  'pago pagar plata dinero sueldo',
  'copia respaldo backup',
  'deshacer revertir regresar arrepentir',
  'recuperar restaurar rescatar',
  'cuota meta objetivo',
  'faltar faltan falta pendiente',
  'firmar firma firmen aprobar aprobacion conforme',
  'barato debajo menor bajo',
  'cobrar ganar gana gano toca sale',
  'vacaciones permiso descanso licencia ausencia maternidad enfermo',
  'sin no ningun nunca',
  'periodo mes enero febrero marzo abril mayo junio julio agosto setiembre septiembre octubre noviembre diciembre',
  'registrar agregar anadir crear',
  'nuevo nueva recien',
  'preguntar consultar consulta duda',
  'responder contestar respuesta',
  'cerrar terminar finalizar acabar',
  'abrir empezar comenzar iniciar',
  'ver mirar revisar mostrar',
  'buscar encontrar ubicar',
  'descuento descontar rebaja',
  'computadora pc laptop equipo maquina',
  'calcular calculo formula cuenta',
  'pantalla grande completa',
];
const VACIAS = new Set(`a al algo alguien ahi aqui asi como con cual cuando cuanto cuanta de del desde donde el ella ellos en entonces era es esa ese eso esta
  este esto estoy fue ha hace hacer hago han hay he la las le les lo los mas me mi mis muy necesito nos o para pero por porque pude puede puedo que quiero quien
  se ser si sobre son soy su sus tan te tengo tiene tienen todo todos toda todas tu un una uno unas unos va voy y ya yo app debo deberia quisiera gustaria forma manera poder tenia habia aca alla nosotros nuestro nuestra jefe aun todavia ahora siempre favor hola gracias estan esos esas otro otra ese desde hasta cada bien tal vez algun alguna`.split(/\s+/));

export const sinTildes = (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const FINALES = /(aciones|acion|iciones|icion|iendo|ieron|ando|aron|aste|iste|amos|emos|imos|arla|arlo|arle|erla|erlo|irla|irlo|adas|ados|idas|idos|aba|ada|ado|ida|ido|ara|era|ira|ar|er|ir|an|en|as|os|es|io|a|e|o|s|i)$/;
/** Iguala las raíces que cambian de letra al conjugar: equivoqué y equivocar, cargué y cargar, empecé y empezar. */
const raiz = (p) => { const r = p.replace(FINALES, '').replace(/qu$/, 'c').replace(/gu$/, 'g').replace(/z$/, 'c'); return r.length >= 3 ? r : p; };

const GRUPO_PALABRAS = SENTIDOS.flatMap((linea) => linea.split(' '));
const GRUPO = new Map(SENTIDOS.flatMap((linea) => { const [primera, ...resto] = linea.split(' '); return [primera, ...resto].map((p) => [raiz(p), `=${primera}`]); }));
const palabrasDe = (texto) => sinTildes(texto).split(/[^\p{L}\p{N}]+/u).filter((p) => p && !VACIAS.has(p));
/** Una palabra vale por ella misma y, un poco menos, por su sentido. */
const senas = (p) => { const r = raiz(p); return GRUPO.has(r) ? [r, GRUPO.get(r)] : [r]; };

const PESO = { titulo: 1, dice: 1, resumen: 0.6, pasos: 0.35 };
const SENTIDO = 0.8;

function indexar(tareas) {
  const palabras = new Set([...GRUPO_PALABRAS]);
  const fichas = tareas.map((tarea) => {
    const pesos = new Map();
    const frases = [tarea.titulo, ...(tarea.dice ?? [])].map((f) => { const ps = palabrasDe(f).map(senas); return { palabras: ps, senas: new Set(ps.flat()) }; }).filter((f) => f.palabras.length);
    const poner = (texto, peso) => palabrasDe(texto).forEach((p) => { palabras.add(p); senas(p).forEach((s) => pesos.set(s, Math.max(pesos.get(s) ?? 0, peso))); });
    poner(tarea.titulo, PESO.titulo);
    (tarea.dice ?? []).forEach((d) => poner(d, PESO.dice));
    poner(tarea.resumen, PESO.resumen);
    tarea.pasos.forEach((p) => poner(`${p.titulo} ${p.texto}`, PESO.pasos));
    const corrige = new Set((tarea.corrige ?? []).flatMap((x) => palabrasDe(x).flatMap(senas)));
    return { tarea, pesos, frases, corrige };
  });
  // Una palabra que está en pocas tareas dice más que una que está en casi todas.
  const enCuantas = new Map();
  fichas.forEach((f) => f.pesos.forEach((peso, s) => enCuantas.set(s, (enCuantas.get(s) ?? 0) + peso)));
  const rareza = (s) => Math.log(1 + tareas.length / (1 + (enCuantas.get(s) ?? 0)));
  return { fichas, rareza, senas: enCuantas, palabras: [...palabras] };
}
const INDICE = indexar(TAREAS_GUIA);

/** true si a y b difieren en una letra: cambiada, de más, de menos o dos seguidas invertidas. */
export function casiIguales(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}

/** Señas de una palabra escrita. Si nadie la conoce, prueba con el final a medio escribir y con una letra cambiada. */
function reconocer(p, ultima) {
  const propias = senas(p);
  if (propias.some((s) => s.startsWith('=') || INDICE.senas.has(s))) return propias;
  const parecida = (ultima && p.length >= 3 && INDICE.palabras.find((c) => c.startsWith(p))) || (p.length >= 5 && INDICE.palabras.find((c) => casiIguales(p, c)));
  return parecida ? senas(parecida) : [];
}

const CERCANO = 0.18; // parte de lo escrito que una tarea debe explicar para mencionarla como lo más cercano
const MINIMO = 0.36; // para proponerla
const CLARO = 0.68; // y para darla por entendida
const VENTAJA = 1.25; // sobre la segunda

/** Decir "me equivoqué", "por error" o "sin querer" no dice qué tarea es: lo dice aquello en lo que se equivocó. */
const ERROR = new Set(['=mal', '=deshacer', raiz('querer')]);
const CAMBIO = new Set([...ERROR, '=corregir']);
const DESHACER = TAREAS_GUIA.find((t) => t.id === 'deshacer');

/**
 * Tareas para arreglar o cambiar algo: las que corrigen lo que nombró y, si fue un error, también deshacer lo
 * último. Es null si no quiere corregir nada o si no se sabe qué.
 * @param primera la tarea con más puntos: va delante si una de sus frases es lo que escribió
 * @param cerca las demás parecidas, que completan la lista cuando no fue un error
 */
function paraCorregir(escritas, puntos, primera, cerca) {
  const es = (grupo) => (s) => s.some((x) => grupo.has(x));
  if (!escritas.some(es(CAMBIO))) return null;
  const objetos = escritas.filter((s) => s.length && !es(CAMBIO)(s));
  const lugar = new Map(puntos.map((x, i) => [x.tarea, i]));
  // La misma palabra pesa más que una parecida: "ingreso" es de un vendedor antes que de una carga.
  const corrigen = INDICE.fichas.map((f) => ({ tarea: f.tarea, n: objetos.reduce((n, s) => n + (f.corrige.has(s[0]) ? 2 : es(f.corrige)(s) ? 1 : 0), 0) }))
    .filter((x) => x.n).sort((a, b) => b.n - a.n || lugar.get(a.tarea) - lugar.get(b.tarea))
    .filter((x, _, [mejor]) => x.n * 2 >= mejor.n).map((x) => x.tarea);
  if (!corrigen.length) return null;
  const error = escritas.some(es(ERROR));
  const tareas = [...new Set([...(primera.entera ? [primera.tarea] : []), ...corrigen])].filter((t) => t !== DESHACER || !error);
  return error ? [...tareas.slice(0, 2), DESHACER] : [...new Set([...tareas, ...(tareas.length < 2 ? cerca : [])])].slice(0, 3);
}

/**
 * Qué tareas corresponden a lo escrito.
 * @param favorecidas ids de las tareas que van con lo que se está haciendo: solo desempatan
 * @returns {{ tipo: 'todo'|'clara'|'duda'|'nada', tareas: object[] }} las tareas van de la más a la menos
 *   probable. Con 'nada' son solo lo más cercano, y puede no haber ninguna
 */
export function entender(texto, favorecidas = []) {
  const palabras = palabrasDe(texto);
  if (!palabras.length) return { tipo: sinTildes(texto).trim() ? 'nada' : 'todo', tareas: [] };
  const escritas = palabras.map((p, i) => reconocer(p, i === palabras.length - 1));
  // Una palabra que no se conoce, como un nombre, resta seguridad pero no impide proponer si hay otras dos conocidas.
  const conocidas = escritas.filter((s) => s.length).length;
  const ajena = INDICE.rareza('') / (conocidas > 1 ? 2 : 1);
  const valor = escritas.map((s) => (s.length ? Math.max(...s.map(INDICE.rareza)) : ajena));
  const total = valor.reduce((a, b) => a + b, 0);
  const todas = new Set(escritas.flat());
  const puntos = INDICE.fichas.map(({ tarea, pesos, frases }) => {
    const explica = escritas.reduce((n, s, i) => n + valor[i] * Math.max(0, ...s.map((x) => (pesos.get(x) ?? 0) * (x.startsWith('=') ? SENTIDO : 1))), 0) / total;
    // Que varias palabras estén juntas en una misma frase vale más que encontrarlas sueltas.
    // Y más todavía si a la frase no le sobra nada.
    let entera = false; // una de sus frases es lo escrito, con las mismas palabras
    const juntas = Math.max(...frases.map((f) => {
      const comunes = escritas.reduce((n, s, i) => n + (s.some((x) => f.senas.has(x)) ? valor[i] : 0), 0) / total;
      const usadas = f.palabras.filter((p) => p.some((x) => todas.has(x))).length / f.palabras.length;
      entera ||= usadas === 1 && escritas.every((s) => s.some((x, i) => f.senas.has(x) && (i === 0 || CAMBIO.has(x))));
      return comunes * (0.6 + 0.4 * usadas);
    }));
    return { tarea, entera, puntos: (explica * 0.3 + juntas * 0.7) * (favorecidas.includes(tarea.id) ? 1.12 : 1) };
  }).sort((a, b) => b.puntos - a.puntos);
  const [primera, segunda] = puntos;
  const cerca = puntos.filter((x) => x.puntos >= Math.max(CERCANO, primera.puntos * 0.6)).slice(0, 3).map((x) => x.tarea);
  const correccion = paraCorregir(escritas, puntos, primera, cerca);
  if (primera.puntos < MINIMO && !correccion) return { tipo: 'nada', tareas: cerca };
  const clara = conocidas * 4 >= palabras.length * 3 && primera.puntos >= CLARO && primera.puntos >= segunda.puntos * VENTAJA;
  // Se da por entendida una corrección solo si una frase la nombra entera y ninguna otra tarea arregla lo mismo.
  if (correccion && !(clara && primera.entera && correccion.every((t) => t === primera.tarea || t === DESHACER))) return { tipo: 'duda', tareas: correccion };
  return { tipo: clara ? 'clara' : 'duda', tareas: cerca };
}

/** «¿Y ahora qué?», «qué me falta», «por dónde empiezo»: no pide una tarea, sino lo que sigue en el periodo. */
const QUE_SIGUE = [
  /\b(y )?ahora (que|que hago|que sigue|que toca|como sigo)$/, /\bque (hago|sigue|toca|viene|falta|mas falta|me falta|me queda|queda)( ahora| despues| hoy| por hacer| pendiente| para cerrar| para terminar)*$/,
  /\bpor donde (empiezo|sigo|comienzo)\b/, /\bcomo (sigo|continuo)$/, /\bque tengo (pendiente|que hacer)( hoy| ahora)*$/, /\bcual es el siguiente paso$/,
];
export const preguntaQueSigue = (texto) => { const t = sinTildes(texto).replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); return QUE_SIGUE.some((r) => r.test(t)); };

const POR_ACCION = {
  version: ['elegir-version', 'dejar-consulta', 'revisar-venta'],
  vendedor: ['registrar-vendedor', 'revisar-venta'],
  producto: ['registrar-producto', 'revisar-venta'],
  excluir: ['excluir-venta', 'revisar-venta', 'dejar-consulta'],
  provis: ['venta-provis', 'corregir-montos', 'dejar-consulta'],
  corregir: ['corregir-montos', 'dejar-consulta', 'excluir-venta'],
  revisada: ['revisar-venta', 'dejar-consulta', 'corregir-montos'],
};
const POR_PENDIENTE = {
  carga: ['cargar-ventas', (t) => (!t.avance?.hasta ? 'Todavía no hay ventas en este periodo' : t.avance.faltan.length ? `${t.avance.faltan.length === 1 ? 'Puede faltar' : 'Pueden faltar'} las ventas de ${plural(t.avance.faltan.length, 'vendedor', 'vendedores')}` : `Hay ventas hasta el ${fecha(t.avance.hasta)}`)],
  'lista-precios': ['actualizar-precios', (t) => `Faltan los datos de ${plural(t.cantidad, 'producto', 'productos')}`],
  revisar: ['revisar-venta', (t) => `${t.cantidad === 1 ? 'Queda' : 'Quedan'} ${plural(t.cantidad, 'venta', 'ventas')} por revisar`],
  'vendedores-desconocidos': ['registrar-vendedor', (t) => `${plural(t.cantidad, 'vendedor', 'vendedores')} sin registrar`],
  'productos-desconocidos': ['registrar-producto', (t) => `${plural(t.cantidad, 'producto', 'productos')} fuera de la lista de precios`],
  'productos-sin-precio': ['completar-producto', (t) => `${plural(t.cantidad, 'producto', 'productos')} sin precio real`],
  'productos-sin-comision': ['completar-producto', (t) => `${plural(t.cantidad, 'producto', 'productos')} sin comisión`],
  cuotas: ['confirmar-cuotas', (t) => (t.sinCuota ? `${plural(t.sinCuota, 'vendedor', 'vendedores')} sin cuota` : 'Las cuotas están por confirmar')],
  saldos: ['descontar-saldo', (t) => `${plural(t.cantidad, 'saldo', 'saldos')} en contra del periodo anterior`],
  pagos: ['pagos-por-confirmar', (t) => `${plural(t.cantidad, 'pago distinto', 'pagos distintos')} de lo habitual`],
  reglas: ['reglas', () => 'Las reglas de cálculo están por confirmar'],
  'visto-bueno': ['visto-bueno', (t) => (t.parcial ? `${plural(t.cantidad, 'liquidación lista', 'liquidaciones listas')} para entregar` : t.enviado ? `${t.cantidad === 1 ? 'Falta' : 'Faltan'} ${plural(t.cantidad, 'respuesta', 'respuestas')}` : 'Las liquidaciones están por enviar')],
  cierre: ['cerrar-periodo', () => 'Todos los vendedores respondieron'],
};

/**
 * Tareas que van con lo que la persona estaba haciendo: primero la venta abierta, después lo pendiente y
 * al final lo que se hace en la pantalla de la que viene.
 * @param desde dirección de esa pantalla, por ejemplo "/revisar?linea=…"
 * @returns {{ id, motivo: string|null }[]}
 */
export function segunLoQueHace(desde, { datos, periodo, calculo }) {
  const [ruta, consulta = ''] = String(desde ?? '').split('?');
  const modulo = ruta ? moduloDeRuta(ruta)?.id : undefined;
  const linea = calculo.lineas.find((l) => l.id === new URLSearchParams(consulta).get('linea'));
  const lista = [];
  const poner = (id, motivo = null) => { if (!lista.some((x) => x.id === id)) lista.push({ id, motivo }); };
  if (linea?.observaciones.includes(OBS.AUSENTE_EN_ARCHIVO)) poner('ventas-ausentes', 'Para la venta que tenías abierta');
  if (linea?.estado === ESTADO_LINEA.POR_REVISAR && linea.observaciones.includes(OBS.CLIENTE_EXCLUIDO)) poner('cliente-excluido', 'Para la venta que tenías abierta');
  if (linea?.estado === ESTADO_LINEA.POR_REVISAR) POR_ACCION[accionRecomendada(linea.observaciones)].forEach((id) => poner(id, 'Para la venta que tenías abierta'));
  else if (linea) poner('quitar-revision', 'Para la venta que tenías abierta');
  const general = !modulo || modulo === 'inicio' || modulo === 'resumen';
  const pendientes = periodo.estado === 'cerrado' ? [] : tareasPendientes({ datos, periodo, calculo }).filter((t) => t.cantidad > 0 && !t.luego && POR_PENDIENTE[t.id]);
  pendientes.filter((t) => general || t.modulo === modulo).forEach((t) => { const [id, motivo] = POR_PENDIENTE[t.id]; poner(id, motivo(t)); });
  if (periodo.estado === 'cerrado' && (general || modulo === 'reportes')) poner('reabrir-periodo', 'El periodo está cerrado');
  if (modulo) TAREAS_GUIA.filter((t) => t.pasos[0].modulo === modulo).forEach((t) => poner(t.id));
  return lista.slice(0, 4);
}

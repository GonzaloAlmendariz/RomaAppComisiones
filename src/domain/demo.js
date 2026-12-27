// Datos de demostración, todos ficticios. Sirven para probar la interfaz sin
// tocar ventas reales. Se generan pasando por leerCargaSieerp, igual que una carga real.

import { VERSION_DATOS } from './listasPrecios.js';
import { configPredeterminada } from './reglas.js';
import { periodoPorId, desplazarPeriodo } from './periodo.js';
import { leerCargaSieerp } from './sieerp.js';

function generador(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const VENDEDORES = [
  { codigo: '02', nombre: 'Ana Torres Ruiz', cuotas: [18000000, 20000000], fechaIngreso: '2019-03-01' },
  { codigo: '05', nombre: 'Luis Paredes Soto', cuotas: [9000000, 11500000], fechaIngreso: '2021-07-15' },
  { codigo: '09', nombre: 'María Quispe León', cuotas: [14000000, 16000000], fechaIngreso: '2020-01-10' },
  { codigo: '14', nombre: 'Jorge Salas Vega', cuotas: [9000000, 11200000], fechaIngreso: '2023-02-01' },
  { codigo: '21', nombre: 'Rosa Medina Paz', cuotas: [7500000, 9500000], fechaIngreso: '2024-06-03' },
  { codigo: '30', nombre: 'Pedro Castro Díaz', cuotas: [9000000, 11500000], estado: 'retirado', fechaIngreso: '2022-04-18', fechaSalida: '2026-09-05' },
];

// [código, descripción, unidad, marca, línea, precio público (P3), comisión1, comisión2, precio mínimo (P1), sinComisión]
// El precio de tienda (P2) queda a mitad de camino entre P1 y P3.
const PRODUCTOS = [
  ['9100001', 'PORCELANATO 60X120 DEMO GRIS 1.44', 'MTK', 'DEMOCER', '03 Porcelanato', 3900, null, 200, 3800],
  ['9100002', 'PORCELANATO 60X60 DEMO BLANCO 1.44', 'MTK', 'DEMOCER', '03 Porcelanato', 2890, null, 150, 2800],
  ['9100003', 'PORCELANATO 80X80 DEMO MARFIL 1.92', 'MTK', 'IMPORT', '03 Porcelanato', 4550, 100, 250, null],
  ['9100004', 'CERAMICA 45X45 DEMO BEIGE 2.03', 'MTK', 'DEMOCER', '01 Ceramica', 1850, 100, null, 1750],
  ['9100005', 'CERAMICA 30X60 DEMO GRIS 2.16', 'MTK', 'DEMOCER', '01 Ceramica', 2050, 100, null, null],
  ['9100006', 'CERAMICA 20X60 DEMO MADERA 1.20', 'MTK', 'DEMOCER', '01 Ceramica', 1600, 100, 100, null],
  ['9100007', 'GRES PORCELANICO 60X60 DEMO CEMENTO', 'MTK', 'DEMOCER', '05 Gres Porcelanico', 3200, 150, null, null],
  ['9100008', 'PEGAMENTO 25KG DEMO BLANCO FLEXIBLE', 'UND', 'DEMOPEG', '07 PEGAMENTO', 2720, 180, null, 2600],
  ['9100009', 'PEGAMENTO 25KG DEMO GRIS', 'UND', 'DEMOPEG', '07 PEGAMENTO', 1890, 100, null, null],
  ['9100010', 'FRAGUA 1KG DEMO BLANCA', 'UND', 'DEMOPEG', '07 PEGAMENTO', 650, 50, null, null],
  ['9100011', 'INODORO ONE PIECE DEMO BLANCO', 'UND', 'DEMOSAN', '02 Sanitario', 24000, 1000, null, 23000],
  ['9100012', 'LAVATORIO DEMO OVALADO BLANCO', 'UND', 'DEMOSAN', '02 Sanitario', 12500, 500, null, null],
  ['9100013', 'GRIFERIA MONOCOMANDO DEMO CROMO', 'UND', 'DEMOGRIF', '06 Griferia', 18900, 1000, 500, null],
  ['9100014', 'PERFIL ALUMINIO DEMO 2.5M', 'UND', 'DEMOPER', '04 PERFILES', 1200, null, null, null, true],
  ['9100015', 'KIT ACCESORIOS DEMO PARA INODORO', 'UND', 'DEMOSAN', '10 OTROS', 4300, 1000, null, null],
  ['9100016', 'DECORADO 30X60 DEMO FLORAL', 'UND', 'DEMOCER', '09 Decoceramica', 900, 50, null, null],
  // Casos para la revisión: sin precio real y sin comisión configurada.
  ['9100017', 'PORCELANATO 60X120 DEMO NUEVO NEGRO', 'MTK', 'IMPORT', '03 Porcelanato', null, null, 200, null],
  ['9100018', 'TANQUE DE AGUA DEMO 1100L', 'UND', 'DEMOAGUA', '11 TRATAMIENTO DE AGUAS', 45000, null, null, null],
];

const PUNTOS = ['TIENDA CENTRO', 'TIENDA NORTE', 'TIENDA SUR'];
// Dónde vende cada uno casi siempre. Una venta de cada veinte sale por cualquier punto de venta.
const HABITUALES = { '02': [0], '05': [0, 1], '09': [1], 14: [2], 21: [1, 2], 30: [0] };
// El tercer punto de venta queda sin registrar, para mostrar cómo se propone.
const LOCALES = [{ id: 'local-1', nombre: 'Tienda Centro', puntos: [PUNTOS[0]] }, { id: 'local-2', nombre: 'Tienda Norte', puntos: [PUNTOS[1]] }];
const vendedoresDemo = () => VENDEDORES.map(({ cuotas: _, ...v }) => {
  const locales = HABITUALES[v.codigo].filter((i) => LOCALES[i]).map((i) => LOCALES[i].id);
  return { estado: 'activo', ...v, ...(locales.length ? { locales } : {}) };
});

/** u: número al azar de 0 a 1. */
function puntoDeVenta(codigo, u) {
  const lista = u < 0.05 ? PUNTOS : HABITUALES[codigo].map((i) => PUNTOS[i]);
  return lista[Math.floor((u < 0.05 ? u / 0.05 : (u - 0.05) / 0.95) * lista.length)];
}

function iso(fechaIso, dias) {
  const d = new Date(`${fechaIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function filasDemo(idPeriodo, semilla, escala = 1) {
  const r = generador(semilla);
  const periodo = periodoPorId(idPeriodo);
  const filas = [];
  let nro = 1000 + semilla;
  for (const v of VENDEDORES) {
    const documentos = (v.estado === 'retirado' ? 6 : 18 + Math.floor(r() * 10)) * escala;
    const porFecha = new Map(); // a veces un cliente se lleva dos documentos el mismo día
    for (let d = 0; d < documentos; d += 1) {
      const tipo = r() < 0.55 ? 'BV' : 'FT';
      const fecha = iso(periodo.desde, Math.floor(r() * 31));
      const mismo = d % 2 ? porFecha.get(fecha) : undefined;
      nro += 1;
      const items = 1 + Math.floor(r() * 4);
      let comun = null; // un documento es de una sola empresa y un solo cliente
      for (let i = 0; i < items; i += 1) {
        const p = PRODUCTOS[Math.floor(r() * PRODUCTOS.length)];
        const metros = p[2] === 'MTK';
        const cantidad = metros ? Math.round((5 + r() * 90) * 1.44 * 100) / 100 : 1 + Math.floor(r() * 30);
        // Con tarjeta o Cálidda el precio de lista sube 5 %; al contado o con depósito, no.
        const u = r();
        const formaPago = u < 0.12 ? 'T TARJETA' : u < 0.15 ? 'CC CALIDDA' : u < 0.55 ? 'D DEPOSITO' : '00 CONTADO';
        const base = (p[5] ?? 4000) * (formaPago === 'T TARJETA' || formaPago === 'CC CALIDDA' ? 1.05 : 1);
        let precio = Math.round(base * (0.965 + r() * 0.12)) / 100;
        if (r() < 0.02) precio = 0;
        const empresa = r() < 0.6 ? '003' : '010';
        filas.push({
          Emp: empresa, PUNTO_DE_VENTA: puntoDeVenta(v.codigo, r()),
          Tdoc: tipo, Serie: tipo === 'BV' ? 'B001' : 'F001', NroDoc: String(nro).padStart(7, '0'), Fecha: fecha,
          Codigo: p[0], 'Descripcion del Articulo': p[1], Unidad: p[2], Cantidad: cantidad, Precio: precio,
          Total: Math.round(cantidad * precio * 100) / 100, FPago: formaPago,
          'Cod Cliente': String(10000000 + Math.floor(r() * 9e7)), 'Nombres del Cliente': 'CLIENTE DE DEMOSTRACIÓN',
          cdVend: v.codigo, NOMBRE_VENDEDOR: v.nombre.toUpperCase(), Marca: p[3], Linea: p[4], Est: 'ok',
        });
        const fila = filas.at(-1);
        comun ??= { Emp: fila.Emp, 'Cod Cliente': mismo ?? fila['Cod Cliente'] };
        Object.assign(fila, comun);
        porFecha.set(fecha, comun['Cod Cliente']);
      }
    }
    // Una nota de crédito por vendedor activo.
    if (v.estado !== 'retirado') {
      const p = PRODUCTOS[0];
      nro += 1;
      filas.push({
        Emp: '003', PUNTO_DE_VENTA: PUNTOS[0], Tdoc: 'NC', Serie: 'N001', NroDoc: String(nro).padStart(7, '0'),
        Fecha: iso(periodo.desde, 10), Codigo: p[0], 'Descripcion del Articulo': p[1], Unidad: p[2],
        Cantidad: -14.4, Precio: 41.5, Total: -597.6, cdVend: v.codigo, NOMBRE_VENDEDOR: v.nombre.toUpperCase(), Est: 'ok',
      });
    }
  }
  // Un vendedor que no está registrado.
  filas.push({
    Emp: '003', PUNTO_DE_VENTA: PUNTOS[1], Tdoc: 'BV', Serie: 'B001', NroDoc: '0099999', Fecha: iso(periodo.desde, 3),
    Codigo: '9100009', 'Descripcion del Articulo': 'PEGAMENTO 25KG DEMO GRIS', Unidad: 'UND', Cantidad: 10, Precio: 21,
    Total: 210, cdVend: '99', NOMBRE_VENDEDOR: 'VENDEDOR NO REGISTRADO', Est: 'ok',
  });
  return filas;
}

/**
 * Cambios de lista dentro del periodo actual: cada marca cambia en su propia fecha.
 * [marca, días desde el inicio, nombre de la lista, factor sobre el precio base, comisión 1 nueva]
 */
const CAMBIOS_DE_LISTA = [
  ['DEMOCER', 7, 'Lista 53 Democer', 1.03, undefined],
  ['DEMOCER', 18, 'Lista 54 Democer', 1.05, undefined],
  ['DEMOPEG', 12, 'Lista 21 Demopeg', 1.04, 200],
];

/** A qué lista pertenece cada cambio: dos listas de grupos distintos que se actualizan por separado. */
const LISTAS_DEMO = [
  { id: 'lista-1', nombre: 'Exclusivos Democer', grupo: 'Exclusivos', versiones: ['Lista 53 Democer', 'Lista 54 Democer'] },
  { id: 'lista-2', nombre: 'Liquidación Demopeg', grupo: 'Liquidación', versiones: ['Lista 21 Demopeg'] },
];

function conCambiosDeLista(p, inicio) {
  const vigencias = CAMBIOS_DE_LISTA
    .filter(([marca]) => marca === p.marca && p.precioBase !== null)
    .map(([, dias, lista, factor, comision1]) => ({
      desde: iso(inicio, dias), lista, precioBase: Math.round(p.precioBase * factor),
      precioTienda: p.precioTienda === null ? null : Math.round(p.precioTienda * factor),
      precioMinimo: p.precioMinimo === null ? null : Math.round(p.precioMinimo * factor),
      ...(comision1 !== undefined && p.comision1 !== null ? { comision1 } : {}),
    }));
  return vigencias.length ? { ...p, vigencias } : p;
}

/** Lista de precios del periodo: el anterior tenía algunos precios y comisiones distintos. */
function productosDemo(anterior, inicio) {
  return PRODUCTOS.map(([codigo, descripcion, unidad, marca, linea, precioBase, comision1, comision2, precioMinimo, sinComision], i) => {
    const precioTienda = precioBase !== null && precioMinimo !== null ? Math.round((precioBase + precioMinimo) / 2) : null;
    const p = { codigo, descripcion, unidad, marca, linea, precioBase, precioTienda, comision1, comision2, precioMinimo, sinComision: Boolean(sinComision), sap: String(990000000 + i) };
    if (!anterior) return conCambiosDeLista(p, inicio);
    if (codigo === '9100001') return { ...p, precioBase: 3750 };
    if (codigo === '9100004') return { ...p, precioBase: 1790, comision1: 50 };
    if (codigo === '9100008') return { ...p, precioBase: 2650 };
    if (codigo === '9100013') return { ...p, comision2: null };
    if (codigo === '9100018') return { ...p, precioBase: 43500 };
    return p;
  });
}

/** La mitad de las ventas a precio cero ya se marcó como Provis; el resto queda por revisar. */
function conVentasProvis(lineas) {
  let n = 0;
  return lineas.map((l) => (l.precioVenta === 0 && (n += 1) % 2 ? { ...l, provis: true, revisada: true } : l));
}

function periodoDemo(idPeriodo, semilla, estado, escala = 1) {
  const { lineas } = leerCargaSieerp(filasDemo(idPeriodo, semilla, escala));
  // Un periodo cerrado se pagó con reglas ya confirmadas.
  const config = { ...configPredeterminada(), porConfirmar: estado !== 'cerrado' };
  config.cuotas = Object.fromEntries(VENDEDORES.map((v) => [v.codigo, v.cuotas]));
  // Rosa tomó vacaciones en el periodo actual: su cuota es proporcional a los días que trabajó.
  const ajustesCuota = estado === 'cerrado' ? {} : { 21: { dias: 20, motivoDias: 'Vacaciones' } };
  const montos = Object.fromEntries(VENDEDORES.map((v, i) => [v.codigo, {
    ...(estado === 'cerrado' ? { PROVISION_DEPOSITO: 30000 + i * 3000 } : {}), CELULAR: i % 2 ? 4200 : 0, ANULADOS: (i + 1) * 100,
  }]));
  // Un periodo cerrado ya pasó la revisión: todas sus líneas quedan revisadas.
  const lineasFinales = estado === 'cerrado' ? lineas.map((l) => ({ ...l, revisada: true })) : conVentasProvis(lineas);
  const periodo = periodoPorId(idPeriodo);
  return { ...periodo, estado, config, montos, ajustesCuota, lineas: lineasFinales, productos: productosDemo(estado === 'cerrado', periodo.desde) };
}

const cederTurno = () => new Promise((r) => { setTimeout(r, 0); });

/**
 * Como datosDemo, pero arma cada periodo en su propia tarea y cede el turno entre uno y otro,
 * para que la carga inicial no bloquee la página en una sola tarea larga (con el volumen real
 * cada periodo cuesta unos 50 ms). Es la forma asíncrona que tendrá la carga desde el servidor.
 */
export async function datosDemoPorPartes(idPeriodoActual = '2026-09', { volumen = 'normal' } = {}) {
  const escala = volumen === 'real' ? 14 : 1;
  const cerrado = periodoDemo(desplazarPeriodo(idPeriodoActual, -1), 7, 'cerrado', escala);
  await cederTurno();
  const actual = periodoDemo(idPeriodoActual, 11, 'en-revision', escala);
  await cederTurno();
  return {
    version: VERSION_DATOS,
    demo: true,
    vendedores: vendedoresDemo(),
    locales: structuredClone(LOCALES),
    periodos: [cerrado, actual],
    listasPrecios: structuredClone(LISTAS_DEMO),
    historial: [],
  };
}

/**
 * @param opciones.volumen 'normal' (unas 300 ventas por periodo) o 'real' (unas 4 000, como un periodo de verdad),
 *                         para medir la fluidez con el volumen real.
 */
export function datosDemo(idPeriodoActual = '2026-09', { volumen = 'normal' } = {}) {
  const escala = volumen === 'real' ? 14 : 1;
  return {
    version: VERSION_DATOS,
    demo: true,
    vendedores: vendedoresDemo(),
    locales: structuredClone(LOCALES),
    periodos: [
      periodoDemo(desplazarPeriodo(idPeriodoActual, -1), 7, 'cerrado', escala),
      periodoDemo(idPeriodoActual, 11, 'en-revision', escala),
    ],
    listasPrecios: structuredClone(LISTAS_DEMO),
    historial: [],
  };
}

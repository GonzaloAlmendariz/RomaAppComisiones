// Lectura de las filas exportadas desde SIEERP.
// Recibe filas ya leídas del Excel como objetos { encabezado: valor } y devuelve
// líneas de venta normalizadas, o los errores con fila y columna.

import { aCentimos, lecturasDeNumero } from './dinero.js';

/** Encabezado de SIEERP → campo interno. */
export const COLUMNAS_SIEERP = Object.freeze({
  Emp: 'empresa',
  PUNTO_DE_VENTA: 'puntoVenta',
  Tdoc: 'tipoDoc',
  Serie: 'serie',
  NroDoc: 'numero',
  Fecha: 'fecha',
  Codigo: 'codigoProducto',
  Codigo2: 'codigoProveedor',
  'Descripcion del Articulo': 'descripcion',
  Unidad: 'unidad',
  Cantidad: 'cantidad',
  Precio: 'precioVenta',
  Total: 'total',
  FPago: 'formaPago',
  'Cod Cliente': 'codigoCliente',
  'Nombres del Cliente': 'cliente',
  cdVend: 'codigoVendedor',
  NOMBRE_VENDEDOR: 'nombreVendedor',
  Familia: 'familia',
  Linea: 'linea',
  Marca: 'marca',
  Clase: 'clase',
  TdRf: 'refTipoDoc',
  SerRf: 'refSerie',
  NroDocRef: 'refNumero',
  Observacion: 'observacionSieerp',
  Est: 'estadoSieerp',
});

const PARES_COLUMNAS = Object.entries(COLUMNAS_SIEERP);

export const OBLIGATORIAS = ['Emp', 'Tdoc', 'Serie', 'NroDoc', 'Fecha', 'Codigo', 'Cantidad', 'Precio', 'cdVend'];

/** Sin estas columnas la venta se lee, pero el pago sale mal: el recargo, los anulados y la cuota dependen de ellas. */
export const NECESARIAS_PARA_EL_PAGO = ['Total', 'FPago', 'Est'];

/** Qué trae cada columna, para decirlo cuando falta. */
export const DATO_DE_COLUMNA = Object.freeze({
  Emp: 'empresa', Tdoc: 'tipo de documento', Serie: 'serie', NroDoc: 'número de documento', Fecha: 'fecha', Codigo: 'código de producto',
  Cantidad: 'cantidad', Precio: 'precio de venta', cdVend: 'código de vendedor', Total: 'total', FPago: 'forma de pago', Est: 'estado del documento',
});

export const TIPOS_DOC = Object.freeze({ BV: 'Boleta', FT: 'Factura', NC: 'Nota de crédito' });

/**
 * Códigos que SIEERP usa para movimientos que no son productos. Un anticipo entra con monto positivo cuando
 * el cliente adelanta dinero y con monto negativo al descontarlo en la factura final. TEXTO es una nota sin monto.
 */
const NO_SON_PRODUCTOS = new Set(['ANTICIPO', 'TEXTO']);
export const esProducto = (codigo) => !NO_SON_PRODUCTOS.has(String(codigo ?? '').trim().toUpperCase());

export const MAX_FILAS = 100_000;

// El espacio duro (U+00A0) de SIEERP pasa a espacio normal; se busca antes de reemplazar porque casi nunca está.
const texto = (v) => {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return (s.includes('\u00a0') ? s.replace(/\u00a0/g, ' ') : s).trim();
};

/** Código para comparar: Excel quita los ceros a la izquierda al convertir «0000101» en número. */
export const sinCeros = (codigo) => String(codigo ?? '').trim().toUpperCase().replace(/^0+(?=.)/, '');

const fechaReal = (a, m, d) => {
  const [anio, mes, dia] = [Number(a), Number(m), Number(d)];
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  if (anio < 2000 || anio > 2099 || f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== dia) return null;
  return f.toISOString().slice(0, 10);
};

/** Acepta Date, «AAAA-MM-DD», «DD/MM/AAAA» o «DD-MM-AA», con hora o sin ella, y el número de serie de Excel. */
export function aFechaIso(v) {
  // Excel guarda la fecha y la hora sin zona, y el lector las entrega en UTC: leerlas en hora de Lima
  // correría al día anterior una venta de la madrugada.
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : fechaReal(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  if (typeof v === 'number') return v > 20000 && v < 80000 ? aFechaIso(new Date(Math.floor(v - 25569) * 86400000)) : null;
  const s = texto(v);
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return fechaReal(m[1], m[2], m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?: .*)?$/.exec(s);
  return m ? fechaReal(m[3].length === 2 ? `20${m[3]}` : m[3], m[2], m[1]) : null;
}

/**
 * Cantidad, precio y total de una fila. Si alguno se puede leer de dos maneras («1,250»), vale la única
 * combinación en que cantidad por precio da el total.
 * @returns {{ cantidad: number|null, precio: number|null, total: number|null, dudoso?: string }} null si no hay dato, NaN si no se entiende
 */
function montosDeFila(f) {
  const lecturas = ['Cantidad', 'Precio', 'Total'].map((c) => { const l = lecturasDeNumero(f[c]); return l.length ? l : [null]; });
  const [cantidades, precios, totales] = lecturas;
  if (lecturas.every((l) => l.length === 1)) return { cantidad: cantidades[0], precio: precios[0], total: totales[0] };
  const posibles = cantidades.flatMap((cantidad) => precios.flatMap((precio) => totales.map((total) => ({ cantidad, precio, total }))))
    .filter((x) => x.total !== null && Math.abs(x.cantidad * x.precio - x.total) <= 0.05);
  if (posibles.length === 1) return posibles[0];
  return { cantidad: cantidades[0], precio: precios[0], total: totales[0], dudoso: ['Cantidad', 'Precio', 'Total'][lecturas.findIndex((l) => l.length > 1)] };
}

/**
 * Un Excel en inglés lee «05/09/2026» como 9 de mayo y deja «22/09/2026» como texto. La huella es esa:
 * ninguna fecha con día mayor que 12 es una fecha de Excel y ninguna escrita como texto tiene día de 12 o menos.
 */
function fechasInvertidas(filas) {
  let deExcel = 0;
  let deTexto = 0;
  for (const { valor, iso } of filas) {
    const dia = Number(iso.slice(8));
    if (typeof valor === 'string') { if (dia <= 12) return false; deTexto += 1; }
    else { if (dia > 12) return false; deExcel += 1; }
  }
  return deExcel > 0 && deTexto > 0;
}

const ERROR_DE_EXCEL = /^#[A-ZÁÉÍÓÚÑ¡!¿?/0]+[!?]?$/i;

/**
 * Valida y normaliza una carga.
 * @param {Array<Record<string, unknown>>} filas  filas del Excel, con el encabezado como clave
 * @param {{ primeraFila?: number }} opciones      número de fila del Excel de la primera fila de datos
 * @returns {{ lineas: object[], errores: {fila:number, columna:string, mensaje:string}[] }}
 */
export function leerCargaSieerp(filas, { primeraFila = 2 } = {}) {
  const errores = [];
  if (!Array.isArray(filas)) {
    return { lineas: [], errores: [{ fila: 0, columna: '', mensaje: 'El archivo no tiene filas de ventas.' }] };
  }
  if (filas.length > MAX_FILAS) {
    return { lineas: [], errores: [{ fila: 0, columna: '', mensaje: `El archivo tiene ${filas.length} filas. El máximo es ${MAX_FILAS}.` }] };
  }
  const encabezados = new Set(filas.flatMap((f) => Object.keys(f)));
  const faltan = OBLIGATORIAS.filter((c) => !encabezados.has(c));
  if (faltan.length) {
    return { lineas: [], errores: faltan.map((c) => ({ fila: 1, columna: c, mensaje: `Falta la columna "${c}" (${DATO_DE_COLUMNA[c]}).` })) };
  }

  const lineas = [];
  const fechas = [];
  const vistas = new Map();
  filas.forEach((f, i) => {
    const fila = primeraFila + i;
    const error = (columna, mensaje) => errores.push({ fila, columna, mensaje });
    const tipoDoc = texto(f.Tdoc).toUpperCase();
    if (!TIPOS_DOC[tipoDoc]) {
      // Encabezados repetidos, totales al pie y filas vacías se saltan. Una fila con documento y producto es una venta.
      if (tipoDoc === 'TDOC' || !texto(f.NroDoc) || !texto(f.Codigo)) return;
      error('Tdoc', tipoDoc ? `Tipo de documento desconocido: "${texto(f.Tdoc)}".` : 'Falta el tipo de documento.');
      return;
    }
    const l = {};
    for (const [col, campo] of PARES_COLUMNAS) l[campo] = texto(f[col]);
    l.tipoDoc = tipoDoc;
    l.fecha = aFechaIso(f.Fecha);
    const previos = errores.length;
    const { cantidad, precio, total, dudoso } = montosDeFila(f);
    if (!l.fecha) error('Fecha', texto(f.Fecha) ? `Fecha no reconocida: "${texto(f.Fecha)}". Usa día, mes y año, por ejemplo 22/09/2026.` : 'Falta la fecha.');
    if (cantidad === null || Number.isNaN(cantidad)) error('Cantidad', 'La cantidad no es un número.');
    else if (tipoDoc === 'NC' && cantidad > 0) error('Cantidad', 'La cantidad de una nota de crédito debe ser negativa, porque es una devolución.');
    if (precio === null || Number.isNaN(precio)) error('Precio', 'El precio no es un número.');
    if (Number.isNaN(total)) error('Total', 'El total no es un número.');
    if (dudoso) error(dudoso, `No se distingue si "${texto(f[dudoso])}" lleva miles o decimales. Convierte la columna a número en Excel.`);
    for (const col of ['Emp', 'Serie', 'NroDoc', 'Codigo', 'cdVend']) {
      const v = l[COLUMNAS_SIEERP[col]];
      if (!v) error(col, `Falta el dato: ${DATO_DE_COLUMNA[col]}.`);
      else if (ERROR_DE_EXCEL.test(v)) error(col, `La celda tiene un error de Excel: "${v}".`);
    }
    if (errores.length > previos) return;

    fechas.push({ valor: f.Fecha, iso: l.fecha });
    l.cantidad = cantidad;
    l.precioVenta = aCentimos(precio);
    l.total = total === null ? Math.round(l.precioVenta * cantidad) : aCentimos(total);
    // Un mismo producto puede repetirse en un documento: se numera la aparición.
    const base = [l.empresa, l.tipoDoc, l.serie, l.numero, l.codigoProducto].join('|');
    const n = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, n);
    l.id = `${base}|${n}`;
    l.filaOrigen = fila;
    lineas.push(l);
  });
  if (!errores.length && fechasInvertidas(fechas)) {
    return { lineas: [], errores: [{ fila: 0, columna: 'Fecha', mensaje: 'El archivo tiene el día y el mes cambiados en parte de las fechas. Ocurre al abrirlo en un Excel configurado en inglés. Descárgalo otra vez de SIEERP y elígelo sin abrirlo antes.' }] };
  }
  return { lineas, errores };
}

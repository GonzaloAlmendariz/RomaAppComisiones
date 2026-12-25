// Formato de los archivos que usa el cálculo: qué columnas trae cada uno, para qué sirven y cómo se escriben.
// De aquí salen la ayuda en pantalla, las plantillas y los nombres que se aceptan al leer. Los ejemplos son inventados.

/** Texto para comparar encabezados: sin tildes, mayúsculas, espacios ni signos. */
export const simple = (v) => String(v ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Letra de una columna de Excel: 0 → A, 27 → AB. */
export const letraDe = (i) => (i < 26 ? String.fromCharCode(65 + i) : letraDe(Math.floor(i / 26) - 1) + letraDe(i % 26));

const OBLIGATORIA = { obligatoria: true };
const CODIGO = 'Texto, con sus ceros a la izquierda';
const NUMERO = 'Número, con o sin decimales';
const MONTO = 'Monto en soles, sin texto';

// columna: encabezado del archivo. otros: nombres distintos que significan lo mismo sin duda.
const VENTAS = [
  { columna: 'Emp', dato: 'Empresa', uso: 'Distingue documentos con el mismo número', formato: CODIGO, ejemplo: ['003', '003', '003'], otros: ['Empresa', 'Cod Empresa', 'Código de empresa'], ...OBLIGATORIA },
  { columna: 'Tdoc', dato: 'Tipo de documento', uso: 'Una nota de crédito resta comisión', formato: 'BV, FT o NC', ejemplo: ['BV', 'FT', 'NC'], otros: ['Tipo Doc', 'Tipo Documento', 'Tipo de documento'], ...OBLIGATORIA },
  { columna: 'Serie', dato: 'Serie del documento', uso: 'Identifica el documento', formato: CODIGO, ejemplo: ['B001', 'F001', 'BC01'], otros: ['Serie Doc', 'Serie del documento'], ...OBLIGATORIA },
  { columna: 'NroDoc', dato: 'Número de documento', uso: 'Identifica el documento y evita repetirlo', formato: CODIGO, ejemplo: ['0000101', '0000245', '0000012'], otros: ['Nro Documento', 'Número Doc', 'Num Doc', 'Número de documento', 'N Doc', 'N Documento'], ...OBLIGATORIA },
  { columna: 'Fecha', dato: 'Fecha de la venta', uso: 'Define el periodo y la lista de precios que rige', formato: 'Día, mes y año', ejemplo: ['22/09/2026', '23/09/2026', '24/09/2026'], otros: ['Fecha Doc', 'Fecha Documento', 'Fecha Emisión', 'Fecha de emisión', 'Fecha Venta', 'Fecha de venta'], ...OBLIGATORIA },
  { columna: 'Codigo', dato: 'Código de producto', uso: 'Busca el precio y la comisión en la lista de precios', formato: CODIGO, ejemplo: ['0009001', '0009002', '0009001'], otros: ['Código Producto', 'Cod Producto', 'Código de producto', 'Código del producto', 'Código Artículo', 'Cod Artículo', 'Código del artículo'], ...OBLIGATORIA },
  { columna: 'Cantidad', dato: 'Cantidad', uso: 'Multiplica la comisión', formato: `${NUMERO}. Negativa en una nota de crédito`, ejemplo: [10, 8.64, -2], otros: ['Cant'], ...OBLIGATORIA },
  { columna: 'Precio', dato: 'Precio de venta', uso: 'Se compara con la lista de precios', formato: MONTO, ejemplo: [21, 45.5, 21], otros: ['Precio Venta', 'Precio de venta', 'Precio Unitario'], ...OBLIGATORIA },
  { columna: 'Total', dato: 'Total de la venta', uso: 'Suma para la cuota', formato: MONTO, ejemplo: [210, 393.12, -42], otros: ['Total Venta', 'Total de la venta', 'Importe Total'], ...OBLIGATORIA },
  { columna: 'FPago', dato: 'Forma de pago', uso: 'Aplica el recargo de tarjeta y Cálidda', formato: 'Como figura en SIEERP', ejemplo: ['00 CONTADO', 'T TARJETA', '00 CONTADO'], otros: ['Forma Pago', 'Forma de pago'], ...OBLIGATORIA },
  { columna: 'cdVend', dato: 'Código de vendedor', uso: 'Asigna la venta a su vendedor', formato: CODIGO, ejemplo: ['02', '05', '02'], otros: ['Cod Vend', 'Cod Vendedor', 'Código Vendedor', 'Código de vendedor', 'Código del vendedor'], ...OBLIGATORIA },
  { columna: 'Est', dato: 'Estado del documento', uso: 'Detecta los documentos anulados', formato: '"ok" si está vigente', ejemplo: ['ok', 'ok', 'ok'], otros: ['Estado', 'Estado Doc', 'Estado Documento', 'Estado del documento'], ...OBLIGATORIA },
  { columna: 'NOMBRE_VENDEDOR', dato: 'Nombre del vendedor', uso: 'Registra a un vendedor nuevo con su nombre', formato: 'Texto', otros: ['Vendedor', 'Nombre del vendedor', 'Nombre Vend'] },
  { columna: 'Descripcion del Articulo', dato: 'Descripción del producto', uso: 'Muestra el nombre del producto en cada venta', formato: 'Texto', otros: ['Descripción', 'Descripción Artículo', 'Descripción de artículo', 'Descripción Producto', 'Descripción del producto', 'Artículo', 'Producto'] },
  { columna: 'Unidad', dato: 'Unidad de medida', uso: 'Acompaña a la cantidad', formato: 'UND, MTK, MTLIN o BOLSA', otros: ['Unidad Medida', 'Unidad de medida', 'UM'] },
  { columna: 'TdRf, SerRf y NroDocRef', columnas: ['TdRf', 'SerRf', 'NroDocRef'], dato: 'Documento de origen de una nota de crédito', uso: 'Ubica la venta devuelta, para restar la comisión que se pagó', formato: CODIGO },
  { columna: 'PUNTO_DE_VENTA', dato: 'Punto de venta', uso: 'Muestra dónde se vendió', formato: 'Texto', otros: ['Punto Venta'] },
  { columna: 'Cod Cliente y Nombres del Cliente', columnas: ['Cod Cliente', 'Nombres del Cliente'], dato: 'Cliente', uso: 'Ayuda a resolver una duda sobre la venta', formato: 'Texto' },
  { columna: 'Linea y Marca', columnas: ['Linea', 'Marca'], dato: 'Línea de producto y marca', uso: 'Agrupa la comisión por línea de producto', formato: 'Texto' },
  { columna: 'Observacion', dato: 'Observación de SIEERP', uso: 'Ayuda a resolver una duda sobre la venta', formato: 'Texto', otros: ['Observaciones'] },
];

const PRECIOS = [
  { campo: 'codigo', columna: 'Código', dato: 'Código de producto', uso: 'Une cada precio con su producto. Si falta, se usa el SAP', formato: CODIGO, ejemplo: ['0009001', '0009002'], otros: ['Códigos', 'Cod', 'Código Interno', 'Cod Interno', 'Código Producto', 'Cod Producto', 'Código de producto', 'Código del producto', 'Código SIEERP'], ...OBLIGATORIA },
  { campo: 'sap', columna: 'SAP', dato: 'Código SAP', uso: 'Reconoce el producto cuando la fila no trae código', formato: 'Texto', ejemplo: ['110000001', '110000002'], otros: ['Código SAP', 'Cod SAP'] },
  { campo: 'descripcion', columna: 'Producto', dato: 'Nombre del producto', uso: 'Nombra al producto si es nuevo', formato: 'Texto', ejemplo: ['PEGAMENTO DEMO 25KG', 'PORCELANATO DEMO 60X60'], otros: ['Artículo', 'Nombre del producto', 'Descripción', 'Descripción Artículo', 'Descripción del artículo', 'Descripción Producto', 'Descripción del producto'], ...OBLIGATORIA },
  { campo: 'formato', columna: 'Formato', dato: 'Medida', uso: 'Solo se consulta', formato: 'Texto', ejemplo: ['25KG', '60X60'], otros: ['Medida'] },
  { campo: 'p1', columna: 'P1', dato: 'Precio mínimo', uso: 'Al vender a este precio o por debajo, no se paga comisión', formato: MONTO, ejemplo: [19, 42], otros: ['Precio P1', 'Precio Mínimo', 'Precio Mínimo P1', 'P Mínimo'], ...OBLIGATORIA },
  { campo: 'p2', columna: 'P2', dato: 'Precio de tienda', uso: 'Al vender a este precio, la comisión baja en P3 menos P2', formato: MONTO, ejemplo: [20, 44], otros: ['Precio P2', 'Precio Tienda', 'Precio de tienda', 'Precio Tienda P2', 'Precio de tienda P2'] },
  { campo: 'p3', columna: 'P3', dato: 'Precio público', uso: 'Al vender a este precio se paga la comisión completa', formato: MONTO, ejemplo: [21, 45.5], otros: ['Precio P3', 'Precio Público', 'Precio Público P3', 'P Público'], ...OBLIGATORIA },
  { campo: 'c1', columna: 'C1', dato: 'Comisión 1', uso: 'Se paga por unidad con el nivel 1 de cuota', formato: MONTO, ejemplo: [0.5, 1], otros: ['Comisión 1', 'Com 1', 'COMI 1'] },
  { campo: 'c2', columna: 'C2', dato: 'Comisión 2', uso: 'Se paga por unidad con el nivel 2 de cuota', formato: MONTO, ejemplo: [0.8, 1.5], otros: ['Comisión 2', 'Com 2', 'COMI 2'] },
  { campo: 'comi', columna: 'COMI', oculta: true, otros: ['Comisión'] },
];

const CUOTAS = [
  { campo: 'codigo', columna: 'Código', dato: 'Código de vendedor', uso: 'Asigna cada cuota a su vendedor, en cualquier orden', formato: CODIGO, ejemplo: ['02', '05'], otros: ['Cod', 'cdVend', 'Cod Vendedor', 'Código Vendedor', 'Código de vendedor', 'Código del vendedor'], ...OBLIGATORIA },
  { campo: 'vendedor', columna: 'Vendedor', dato: 'Nombre del vendedor', uso: 'Solo se consulta. No cambia el nombre registrado', formato: 'Texto', ejemplo: ['Ana Demo', 'Luis Demo'], otros: ['Nombre', 'Nombre del vendedor', 'Nombre Vendedor'] },
  { campo: 'cuota1', columna: 'Cuota nivel 1', dato: 'Venta mínima del nivel 1', uso: 'Desde este monto se paga la Comisión 1', formato: `${MONTO}, por el periodo completo`, ejemplo: [180000, 110000], otros: ['Nivel 1', 'Cuota 1'], ...OBLIGATORIA },
  { campo: 'cuota2', columna: 'Cuota nivel 2', dato: 'Venta mínima del nivel 2', uso: 'Desde este monto se paga la Comisión 2', formato: `${MONTO}, mayor que el nivel 1`, ejemplo: [200000, 130000], otros: ['Nivel 2', 'Cuota 2'] },
];

export const FORMATOS = Object.freeze({
  ventas: {
    nombre: 'Ventas de SIEERP', columnas: VENTAS,
    origen: 'Es el Excel que se descarga de SIEERP, en formato .xlsx. Se carga sin cambiarlo: cada fila es un producto vendido.',
  },
  precios: {
    nombre: 'Lista de precios', columnas: PRECIOS, plantilla: 'Plantilla lista de precios.xlsx',
    origen: 'Es el Excel que envía logística, en formato .xlsx, con un producto por fila. Puede ser de una sola marca: los demás productos conservan su precio.',
    notas: ['Si la lista no tiene columnas de comisión, se conserva la registrada. Si las tiene y la celda está vacía, el producto no paga comisión. "COMI" es la Comisión 1.',
      'Puede traer promociones antes o después de la lista. Se muestran y no se aplican, porque sus precios valen dentro del paquete.',
      'Si el título anuncia desde cuándo rige, por ejemplo "Vigente desde el 11 de setiembre" o "A partir del 11/09/2026", esa fecha se propone. Si no la dice, se pide al aplicar la lista.',
      'Si no trae P2, se conserva el registrado.'],
  },
  cuotas: {
    nombre: 'Cuotas por vendedor', columnas: CUOTAS, plantilla: 'Plantilla cuotas.xlsx',
    origen: 'Se escriben en Vendedores, en la pestaña "Cuotas y descuentos", o se pegan desde Excel. Al pegar, copia la tabla completa con sus encabezados y pégala en cualquier celda.',
    notas: ['La cuota es la del periodo completo. Si alguien no trabajó todos los días, se ajusta en su liquidación.'],
  },
});

/** Columnas que se muestran en la ayuda y en la plantilla. */
export const columnasVisibles = (id) => FORMATOS[id].columnas.filter((c) => !c.oculta);

const indices = new Map();
function indiceDe(id) {
  if (indices.has(id)) return indices.get(id);
  const exactos = new Map();
  const otros = new Map();
  for (const c of FORMATOS[id].columnas) {
    for (const n of c.columnas ?? [c.columna]) exactos.set(simple(n), c.campo ?? n);
    for (const n of c.otros ?? []) otros.set(simple(n), c.campo ?? c.columna);
  }
  indices.set(id, { exactos, otros });
  return indices.get(id);
}

/**
 * Reconoce los encabezados de una fila. El nombre propio de una columna vale sobre los equivalentes; si dos
 * equivalentes señalan el mismo dato, no se elige ninguno.
 * @param {Map<string, string>} [mas] otros nombres propios: encabezado simple → campo
 * @returns {{ campos: (string|null)[], equivalentes: { nombre, campo }[], dudosas: { campo, nombres }[] }}
 */
export function reconocerColumnas(id, fila, mas = new Map()) {
  const { exactos, otros } = indiceDe(id);
  const nombres = (fila ?? []).map((c) => (typeof c === 'string' ? simple(c) : ''));
  const campos = nombres.map((n) => exactos.get(n) ?? mas.get(n) ?? null);
  const propios = new Set(campos.filter(Boolean));
  const porCampo = new Map();
  nombres.forEach((n, i) => {
    const campo = campos[i] ? null : otros.get(n);
    if (campo && !propios.has(campo)) porCampo.set(campo, [...(porCampo.get(campo) ?? []), i]);
  });
  const equivalentes = [];
  const dudosas = [];
  for (const [campo, lugares] of porCampo) {
    const suyos = lugares.map((i) => String(fila[i]).replace(/\s+/g, ' ').trim());
    if (lugares.length > 1) { dudosas.push({ campo, nombres: suyos }); continue; }
    campos[lugares[0]] = campo;
    equivalentes.push({ nombre: suyos[0], campo });
  }
  return { campos, equivalentes, dudosas };
}

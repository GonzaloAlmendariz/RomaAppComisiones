// Dudas sobre una venta: a quién se preguntó, qué respondió y con qué datos se envía la pregunta.
// La venta sigue por revisar hasta que la persona decide; la pregunta y la respuesta quedan en ella.

export const DESTINATARIOS = ['Vendedor', 'Gerencia', 'Logística', 'Otra persona'];

/** A quién conviene preguntar según el motivo, y con qué pregunta empezar. Se puede cambiar todo. */
const SUGERIDAS = {
  VENDEDOR_DESCONOCIDO: ['Gerencia', '¿A qué vendedor corresponde este código?'],
  ANTERIOR_A_INGRESO: ['Gerencia', '¿Le corresponde comisión por una venta anterior a su ingreso?'],
  POSTERIOR_A_SALIDA: ['Gerencia', '¿Le corresponde comisión por una venta posterior a su salida?'],
  PRODUCTO_DESCONOCIDO: ['Logística', '¿Qué precios y comisión tiene este producto?'],
  SIN_PRECIO_REAL: ['Logística', '¿Cuál es el precio de este producto en la fecha de la venta?'],
  SIN_COMISION_CONFIGURADA: ['Logística', '¿Qué comisión tiene este producto?'],
  SIN_COMISION_1: ['Logística', '¿Este producto tiene Comisión 1?'],
  BAJO_PRECIO_MINIMO: ['Gerencia', '¿Se aprobó vender por debajo del precio mínimo?'],
  SOBREPRECIO_NEGATIVO: ['Vendedor', '¿Con qué venta se compensa el precio? Envíame la boleta.'],
  CAMBIO_DE_PRECIO: ['Logística', '¿Desde qué hora rige el precio nuevo?'],
  PAQUETE_INCOMPLETO: ['Vendedor', '¿El paquete se vendió completo?'],
  PRECIO_CERO: ['Vendedor', '¿Fue un producto Provis, un obsequio o un error?'],
  DEVOLUCION_EXCEDIDA: ['Vendedor', '¿Las notas de crédito de esta venta son distintas o una está repetida?'],
  CAMBIO_TRAS_REVISION: ['Logística', '¿El precio y la comisión nuevos valen para esta venta?'],
  NOTA_DE_CREDITO: ['Vendedor', '¿A qué venta corresponde esta devolución?'],
  ANULADA: ['Vendedor', '¿Por qué se anuló el documento y cuál lo reemplaza?'],
  FUERA_DE_PERIODO: ['Vendedor', '¿Por qué la venta tiene una fecha de otro periodo?'],
  CLIENTE_EXCLUIDO: ['Vendedor', '¿Este cliente es un trabajador o es una venta normal?'],
  AUSENTE_EN_ARCHIVO: ['Vendedor', '¿Se anuló este documento? Si se reemplazó, indícame cuál es el nuevo.'],
  VERSIONES: ['Vendedor', '¿Cuál de estas versiones de la venta es la correcta?'],
  CAMBIO_EN_SIEERP: ['Vendedor', '¿Por qué cambió esta venta en SIEERP?'],
};

export function consultaSugerida(observaciones) {
  const s = observaciones.map((o) => SUGERIDAS[o]).find(Boolean);
  return { a: s?.[0] ?? 'Vendedor', pregunta: s?.[1] ?? '' };
}

export const enConsulta = (linea) => Boolean(linea.consulta && !linea.consulta.cerrada);

/**
 * Texto de las consultas sin respuesta, listo para pegar en un correo o un mensaje: agrupadas por
 * destinatario, y las de vendedores, por vendedor.
 * @param datosDe (venta) => string[] con los datos de la venta, una línea cada uno
 */
export function textoConsultas(lineas, datosDe) {
  const grupos = new Map();
  for (const l of lineas) {
    if (!enConsulta(l) || l.consulta.respuesta) continue;
    const quien = l.consulta.a === 'Vendedor' ? l.nombreVendedor || `Vendedor ${l.codigoVendedor}` : l.consulta.a;
    if (!grupos.has(quien)) grupos.set(quien, []);
    grupos.get(quien).push([...datosDe(l), l.consulta.pregunta].filter(Boolean).join('\n'));
  }
  return [...grupos].map(([quien, preguntas]) => `${quien}\n\n${preguntas.join('\n\n')}`).join('\n\n\n');
}

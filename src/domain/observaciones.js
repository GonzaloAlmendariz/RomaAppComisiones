// Motivos por los que una línea de venta queda «Por revisar».
// El código es fijo (se filtra, se cuenta y se testea); el texto es el de la interfaz.

export const OBS = Object.freeze({
  EN_CONSULTA: 'EN_CONSULTA',
  CAMBIO_EN_SIEERP: 'CAMBIO_EN_SIEERP',
  AUSENTE_EN_ARCHIVO: 'AUSENTE_EN_ARCHIVO',
  CAMBIO_TRAS_REVISION: 'CAMBIO_TRAS_REVISION',
  VERSIONES: 'VERSIONES',
  FUERA_DE_PERIODO: 'FUERA_DE_PERIODO',
  VENDEDOR_DESCONOCIDO: 'VENDEDOR_DESCONOCIDO',
  POSTERIOR_A_SALIDA: 'POSTERIOR_A_SALIDA',
  ANTERIOR_A_INGRESO: 'ANTERIOR_A_INGRESO',
  PRODUCTO_DESCONOCIDO: 'PRODUCTO_DESCONOCIDO',
  SIN_PRECIO_REAL: 'SIN_PRECIO_REAL',
  SIN_COMISION_CONFIGURADA: 'SIN_COMISION_CONFIGURADA',
  SIN_COMISION_1: 'SIN_COMISION_1',
  BAJO_PRECIO_MINIMO: 'BAJO_PRECIO_MINIMO',
  SOBREPRECIO_NEGATIVO: 'SOBREPRECIO_NEGATIVO',
  CAMBIO_DE_PRECIO: 'CAMBIO_DE_PRECIO',
  PRECIO_CERO: 'PRECIO_CERO',
  PAQUETE_INCOMPLETO: 'PAQUETE_INCOMPLETO',
  DEVOLUCION_EXCEDIDA: 'DEVOLUCION_EXCEDIDA',
  NOTA_DE_CREDITO: 'NOTA_DE_CREDITO',
  ANULADA: 'ANULADA',
  CLIENTE_EXCLUIDO: 'CLIENTE_EXCLUIDO',
});

export const TEXTO_OBS = Object.freeze({
  EN_CONSULTA: { nombre: 'En consulta', ayuda: 'La venta tiene una pregunta sin resolver. Sigue por revisar hasta que decidas.' },
  CAMBIO_EN_SIEERP: { nombre: 'Cambio posterior a la revisión', ayuda: 'La venta ya estaba revisada o corregida y sus datos cambiaron al cargar un archivo o al deshacer una carga.' },
  AUSENTE_EN_ARCHIVO: { nombre: 'Ausente en el archivo', ayuda: 'La venta ya estaba cargada y un archivo posterior de las mismas fechas no la trae. Puede ser un documento anulado o un archivo incompleto. Sigue contando hasta que decidas.' },
  CAMBIO_TRAS_REVISION: { nombre: 'Cálculo distinto del revisado', ayuda: 'La venta ya estaba revisada o corregida y después cambió su precio real, su comisión o sus motivos.' },
  VERSIONES: { nombre: 'Versiones de una misma venta', ayuda: 'El Excel trae este producto del documento más de una vez, con datos distintos. Todas cuentan hasta que decidas.' },
  FUERA_DE_PERIODO: { nombre: 'Fuera del periodo', ayuda: 'La fecha de la venta no está entre el 22 y el 21 de este periodo.' },
  VENDEDOR_DESCONOCIDO: { nombre: 'Vendedor sin registrar', ayuda: 'El código de vendedor no está en la lista de vendedores.' },
  POSTERIOR_A_SALIDA: { nombre: 'Posterior a la salida del vendedor', ayuda: 'La venta es posterior a la fecha de salida del vendedor. Solo cuentan las ventas hasta ese día.' },
  ANTERIOR_A_INGRESO: { nombre: 'Anterior al ingreso del vendedor', ayuda: 'La venta es anterior a la fecha de ingreso del vendedor. Con esa fecha se calcula su cuota proporcional.' },
  PRODUCTO_DESCONOCIDO: { nombre: 'Producto sin registrar', ayuda: 'El código de producto no está en el catálogo de productos.' },
  SIN_PRECIO_REAL: { nombre: 'Sin precio real', ayuda: 'El producto no tiene precio real para este periodo.' },
  SIN_COMISION_CONFIGURADA: { nombre: 'Sin comisión configurada', ayuda: 'El producto no tiene Comisión 1 ni Comisión 2, ni está marcado como "No paga comisión".' },
  SIN_COMISION_1: { nombre: 'Sin Comisión 1', ayuda: 'Al vendedor le corresponde la Comisión 1 por su cuota y el Excel de comisiones solo muestra la Comisión 2 de este producto. Hasta completarla, la venta suma S/ 0.' },
  BAJO_PRECIO_MINIMO: { nombre: 'Bajo el precio mínimo', ayuda: 'El precio de venta es menor que el precio mínimo (P1). Requiere aprobación de gerencia y no lleva comisión.' },
  SOBREPRECIO_NEGATIVO: { nombre: 'Bajo el precio real', ayuda: 'El precio de venta es menor que el precio real. Se compensa con otros productos de la misma compra. Lo que falte se descuenta al vendedor.' },
  CAMBIO_DE_PRECIO: { nombre: 'Venta del día en que cambió el precio', ayuda: 'La lista nueva rige desde el día de la venta. Se usa el precio más bajo de los dos hasta que se confirme.' },
  PRECIO_CERO: { nombre: 'Precio de venta cero', ayuda: 'Se vendió a S/ 0. Puede ser una venta Provis, un obsequio o un error de digitación.' },
  PAQUETE_INCOMPLETO: { nombre: 'Paquete incompleto', ayuda: 'El producto es de un paquete y en el documento faltan los demás productos o las cantidades no coinciden. La comisión del paquete se paga solo por los que están completos.' },
  DEVOLUCION_EXCEDIDA: { nombre: 'Devolución mayor que la venta', ayuda: 'Entre todas las notas de crédito de esa venta se devolvió más cantidad de la que se vendió. La comisión se resta de más.' },
  NOTA_DE_CREDITO: { nombre: 'Nota de crédito', ayuda: 'Es una devolución y resta la misma comisión que llevó la venta original. Si esa venta no está cargada, se calcula con la lista de precios vigente.' },
  CLIENTE_EXCLUIDO: { nombre: 'Cliente con ventas excluidas', ayuda: 'Excluiste antes ventas de este cliente. Esta sigue contando hasta que decidas.' },
  ANULADA: { nombre: 'Documento anulado', ayuda: 'SIEERP marca el documento como anulado. No cuenta para la cuota ni la comisión.' },
});

export const LISTA_OBS = Object.keys(OBS);

/** Los motivos agrupados por lo que piden a la persona, para el filtro de «Por revisar». */
const GRUPO_DE_ACCION = { vendedor: 'Datos por completar', producto: 'Datos por completar', corregir: 'Datos por completar', provis: 'Confirmación pendiente', revisada: 'Confirmación pendiente', version: 'Confirmación pendiente', excluir: 'Posible exclusión' };
export const grupoObs = (codigo) => (codigo === OBS.EN_CONSULTA ? 'Respuesta pendiente' : GRUPO_DE_ACCION[SUGERENCIA_OBS[codigo].accion]);
export const GRUPOS_OBS = ['Respuesta pendiente', 'Datos por completar', 'Confirmación pendiente', 'Posible exclusión'];

/**
 * Qué puede hacer la persona ante cada observación, y cuál es la acción recomendada:
 * version | corregir | provis | revisada | excluir | vendedor | producto
 */
export const SUGERENCIA_OBS = Object.freeze({
  EN_CONSULTA: { accion: 'revisada', texto: 'Cuando te respondan, anota la respuesta y elige qué hacer con la venta.' },
  CAMBIO_EN_SIEERP: { accion: 'revisada', texto: 'Compara los datos de antes y de ahora. Si la revisión anterior sigue siendo válida, márcala como revisada. Si no, corrige los montos.' },
  AUSENTE_EN_ARCHIVO: { accion: 'excluir', texto: 'Busca el documento en SIEERP. Si se anuló, excluye la venta. Si sigue vigente, márcala como revisada.' },
  CAMBIO_TRAS_REVISION: { accion: 'revisada', texto: 'Comprueba el precio real y la comisión de ahora. Si están bien, márcala como revisada. Si no, corrige los montos.' },
  VERSIONES: { accion: 'version', texto: 'Busca el documento en SIEERP y elige la versión que coincide. Las demás se excluyen. Si son ventas distintas, cuéntalas todas.' },
  FUERA_DE_PERIODO: { accion: 'excluir', texto: 'Si la venta es de otro periodo, exclúyela. Si corresponde a este, márcala como revisada.' },
  VENDEDOR_DESCONOCIDO: { accion: 'vendedor', texto: 'Registra al vendedor con su código. La venta se calculará con ese dato.' },
  POSTERIOR_A_SALIDA: { accion: 'excluir', texto: 'Si no le corresponde comisión, excluye la venta. Si le corresponde, márcala como revisada.' },
  ANTERIOR_A_INGRESO: { accion: 'revisada', texto: 'Comprueba la fecha de ingreso en la ficha del vendedor. Si está mal, corrígela ahí. Si está bien y la venta le corresponde, márcala como revisada.' },
  PRODUCTO_DESCONOCIDO: { accion: 'producto', texto: 'Agrega el producto a la lista de precios del periodo. Sus ventas se calcularán con esos datos.' },
  SIN_PRECIO_REAL: { accion: 'corregir', texto: 'Escribe el precio real. Se puede guardar en la lista de precios, para todas las ventas del producto, o solo en esta venta.' },
  SIN_COMISION_CONFIGURADA: { accion: 'corregir', texto: 'Escribe la comisión. Se puede guardar en la lista de precios, para todas las ventas del producto, o solo en esta venta.' },
  SIN_COMISION_1: { accion: 'corregir', texto: 'Escribe la Comisión 1. Se puede guardar en la lista de precios, para todas las ventas del producto, o solo en esta venta.' },
  BAJO_PRECIO_MINIMO: { accion: 'revisada', texto: 'Confirma que gerencia lo aprobó y márcala como revisada. Si el precio real está mal, corrígelo.' },
  SOBREPRECIO_NEGATIVO: { accion: 'revisada', texto: 'Si la compra lo compensa, márcala como revisada. Si no, pregunta al vendedor qué otra compra lo justifica. Si el precio real está mal, corrígelo.' },
  CAMBIO_DE_PRECIO: { accion: 'revisada', texto: 'Si corresponde el precio más bajo, márcala como revisada. Si corresponde el otro, corrige el precio real.' },
  PRECIO_CERO: { accion: 'provis', texto: 'Si es una venta Provis, usa "Marcar Provis". Si fue un obsequio que cubre el sobreprecio de la compra, corrige el precio real o regístralo como obsequio.' },
  PAQUETE_INCOMPLETO: { accion: 'revisada', texto: 'Comprueba en la boleta si el paquete se vendió completo. Si los montos están bien, márcala como revisada. Si no, corrígelos.' },
  DEVOLUCION_EXCEDIDA: { accion: 'revisada', texto: 'Compara las notas de crédito de la venta en SIEERP. Si una está repetida, excluye esa nota. Si todas valen, márcala como revisada.' },
  NOTA_DE_CREDITO: { accion: 'revisada', texto: 'Verifica que la devolución corresponde a una venta de este vendedor y márcala como revisada.' },
  CLIENTE_EXCLUIDO: { accion: 'excluir', texto: 'Si es una compra de trabajador o una transferencia, excluye la venta. Si cuenta para la comisión, haz clic en "Sí cuenta" y la app deja de preguntar por este cliente.' },
  ANULADA: { accion: 'excluir', texto: 'La app la excluye. Si el documento sí vale, inclúyela.' },
});

/** Acción recomendada para un conjunto de observaciones (la más importante manda). */
export function accionRecomendada(codigos) {
  const orden = ['version', 'vendedor', 'producto', 'excluir', 'corregir', 'provis', 'revisada'];
  // Una devolución no se marca como Provis: manda su venta original.
  const acciones = codigos.map((c) => SUGERENCIA_OBS[c]?.accion).filter((a) => a && !(a === 'provis' && codigos.includes('NOTA_DE_CREDITO')));
  return orden.find((a) => acciones.includes(a)) ?? 'revisada';
}

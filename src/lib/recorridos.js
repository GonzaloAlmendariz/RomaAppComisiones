// Recorridos guiados por pantalla: pasos cortos que señalan cada parte y dicen para qué sirve.
// Cada paso apunta a un elemento marcado con data-recorrido; si no está en pantalla, se salta.
// visual: ilustración de la burbuja (src/lib/visualesRecorrido.js).

export const RECORRIDOS = {
  inicio: [
    { en: 'saludo', titulo: 'Tareas del periodo', texto: 'Aquí aparecen la fecha y la cantidad de tareas pendientes en el periodo.' },
    { en: 'tareas', titulo: 'Tareas pendientes', texto: 'Las tareas están ordenadas por importancia. Haz clic en una para abrir la pantalla donde se resuelve.' },
    { en: 'acciones', titulo: 'Acciones frecuentes', texto: 'Accesos directos para revisar, cargar ventas, consultar precios y exportar.' },
    { en: 'cifras', titulo: 'Cifras del periodo', texto: 'Total a pagar, ventas y avance de la revisión. Se actualizan con cada cambio.' },
    { en: 'etapas', titulo: 'Etapa del periodo', texto: 'El periodo tiene cuatro etapas: carga de ventas, revisión, visto bueno de los vendedores y cierre. La barra muestra el tiempo transcurrido hasta la fecha prevista de cierre.' },
    { en: 'periodo', titulo: 'Cambio de periodo', texto: 'Haz clic aquí para ver otro periodo. Los periodos cerrados se pueden consultar, pero no modificar.' },
    { en: 'persona', titulo: 'Perfil y configuración', texto: 'Tu nombre abre el perfil. La tuerca abre Configuración, con los vendedores y las reglas de cálculo.' },
  ],
  resumen: [
    { en: 'etapas', titulo: 'Etapas del periodo', texto: 'Muestra la etapa actual y las que faltan para el cierre.' },
    { en: 'cifras', titulo: 'Cifras principales', texto: 'Total a pagar, avance de la revisión y ventas del periodo.' },
    { en: 'cuotas', titulo: 'Avance de cuota', texto: 'Cada barra representa las ventas de un vendedor. El fondo marca los niveles 1 y 2 de su cuota. El nivel que alcanza determina la comisión de sus ventas.', visual: 'niveles' },
    { en: 'falta', titulo: 'Ventas por revisar', texto: 'Están agrupadas por motivo. Haz clic en un motivo para ver solo esas ventas.' },
    { en: 'liquidacion', titulo: 'Cálculo del total', texto: 'Es la suma de todos los vendedores, en el mismo orden que la liquidación de cada uno.', visual: 'cascada' },
  ],
  revisar: [
    { en: 'avance', titulo: 'Avance de la revisión', texto: 'Porcentaje de ventas con observación que ya están resueltas.' },
    { en: 'motivos', titulo: 'Filtro por motivo', texto: 'Los motivos están agrupados según lo que requieren: completar un dato, confirmar la venta o decidir si se excluye. Al elegir uno se muestran solo esas ventas.' },
    { en: 'ampliar', titulo: 'Pantalla completa', texto: 'Muestra una venta a la vez con todo su detalle y permite pasar de un caso a otro y de un vendedor a otro.' },
    { en: 'tabla-revisar', titulo: 'Ventas por revisar', texto: 'Haz clic en "Revisar" en cualquier fila. El detalle de la venta y las acciones disponibles se abren a la derecha.' },
    { en: 'inspector', titulo: 'Detalle de la venta', texto: 'Muestra el motivo de la observación y una recomendación. El botón azul es la acción recomendada. Al corregir un monto, la nueva comisión aparece antes de guardar. Al resolver la venta se abre la siguiente.' },
    { en: 'comparar', titulo: 'Datos para resolver una duda', texto: 'Aquí ves las demás ventas del documento, a qué precio se vendió el mismo producto y si el vendedor compensa con su sobreprecio. Si aún falta un dato, usa "Dejar en consulta". La pregunta y su respuesta quedan en la venta.' },
    { en: 'motivos', titulo: 'Ventas bajo el precio mínimo', texto: 'Vender por debajo del precio mínimo (P1) requiere aprobación de gerencia. Esas ventas no llevan comisión y quedan aquí para que confirmes la aprobación.', visual: 'escalones' },
    { en: 'tabla-revisar', titulo: 'Notas de crédito', texto: 'Una devolución resta comisión en el periodo en que se emite. Si la venta es de un periodo anterior, se resta la comisión que se pagó entonces.', visual: 'notaCredito' },
  ],
  'revisar-completa': [
    { en: 'caso-vendedores', titulo: 'Vendedores', texto: 'Cada vendedor con sus ventas por revisar. Haz clic en uno para pasar a sus casos.' },
    { en: 'caso-fila', titulo: 'Casos del vendedor', texto: 'Cada pieza es una venta. El número indica que falta revisarla y el icono, qué se decidió. También puedes pasar de una a otra con las flechas del teclado o deslizando el caso.' },
    { en: 'caso-motivo', titulo: 'Motivo de la revisión', texto: 'Explica por qué la venta está por revisar, con sus propios montos y fechas.' },
    { en: 'caso-datos', titulo: 'Datos de la venta', texto: 'Los siete datos que usa el cálculo. Los marcados son los que faltan o los que hay que confirmar.' },
    { en: 'caso-decision', titulo: 'Decisión', texto: 'El botón azul es la acción recomendada. Debajo se ve cuánto cambia el pago si la venta se excluye. Al decidir se abre la siguiente venta por revisar.' },
  ],
  carga: [
    { en: 'carga-informacion', titulo: 'Estado de la información', texto: 'Hasta qué fecha llegan las ventas y qué lista de precios rige. Son los dos archivos que se actualizan durante el periodo, cada uno cuando llega.' },
    { en: 'carga-archivo', titulo: 'Archivo de SIEERP', texto: 'Elige el Excel descargado de SIEERP. Si incluye ventas que ya cargaste, no se repiten.' },
    { en: 'carga-comparacion', titulo: 'Comparación con el periodo', texto: 'Muestra las ventas nuevas, las que cambiaron y las ausentes, que se cargaron antes y ya no están en el archivo. Si el archivo trae ventas de varios periodos, cada una va al suyo. Los cambios se guardan al presionar el botón de cargar.' },
    { en: 'carga-anteriores', titulo: 'Historial de cargas', texto: 'Los cinco archivos más recientes: cuándo se cargó cada uno, de qué fechas son sus ventas, en qué periodo entraron y cuántas faltan revisar. Haz clic en uno para ver esas ventas. "Deshacer" muestra qué ventas salen o vuelven a sus datos anteriores antes de aplicarlo.' },
  ],
  vendedores: [
    { en: 'lista-vendedores', titulo: 'Liquidaciones por vendedor', texto: 'Cada fila muestra el avance de cuota, el estado de las ventas y el total a pagar. Haz clic en "Ver detalle" para abrir la liquidación.' },
    { en: 'pestanas-lista', titulo: 'Cuotas y descuentos', texto: 'Esta pestaña reúne las cuotas y los descuentos de todos los vendedores en una sola tabla. Los montos se pueden pegar desde Excel.' },
    { en: 'montos', titulo: 'Tabla de montos', texto: 'Escribe en la celda y pasa a la siguiente con Enter o con las flechas. El total a pagar se actualiza al salir de la celda.' },
    { en: 'pestanas-vendedor', titulo: 'Vistas del vendedor', texto: '"Liquidación" muestra el total a pagar y sus conceptos. "Ventas" muestra cada venta. "Cálculo paso a paso" muestra todas las operaciones.' },
    { en: 'paso-vendedor', titulo: 'Paso entre vendedores', texto: 'Abre el vendedor anterior o el siguiente en la misma vista, como al cambiar de hoja en Excel.' },
    { en: 'franja-vendedor', titulo: 'Total, cuota y revisión', texto: 'Muestra el total a pagar, el avance de cuota y las ventas por revisar. El nivel de cuota alcanzado determina la comisión de las ventas.', visual: 'niveles' },
    { en: 'ajustar-cuota', titulo: 'Ajuste de la cuota', texto: 'Si el vendedor tuvo vacaciones o ingresó a mitad del periodo, indica los días que trabajó y la cuota baja en la misma proporción. Si quedó cerca de un nivel, aquí se le puede conceder por consideración.', visual: 'cuotaProporcional' },
    { en: 'liquidacion', titulo: 'Liquidación', texto: 'Se lee de arriba hacia abajo, como en el Excel de comisiones. Cada concepto suma o resta hasta llegar al total a pagar.', visual: 'cascada' },
    { en: 'descuentos', titulo: 'Descuentos del periodo', texto: 'Aquí se registran la tarjeta Provis, el celular, las facturas anuladas y el préstamo. El total se actualiza mientras escribes.', visual: 'provis' },
    { en: 'sobreprecio', titulo: 'Sobreprecio', texto: 'Las ventas sobre el precio real compensan las ventas por debajo de ese precio, por ejemplo por una movilidad o un obsequio. Pide al vendedor la boleta que lo justifica.', visual: 'sobreprecio' },
    { en: 'explicacion', titulo: 'Cálculo paso a paso', texto: 'Abre todas las operaciones de la liquidación, en orden, e indica en qué paso se usa cada resultado.' },
    { en: 'mapa-calculo', titulo: 'Pasos del cálculo', texto: 'Muestra los pasos de izquierda a derecha, cada uno con su resultado. Haz clic en uno para ver sus operaciones.' },
    { en: 'uno-por-uno', titulo: 'Un paso a la vez', texto: 'Muestra un solo paso y avanza con los botones. Sirve para revisar el cálculo junto con el vendedor.' },
  ],
  reportes: [
    { en: 'vistos-buenos', titulo: 'Visto bueno de los vendedores', texto: 'Registra aquí la respuesta de cada vendedor. Si después cambia su total, vuelve a quedar pendiente.' },
    { en: 'cerrar-periodo', titulo: 'Cierre del periodo', texto: 'Al cerrar el periodo, los montos quedan fijos. Se puede reabrir si hace falta corregir algo.' },
    { en: 'reporte-opciones', titulo: 'Contenido del reporte', texto: 'Elige todos los vendedores o uno solo. El PDF puede incluir también el detalle de las ventas.' },
    { en: 'reporte-formatos', titulo: 'PDF y Excel', texto: 'El PDF es el documento para imprimir y firmar el visto bueno. El Excel lleva la fórmula de cada monto calculado. Si quedan ventas por revisar, ambos se marcan como borrador.' },
  ],
  historial: [
    { en: 'historial-filtros', titulo: 'Búsqueda y filtros', texto: 'Busca por documento, producto, vendedor o motivo. Los filtros separan un tipo de cambio o un vendedor.' },
    { en: 'historial-tabla', titulo: 'Cambios del periodo', texto: 'Primero va el más reciente. Cada fila dice quién hizo el cambio, el valor anterior, el nuevo y cuánto movió el pago. Haz clic en una para abrir lo que se cambió.' },
  ],
  equipo: [
    { en: 'pestanas-config', titulo: 'Configuración', texto: 'Reúne los datos que usa el cálculo (vendedores, cuotas y reglas), las copias de los datos y el perfil.' },
    { en: 'agregar', titulo: 'Registro de un vendedor', texto: 'Registra a un vendedor nuevo con su código de SIEERP y su cuota.' },
    { en: 'tabla-config', titulo: 'Edición de un vendedor', texto: 'Haz clic en "Editar" para cambiar el nombre, los locales o la cuota, o para marcar al vendedor como retirado. Los vendedores retirados conservan su historial.' },
  ],
  locales: [
    { en: 'agregar-local', titulo: 'Registro de un local', texto: 'Registra el local con su nombre y elige su punto de venta en SIEERP.' },
    { en: 'tabla-locales', titulo: 'Locales y vendedores', texto: 'Cada fila muestra los vendedores del local. Se eligen en la ficha de cada vendedor, en la pestaña Vendedores y cuotas.' },
  ],
  productos: [
    { en: 'filtros', titulo: 'Búsqueda y filtros', texto: 'Busca por código, SAP, descripción o marca. Los filtros separan una línea de producto, los productos vendidos en el periodo o los que tienen datos por completar.' },
    { en: 'tabla-productos', titulo: 'Productos de la lista', texto: 'Cada fila muestra el precio y las comisiones que rigen al final del periodo. Haz clic en un producto para abrir su ficha.' },
    { en: 'ficha-precios', titulo: 'Tres precios por producto', texto: 'La tabla muestra cuánto paga una unidad vendida al precio público (P3), al de tienda (P2) o al mínimo (P1), según el nivel de cuota del vendedor.', visual: 'escalones' },
    { en: 'ficha-ventas', titulo: 'Ventas del producto', texto: 'Reúne lo vendido en el periodo. Primero figuran las ventas por revisar. El número de documento abre la venta.' },
    { en: 'ficha-historial', titulo: 'Cambios de precio y comisión', texto: 'Cada fila es una fecha en la que cambió un monto, con la lista de precios que lo cambió.' },
    { en: 'actualizar-lista', titulo: 'Actualización de precios', texto: 'Carga aquí el Excel que envía logística. La app lee la fecha desde la que rige. Las ventas anteriores conservan su precio y las posteriores usan el nuevo. Los cambios se muestran antes de aplicarlos.' },
  ],
  reglas: [
    { en: 'reglas-calculo', titulo: 'Recargo por forma de pago', texto: 'Si el cliente paga con tarjeta o con crédito Cálidda, el precio real sube. Al cambiar el porcentaje se recalculan las comisiones del periodo.', visual: 'recargo' },
    { en: 'reglas-pasos', titulo: 'Conceptos del total a pagar', texto: 'Orden en que se suman y restan los conceptos hasta llegar al total a pagar de cada vendedor.', visual: 'cascada' },
  ],
};

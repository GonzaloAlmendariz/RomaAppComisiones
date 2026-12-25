// Recorridos guiados por pantalla: pasos cortos que señalan cada parte y dicen qué se hace ahí y cómo.
// Quien los lee ya conoce el trabajo: no se define un concepto, se muestra dónde y cómo se usa aquí.
// Cada paso apunta a un elemento marcado con data-recorrido; si no está en pantalla, se salta.
// visual: ilustración de la burbuja (src/lib/visualesRecorrido.js).

export const RECORRIDOS = {
  inicio: [
    { en: 'saludo', titulo: 'Empieza por aquí', texto: 'Aquí ves cuántas tareas quedan en el periodo.' },
    { en: 'tareas', titulo: 'Abre una tarea', texto: 'Haz clic en una tarea para ir a la pantalla donde se resuelve. La primera es la que conviene resolver antes.' },
    { en: 'sin-terminar', titulo: 'Termina lo que dejaste a medias', texto: 'Haz clic en "Continuar" para volver a lo que escribiste y no guardaste. Con "Descartar" se borra.' },
    { en: 'pregunta', titulo: 'Pregunta cómo se hace algo', texto: 'Escribe con tus palabras qué quieres hacer. La guía de uso te muestra los pasos.' },
    { en: 'acciones', titulo: 'Ve directo a lo que necesitas', texto: 'Usa estos botones para revisar, cargar ventas, consultar precios o exportar sin pasar por las tareas.' },
    { en: 'cifras', titulo: 'Mira cómo va el periodo', texto: 'El total a pagar, las ventas y el avance se actualizan con cada cambio que guardas.' },
    { en: 'etapas', titulo: 'Comprueba cuánto falta para el cierre', texto: 'Aquí ves en qué etapa está el periodo y los días que quedan hasta la fecha prevista.' },
    { en: 'periodo', titulo: 'Cambia de periodo', texto: 'Haz clic aquí para ver otro periodo o abrir el siguiente. Los cerrados se pueden consultar, pero no modificar.' },
    { en: 'persona', titulo: 'Cambia tus datos o la configuración', texto: 'Haz clic en tu nombre para abrir el perfil. En la tuerca se registran los vendedores y se cambian las reglas de cálculo.' },
  ],
  resumen: [
    { en: 'etapas', titulo: 'Comprueba la etapa', texto: 'Aquí ves la etapa actual y las que faltan para el cierre.' },
    { en: 'cifras', titulo: 'Mira el resultado', texto: 'Compara el total a pagar con las ventas y con lo que falta revisar.' },
    { en: 'cuotas', titulo: 'Busca quién está cerca de un nivel', texto: 'Cada barra es un vendedor y las marcas son los niveles de su cuota. Haz clic en uno para abrir su liquidación.', visual: 'niveles' },
    { en: 'falta', titulo: 'Elige qué revisar', texto: 'Haz clic en un motivo para abrir solo esas ventas.' },
    { en: 'liquidacion', titulo: 'Sigue el total a pagar', texto: 'Lee de arriba hacia abajo. Es la suma de todos los vendedores, en el mismo orden que la liquidación de cada uno.', visual: 'cascada' },
  ],
  revisar: [
    { en: 'avance', titulo: 'Mira cuánto llevas', texto: 'El porcentaje sube cada vez que resuelves una venta.' },
    { en: 'motivos', titulo: 'Revisa un motivo a la vez', texto: 'Elige un motivo para ver solo esas ventas. Así resuelves juntas las que necesitan lo mismo.' },
    { en: 'ampliar', titulo: 'Revisa a pantalla completa', texto: 'Haz clic aquí para ver una venta a la vez, con todo su detalle, y pasar de un vendedor a otro.' },
    { en: 'tabla-revisar', titulo: 'Abre una venta', texto: 'Haz clic en "Revisar" en cualquier fila. El detalle y las acciones se abren a la derecha.' },
    { en: 'inspector', titulo: 'Lee el motivo y decide', texto: 'Arriba está el motivo con una recomendación. El botón azul hace lo recomendado. Al resolver la venta se abre la siguiente.' },
    { en: 'comparar', titulo: 'Compara antes de decidir', texto: 'Abre estos datos para ver el resto del documento y a qué precio se vendió el mismo producto. Si todavía tienes dudas, usa "Dejar en consulta" y anota la pregunta.' },
    { en: 'motivos', titulo: 'Confirma las ventas bajo el precio mínimo (P1)', texto: 'Busca el motivo "Bajo el precio mínimo". Si gerencia aprobó la venta, márcala como revisada. No suma comisión.', visual: 'escalones' },
    { en: 'tabla-revisar', titulo: 'Comprueba las notas de crédito', texto: 'La app resta la comisión en el periodo en que se emite la nota. Si la venta es de un periodo anterior, resta lo que se pagó entonces.', visual: 'notaCredito' },
  ],
  'revisar-completa': [
    { en: 'caso-vendedores', titulo: 'Elige un vendedor', texto: 'Haz clic en un vendedor para pasar a sus ventas por revisar.' },
    { en: 'caso-fila', titulo: 'Pasa de una venta a otra', texto: 'Haz clic en una pieza, usa las flechas del teclado o desliza. El número indica que falta revisarla y el icono, qué decidiste.' },
    { en: 'caso-motivo', titulo: 'Lee el motivo', texto: 'Aquí dice por qué la venta está por revisar, con sus propios montos y fechas.' },
    { en: 'caso-datos', titulo: 'Comprueba los datos', texto: 'Fíjate en los marcados. Son los que faltan o los que hay que confirmar.' },
    { en: 'caso-decision', titulo: 'Decide', texto: 'El botón azul hace lo recomendado. Debajo ves cuánto cambia el pago si excluyes la venta. Al decidir se abre la siguiente.' },
  ],
  carga: [
    { en: 'carga-informacion', titulo: 'Comprueba si falta información', texto: 'Mira hasta qué fecha llegan las ventas y qué lista de precios rige. Si tienes una más reciente, cárgala. Con "Ver formato" ves qué columnas lleva cada archivo.' },
    { en: 'carga-vendedores', titulo: 'Mira si falta algún vendedor', texto: 'Aquí figura quien no tiene ventas recientes. Carga su archivo o indica que no vendió.' },
    { en: 'carga-archivo', titulo: 'Elige el Excel de SIEERP', texto: 'Elige el archivo descargado o arrástralo aquí. También puedes elegir varios, uno por vendedor. Si incluye ventas que ya cargaste, no se repiten.' },
    { en: 'carga-comparacion', titulo: 'Comprueba antes de guardar', texto: 'Mira cuántas ventas son nuevas, cuáles cambiaron y cuáles ya no están en el archivo. Si trae varios periodos, cada venta va al suyo. Se guardan al hacer clic en el botón de cargar.' },
    { en: 'carga-anteriores', titulo: 'Vuelve a una carga anterior', texto: 'Haz clic en una carga para ver sus ventas. Con "Deshacer" ves qué ventas salen o vuelven a sus datos anteriores antes de aplicarlo. Se conservan los cinco días más recientes.' },
  ],
  vendedores: [
    { en: 'lista-vendedores', titulo: 'Abre una liquidación', texto: 'Haz clic en "Ver detalle" para ver de dónde sale el total de ese vendedor.' },
    { en: 'pestanas-lista', titulo: 'Llena cuotas y descuentos', texto: 'Haz clic en esta pestaña para llenar los montos de todos los vendedores en una sola tabla.' },
    { en: 'cuotas-por-confirmar', titulo: 'Confirma las cuotas', texto: 'Cada caso hace una pregunta. Haz clic en la respuesta que corresponda. Ninguna cuota cambia hasta que respondas.' },
    { en: 'saldos-por-descontar', titulo: 'Decide los saldos en contra', texto: 'Haz clic en "Descontar" para restar el saldo en este periodo o en "No descontar" para dejarlo sin efecto.' },
    { en: 'montos', titulo: 'Escribe o pega desde Excel', texto: 'Escribe en la celda y pasa a la siguiente con Enter o con las flechas. También puedes pegar un bloque copiado. El total a pagar se actualiza al salir de la celda.' },
    { en: 'pestanas-vendedor', titulo: 'Cambia de vista', texto: 'Usa "Liquidación" para el total, "Ventas" para ver cada venta y "Cálculo paso a paso" para todas las operaciones.' },
    { en: 'paso-vendedor', titulo: 'Pasa al vendedor siguiente', texto: 'Con las flechas abres el anterior o el siguiente en la misma vista, como al cambiar de hoja en Excel.' },
    { en: 'franja-vendedor', titulo: 'Comprueba el nivel que alcanzó', texto: 'Aquí ves el total a pagar, el avance de cuota y lo que falta revisar. El nivel alcanzado define qué comisión se usa.', visual: 'niveles' },
    { en: 'ajustar-cuota', titulo: 'Ajusta la cuota por días trabajados', texto: 'Haz clic aquí si tuvo vacaciones o ingresó a mitad del periodo. Escribe los días y la app hace la regla de tres. También puedes concederle un nivel.', visual: 'cuotaProporcional' },
    { en: 'liquidacion', titulo: 'Lee la liquidación', texto: 'Va de arriba hacia abajo, como en el Excel de comisiones. Cada concepto suma o resta hasta el total a pagar.', visual: 'cascada' },
    { en: 'descuentos', titulo: 'Registra los descuentos', texto: 'Haz clic aquí para anotar el celular, las facturas anuladas y el préstamo. La tarjeta Provis se llena sola con la comisión de las ventas Provis.', visual: 'provis' },
    { en: 'sobreprecio', titulo: 'Comprueba el saldo de sobreprecio', texto: 'La app suma lo vendido sobre el precio real y resta lo vendido por debajo. Si el saldo es negativo, pide al vendedor la boleta que lo justifica.', visual: 'sobreprecio' },
    { en: 'explicacion', titulo: 'Abre las operaciones', texto: 'Haz clic aquí cuando un monto no te cuadre. Verás cada operación con sus números.' },
    { en: 'mapa-calculo', titulo: 'Elige un paso', texto: 'Haz clic en un paso para ver las operaciones que dan su resultado.' },
    { en: 'uno-por-uno', titulo: 'Muéstralo al vendedor', texto: 'Activa esta vista para avanzar paso por paso y revisar el cálculo juntos.' },
  ],
  reportes: [
    { en: 'pagos-por-confirmar', titulo: 'Comprueba los pagos distintos de lo habitual', texto: 'Lee qué cambió en el pago de cada vendedor. Si es correcto, haz clic en "Está bien". Si no, corrígelo desde ahí.' },
    { en: 'vistos-buenos', titulo: 'Registra la respuesta de cada vendedor', texto: 'Haz clic en "Registrar visto bueno" o anota su consulta. Si después cambia su total, vuelve a quedar pendiente.' },
    { en: 'cerrar-periodo', titulo: 'Cierra el periodo', texto: 'Haz clic aquí cuando todos hayan respondido. Los montos quedan fijos. Se puede reabrir si hace falta corregir algo.' },
    { en: 'reporte-opciones', titulo: 'Elige de quién y con qué detalle', texto: 'Deja todos los vendedores o elige uno. Activa el detalle si quieres que el PDF incluya cada venta.' },
    { en: 'reporte-formatos', titulo: 'Exporta en PDF o en Excel', texto: 'Usa el PDF para imprimir y firmar el visto bueno, y el Excel para revisar la fórmula de cada monto. Si quedan ventas por revisar, salen marcados como borrador.' },
  ],
  historial: [
    { en: 'historial-filtros', titulo: 'Búsqueda y filtros', texto: 'Busca por documento, producto, vendedor o motivo. Los filtros separan un tipo de cambio o un vendedor.' },
    { en: 'historial-tabla', titulo: 'Cambios del periodo', texto: 'Primero va el más reciente. Cada fila dice quién hizo el cambio, el valor anterior, el nuevo y cuánto movió el pago. Haz clic en una para abrir lo que se cambió.' },
  ],
  equipo: [
    { en: 'pestanas-config', titulo: 'Elige qué configurar', texto: 'Cambia de pestaña para ver los vendedores, los locales, las reglas de cálculo, las copias de los datos o tu perfil.' },
    { en: 'agregar', titulo: 'Registra un vendedor', texto: 'Haz clic aquí y escribe su código de SIEERP y su cuota.' },
    { en: 'tabla-config', titulo: 'Cambia los datos de un vendedor', texto: 'Haz clic en "Editar" para cambiar su nombre, sus locales o su cuota, o para marcarlo como retirado. Su historial se conserva.' },
  ],
  locales: [
    { en: 'propuesta-locales', titulo: 'Registra los que ya están en tus ventas', texto: 'Haz clic en "Revisar propuesta" para ver los locales y vendedores según el punto de venta de SIEERP. Desmarca lo que no corresponda y guarda.' },
    { en: 'agregar-local', titulo: 'Agrega un local', texto: 'Haz clic aquí, escribe su nombre y marca su punto de venta en SIEERP.' },
    { en: 'tabla-locales', titulo: 'Cambia un local', texto: 'Haz clic en "Editar" para cambiar su nombre o quitarlo. Sus vendedores se eligen en la ficha de cada uno.' },
  ],
  productos: [
    { en: 'filtros', titulo: 'Busca un producto', texto: 'Escribe parte del código, del SAP o de la descripción. Con los filtros ves una línea de producto o los que tienen datos por completar.' },
    { en: 'tabla-productos', titulo: 'Abre la ficha', texto: 'Haz clic en un producto para ver sus precios, sus comisiones y sus ventas.' },
    { en: 'ficha-precios', titulo: 'Mira cuánto paga cada precio', texto: 'La tabla muestra la comisión de una unidad vendida al precio público (P3), al de tienda (P2) o al mínimo (P1), según el nivel del vendedor.', visual: 'escalones' },
    { en: 'ficha-ventas', titulo: 'Ve a una de sus ventas', texto: 'Haz clic en el número de documento para abrir la venta. Primero están las que faltan revisar.' },
    { en: 'ficha-historial', titulo: 'Comprueba cuándo cambió un precio', texto: 'Busca la fecha en esta tabla. Cada fila dice qué lista cambió el monto.' },
    { en: 'actualizar-lista', titulo: 'Carga una lista nueva', texto: 'Haz clic aquí y elige el Excel de logística. Confirma desde cuándo rige. Las ventas anteriores conservan su precio.' },
  ],
  reglas: [
    { en: 'reglas-calculo', titulo: 'Cambia el recargo', texto: 'Escribe el porcentaje que se suma al precio real cuando el cliente paga con tarjeta o con Cálidda. Al guardar se recalculan las comisiones del periodo.', visual: 'recargo' },
    { en: 'reglas-pasos', titulo: 'Comprueba el orden del cálculo', texto: 'La app aplica los conceptos en este orden, de arriba hacia abajo, hasta el total a pagar.', visual: 'cascada' },
  ],
};

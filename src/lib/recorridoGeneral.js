// Recorrido por la app: una parada por pantalla, en el orden del trabajo de un periodo.
// Cada parada abre su pantalla y señala un elemento con data-recorrido. Si no está a la vista
// (por ejemplo, en un periodo cerrado), señala el enlace del menú.
export const RECORRIDO_GENERAL = [
  { modulo: 'inicio', en: 'periodo', titulo: 'Periodo de trabajo', texto: 'Todo lo que ves corresponde a este periodo. Aquí se cambia a otro o se abre el siguiente.' },
  { modulo: 'inicio', en: 'tareas', titulo: 'Tareas pendientes', texto: 'El Inicio muestra lo que falta para cerrar el periodo. Cada tarea abre la pantalla donde se resuelve.' },
  { modulo: 'carga', en: 'carga-archivo', titulo: 'Carga de ventas', texto: 'Aquí entra el Excel de SIEERP. Antes de guardar se ve qué ventas son nuevas y cuáles cambiaron.' },
  { modulo: 'revisar', en: 'tabla-revisar', titulo: 'Ventas por revisar', texto: 'Estas ventas necesitan una decisión. Cada fila se abre con su detalle, el motivo y las acciones posibles.' },
  { modulo: 'vendedores', en: 'lista-vendedores', titulo: 'Vendedores', texto: 'Cuota, ventas y monto a pagar de cada vendedor. Al abrir uno se ve su liquidación paso a paso.' },
  { modulo: 'productos', en: 'actualizar-lista', titulo: 'Productos y precios', texto: 'Aquí están los precios y las comisiones de cada producto. Cuando llega una lista nueva, se carga con este botón.' },
  { modulo: 'reportes', en: 'reporte-formatos', titulo: 'Reportes', texto: 'Las liquidaciones se exportan en PDF para firmar o en Excel para revisar.' },
  { modulo: 'inicio', en: 'ayuda', titulo: 'Ayuda', texto: '"Recorrido por la app" repite estos pasos. "Ver recorrido" explica la pantalla abierta.' },
];

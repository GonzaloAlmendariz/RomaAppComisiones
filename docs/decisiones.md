# RomaApp: decisiones de diseño

Decisiones que toda pantalla respeta.

## 3. Fuente única de la identidad (núcleo)

Estado: **tomada**. Dueño: Gonzalo.

- `design/identity.json` es la única fuente de color, tipografía, espaciado,
  radios, alturas de control, sombras y duraciones.
- Un script genera `src/styles/tokens.css` con la cabecera «GENERADO: no
  editar». Nada derivado se edita a mano.
- Un gate rechaza `#hex`, `px` mayores a 2 y `ms` escritos fuera de los
  archivos de tokens.

Identidad aprobada el 2026-12-24: la pieza de cerámica, con esquinas
redondeadas, azul `#2270AD`, amarillo de acento `#FFD978` y letra Familjen
Grotesk, empaquetada en la app. La marca es una R de cuatro piezas, que son
las cuatro etapas del periodo. Las formas propias están en
`src/styles/identidad.css`, sobre `base.css`.

## 4. Dónde vive el color (núcleo)

Estado: **tomada**.

La interfaz (barras, menús, encabezados) es neutra. El color se reserva para
comunicar:

| Significado | Uso |
|---|---|
| Estado de la línea | Calculada, Por revisar, Corregida a mano, Excluida |
| Signo del monto | Sobreprecio o ajuste negativo frente a positivo |
| Avance de cuota | Bajo el nivel 1, nivel 1 alcanzado, nivel 2 alcanzado |
| Estado del periodo | En carga, En revisión, En visto bueno, Cerrado |

Todo color va acompañado de una palabra o un icono con nombre. Los montos
negativos llevan signo «−» visible, no solo color rojo.

## 5. Librería de componentes

Estado: **propuesta**.

- Recomendación: **sin librería grande en la etapa 1.** Las primitivas propias
  (`PageHeader`, `ViewToolbar`, `IconButton`, `EmptyState`, `DataTable`, `Kpi`,
  `Dialog`) van en `src/ui/`.
- La tabla es la pieza crítica: miles de filas, orden, filtros, columnas fijas
  y edición en la celda. Se evalúa **TanStack Table** (sin estilos, con
  virtualización) tematizado con nuestros tokens. Es la única dependencia de UI
  que se justifica.
- Lectura de Excel: `read-excel-file` en el navegador. Escritura de reportes:
  `exceljs` y `@react-pdf/renderer`.

## 6. Iconos (núcleo)

Estado: **tomada**.

- Un solo pack: **Lucide**.
- Registro en `src/lib/icons.js` con alias por concepto: `IconCargar`,
  `IconRevisar`, `IconCorregir`, `IconExcluir`, `IconExportar`,
  `IconCerrarPeriodo`, `IconVendedor`, `IconProducto`, `IconRegla`. Las
  pantallas importan el concepto, nunca el glifo.
- Tamaños 14, 16 y 20. Todo botón de solo icono pasa por `IconButton` con
  nombre accesible.

## 7. Contrato de movimiento

Estado: **tomada**.

Ampliado el 2026-12-24: Gonzalo pidió animaciones interactivas en toda la app. Antes el
movimiento se limitaba a diálogos, avisos y lo que cambia al guardar.

- Cada acción tiene una respuesta visible, y el movimiento dice qué pasó:

| Acción | Respuesta |
|---|---|
| Pulsar | Una onda sale del punto del cursor |
| Pasar el cursor | La tarjeta se eleva y el icono repite lo que hace el botón: la carga sube, la exportación baja, la flecha avanza |
| Abrir una pantalla | Los bloques entran en orden y las barras se descubren desde su base |
| Cambiar de periodo | El contenido entra desde la derecha si es posterior y desde la izquierda si es anterior |
| Filtrar, ordenar o resolver | Cada fila se desliza desde su lugar anterior |
| Pasar a otra venta o a otro paso del cálculo | El contenido entra desde el lado hacia el que se avanza |
| Guardar | Se ilumina la fila que cambió, después el subtotal y el total. El aviso traza su marca |
| Señalar un gráfico o su leyenda | Lo señalado queda en color y lo demás se atenúa |

- Las respuestas duran entre 120 y 520 ms y ninguna impide seguir. La luz de una fila
  que cambió dura cerca de 1 segundo.
- Las cifras no cuentan desde cero: al abrir una pantalla ya están completas.
- Al guardar, primero se mueve la causa y después su consecuencia, en menos de 1 segundo
  (`src/lib/movimiento.js`).
- Se animan posición, opacidad y recorte, nunca el tamaño de las filas. Las listas largas
  mueven solo las filas a la vista. `qa:movimiento` lo mide con el procesador 6 veces más lento.
- `prefers-reduced-motion` quita todo desplazamiento.
- Nunca `transition: all`.
- Piezas: `src/ui/movimiento.js` y `src/styles/movimiento.css`.

## 9. Arquetipo de pantalla

Estado: **tomada**.

| Vista | Arquetipo | Motivo |
|---|---|---|
| Por revisar, Vendedor, Catálogo de productos | Workbench | Tablas grandes con su propio scroll y un panel lateral de detalle |
| Resumen del periodo | Workbench | Una tabla de vendedores con franja de totales arriba |
| Carga de ventas, Reglas | Documento | Formularios y resultados en una sola columna |
| Reportes, liquidación de un vendedor | Documento | Se leen y se imprimen como hoja |

### Orden común de las pantallas (2026-12-24)

Pedido de Gonzalo: filtros, columnas y datos ordenados igual en toda la app. Lo comprueba `qa:orden`.

| Parte | Regla | Pieza |
|---|---|---|
| Encabezado | Mismo ancho y alto en toda la app. El enlace para volver va a la izquierda, antes del periodo; las acciones, a la derecha. El estado del periodo se lee solo en la barra lateral | `PageHeader` |
| Barra de una lista | Una fila, en este orden: búsqueda, filtros, "Quitar filtros", cantidad de resultados y acción principal | `BarraLista`, `Busqueda` |
| Filtro | Hasta cinco opciones cortas, todas a la vista (`FiltroSegmentos`). Más opciones o nombres largos, en una lista con cantidades alineadas (`FiltroLista`). Los motivos se agrupan por lo que piden | `src/ui/lista.jsx` |
| Columnas | Qué es, su contexto, cantidades y montos, estado y acción. Los montos van a la derecha, igual que su título | `DataTable` |
| Celda sin dato | Una raya con su texto para lectores de pantalla | `SinDato` |
| Bordes | Título de la página, pestañas, tarjetas y tablas empiezan en la misma vertical. El contenido de una tarjeta empieza donde su título | `src/styles/orden.css` |
| Tarjetas en fila | Cifra, gráfico y botón a la misma altura | `Heroe` y `subgrid` |
| Tarjetas de una página | La misma junta de 8 px entre ellas y el título sin raya debajo | `src/styles/orden.css` |
| Cifra protagonista | Una por pantalla, en azul: el total a pagar. Las demás van en tinta | `src/styles/orden.css` |
| Barras comparables | En una lista, todas las pistas miden lo mismo. En una liquidación con saldo negativo, el cero se marca dentro del gráfico | `GraficoBarras`, `escalaCascada` |
| Ejes | Marcas en números redondos y a la misma distancia | `marcasDeEje` |
| Lista desplegable | Flecha propia, igual en toda la app | `Selector` |
| Tabla junto a un panel | Los estados largos pasan a dos líneas, para que la acción quepa. Se comprueba también a 1366 px | `src/styles/orden.css` |

### Bienvenida y tutorial (2026-12-24)

Gonzalo pidió una introducción animada y flotante que salude, pregunte el nombre y guíe a
la persona. Después pidió un tutorial al inicio "para que sepa cómo hacer cada cosa":
quien la usa ya conoce el trabajo y lo que necesita es ver cómo se hace en la app.

- La bienvenida aparece la primera vez que se abre la app en el navegador (`romaapp:bienvenida`).
  Se omite con un botón o con Esc, y lo escrito en el nombre se conserva. Se abre de nuevo desde el Perfil.
- **Por tareas, no por pantallas.** El tutorial (`src/lib/tutorial.js`) reemplaza el recorrido
  general, que presentaba las pantallas. Cada tarea lleva el nombre del trabajo ("Cargar las
  ventas de SIEERP") y de dos a cuatro pasos que dicen qué hacer y en qué botón.
- **Sobre la app real.** Cada paso señala el control verdadero. La persona puede hacer lo que
  dice el paso, y el tutorial avanza al ver el resultado, o usar "Siguiente", que abre lo que
  sigue y nunca guarda datos.
- **Práctica de la carga.** Con los datos de demostración, Carga de ventas ofrece un archivo de
  ejemplo (`src/domain/ejemplo.js`) con cuatro ventas nuevas y una que cambió.
- **Dónde está.** En la bienvenida, en un aviso del Inicio que se puede ocultar y en la barra
  lateral, siempre. Guarda qué tareas ya se vieron (`romaapp:tutorial`), fuera de los datos y de las copias.
- Una tarea que no se puede hacer ahora, por ejemplo en un periodo cerrado, queda apagada con su motivo.
- **Para sumar una tarea** (visto bueno, historial de cambios) se agrega un objeto a `TAREAS_TUTORIAL`.
  Si el elemento no tiene marca, se le pone `data-recorrido`. `qa:tutorial` recorre todas las de la lista.
- Los recorridos de cada pantalla siguen el mismo criterio: cada paso empieza por la acción.
- Reemplaza la invitación que aparecía en el Inicio. La presentación breve de cada
  sesión se mantiene.

## 10. Temas

Estado: **tomada**. Solo tema claro en la etapa 1. Los tokens se nombran por
rol (superficie, tinta, borde) para que un tema oscuro sea una reasignación y
no un rediseño.

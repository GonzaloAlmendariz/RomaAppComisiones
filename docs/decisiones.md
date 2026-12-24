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
| Monitor grande | Las tarjetas llegan al mismo borde derecho que el encabezado, a cualquier ancho. Desde unos 1 750 px de ventana, Configuración pasa a dos columnas. Los formularios, los resultados y los párrafos no se estiran | `src/styles/ancho.css` |
| Tarjetas de una página | La misma junta de 8 px entre ellas y el título sin raya debajo | `src/styles/orden.css` |
| Cifra protagonista | Una por pantalla, en azul: el total a pagar. Las demás van en tinta | `src/styles/orden.css` |
| Barras comparables | En una lista, todas las pistas miden lo mismo. En una liquidación con saldo negativo, el cero se marca dentro del gráfico | `GraficoBarras`, `escalaCascada` |
| Ejes | Marcas en números redondos y a la misma distancia | `marcasDeEje` |
| Lista desplegable | Flecha propia, igual en toda la app | `Selector` |
| Tabla junto a un panel | Los estados largos pasan a dos líneas, para que la acción quepa. Se comprueba también a 1366 px | `src/styles/orden.css` |

### Historial de cambios (2026-12-24)

- Muestra el periodo abierto, del cambio más reciente al más antiguo. Un registro sin periodo se
  muestra en todos. "Ver cambios", en la ficha de un vendedor, abre los suyos.
- Cada fila dice cuándo, quién, qué se cambió, el valor anterior y el nuevo, y cuánto movió el pago.
  Solo se lee: al hacer clic se abre la venta, el vendedor o el producto.
- `mutate` completa cada registro al guardar (`completarRegistros`, en `src/domain/historial.js`). Una
  pantalla solo indica la acción y a qué se aplica. Una acción nueva necesita su nombre en `ACCIONES`,
  y una prueba lo exige.
- Los registros anteriores a esta pantalla se muestran con lo que tienen y no se modifican.
- "Deshacer" retira también el registro: el historial cuenta lo que quedó, no los intentos.
- En una ventana de menos de 800 px de alto el menú se compacta para que quepan todas las pantallas.

### Archivos de varios periodos y ventas ausentes (2026-12-24)

- **Reparto:** un archivo con ventas de varios periodos se carga una sola vez. Cada venta nueva va al
  periodo de su fecha y una ya cargada sigue en el suyo (`src/domain/repartirCarga.js`). "Periodos del
  archivo" muestra cada uno, permite dejarlo fuera y, al elegir su fila, muestra su comparación.
- Un periodo cerrado se muestra y no cambia. Uno sin abrir se abre al cargar. Si es futuro o tiene menos
  del 5 % del archivo, aparece desactivado, porque suele ser una fecha mal escrita.
- Cada periodo guarda su propia carga y se deshace por separado. En el historial, el archivo cuenta una
  sola vez para el tope de cinco (`carga.grupo`).
- **Ausentes:** una venta ya cargada que el archivo no trae puede ser un documento anulado o un archivo
  incompleto. La app nunca la excluye por su cuenta. Las opciones son "Dejar como están", "Pasar a Por
  revisar" y "Excluir".
- Se propone "Pasar a Por revisar" si faltan pocas: hasta el 10 % de lo cargado en esas fechas y
  vendedores, o hasta cinco si no son más de la mitad. Con más, se propone "Dejar como están" y se avisa
  que el archivo puede estar incompleto.
- La venta señalada (`linea.falta`) sigue contando y lleva la observación "Ausente en el archivo". Si se
  marca como revisada, no se vuelve a señalar. Si reaparece, la señal se quita y recupera su revisión. Si
  se había excluido, se incluye y pide confirmación.
- Las ventas de un vendedor que el archivo no menciona solo cuentan como ausentes al activar "El archivo
  es de todos los vendedores".

### Deshacer una carga (2026-12-24)

"Deshacer", en el historial de cargas, abre una vista previa. Nada cambia hasta "Deshacer carga", y el
aviso posterior permite volver atrás (`src/domain/deshacerCarga.js`).

- **Ventas que trajo la carga:** salen. Si ya estaban revisadas, corregidas, excluidas o en consulta, ese
  trabajo se guarda en `periodo.retiradas` y vuelve cuando la venta llega en otra carga del periodo. Si
  llega con otros datos de cálculo, pasa a Por revisar.
- **Ventas que cambió:** recuperan sus datos y su estado anteriores. Una corrección, exclusión o consulta
  hecha después de la carga se conserva. La corrección y la consulta se confirman en Por revisar. Una marca de revisada
  puesta después se pierde, porque se puso viendo otros datos.
- **Ventas que excluyó por ausentes:** se incluyen otra vez, salvo que se haya decidido sobre ellas.
- **Vendedores que agregó:** se quitan si nadie completó su ficha y no tienen ventas, cuota ni descuentos.
- **Límites:** el periodo no puede estar cerrado. Si dos cargas traen ventas de un mismo vendedor, se
  deshace primero la más reciente, porque se comparó con la anterior. Las de vendedores distintos se
  deshacen en cualquier orden. Los precios completados después se conservan.
- Cada carga guarda solo las diferencias (`carga.deshacer`). Las cargas hechas antes de esta función no
  las tienen y no se pueden deshacer.

### Formato de los archivos (2026-12-24)

- `src/domain/formatos.js` es la única definición de las columnas de cada archivo: qué dato es, para qué
  sirve, cómo se escribe, un ejemplo inventado y los nombres equivalentes. De ahí salen "Ver formato", la
  plantilla y la lectura, y una prueba comprueba que el ejemplo y la plantilla se leen.
- El nombre propio de una columna vale sobre un equivalente. Con dos equivalentes para un dato no se
  elige: se pide dejar uno.
- Lo que no se entiende se señala con su celda, el motivo y la corrección. Las demás ventas se cargan solo
  si la persona lo confirma, y la fila señalada no se cuenta como venta ausente. A un documento sin tipo se
  le propone uno por su serie, y no se completa solo.

### Ventas descargadas vendedor por vendedor (2026-12-24)

- Sirven un archivo con todos los vendedores, uno por vendedor, varios a la vez o un libro con una hoja por
  vendedor. Varios archivos elegidos juntos son una sola carga.
- Un archivo se compara solo con las ventas de sus vendedores y sus fechas. También el aviso de días sin
  ventas y el de archivo anterior al último cargado.
- Una venta que está en dos hojas o archivos se cuenta una vez, como las copias de una misma hoja.
- Las columnas que no se usan se nombran. Las ventas de filas u hojas ocultas se cuentan, se avisa y se
  pueden dejar fuera (`src/lib/libro.js`).
- Un archivo con más de tres periodos es un histórico: no se propone abrir los anteriores al primero que
  se usa en la app.

### Listas de precios con promociones (2026-12-24)

- Cada encabezado abre un bloque con sus propias columnas. Los bloques anunciados como promoción, combo o
  paquete se muestran y no se aplican, porque sus precios valen dentro del paquete.
- Una comisión vacía conserva la registrada, y también la marca "No paga comisión". Se decide por fila.
- Una celda combinada hacia abajo vale para todas sus filas. En la columna SAP solo se aceptan valores con
  cifras y sin espacios.
- Un producto repetido con precios distintos no se aplica, porque el archivo no dice cuál rige.

### Precio de un solo producto (2026-12-24)

- Al editar un producto se elige el motivo. "El precio registrado está mal" corrige un precio desde que
  empezó a regir. "El precio cambió desde una fecha" agrega otro y las ventas anteriores conservan el suyo.
- Antes de guardar se ven las ventas afectadas y el cambio en las comisiones. En el historial quedan como
  "Precio corregido" y "Precio nuevo desde una fecha", con el valor anterior y el nuevo.
- Si el periodo siguiente ya está abierto, se avisa que tiene su propia lista.

### Paso entre vendedores (2026-12-24)

- El detalle de un vendedor permite pasar al anterior y al siguiente, en el orden de la lista por
  código. Se conservan la vista abierta y el filtro por estado. La búsqueda, la venta elegida y el
  paso del cálculo son de cada vendedor y se limpian.
- Todos los detalles son una sola pantalla (`pantallaDe`, en `src/navigation.js`), para que el foco siga
  en el botón y la página no vuelva al inicio. Lo que depende del vendedor lleva su código en `key`:
  así un borrador o una cifra animada nunca pasa de uno a otro.
- En el primero y en el último, el botón sin destino se deshabilita con su motivo.

### Borradores (2026-12-24)

Lo que se escribe no se pierde al cerrar, retroceder, pasar de caso o cerrar la app: queda como borrador.

- **Dónde:** la pregunta, la respuesta y la corrección de una venta, y los paneles de producto,
  vendedor, descuentos y cuota (`useBorrador`). Las reglas, la carga de archivos y la tabla de cuotas y
  descuentos no lo usan: la tabla guarda cada celda al salir de ella.
- **Cuándo:** se escribe con cada tecla en este equipo (`borradores.js`, localStorage).
- **Salida:** solo se quita al guardar o con "Descartar borrador", la única acción que pide
  confirmación. Estos formularios dicen "Cerrar" y no "Cancelar", porque cerrar no descarta.
- **A la vista:** bloque en la venta con lo escrito, su fecha y "Continuar"; "Con borrador" en la
  lista y como filtro de motivo; un punto en la pieza del caso a pantalla completa.
- **Sin efecto en los datos:** no cambia montos ni estados y no va en las copias de seguridad.
- Solo guarda los campos que cambiaron. Si una carga cambia los demás, el formulario usa los vigentes.
- Una respuesta a medias se guarda con la venta al marcarla como revisada o excluirla.
- Los borradores de los datos de demostración van aparte de los propios.

## 10. Temas

Estado: **tomada**. Solo tema claro en la etapa 1. Los tokens se nombran por
rol (superficie, tinta, borde) para que un tema oscuro sea una reasignación y
no un rediseño.

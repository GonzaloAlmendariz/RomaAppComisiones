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
| Estado de la línea | Calculada, Con observación, Corregida a mano, Excluida |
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
| Pasar a otra compra | Entra desde el lado hacia el que se avanza. Se descubre lo vendido por debajo, después lo que lo cubre y al final el pago |
| Unir o separar una compra | Las barras de la compensación cambian de largo hasta su nuevo valor y el resultado vuelve a la vista |
| Señalar un producto de la compra | Su tramo queda en color en la compensación y los demás se atenúan |
| Pasar a otra venta o a otro paso del cálculo | El contenido entra desde el lado hacia el que se avanza |
| Guardar | Se ilumina la fila que cambió, después el subtotal y el total. El aviso traza su marca |
| Pasar de los datos propios a los de ejemplo, o volver | Un telón cubre la pantalla, el rótulo pasa de "Tus datos" a "Datos de ejemplo" y al retirarse ya están los otros datos |
| Señalar un gráfico o su leyenda | Lo señalado queda en color y lo demás se atenúa |

- Las respuestas duran entre 120 y 520 ms y ninguna impide seguir. La luz de una fila
  que cambió dura cerca de 1 segundo. La excepción es el paso entre los datos propios y los de ejemplo,
  de unos 2 segundos: Gonzalo pidió que sea una transición elegante, y hay que alcanzar a leer cuáles se ven.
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
| Periodo en el menú | Siempre dos líneas. Si lleva el año, el mes va abreviado: "Del 22 dic 2026" y "al 21 ene 2027" | `NombrePeriodo` |
| Columnas del Inicio | Terminan a la misma altura: los accesos directos se reparten el alto que sobra | `src/styles/orden.css` |
| Pantalla sin ventas | Un mensaje y la acción que la llena, en lugar de gráficos en cero o una tabla sin filas | `EmptyState` |
| Monitor grande | Las tarjetas llegan al mismo borde derecho que el encabezado, a cualquier ancho. Desde unos 1 750 px de ventana, Configuración pasa a dos columnas. Los formularios, los resultados y los párrafos no se estiran | `src/styles/ancho.css` |
| Tarjetas de una página | La misma junta de 8 px entre ellas y el título sin raya debajo | `src/styles/orden.css` |
| Cifra protagonista | Una por pantalla, en azul: el total a pagar. Las demás van en tinta | `src/styles/orden.css` |
| Barras comparables | En una lista, todas las pistas miden lo mismo. En una liquidación con saldo negativo, el cero se marca dentro del gráfico | `GraficoBarras`, `escalaCascada` |
| Ejes | Marcas en números redondos y a la misma distancia | `marcasDeEje` |
| Lista desplegable | Flecha propia, igual en toda la app | `Selector` |
| Tabla junto a un panel | Los estados largos pasan a dos líneas, para que la acción quepa. Se comprueba también a 1366 px | `src/styles/orden.css` |

### Bienvenida y guía de uso (2026-12-24)

Gonzalo pidió una introducción animada y flotante que salude, pregunte el nombre y guíe a
la persona. Después pidió enseñar "cómo hacer cada cosa": quien la usa ya conoce el trabajo y lo que
necesita es ver cómo se hace en la app. Al ver la primera versión precisó: "Más que tutoría es una guía de uso".

- La bienvenida aparece la primera vez que se abre la app en el navegador (`romaapp:bienvenida`).
  Se omite con un botón o con Esc, y lo escrito en el nombre se conserva. Se abre de nuevo desde el Perfil.
- **Se consulta, no se completa.** La Guía de uso reúne todas las tareas de la app con el nombre del trabajo
  ("Cargar las ventas de SIEERP"). No hay avance, orden ni tareas por completar.
- **Se pregunta con palabras propias.** Gonzalo pidió que tenga "absolutamente todo" y que sea inteligente, y
  señaló como referencia el anotador de notas de ArtTracker. Son reglas fijas, sin IA ni conexión
  (`src/lib/buscarGuia.js`): raíces, sinónimos del oficio y una letra de tolerancia. Si una tarea destaca, se
  muestran sus pasos. Con dudas se pregunta entre tres como máximo. Si no se entiende, se dice, se ofrece lo más
  cercano y la persona puede anotar lo que falta (`romaapp:guia-anotadas`, solo en su equipo).
- **Dar por entendido algo equivocado es peor que preguntar.** Una prueba lo exige con unas 170 preguntas
  inventadas. No hay preguntas reales de la encargada: al tenerlas, se agregan ahí y a `dice`.
- **Equivocarse no dice qué tarea es.** Ante "me equivoqué", "por error", "corregir" o "cambiar", cuenta aquello
  que se nombra. Cada tarea declara en `corrige` qué se arregla con ella. Se proponen las que coinciden y, si fue
  un error, también "Deshacer lo último que hiciste". Una tarea nueva que corrige algo lo declara ahí.
- **Según lo que se está haciendo.** Al abrir la guía van primero las tareas de la venta que estaba abierta, de lo
  pendiente y de la pantalla de la que se viene. Si algo todavía no se puede hacer, dice por qué.
- **Pasos que se entienden al leerlos.** Cada uno nombra el botón y la pantalla, sin "aquí" ni "este botón".
- **Dos formas de verlos en la app.** "Mostrar en la app" los señala sobre los datos propios y nunca pulsa nada
  que los cambie (`cambia`). Sigue con la venta, el vendedor o el producto que la persona abra. Si no abrió
  ninguno, muestra uno y dice que es un ejemplo. "Practicar con datos de ejemplo" los hace sobre el mes de práctica.
- **Sobre un mes de ejemplo.** Gonzalo pidió hacerlo con datos ficticios. La práctica ocurre en las
  pantallas reales con un mes de práctica completo (`src/domain/practica.js`): unas 250 ventas, 9 por
  revisar, cada una con su motivo, y cuotas con niveles alcanzados y uno por poco.
- **Separado de los datos propios.** `PracticaProvider` pone esos datos en lugar de los de la persona,
  que siguen abiertos y guardándose por debajo. La práctica vive en la memoria: no se escribe en el
  equipo, no entra en las copias ni en el historial, y sus borradores tampoco se guardan. Entrar y salir
  vuelven a montar la app, para que ningún panel pase de unos datos a otros.
- **Paso entre unos datos y otros.** Al entrar, un telón llega por la derecha. Al salir, por la izquierda. Los
  datos se cambian mientras la pantalla está cubierta, y el primer paso de la tarea ya está listo al
  descubrirla (`src/ui/CambioDeDatos.jsx`). Con movimiento reducido aparece y se va en su lugar.
- **Siempre a la vista.** Una franja en todas las pantallas dice que es una práctica y ofrece "Volver a
  empezar" y "Salir de la práctica". Al recargar la página se sigue en la práctica, con el mes desde el
  inicio, para no volver a los datos propios sin aviso. Los reportes salen marcados como demostración y
  las copias quedan apagadas.
- **Todas las tareas se pueden hacer siempre.** Cada una dice si el mes, como está, le sirve (`falta` y `sirve`).
  Si no, se prepara uno nuevo en el momento que necesita (`momento`): por revisar, revisado o con todas
  las respuestas.
- La persona puede hacer lo que dice el paso, y la práctica avanza al ver el resultado, o usar "Siguiente".
- **Archivo de ejemplo.** En la práctica, Carga de ventas ofrece uno (`src/domain/ejemplo.js`) con
  cuatro ventas nuevas y una que cambió.
- **Dónde está.** En la barra lateral, en la bienvenida y en la pregunta "¿Qué quieres hacer?" del Inicio.
- **Para sumar una tarea** se agrega un objeto a `TAREAS_GUIA` (`src/lib/guia.js`), con varias formas de pedirla en `dice`. Una función nueva
  de la app no está completa sin su tarea. Si el elemento no tiene marca, se le
  pone `data-recorrido`. `qa:guia` recorre todas las de la lista y un mes completo.
- Los recorridos de cada pantalla siguen el mismo criterio: cada paso empieza por la acción.
- Reemplaza la invitación que aparecía en el Inicio. La presentación breve de cada
  sesión se mantiene.

### Avisos antes del cierre (2026-12-25)

La app señala lo que conviene comprobar antes de pagar. Gonzalo pidió que se entienda sin esfuerzo, así que
cada aviso dice primero qué pasa, hace una sola pregunta y se responde con un clic.

- **Ningún aviso cambia un monto por su cuenta** ni impide cerrar. Lo confirmado no vuelve a aparecer, salvo que cambie
  el dato que se confirmó (`src/domain/confirmados.js`).
- **Cuotas por confirmar**, sobre la tabla de cuotas: cuotas copiadas del periodo anterior, un vendedor que vendía sin
  cuota y otro que pudo ingresar a mitad del periodo. Antes de guardar la fecha se muestra la cuota que resulta.
- **Saldos por descontar**, sobre la tabla de descuentos: un total en contra del periodo anterior se descuenta o no.
- **Pagos por confirmar**, en Reportes: ventas, comisión o descuentos lejos de lo habitual, un total en contra o un
  vendedor que solía tener ventas Provis y no tiene ninguna. Los límites están en `src/domain/avisosPago.js`. Son un criterio propio, sin medir
  con datos de la empresa. La comisión no se compara con un periodo que quedó bajo la cuota.
- Se ven tres casos y el resto se abre, para que la lista no tape la tabla.
- **El visto bueno se registra por vendedor.** Cuando el periodo terminó, quien ya tiene todo revisado puede darlo
  aunque a otro le falten ventas. El periodo se cierra cuando están todos.
- **Ventas que llegan después del cierre**: Carga de ventas calcula cuánto le correspondía a cada vendedor con ellas y propone pagarlo en el
  periodo abierto, con retención. El periodo cerrado no cambia. Si el resultado es menor, solo se informa.
- **Nota junto a un monto**: se escribe en los descuentos y sale en la liquidación, el PDF y el Excel.
- **Comisión con nivel 1 y con nivel 2**: las ventas de un vendedor muestran las dos, y cuál se paga según su cuota.

### Tareas del Inicio (2026-12-25)

- Con dos periodos sin cerrar, el Inicio muestra las tareas de ambos, uno junto al otro. Los periodos se cruzan porque
  el anterior se cierra cuando el siguiente ya tiene ventas.
- Cargar ventas sigue pendiente mientras falten vendedores o los últimos días. Se termina al cargar esos días
  o con "No hubo más ventas".
- "Más adelante" reúne lo que espera a que estén todas las ventas. No se cuenta entre las pendientes.
- "Trabajo sin terminar" reúne lo escrito sin guardar en cualquier pantalla.
- La guía responde "¿y ahora qué?" con la primera tarea pendiente.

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
- **Motivo después del cambio** (2026-12-27): exigirlo siempre haría rígido el trabajo diario. Se exige solo en las excepciones
  a una regla (compensar con otro cliente o ajustar un descuento). En los demás ajustes se puede anotar en el historial, también
  con el periodo cerrado, porque no mueve montos. "Ajustes sin motivo" reúne los que faltan. El registro original no
  cambia y, si el motivo se corrige, el anterior queda a la vista.
- En una ventana de menos de 800 px de alto el menú se compacta para que quepan todas las pantallas.

### Archivos de varios periodos y ventas ausentes (2026-12-24)

- **Reparto:** un archivo con ventas de varios periodos se carga una sola vez. Cada venta nueva va al
  periodo de su fecha y una ya cargada sigue en el suyo (`src/domain/repartirCarga.js`). "Periodos del
  archivo" muestra cada uno, permite dejarlo fuera y, al elegir su fila, muestra su comparación.
- Un periodo cerrado se muestra y no cambia. Uno sin abrir se abre al cargar. Si es futuro o tiene menos
  del 5 % del archivo, aparece desactivado, porque suele ser una fecha mal escrita.
- Cada periodo guarda su propia carga y se deshace por separado. En el historial, las partes de un archivo
  quedan en el mismo día (`carga.grupo`).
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

### Decisiones de una carga que valen para la siguiente (2026-12-25)

- Cada semana se carga el mismo archivo con más ventas. Una fila oculta que se dejó fuera sigue fuera y una venta
  ausente que se dejó como estaba no se propone otra vez (`src/domain/decisionesDeCarga.js`). La app lo dice con la
  fecha de la decisión, y "Decidir otra vez" la vuelve a pedir.
- La decisión vale mientras la venta no cambie. Una fila oculta con otros datos se pregunta de nuevo, y también una
  ausente que volvió a figurar y falta otra vez.
- "Dejar como están" se recuerda solo si la persona la eligió. Cuando la app la propone porque el archivo parece
  incompleto, no se recuerda: ocultaría una anulación posterior.
- Una fila oculta que ya está cargada con los mismos datos no se pregunta.
- Se guardan en `periodo.decidido` y salen al deshacer su carga.

### Marca "PR" del Excel de comisiones (2026-12-25)

- La encargada anota "PR" en las observaciones de sus ventas Provis. Al cargar ese Excel, la app lista esas ventas y
  las marca como Provis, salvo que se desactive "Marcar como Provis" (`src/domain/marcaProvis.js`).
- Viene activado porque es una marca puesta por ella. Las posibles Provis, que la app deduce, siguen sin marcarse solas.
- Se busca en la columna "OBS". Si la hoja no tiene título en sus columnas de trabajo, se toma la sexta después de
  "Est". Otras anotaciones no se leen.
- **Lo decidido en la app vale más:** una venta revisada, corregida, excluida, en consulta o a la que se le quitó la
  marca queda como está, y se muestra aparte.
- La venta marcada queda revisada solo si no tiene otro motivo pendiente. Si le falta la comisión, es una nota de
  crédito o tiene otra versión, sigue en Por revisar.
- Si las ventas ya estaban cargadas, el botón dice "Marcar ventas como Provis" y no se repite ninguna.
- Al deshacer la carga se quita la marca, salvo en las ventas sobre las que se decidió después (`linea.marcaExcel`).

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
- Lo que no se entiende se señala con su celda, el motivo y la corrección. Las demás ventas se cargan, y
  la fila señalada queda pendiente y no se cuenta como venta ausente (ver "Archivos reunidos, filas pendientes y
  columnas con otro nombre"). A un documento sin tipo se
  le propone uno por su serie, y no se completa solo.

### Ventas descargadas vendedor por vendedor (2026-12-24)

- Sirven un archivo con todos los vendedores, uno por vendedor, varios a la vez o un libro con una hoja por
  vendedor. Varios archivos elegidos juntos son una sola carga.
- Un archivo se compara solo con las ventas de sus vendedores y sus fechas. También el aviso de días sin
  ventas y el de archivo anterior al último cargado.
- Una venta que está en dos hojas o archivos se cuenta una vez, como las copias de una misma hoja.
- Para saber si un archivo es anterior a lo cargado se recuerdan todos los del periodo (`periodo.descargas`), y
  no solo los del historial. Si el archivo se volvió a guardar, su fecha no sirve: se avisa de las ventas
  que vuelven a un dato que otra carga ya había reemplazado (`linea.previos`).
- Las columnas que no se usan se nombran. Las ventas de filas u hojas ocultas se cuentan, se avisa y se
  pueden dejar fuera (`src/lib/libro.js`).
- Un archivo con más de tres periodos es un histórico: no se propone abrir los anteriores al primero que
  se usa en la app.

### Avance por vendedor e historial por día (2026-12-25)

- "Ventas por vendedor", en Carga de ventas, muestra la última venta y la última carga de cada uno
  (`src/domain/avanceVentas.js`). Quien queda más de tres días por detrás de la fecha más reciente se muestra
  "Por confirmar", salvo que su archivo llegara el mismo día que el último: entonces se sabe que no vendió. Los
  demás van plegados.
- La app no supone que el archivo falta: la persona carga su archivo o indica "No vendió". La marca
  (`periodo.sinVentas`) vale hasta la fecha confirmada y deja de valer si después el vendedor vuelve a quedar atrás
  o llegan ventas suyas. No cambia ningún monto.
- El historial agrupa los archivos por día de carga, en la hora de la computadora, y conserva cinco días. Antes
  conservaba cinco archivos, y una sola descarga de seis vendedores ya borraba el primero.
- Un día se deshace completo o archivo por archivo, con las reglas de "Deshacer una carga".

### Efecto de una lista en las ventas cargadas (2026-12-25)

- Antes de aplicar una lista se lee en una oración cuántas ventas cambian de comisión, el producto que más
  cambia y a cuántos vendedores les cambia el total (`src/domain/efectoLista.js`). El detalle se abre aparte.
- Una venta ya revisada que cambia vuelve a Por revisar, con la observación "Cálculo distinto del revisado". La
  vista previa dice cuántas son y muestra su comisión de antes y la de ahora.
- **Precio por comprobar:** un precio en cero, un orden equivocado entre mínimo, tienda y público, o uno
  muy lejos del actual, de los precios a los que se vendió o del cambio habitual de la misma lista. Se pregunta
  por cada producto si se aplica o se deja fuera. Sin respuesta, se aplica el de la lista.
- El cambio habitual se usa desde ocho productos con precio anterior, y señala lo que se aparta más de 15 %. Si se
  aparta más de la quinta parte de la lista, no hay un cambio habitual y esta referencia no se usa.
- Un producto que se deja fuera conserva su precio y no cuenta como aplicado.

### Versiones de una misma venta (2026-12-25)

- El Excel puede traer un producto de un documento más de una vez con otro precio, total o estado: una descarga
  antigua unida a una reciente, o una hoja o fila oculta. Antes se contaban las dos y solo lo decía una línea
  plegada. Ahora se siguen contando y pasan a Por revisar con las versiones lado a lado (`linea.version`).
- La app no excluye ninguna. La encargada elige una con "Usar esta versión", que excluye las demás, o las
  acepta todas con "Contar las dos". No se puede marcar como revisada sin decidirlo.
- Elegir una versión no resuelve sus otras observaciones. Volver a cargar el archivo respeta la decisión.
- Dos filas seguidas y a la vista de un mismo documento son dos anotaciones y no versiones.
- Si una carga posterior trae solo la versión descartada, esa vuelve a contar y pide confirmación. Al deshacer
  la carga que trajo la otra versión, también vuelve a contar.

### Lectura segura de una lista de precios (2026-12-25)

- **Fecha:** se reconoce después de un anuncio ("vigente", "rige", "vigencia", "a partir", "desde"), con el mes
  en letras o en números. Si no hay ninguna, o hay dos distintas, se pregunta. Antes se proponía todo el
  periodo, y se recalculaban ventas anteriores a la lista.
- **Columnas:** si dos traen montos distintos para un dato ("P3" y "P3 NUEVO"), la lista no se aplica hasta
  dejar una. Una columna de precio anterior o de variación no compite, y se nombra entre las que no se usan.
- **P2:** si la lista no lo trae, se conserva el registrado. Si ya no queda entre el P1 y el P3 nuevos, se quita
  y se avisa: con un P2 menor que el mínimo, la venta sumaría un sobreprecio que no hubo.

### Listas de precios con promociones (2026-12-24)

- Cada encabezado abre un bloque con sus propias columnas. Los bloques anunciados como promoción, combo o
  paquete se muestran y no se aplican, porque sus precios valen dentro del paquete.
- Si la lista tiene columna de comisión y la celda está vacía, el producto no paga comisión. Antes de aplicar
  se ven los que dejan de pagarla y se puede conservar la registrada. Una lista sin esa columna no la cambia.
- COMI es la Comisión 1. La Comisión 2 conserva su monto y se avisa cuál es.
- Las filas que comparten una celda de comisión combinada son un paquete: se venden juntas y la comisión es una
  sola. El paquete se guarda en el periodo con sus productos y precios, y rige hasta que otra lista trae uno de
  esos productos. Si el producto figura también solo, su precio es el de esa fila.
- Un paquete se vendió completo si todos sus productos están en el mismo documento. Su comisión se suma una vez
  por paquete, en una de esas ventas, y cada producto se compara con el precio que tiene en el paquete. Si cada
  uno se vendió a su propio precio, no hubo paquete y cada uno paga su comisión.
- Si falta un producto o las cantidades no coinciden, sus ventas quedan por revisar. Se paga la comisión de los
  paquetes que se completan.
- En las demás columnas, una celda combinada hacia abajo vale para todas sus filas, salvo un código SAP, que
  no se asigna a ninguna. En la columna SAP solo se aceptan valores con
  cifras y sin espacios.
- Un producto repetido con precios distintos no se aplica hasta que la encargada elija la fila. Lo habitual es
  que la primera sea el precio del producto solo y las siguientes, el de un paquete.

### Precio de un solo producto (2026-12-24)

- Al editar un producto se elige el motivo. "El precio registrado está mal" corrige un precio desde que
  empezó a regir. "El precio cambió desde una fecha" agrega otro y las ventas anteriores conservan el suyo.
- Antes de guardar se ven las ventas afectadas y el cambio en las comisiones. En el historial quedan como
  "Precio corregido" y "Precio nuevo desde una fecha", con el valor anterior y el nuevo.
- Si el periodo siguiente ya está abierto, se avisa que tiene su propia lista.

### Locales de los vendedores (2026-12-24)

- Configuración, Locales registra cada local (`datos.locales`: `id`, `nombre`, `puntos`). La ficha del vendedor
  guarda los suyos (`vendedor.locales`, lista de `id`) y es el único lugar donde se eligen, además de la propuesta.
- **Sin efecto en el pago:** el local no entra en el cálculo, las cuotas ni los reportes. Rige para todos los
  periodos y también se puede cambiar con un periodo cerrado.
- **Propuesta:** sale del punto de venta de las ventas cargadas (`src/domain/locales.js`). Cada
  vendedor queda marcado en su local principal, y en otro si reúne ahí al menos el 25 % de sus ventas y cinco o
  más. Las ventas aisladas se muestran con su cantidad y sin marcar. Nada se registra sin "Guardar locales". A un
  vendedor que ya tiene locales solo se le proponen los de un punto de venta nuevo.
- Un punto de venta pertenece a un solo local y se reconoce sin distinguir mayúsculas, tildes ni espacios.
- Al quitar un local, los vendedores dejan de tenerlo y su nombre queda en el historial de cambios.
- La guía de uso tiene dos tareas: registrar un local y elegir los de un vendedor.
- Los locales van en las copias. Una copia anterior a esta función se abre sin locales.

### Paso entre vendedores (2026-12-24)

- El detalle de un vendedor permite pasar al anterior y al siguiente, en el orden de la lista por
  código. Se conservan la vista abierta y el filtro por estado. La búsqueda, la venta elegida y el
  paso del cálculo son de cada vendedor y se limpian.
- Todos los detalles son una sola pantalla (`pantallaDe`, en `src/navigation.js`), para que el foco siga
  en el botón y la página no vuelva al inicio. Lo que depende del vendedor lleva su código en `key`:
  así un borrador o una cifra animada nunca pasa de uno a otro.
- En el primero y en el último, el botón sin destino se deshabilita con su motivo.

### Excel de entrega (2026-12-25)

Gonzalo pidió que la encargada no arme su Excel a mano y que el de la app sea una versión más pulcra del suyo.

- **La hoja de cada vendedor sigue el orden de su Excel:** las ventas como vienen de SIEERP, luego el precio real,
  las dos comisiones, la que se paga, el sobreprecio y las observaciones, y al pie la cuota y la liquidación.
- **Fórmulas:** la liquidación se calcula sobre la columna Comisión. Si se corrige una venta, el total cambia.
- **Observaciones:** "PR" en las ventas Provis, como ella las marca. Lo que falta resolver empieza con "Con observación".
  Que un vendedor no alcanzó la cuota se dice una vez, al pie, y no en cada venta.
- **Salieron de esa hoja** las tarjetas de cifras, el cálculo contado en frases, la lista de precios, la unidad y el
  estado. Están en "Todas las ventas", en el PDF o en la app.
- Las ventas excluidas van en una tabla aparte, fuera de la suma.

### Comparación con un Excel anterior (2026-12-25)

- En Vendedores, "Comparar con un Excel" lee un Excel de comisiones ya hecho y pone el total de cada vendedor junto
  al de la app. Es un respaldo: no carga ventas. El archivo leído queda en la memoria hasta cerrar la app y no
  se guarda. Lo que se elige con él, sí (sección siguiente).
- **Primero el resultado:** cuántos pagos coinciden y en cuántos vendedores falta elegir. Esos van arriba, cada uno
  con el motivo que más mueve su total. El detalle por concepto y por venta se abre aparte.
- **Una diferencia de hasta S/ 1** sin otra causa se toma como redondeo y se dice "Iguales, salvo céntimos".
- **Un solo motivo por nivel:** si la app y el Excel pagan niveles distintos, se dice eso y no se cuentan las ventas.
- **Lo que no se entiende se nombra:** la hoja sin "TOTAL A PAGAR" del periodo que se compara, el periodo que el archivo no trae y el vendedor
  que está en un solo lado.
- El Excel se reconoce por sus encabezados y rótulos del pie (`src/domain/excelAnterior.js`), no por el nombre de las
  hojas.

### Elección entre la app y el Excel (2026-12-25)

- **La app no decide:** cada diferencia muestra el dato de la app y el del Excel, con el total a pagar que resulta de
  cada uno, y la encargada elige. Nada viene elegido. Ninguna regla de cálculo cambia por comparar.
- **Alcance:** la elección vale para ese vendedor, ese motivo y ese periodo. En los motivos de ventas se puede elegir
  venta por venta. "Por motivo" aplica la misma elección a todos los vendedores que lo tienen. No pasa a otro periodo.
- **Cada diferencia aparece una vez.** Se buscan en orden sobre una copia del periodo: ventas que cuentan, Provis,
  nivel, comisión de cada venta, devoluciones y montos del pie. Cada paso parte de lo que dejó el anterior. Así, con
  el Excel en todas, el total de la app es el del Excel (`src/domain/comparacionExcel.js`).
- **Usar el Excel escribe el dato** en el periodo (comisión de la venta, nivel, Provis, exclusión, descuento o
  retención) y guarda el anterior. "Quitar lo elegido" y "Deshacer" lo devuelven, también lo corregido a mano. Los
  reportes, la explicación del cálculo y el cierre usan el mismo dato (`src/domain/eleccionExcel.js`).
- **Dejar la app no escribe nada.** Se recuerdan los dos valores vistos. Si uno cambia, la diferencia vuelve a quedar
  por elegir.
- **Lo que no sale de ninguna fila** del Excel, como un total escrito a mano, entra como "Ajuste de comisiones según el
  Excel" o "Ajuste del total según el Excel", a la vista en la liquidación. No se reparte entre las ventas.
- **Lo que no se puede tomar del Excel se dice:** una venta que la app no tiene se carga en Carga de ventas, y una venta
  que en SIEERP es de otro vendedor se comprueba en el documento.
- **Periodo cerrado:** solo se compara. Para elegir hay que reabrirlo.

### Lista de precios completada con el Excel de comisiones (2026-12-25)

- **Cada periodo usa los precios de su fecha:** no se toman en cuenta las ventas posteriores a su último día. Antes,
  un periodo pasado recibía el precio más reciente de todo el libro.
- **Todos los periodos sin cerrar que lo necesitan:** si el Excel abrió dos periodos, la app dice a cuál otro le faltan
  datos y propone completarlo a la vez. La casilla viene marcada y se puede quitar. Un periodo cerrado no se toca.
- Lo que ya está en la lista no se reemplaza, en ningún periodo.

### Listas aplicadas, guardadas y promociones (2026-12-25)

Estado: **tomada**, a partir de las propuestas menores aprobadas por Gonzalo ese día.

- **Quitar una lista completa:** el periodo anota qué precio había antes de cada lista. "Quitar lista", en el catálogo,
  muestra el efecto en los pagos y devuelve esos precios. Un precio que cambió después, a mano o con otra lista, se
  conserva y se nombra. Las listas aplicadas antes de este cambio se pueden quitar si rigen desde una fecha.
- **Precio corregido a mano:** si la lista lo reemplazaría en el mismo lugar, se pregunta cuál vale y, sin respuesta,
  queda el corregido. Una lista que rige desde otra fecha no lo toca y no pregunta.
- **Lista de un periodo posterior:** se guarda y no cambia nada hasta que ese periodo se abre. Entonces el Inicio y el
  catálogo proponen aplicarla, con sus cambios a la vista. Si ya está abierto, la lista se abre ahí.
- **Comunicado tardío:** si el periodo siguiente ya está abierto, se pregunta si se aplica también ahí. Solo cambia lo
  que ese periodo heredó. Un producto con otro precio propio lo conserva, y un periodo cerrado no se toca.
- **Un lugar para cada archivo** (Gonzalo, 2026-12-26): las ventas de SIEERP van en Carga de ventas y la lista de precios, en
  Catálogo de productos, con "Cargar lista de precios" como acción principal. El Excel de comisiones queda como respaldo
  para completar lo que falte. Si un archivo se elige donde no va, la app lo reconoce y lo abre donde corresponde, ya
  leído. Nada cambia hasta que se confirma.
- **Productos vendidos que no están en la lista:** el catálogo los muestra todos. Al cargar una lista, se dice el motivo de
  cada uno: no viene en ella, está repetido, su fila tiene un error, no trae código interno o solo figura en una promoción.
  Un producto nuevo se reconoce en las ventas aunque el Excel le haya quitado los ceros al código.
- **Varias listas a la vez** (Gonzalo, 2026-12-27): rigen varias listas de productos distintos, agrupadas en liquidación,
  importados, exclusivos, general u otro grupo que se escriba. Dentro de un grupo puede haber varias. Cada una se
  actualiza en su fecha y no cambia las demás. `datos.listasPrecios` anota el grupo y las versiones de cada lista, y las
  fechas y los productos salen de lo aplicado en cada periodo (`src/domain/gruposDeListas.js`).
- **A qué lista pertenece un archivo:** la app propone la que dice reemplazar, la del mismo nombre o la que comparte al
  menos la mitad de los productos, contando los de ambas. La persona confirma. Lo cargado antes de este cambio aparece
  como lista sin grupo y se puede asignar.
- **Un producto, una sola lista:** en cada fecha rige una. Si el archivo trae uno que ya está en otra lista, se pregunta
  cuál vale y, sin respuesta, rige la que se carga. Uno que ya no viene en la versión nueva conserva su último precio y
  se indica en el catálogo (Gonzalo, 2026-12-27).
- **Promociones:** no cambian precios. Se guardan con su fecha y, si una venta por debajo de la lista coincide con una,
  la revisión lo dice. La encargada decide si vale y si lleva comisión. Como el comunicado no dice hasta cuándo valen,
  también se citan en el periodo siguiente.

### Archivos reunidos, filas pendientes y columnas con otro nombre (2026-12-25)

Estado: **tomada**, a partir de las propuestas menores aprobadas por Gonzalo ese día.

- **Archivos reunidos:** cada archivo que se elige se suma a una lista con sus vendedores y sus ventas. Uno con el mismo
  nombre reemplaza al anterior. El que no se puede leer se señala, se puede quitar y no detiene a los demás.
- **Filas dañadas:** no detienen la carga. Las del periodo quedan en `periodo.filasPendientes` y se ven en Carga de ventas,
  en el Inicio y antes del cierre, hasta que llegan corregidas o se descartan. Las de un periodo que no se carga solo se
  mencionan. Si la venta ya estaba cargada, conserva sus datos. Si son más que las ventas leídas, no se carga nada.
- **Columnas con otro nombre:** se propone cuál es por su contenido y se pregunta una vez. La respuesta se guarda con la
  carga (`datos.columnasVentas`), se muestra en cada archivo y se puede cambiar. La columna con el nombre de SIEERP vale más.
- **Precio de su Excel de comisiones:** si SIEERP trae otro, se avisa y se puede conservar. Sin respuesta vale el de SIEERP.
  El elegido se mantiene mientras SIEERP no traiga un tercero (`linea.precioExcel`).
- **Vendedor sin ventas en un archivo conjunto:** tiene su aviso propio. Sus ventas se conservan.

### Ventas que se resuelven juntas y decisiones anteriores (2026-12-25)

Estado: **tomada**, a partir de las propuestas aprobadas por Gonzalo ese día. La app propone con su motivo y la
persona confirma. Ninguna propuesta cambia un pago por sí sola.

- **Orden de lectura:** primero una frase con el resultado, después una sola pregunta o acción, y el detalle solo si
  se abre. Pedido de Gonzalo: que cada pantalla sea fácil de comprender.
- **Posibles Provis:** una venta se propone si al menos un tercio de las ventas anteriores de su producto fueron
  Provis, o si su vendedor ya tiene marcada otra del mismo producto en el periodo. La casilla viene marcada solo con 5
  ventas anteriores o más y 80 % de ellas Provis. SIEERP no las distingue y un mismo producto se vende de las dos
  formas, así que nunca se marcan solas. "Ninguna es Provis" deja de proponerlas.
- **Bajo el precio real, por vendedor:** se aceptan juntas las que solo tienen ese motivo. Antes se dice si el
  compras del vendedor las compensan o cuánto se le descontaría. Una diferencia mayor de 20 % queda aparte, porque
  puede ser un error de digitación. Si casi todas las ventas de un producto están por debajo, se propone comprobar su
  precio en la lista.
- **Devoluciones que coinciden:** mismo vendedor, producto y precio que su venta, sin devolver más de lo vendido entre
  todas las notas de crédito. Las demás se revisan una por una.
- **Clientes con ventas excluidas:** la venta siguiente del cliente pasa a Por revisar y sigue sumando hasta que se
  decida. Basta una exclusión con motivo de trabajador o transferencia, o dos sin motivo. "Sí cuenta" deja de
  preguntar por ese cliente. Una venta ya revisada no se reabre por esto.
- **Decisiones anteriores:** mismo producto y mismo motivo. Informan y no cambian la recomendación. No se muestran
  bajo el precio mínimo ni en devoluciones: ahí cada venta necesita su aprobación o su propia venta.
- **Motivo de una decisión:** opcional, se guarda con ella y se quita con ella. Una carga nueva no lo borra.

### Compra del cliente (2026-12-26)

Definido por Gonzalo con la encargada. Ella reúne lo que un cliente llevó en un día, revisa cada producto con su
sobreprecio y, con la suma, mira si la compra se vendió al precio que correspondía. En su Excel lo marca con un color por compra.

- **Compra** (`src/domain/compras.js`): mismo vendedor, cliente y día, en uno o varios documentos. Sin un cliente
  identificado, cada documento es una compra. Una nota de crédito va con la compra que devuelve.
- **Compensación:** lo vendido por debajo del precio real se compensa solo dentro de la compra. Lo que falta se
  descuenta y lo que sobra queda para la empresa. Todos los productos conservan su comisión. Antes se compensaba entre
  todas las ventas del vendedor en el periodo. Un periodo ya cerrado conserva lo que se pagó.
- **Decide la encargada:** puede unir otra compra o separar un documento. Lo habitual es que sea el mismo cliente. Si es
  de otro, se pide el motivo. Queda en el historial y se puede deshacer. Se guarda en `periodo.compras`, por documento,
  así que volver a cargar las ventas no lo pierde.
- **Obsequio:** un producto a precio cero se puede registrar con su precio de lista como precio real. La app dice si la
  compra lo cubre. No se marca solo, porque también puede ser una venta Provis o un error.
- **Devolución sin su venta en el periodo:** no descuenta, porque el sobreprecio que devuelve nunca se le pagó al vendedor.
- **Retención:** Gonzalo eligió que lo que no se compensa se reste antes de la retención. Con S/ 1 menos de precio y S/ 1
  de comisión, el vendedor recibe cero. La fila "Sobreprecio sin compensar" conserva su lugar, para que la liquidación
  siga el orden del Excel. Si se eligió el sobreprecio del Excel de comisiones, se retiene como en el Excel.
- **Pantalla completa, hoja de la compra** (`HojaCompra.jsx`, 2026-12-27): Gonzalo pidió una vista más accesible e intuitiva y
  eligió esta entre dos propuestas. A 1280 x 560, el detalle de una compra de cuatro productos ocupaba once pantallas y la
  suma se perdía al pasar de producto. Ahora hay una fila por producto, como en Excel, y la suma queda fija al pie con lo
  que recibe el vendedor. 
- **Producto por producto:** cada fila tiene su botón "Está bien". No hay uno que confirme la compra de una vez. Un
  producto con observación dice "Revisar", porque antes hay que leerla. La fila elegida muestra la cuenta del sobreprecio,
  qué producto cubre la diferencia y de qué documento es. Debajo están las demás decisiones. Al decidir se abre el siguiente.
- **Varios documentos:** cada uno tiene su fila con lo que suma o resta, para ver si una boleta cubre a otra, y el botón
  "Separar". Las otras compras del cliente se ven al preguntar por ellas o al unir.
- **Criterio de orden de la hoja** (2026-12-27): Gonzalo pidió "una forma ordenada de mostrar la información", con simetría y
  sentido visual, y no otro ajuste. Reemplaza la versión en que la venta elegida se abría dentro de la tabla. Reglas:
  1. Cuatro zonas con lugar fijo: cabecera, tabla, suma y ficha del producto. Al pasar de producto solo cambia el contenido.
  2. Una sola cuadrícula. Las columnas de montos miden lo mismo, cada encabezado se alinea como su dato y la suma va bajo las
     columnas que suma. Todos los botones de una fila, también "Separar", van en la última columna.
  3. La tabla lleva solo cifras. Los gráficos van en la ficha.
  4. La ficha son tres tarjetas iguales que responden siempre lo mismo: "Precio", "Compensación" y "Qué revisar". Cada una tiene
     título, resultado, gráfico o texto y dos botones, a la misma altura. Si no hay nada que decir, la tarjeta lo dice.
  5. Cada botón va junto al dato que cambia. Los del producto entero (motivo, excluir, detalle) van junto a su nombre.
  6. Lo que se consulta de vez en cuando se abre en el panel lateral: detalle, preguntas, ajuste, unión y cambios.
  La prueba `registro` mide las reglas 2 y 4. En una laptop de 1280 x 560 se ven tres productos y la ficha completa. Con más
  productos se desplaza solo la tabla.
- **Detalle a pedido, por temas:** "Ver todo el detalle" abre el panel lateral con cinco temas: precios, pago al vendedor,
  cálculo, decisiones anteriores y datos de la venta. El tema elegido se recuerda. Sigue sin haber signos ">".
- **Preguntas sobre la compra** (`preguntasCompra.js`): Gonzalo pidió que las preguntas fueran de la compra abierta y no de
  todo el periodo. "Preguntar sobre esta compra" responde con sus datos y reglas fijas, sin IA ni conexión: de dónde sale el
  precio real, por qué esa comisión, qué cubre la diferencia, cuánto suma cada boleta, qué falta resolver. Si se nombra un
  producto, la respuesta es solo de ese. Si no está en la compra, lo dice y ofrece buscarlo en el periodo. Las preguntas
  sugeridas dependen de lo que hay en la compra y van por grupo. Con una respuesta a la vista quedan las del mismo grupo.
  Para una pregunta nueva se agrega una entrada a TEMAS (`temasCompra.js`) y sus frases a `preguntasCompra.test.js`.
- **Preguntas posibles** (Gonzalo, 2026-12-29: "analiza todas las posibles preguntas"): se reunieron 364 formas de preguntar
  y cada una es una prueba con su tema. El orden de TEMAS importa: lo específico va antes que lo general, porque una
  respuesta equivocada es peor que ninguna. "Cuánto pagó el cliente" no se contesta con el pago del vendedor.
- **"Qué pasa si"** (`supuestosCompra.js`): precio real o de venta con un monto, venta al precio real, sin descuento, Provis,
  cuota, devolución y excluir. Se calcula con las reglas del periodo, muestra el valor de ahora y el nuevo, y no guarda nada.
- **Lo que la app no tiene** (hora, teléfono, costo, existencias, entrega) se dice, sin contestar con otro dato. Un término
  se define solo si se pregunta qué es, con lo que vale en esa compra.
- **Búsqueda en el periodo** (`buscarVentas.js`): va aparte, en la otra opción del mismo panel. Reconoce situaciones, fechas,
  documentos, montos y nombres, muestra qué entendió y qué no, y abre cada compra hallada.
- **Lectura de la hoja:** la cantidad tiene su columna y, bajo la fila elegida, va la cuenta del sobreprecio en lugar de un
  párrafo que repetía los precios. En una ventana grande la letra de las filas crece sola. Reemplaza al botón "Letra
  grande", que Gonzalo pidió quitar.
- **Gráficos para quien no acostumbra leerlos** (`dibujosCompra.js`, `ui/dibujos.jsx`, 2026-12-27): Gonzalo pidió gráficos para el
  público general en cada producto, en la compra y en cada respuesta. Con sobriedad: "no caigas en lo
  poco profesional". Se descartó el dibujo de una balanza por parecer una ilustración. Quedan dos barras que se comparan en la
  compra, una regla de "Más barato" a "Más caro" con el precio real al centro y una barra que se llena con lo que cubre la
  diferencia. Los montos van escritos en el dibujo o a su lado. La regla abarca al menos 10 % por lado, para que una
  diferencia de céntimos no parezca grande. Rojo y verde se confunden con daltonismo, así que también cambia el lugar o la trama. Una
  respuesta sin montos que comparar, como la forma de pago o las decisiones anteriores, no lleva dibujo.
- **Ajuste del descuento** (2026-12-27): Gonzalo pidió que la app admita cambios y excepciones sin ser rígida, con control,
  historial y motivo. Ante una compra que no se compensa, la encargada puede descontar todo, una parte o nada. Lo demás lo
  asume la empresa. El motivo es obligatorio, salvo para volver al descuento completo, que es la regla. Se guarda en
  `periodo.descuentos`, por compra, con quién, cuándo y cuánto faltaba. Si la compra cambia después, lo nuevo se
  descuenta y un aviso pide comprobar el ajuste. No aplica si se eligió el sobreprecio del Excel de comisiones.
- **Cambios de la compra:** un botón con su número reúne lo que se hizo en ella, con autor, montos y motivo.
- **Panel lateral:** conserva un contenedor por documento y por venta, con su detalle a la vista.
- **Compras del vendedor:** cada una con su cliente, fecha y sobreprecio. En ámbar, las que tienen algo por resolver (un
  dato, un monto sin compensar o una posible exclusión). En azul, las que solo falta confirmar. Al decidir, el número pasa
  a icono. Reemplaza la hilera de números, que no decía de quién era cada compra.
- **Ventana baja:** hasta 45rem de alto, la cabecera de la compra va en una línea y se reducen los espacios, para que los
  productos se vean sin desplazar en la laptop de la encargada. Hasta 40rem se compacta también el título de la pantalla.
  El aviso de deshacer sale arriba.
- **Otra compra del mismo cliente:** si falta compensar y otra compra suya tiene sobreprecio a favor, se propone unirlas.
- **Lista y panel lateral:** Por revisar tiene una fila por compra, con su sobreprecio, y sus filtros cuentan compras.
  "Observaciones" muestra todas las de la compra, una por línea, y las celdas se centran a lo alto. El
  panel muestra la misma compra que la pantalla completa. Por su ancho, pone las cifras de cada venta en dos columnas
  y las decisiones dentro de la venta elegida. El avance y el número del menú siguen contando ventas, porque
  la decisión se guarda por venta. Al resolver una se sigue con las otras de la compra y después con la compra siguiente.
  En Vendedores la lista es por venta, porque es la de la liquidación, y el panel también abre la compra.
- **Se revisan todas las ventas** (2026-12-26): la encargada mira todas las compras, no solo las que la app señala. La
  lista, la pantalla completa, el avance y el número del menú cuentan todas (`faltaRevisar`). La observación aparece solo
  donde la hay y el filtro separa las compras con y sin observaciones. Los productos de una compra se revisan en su
  orden. Para el visto bueno y el cierre se exige solo resolver las observaciones, y los reportes salen como borrador
  por la misma causa. En esas pantallas se dice "con observación" y no "por revisar". Si quedan ventas sin revisar, al
  cerrar se dice cuántas son y en cuántas compras, sin impedirlo (Gonzalo, 2026-12-26).
- **Acciones del panel:** al pie queda solo la recomendada. Las demás van con el producto, para que en una laptop el
  detalle conserve su espacio.
- **Producto desde la revisión:** "Editar producto" abre el mismo formulario del catálogo encima de la compra, en el
  precio que rige en la fecha de la venta. Al guardar o cerrar se sigue en la misma compra.
- **Excel de entrega:** las ventas van ordenadas por compra, con su número y un fondo que alterna. La primera fila de
  cada una dice cuánto faltó compensar, con su fórmula.

### Borradores (2026-12-24)

Lo que se escribe no se pierde al cerrar, retroceder, pasar de caso o cerrar la app: queda como borrador.

- **Dónde:** la pregunta, la respuesta y la corrección de una venta, y los paneles de producto,
  vendedor, descuentos y cuota (`useBorrador`). También las reglas y la respuesta de un vendedor en el
  cierre. La tabla de cuotas y descuentos guarda cada celda al salir de ella: solo quedan como borrador
  los montos que no se entienden y el que se escribía al cerrar la app. La carga de archivos no lo usa.
- **Cuándo:** se escribe con cada tecla en este equipo (`borradores.js`, localStorage).
- **Salida:** solo se quita al guardar o con "Descartar borrador", la única acción que pide
  confirmación. Estos formularios dicen "Cerrar" y no "Cancelar", porque cerrar no descarta.
- **A la vista:** bloque en la venta con lo escrito, su fecha y "Continuar"; "Con borrador" en la
  lista y como filtro de motivo; un punto en la compra a pantalla completa.
- **Sin efecto en los datos:** no cambia montos ni estados. Va en las copias de seguridad.
- Solo guarda los campos que cambiaron. Si una carga cambia los demás, el formulario usa los vigentes.
- Una respuesta a medias se guarda con la venta al marcarla como revisada o excluirla.
- Los borradores de los datos de demostración van aparte de los propios.

### Archivos en la computadora (2026-12-24)

Pedido de Gonzalo: que todo se guarde con detalle y que los archivos queden ordenados. En la carpeta que
la persona elige una sola vez (Configuración, Datos):

```
Copias de seguridad/
  Copia de comisiones 2026-10-05.json.gz
2026-09 del 22 de agosto al 21 de setiembre/
  Archivos cargados/2026-10-05 ventas.xlsx
  Reportes/Liquidación 2026-09.pdf
```

- **Nombres:** salen de `src/domain/archivos.js`. La carpeta de un periodo empieza con su año y su mes,
  para que el explorador de archivos las muestre en orden.
- **Archivos cargados:** el Excel original de cada carga de ventas y de cada lista de precios, con la fecha
  en que se cargó. Un archivo con ventas de varios periodos queda en cada uno. No se guarda dos veces en la misma carpeta.
- **Reportes:** el PDF y el Excel van a su periodo. Uno con el mismo nombre recibe un número: un reporte ya
  entregado no se reemplaza. Sin carpeta, o si no se puede escribir en ella, se descargan.
- **Copias:** una por cada día con cambios. Se conservan las 30 más recientes y la última de cada mes.
  Incluyen los datos, el historial, los borradores y el perfil.
- **Compatibilidad:** las copias sueltas de versiones anteriores pasan a su carpeta. Se escriben completas
  antes de quitar la suelta. Las que no traen borradores ni perfil se restauran igual.
- **Restaurar:** antes se conserva lo actual, en la carpeta o como descarga. Los borradores de la copia se
  suman a los actuales y, en un mismo lugar, queda el más reciente. El perfil solo se completa si no tiene
  nombre. La restauración queda en el historial.
- Los datos de demostración y la práctica de la guía no dejan archivos en la carpeta.

### Versión web (2026-12-24)

Pedido de Gonzalo: que la encargada trabaje en la laptop del trabajo y en la de casa, con su DNI y una clave,
sin costo y en una cuenta de Cloudflare separada de sus otras apps. Es la forma principal de usar la app y no
requiere instalar nada ni elegir una carpeta. La app de escritorio sale del mismo código, sin ingreso ni internet.
La web se compila con `npm run build:web`. Uso y publicación en `servidor/LEEME.md`.

- **Datos reales:** se cargan después de comprobar la app publicada. Gonzalo decidió que no hace falta una
  aprobación escrita previa (2026-12-25).
- **Ingreso:** solo DNI y clave, en cualquier laptop. La clave es la única barrera: por eso tiene un mínimo de
  8 caracteres con letras, no admite las más comunes ni el DNI, y los intentos se limitan. Desde una laptop
  desconocida, 8 cada 15 minutos por red y 60 entre todas. En una que ya ingresó, una espera que se duplica
  desde el quinto fallo.
- **DNI permitidos:** Gonzalo define la lista y las claves con `npm run web:accesos`, desde su computadora. La app
  no permite registrarse, cambiar la clave ni reponerla. Todos los DNI ven los mismos datos, y el registro de
  accesos muestra cuál ingresó. Cambiar una clave o quitar un DNI cierra sus sesiones.
- **Código de administrador:** se crea al publicar y queda en la computadora de quien publica, fuera del
  repositorio. Permite definir los accesos y abre los datos.
- **Cifrado:** los datos se cifran en la laptop. El servidor no recibe el DNI, la clave ni el código en forma
  legible, y guarda piezas ilegibles. Consecuencia: si se pierden todas las claves y el código de administrador,
  solo queda restaurar una copia descargada.
- **Guardado:** cada cambio se escribe primero en la laptop, cifrado, y después se envía. Sin internet se puede
  seguir trabajando. "Guardado en línea" aparece solo cuando el servidor lo confirmó.
- **Copias:** quedan en línea, cifradas, una por cada día con cambios. Se conservan las 30 más recientes y la última
  de cada mes. Una copia señala las mismas piezas que los datos, así que solo ocupa lo que cambió. Antes de
  restaurar se guarda lo actual. Los reportes se descargan.
- **Dos versiones:** si las dos laptops cambiaron los datos sin recibirse, no se mezclan ni gana la última. La
  persona compara y elige, y la otra versión se descarga como copia. Los borradores y el perfil van aparte: se
  suman y, en un mismo lugar, queda el más reciente.
- **Sesión:** se cierra a los 30 minutos sin uso. Los accesos quedan registrados más de 2 años.
- **Soporte:** Gonzalo necesita ver lo que la encargada carga para corregir fallas mientras ella usa la app. Su DNI
  se marca como soporte: ve todo y puede probar en su ventana, pero nada se guarda. Lo impide el servidor, no solo la
  pantalla. Para modificar hay que permitirlo en esa sesión, y queda en el registro de accesos y en el historial a
  nombre de "Soporte". La encargada ve en Configuración, Acceso, que ese acceso existe y qué permite.
- **Perfil:** nombre, cargo y bienvenida son de cada DNI. Soporte no tiene perfil: no aparece como responsable ni en
  "Elaborado por" de los reportes. El tipo de acceso se elige en `npm run web:accesos`.
- **Sin demostración:** la web empieza vacía y el Inicio dice qué cargar primero. El mes de ejemplo queda solo en la
  práctica de la guía. Los datos de demostración que hubiera en la cuenta se retiran al abrir.
- **Excel elegidos:** se conservan como vinieron, cifrados, también los que no se pudieron leer. Quedan los 60 más
  recientes, hasta 1 GB. Se descargan en Configuración, Datos.
- **Registro de errores:** fecha, pantalla, versión, laptop, mensaje y lugar del código, cifrado. Del mensaje se
  quitan los textos entre comillas, los correos y los números largos. Solo lo ve soporte. Quedan los 300 más recientes.
- **Problemas reportados:** Gonzalo pidió un formulario sencillo para avisar de un error. "Reportar un problema" está al pie de
  la barra lateral y en la pantalla que no se pudo mostrar. Pide solo qué pasó y si impide trabajar. La app agrega la
  pantalla, la fecha, la laptop, la versión y las fallas de los últimos 30 minutos. Sin internet queda pendiente y se envía
  después. Va cifrado y con el texto completo. En la app instalada y en la práctica no aparece, porque no hay a quién enviarlo.
  Soporte ve cuántos hay por resolver en su franja y la lista en Configuración, Acceso. Puede marcarlos como resueltos sin
  permitir cambios, porque no toca los datos, y quien reportó lo ve en el mismo formulario. Quedan los 500 más recientes.
- **Publicación:** cada merge a main se publica solo, previa consulta a Gonzalo. Si la versión nueva no responde,
  vuelve la anterior.
- **Peso de la clave:** se calcula en la laptop, porque el plan gratuito da 10 ms de procesador por solicitud.

## 10. Temas

Estado: **tomada**. Solo tema claro en la etapa 1. Los tokens se nombran por
rol (superficie, tinta, borde) para que un tema oscuro sea una reasignación y
no un rediseño.

---
name: "criterio-app-web"
description: "Usar al crear, ampliar, rediseñar o revisar una app web, un panel o una herramienta interna, aunque se pida una sola pantalla. Fija estructura, lógica, orden, aspecto, ayuda y comprobaciones."
---

# Criterio para apps web

Principios y estructura base para que toda app web se entienda, se vea y responda con la misma calidad. Salen de revisar cinco apps en uso o en desarrollo y de construir dos apps de prueba con este criterio y sin él. Cada principio corrige una falla que se repitió o recoge una solución que funcionó.

La identidad de cada app (colores, letra, logo y tono) se conserva. Las reglas del repositorio valen sobre estas cuando son más específicas.

## Forma de uso

| Encargo | Secciones |
| --- | --- |
| App nueva | Proporción, decisiones previas (1), estructura (2) y orden de construcción (10) |
| Cambio en una app | Respetar su tipo (2), reutilizar la pieza que ya resuelve lo mismo, aplicar el criterio a lo pedido y listar aparte las demás mejoras |
| Revisión | Lista de entrega (11), con hallazgos por gravedad, pantalla y clave del principio |

### Proporción

Los principios son los mismos en toda app. Las piezas, las pruebas y los documentos crecen con su tamaño.

| Tamaño | Piezas | Comprobación | Documento |
| --- | --- | --- | --- |
| Una pantalla | Tokens, reglas aparte de la interfaz y las piezas que usa. Sin menú, buscador, manifiesto ni "?" | Anexo D y pruebas de las reglas, hechas al construir. Se entregan solo si alguien va a mantener el código | Supuestos y límites, en el mensaje de entrega |
| De 2 a 5 pantallas | Además, manifiesto, panel de detalle y "?" donde corresponda | Las mismas, guardadas en el proyecto | Una página con arranque, decisiones y glosario |
| Varios módulos | La estructura completa (2) | Las mismas, en cada cambio | Decisiones, glosario y reglas por zona |

Se construye lo pedido, completo, con lo que hace falta para que sirva: si dos personas comparten una lista, los cambios de una llegan a la otra. Lo que nadie pidió, como abrir la app sin conexión, instalarla, conectarla con otro servicio o mejorar otra pantalla, se propone al entregar y no se hace sin respuesta.

## 1. Decisiones previas

Se toman antes de programar. Lo que no se sabe usa el valor por defecto y se anota como supuesto. Se consulta solo lo que cambia el concepto del producto, borra información, cuesta dinero o usa la cuenta de otra persona.

| Decisión | Valor por defecto |
| --- | --- |
| Personas y uso | Quién la usa y con qué frecuencia |
| Dispositivos | Solo computadora, o híbrida si una tarea se hace lejos del escritorio (2) |
| Tarea de cada módulo | Una frase: "Aquí [persona] decide o hace [acción]". Un módulo sin frase se retira |
| Lugar de los datos | Una sola fuente, con una copia que se descarga y se vuelve a abrir. Si es el navegador, la app lo dice |
| Guardado | Automático, con estado visible. Explícito solo si se trabaja con archivos |
| Varias personas a la vez | Solo si pueden cambiar lo mismo: cada guardado compara versiones, y quien guarda después ve el conflicto y elige |
| Vocabulario | Un nombre por concepto y una lista de variantes que no se usan |
| Formatos | Idioma, moneda, decimales, fecha y zona horaria, con una función para cada uno |
| Identidad | Color de marca, letra, logo y un rasgo propio (V1), en un solo archivo |
| Piezas | Una librería de componentes y un juego de iconos |
| Tema | Claro. Oscuro cuando todas las pantallas estén resueltas |
| Ayuda | Pantallas con recorrido y conceptos con explicación (8) |
| Datos personales | Cuáles hay, quién los ve y cuáles salen del equipo |

## 2. Estructura

### Dispositivos

Una app es solo para computadora o es híbrida. Es híbrida si alguna tarea se hace lejos del escritorio, como registrar un gasto al pagarlo, o si está pensada para el teléfono. Es solo para computadora si el trabajo es largo y usa archivos, tablas anchas o varias ventanas. Si el pedido no lo dice, se deduce de sus tareas y se anota como supuesto. Con dos pantallas o más se confirma antes de dibujar, porque cambiarlo después obliga a rediseñar.

| Tema | Solo computadora (PC y Mac) | Híbrida (computadora, tableta y teléfono) |
| --- | --- | --- |
| Composición | Una, completa desde 1024 × 600 px | Dos, con un solo corte cerca de 760 px. La tableta usa la de computadora |
| Controles y letra | Controles de 28 a 36 px y tablas con letra de 13 px | Con el dedo, controles de 44 px y campos con letra de 16 px. Con menos, el iPhone amplía la página al escribir |
| Tablas y calendarios | Columnas, orden y selección de varias filas | En el teléfono, una lista de dos líneas por elemento y una agenda por día |
| Detalle, menús y globos | Panel en su propia columna y menú junto a su botón | En el teléfono, una hoja que sube desde abajo para lo breve y una pantalla con "Atrás" para leer o editar |
| Acciones rápidas | Atajos, clic derecho, selección con Mayús y arrastre de archivos, donde ahorran pasos. Cada una repite una acción visible | Toque y deslizamiento, también con una acción visible. Nada depende de pasar el cursor |
| Ventana | Instalada, permite ampliar la interfaz y recuerda su tamaño y su lugar | Usa el alto real (`100dvh`) y las zonas seguras, y el teclado no tapa el campo activo |
| Sistema | Cada atajo se rotula con la tecla de su sistema: ⌘ S o Ctrl S. En Windows la barra de desplazamiento ocupa hasta 17 px y la letra mide distinto | Lo registrado en un equipo aparece en los demás, o la app dice que queda solo ahí. Sin señal, queda "Pendiente de envío" (L8) |
| Pruebas | 1024 × 600, 1440 × 900 y 1920 × 1080 | Además, 360 × 780 y 820 × 1180. Al final, un teléfono real, o se dice que falta (C4) |
| Exclusiones | Barra inferior, menú de tres líneas, controles de 44 px y capturas de teléfono | Pantalla de computadora reducida al ancho del teléfono |

En una computadora, la app híbrida sigue también la primera columna. Un cambio en ella se hace en sus dos composiciones, salvo que el pedido diga otra cosa.

El tipo de una app existente figura en sus reglas. Si no figura, se deduce de su código o del pedido, y se propone anotarlo. Solo cambia si el pedido lo dice, y en una revisión no es falla lo que no corresponde a su tipo. Un tablero o un formulario que la app publica para otras personas tiene su propio tipo.

### Niveles

| Nivel | Contenido | Dirección |
| --- | --- | --- |
| App | Marca, módulos, contexto (periodo o proyecto), buscador y persona | `/` |
| Módulo | Una tarea | `/ordenes` |
| Sección | Una parte estable del módulo | `/ordenes/por-entregar` |
| Pestaña | Otra vista de los mismos datos | `?vista=calendario` |
| Panel | Detalle o edición de un elemento | `?orden=128` |

Cinco niveles como máximo. Una app pequeña usa dos o tres. Cada nivel tiene una sola pieza y un solo lugar, y no se repite en otro menú. Todo nivel tiene dirección propia: se puede enlazar, recargar y volver atrás. En un servidor simple la dirección va después de `#`. Una dirección retirada redirige a la nueva.

### Navegación

| Destinos | Computadora | Teléfono, en una app híbrida |
| --- | --- | --- |
| 1 | Sin menú | Sin menú |
| 2 a 5 | Barra lateral o superior con icono y nombre | Barra inferior con icono y nombre |
| 6 a 12 | Barra lateral con grupos | Cuatro destinos diarios y "Más" |
| Módulos con secciones propias | Barra de módulos y panel de secciones | Barra inferior y secciones en una fila |
| Contenido para leer | Barra superior, índice y buscador | Los mismos, en una columna |

El orden sigue la tarea y la frecuencia, no la organización del código. Un solo manifiesto (anexo B) alimenta el menú, los títulos, el buscador, las redirecciones y las pruebas.

### Tipos de pantalla

| Tipo | Uso | Composición |
| --- | --- | --- |
| Inicio | Decidir por dónde empezar | Pendientes por importancia, cada uno con su acción. Después, las cifras |
| Lista y detalle | Revisar o resolver varios elementos | Filtros, tabla y panel lateral, con la tabla a la vista |
| Proceso | Avanzar por etapas | Etapas con su estado, lo que falta y la acción siguiente |
| Resumen | Entender una situación | Cifras y gráficos con base y periodo, cada uno con enlace a su lista |
| Edición | Registrar o corregir | Grupos cortos de campos, acción al pie y resultado a la vista mientras se escribe |
| Lienzo | Mapa, tablero o calendario | Superficie a todo el ancho y panel de opciones |
| Lectura | Contenido largo | Columna de 60 a 75 caracteres e índice |
| Ajustes | Cambiar algo de vez en cuando | Lista de secciones con su valor actual |

### Partes de una pantalla

1. Encabezado: contexto, título (H1), estado, acciones y, en el extremo derecho, el botón "?".
2. Barra de la vista, en una fila: búsqueda, filtros y cambio de vista.
3. Contenido: lo que pide atención, el dato principal y el detalle.
4. Panel lateral para ver o editar un elemento. Desde 1024 px de ancho tiene su propia columna y no tapa la tabla. Por debajo se abre encima de ella. El diálogo se reserva para confirmar o para una tarea corta que impide seguir.

El encabezado y la barra miden lo mismo en toda la app, y la primera ventana visible ya contiene datos útiles.

### Código

```
identidad.json       color, letra y logo
src/
  navegacion.js      manifiesto de destinos, sin interfaz
  dominio/           reglas y cálculos puros, con sus pruebas
  datos/             lectura, guardado, migraciones y copia
  estado/            cambios que se pueden deshacer
  ui/                botón, campo, tabla, panel, aviso, vacío, recorrido
  modulos/<modulo>/  pantallas
  textos/            glosario, definiciones, recorridos y formatos
  estilos/           tokens generados
scripts/revisar.mjs  comprobación en el navegador
```

Las dependencias van en una dirección: los módulos usan `ui`, `estado` y `dominio`, y el dominio no conoce la interfaz. Los nombres de carpeta siguen los del repositorio si ya existen.

## 3. Lógica

- **L1. Una tarea por pantalla.** Si hacen falta dos frases para decir qué se decide en ella, son dos pantallas.
- **L2. Un lugar para cada dato.** Se edita en un solo lugar y aparece una vez por pantalla. Las demás vistas lo muestran y llevan al editor.
- **L3. Una función por cifra.** Cada cifra sale de una función del dominio con nombre, definición, base, unidad y periodo. Dos pantallas que la calculan por separado terminan mostrando montos distintos con el mismo nombre.
- **L4. Estado verdadero.** "Guardado" aparece cuando la escritura terminó. Cargando, vacío, cero y error se ven distintos, y dos avisos a la vista no se contradicen. Un filtro que no se puede aplicar se avisa, sin mostrar otra cosa en su lugar. Los datos de ejemplo se anuncian y una función pendiente dice que lo está.
- **L5. Consecuencia antes del cambio.** Antes de aplicar algo que afecta otros datos se ve el valor anterior, el nuevo y lo que se mueve con él. Una importación compara, muestra las diferencias y conserva lo corregido a mano.
- **L6. Deshacer o confirmar.** Lo reversible se ejecuta y ofrece "Deshacer" donde ocurrió el cambio, durante 10 segundos o más. Lo irreversible (enviar, publicar, borrar para siempre) pide confirmación con el nombre del elemento, su consecuencia y un botón que repite el verbo.
- **L7. Propuesta con motivo.** Lo que la app deduce se propone con su motivo y se puede aceptar, corregir o descartar. Lo evidente se aplica sin preguntar, y también se deshace.
- **L8. Trabajo a salvo.** Esc, un clic fuera, cerrar la ventana, perder la conexión o abrir la app en otro equipo tienen una respuesta definida: conservar, avisar o preguntar. Lo que no se pudo enviar queda "Pendiente de envío" con "Reintentar".
- **L9. Resultado vigente.** Un informe, archivo o envío recuerda con qué datos se hizo. Si cambian, pasa a "Desactualizado", dice la causa y ofrece rehacerlo.
- **L10. Reglas en el dominio.** Dinero en enteros de la unidad mínima. Cruces por identificador, nunca por rótulo ni posición. Las reglas que cambian llevan fecha de vigencia y un periodo cerrado no se recalcula.
- **L11. Datos protegidos.** Las claves quedan fuera del repositorio y de los archivos exportados. Los ejemplos y las pruebas usan datos inventados.

## 4. Orden

- **O1. Marco común.** Encabezado, barra y contenido comparten bordes y altura de inicio en toda la app. Al cambiar de módulo solo cambia el contenido.
- **O2. Separación por relación.** Todo espacio sale de la escala. Entre dos grupos hay al menos 1.5 veces el espacio interno de cada uno, y entre dos botones, 8 px. Los datos que se leen juntos van juntos: en un marco ancho, el nombre y su valor no quedan en extremos opuestos.
- **O3. Un solo desplazamiento.** Cada pantalla declara si se desplaza la página o un panel. Dos barras anidadas en la misma dirección esconden contenido.
- **O4. Marcos estables.** Nada cambia de tamaño ni de lugar al cargar, pasar el cursor, seleccionar o actualizar. Las cifras usan números tabulares.
- **O5. Jerarquía.** Un elemento dominante por pantalla y un botón principal por región. Las piezas del mismo tipo miden lo mismo.
- **O6. Ancho aprovechado.** Cada fila llena su ancho y sus tarjetas tienen la misma altura. Un panel sin contenido ni acción se retira.
- **O7. Secuencia.** Primero lo que pide atención, después el dato principal y al final el detalle. El historial va contraído.
- **O8. Adaptación al ancho.** Los controles pasan a otra línea, después se compactan y al final entran en un menú. Las tablas ocultan primero las columnas secundarias. La página nunca se desplaza en horizontal. En una ventana baja se compacta el encabezado, y la acción principal y el pie de un diálogo siguen a la vista.

## 5. Aspecto visual

- **V1. Identidad propia.** Antes de la primera pantalla se eligen el color de marca, la letra y un rasgo tomado del tema que además informa: en un taller de bicicletas, el avance de una orden es una cadena que se completa. Con el nombre tapado, la app se reconoce. Un solo rasgo basta y el resto queda sobrio. Los tokens del anexo A son un punto de partida neutro.
- **V2. Una sola fuente.** Color, tamaño, radio y duración salen de los tokens. Un valor escrito a mano es una falla, y uno que difiere 1 o 2 px de la escala se lleva a ella.
- **V3. Color con función.** Tres superficies y tres tintas neutras cubren casi todo. El color de marca queda para la identidad, la acción principal, la selección y el foco. Un estado lleva color, icono y palabra. Un color de datos significa lo mismo en toda la app.
- **V4. Superficies planas.** Una tarjeta se distingue por su fondo o por un borde fino. La sombra es para lo que se abre encima de la pantalla. Sin degradados, brillos, franjas de color a un costado, bordes gruesos ni tarjetas dentro de tarjetas. El radio interior es el exterior menos el margen entre ambos.
- **V5. Una forma por función.**

| Forma | Función |
| --- | --- |
| Botón con fondo o borde | Acción |
| Texto subrayado | Enlace dentro de una lectura |
| Texto con subrayado punteado | Definición de un término |
| Cápsula con fondo de color y sin borde | Estado |
| Cápsula con borde | Filtro |
| Interruptor | Ajuste con efecto inmediato |
| Casilla | Selección de varios elementos |
| Segmentado | Vistas de los mismos datos |

- **V6. Tipografía.** Una familia, seis tamaños y tres pesos (400, 500 y 600). Cuerpo de 15 px para trabajar y de 18 a 20 px para leer. Nada por debajo de 12 px. La cifra es más grande que su rótulo.
- **V7. Contraste.** Texto 4.5 a 1. Bordes de controles, iconos y marcas de gráficos, 3 a 1. El foco es un contorno de 2 px del color de marca. Un control deshabilitado se lee.
- **V8. Iconos.** Un juego y un concepto por icono, junto a su palabra. Un icono sin palabra lleva nombre accesible y etiqueta emergente, y se reserva para acciones de uso diario.
- **V9. Gráficos.** Cada dimensión del dato ocupa una sola dimensión visual. Llevan base, unidad y periodo, rótulos directos que no se pisan, barras desde cero y una tabla equivalente. Sin datos no se dibuja una forma de ejemplo.

## 6. Intuitividad

- **I1. Prueba de tres segundos.** Una captura vista tres segundos permite decir dónde se está, qué pide atención y cuál es la acción principal.
- **I2. Apariencia fiel.** Lo que parece tocable responde y lo que responde parece tocable. Si una fila abre un detalle, abre toda la fila. Ningún botón queda sin efecto.
- **I3. Estados completos.** Cada control resuelve reposo, cursor encima, foco, presionado, seleccionado, deshabilitado y en curso. Seleccionado y cursor encima se distinguen.
- **I4. Motivo a la vista.** Un control deshabilitado dice la causa a su lado: "Falta la fecha de entrega".
- **I5. Espera según su duración.** Toda pulsación responde en 100 ms. Hasta 1 segundo no se anuncia la espera. De 1 a 10 se muestra la estructura final o el resultado anterior con su hora. Desde 10, las etapas y el avance. Un botón en curso no se pulsa dos veces.
- **I6. Vacíos con causa.** Sin datos todavía: una línea y la acción que lo llena. Sin resultados: el filtro que los ocultó y "Quitar filtros". No corresponde: se retira. Error: causa y "Reintentar".
- **I7. Errores con salida.** Causa, lo que quedó a salvo y la acción para seguir, junto al control que falló. El detalle técnico va aparte.
- **I8. Captura de datos.** Rótulo siempre visible, valor inicial razonable, formatos locales y pegado desde una hoja de cálculo. Se valida al salir del campo. Enter envía. La rueda del ratón no cambia un número.
- **I9. Memoria del lugar.** Al volver se recuperan filtros, pestaña, desplazamiento y elemento abierto. "Atrás" cierra primero el panel.
- **I10. Continuidad.** Al resolver un pendiente se abre el siguiente, con el avance a la vista ("12 de 59"). Al terminar, se dice que no queda ninguno.
- **I11. Búsqueda.** Con más de seis destinos o listas largas, un buscador (Ctrl K, o ⌘ K en Mac) encuentra pantallas, acciones y registros por sinónimos y sin tildes. Sin resultados, muestra lo más cercano.
- **I12. Teclado y lectores de pantalla.** Todo se hace también con teclado y el foco siempre se ve. Un diálogo retiene el foco, cierra con Esc y lo devuelve a su origen. Cada pantalla tiene un H1 y un título de página, y una zona que está cargando lleva `aria-busy`. Arrastrar tiene una alternativa con botones. Ningún control mide menos de 24 px con puntero ni de 44 px con el dedo.
- **I13. Reparto por dispositivo.** En una app híbrida, cada tarea se diseña primero para su dispositivo principal. Registrar y consultar corresponden al teléfono. Comparar, importar y editar en grupo, a la computadora. En los demás dispositivos la tarea se completa, se consulta o se indica dónde se hace.

## 7. Movimiento

- **M1. Un cambio que explicar.** El movimiento dice de dónde viene algo, a dónde va o qué cambió. Si al quitarlo no se pierde nada, se quita.
- **M2. Duraciones.** 120 ms al pulsar, 200 al cambiar de estado, 300 en un panel. La entrada desacelera y la salida es más breve. Se animan posición y opacidad.
- **M3. Sin repetición.** Nada se repite solo ni se anima en cada visita: ni cifras que cuentan desde cero ni barras que crecen al cargar.
- **M4. Sin bloqueo.** Se puede pulsar mientras algo se mueve. Con movimiento reducido queda el cambio, sin desplazamiento.

## 8. Ayuda

La ayuda se agrega por grados. Se pasa al siguiente cuando el anterior no alcanza, y una pantalla confusa se corrige antes de explicarla.

| Situación | Ayuda | Ejemplo |
| --- | --- | --- |
| El rótulo basta | Ninguna | "Buscar cliente" |
| Un control tiene un efecto que no se ve | Una línea junto al control | "También cambia las 3 órdenes abiertas" |
| Un control está deshabilitado | Motivo a su lado (I4) | "Falta elegir un cliente" |
| Un panel tiene muchos ajustes con efectos que no se ven | Un "?" junto a cada rótulo que lo necesita, sin párrafo debajo | "Agrupar categorías" y su "?" |
| Aparece un término del oficio | Subrayado punteado, con la definición al pulsarlo | "Margen: precio menos costo, sobre el precio" |
| Una cifra sale de varias operaciones | La cuenta completa en su detalle, como un recibo: concepto, cantidad por precio e importe | "Mano de obra, 2 h × 40, 80" |
| La cuenta tiene tasas, topes o condiciones, o la revisa gente nueva | Además, "Explicar el cálculo" por pasos, con los números del caso y sin los pasos en cero | "Pasó la meta, así que la tasa sube de 3 % a 4 %" |
| La pantalla relaciona varias zonas o tiene un orden de uso | Recorrido guiado desde el botón "?" | "Ver cómo funciona" |
| El concepto consiste en un cambio | Explicación animada por pasos | Un reparto que se recalcula al sumar una persona |

Un globo de ayuda se abre con clic o Enter y se cierra con otro clic, con Esc o al pulsar fuera. No se abre al pasar el cursor.

### Pantallas con botón "?"

Lleva "?" la pantalla que cumple dos o más condiciones:

1. Tiene tres o más zonas que dependen entre sí, como filtros, lista, panel y gráfico.
2. El trabajo sigue etapas o un orden.
3. Muestra cifras que salen de varias operaciones, o una visualización poco común.
4. Una acción tiene efecto en otra pantalla.
5. Se usa una vez al mes o menos, o la abre gente nueva con frecuencia.
6. Tiene gestos o atajos que no se ven.

No lo llevan una lista simple, un formulario con rótulos claros, un ajuste de un solo valor ni una pantalla de acceso. Un "?" en todas las pantallas termina ignorado.

### Recorrido guiado

- **A1. A pedido.** El recorrido se abre cuando la persona lo pide, nunca por su cuenta. En la primera visita, un globo unido al botón "?" de la pantalla de inicio lo ofrece una vez, con "Ahora no", y recuerda la respuesta. Un recorrido abierto por la persona se completa el doble de veces que uno que aparece solo, y leer un tutorial antes de empezar no mejora el resultado (Chameleon, 2025, y Nielsen Norman Group, 2020).
- **A2. Lugar fijo.** Icono "?" y texto "Ver cómo funciona", en el extremo derecho del encabezado de toda pantalla que lo tenga. En un encabezado angosto queda el icono, con su nombre accesible.
- **A3. Tres a seis pasos.** Cada paso señala un elemento real, con un título que lo nombra y una o dos oraciones: para qué sirve y qué se hace ahí. No repite el rótulo. El primero ubica a la persona y el último señala la acción con que se empieza.
- **A4. Resalte que se desplaza.** El resto de la pantalla se atenúa y el resalte viaja de una zona a la siguiente. Ese movimiento muestra la relación entre las partes y es la razón de animarlo.
- **A5. Control de la persona.** "Paso 2 de 5", "Anterior", "Siguiente", "Terminar", cierre a la vista, Esc y flechas del teclado. Al cerrar, el foco vuelve al "?". El recorrido no ejecuta acciones ni cambia datos.
- **A6. Pasos como datos.** Los textos están en un archivo y cada paso apunta a un atributo `data-ayuda`. Un paso cuyo elemento no está a la vista se omite, y la comprobación (anexo D) falla si falta uno previsto.

### Explicación animada

- **A7. Conceptos que son un cambio.** Sirve para una operación que se arma por partes, un mismo elemento que pasa de una vista a otra, un recorrido por etapas o el azar. Una definición, una lista o un rótulo no la necesitan.
- **A8. Pasos detenidos.** Una idea, de tres a seis pasos de 1 a 2 segundos. Empieza al pulsar, se detiene en cada paso y permite retroceder y repetir. Cada paso se entiende como imagen fija, y así se muestra con movimiento reducido.
- **A9. Continuidad del objeto.** El mismo elemento conserva color, forma y escala. Se mueve una cosa a la vez y el texto aparece cuando el movimiento termina. Los números son los del caso abierto o los de un ejemplo que se anuncia.
- **A10. Contenido desde el inicio.** La cuenta y su resultado están a la vista antes del primer paso y el texto de los pasos no los tapa. Lo que todavía no se explica queda atenuado y legible. Una barra gris vacía parece una carga.
- **A11. Dibujo en función del avance.** `dibujar(avance)` recibe un número de 0 a 1 y produce siempre la misma imagen. Así se puede retroceder, probar e imprimir.
- **A12. Datos registrados.** La explicación de un caso real usa lo que quedó guardado de ese caso. No repite el azar, y un paso sin registro se declara en lugar de dibujar uno supuesto.

## 9. Textos

En español se aplica `criterio-redaccion` si está disponible. En cualquier caso:

- **T1. Rótulos que nombran.** Un título es un sustantivo y un botón lleva un verbo con su objeto: "Órdenes por entregar", "Registrar pago".
- **T2. Una palabra por concepto.** El glosario define el nombre y las variantes que no se usan. Una comprobación las busca en pantalla.
- **T3. Texto necesario.** Si al quitar una frase no se pierde un dato, una consecuencia o una decisión, sobra. Un título no lleva una descripción que lo repite.
- **T4. Tono de trabajo.** Sin eslóganes, signos de admiración, emojis ni términos del código. Un aviso dice la causa y la salida.
- **T5. Cifras completas.** Valor, unidad y base, con el número concordado: "1 orden", "2 órdenes". Fechas con el mes en letras: "11 dic".

| En lugar de | Escribir |
| --- | --- |
| Bienvenido a tu espacio de órdenes | Órdenes |
| ¡Listo! Todo salió bien | Pago registrado |
| Ha ocurrido un error inesperado | No se pudo guardar: sin conexión. El texto se conserva. Reintentar |
| ¿Estás seguro? | Borrar la orden 128 y sus 3 repuestos |

## 10. Construcción y comprobación

Orden para una app nueva. En una app de una pantalla se omiten el manifiesto y la ayuda.

1. Decisiones previas, identidad y glosario.
2. Tokens y piezas base. Con varios módulos, también una página de muestra con todos sus estados.
3. Manifiesto y pantallas vacías con su dirección.
4. Dominio con pruebas y datos inventados que incluyen casos extremos: cero, uno, muchos, nombres largos y campos vacíos.
5. Una pantalla completa de punta a punta: carga, vacío, error, edición, deshacer y teclado. En una app híbrida, en sus dos composiciones.
6. Revisión visual de esa pantalla. Lo que se corrige pasa a la pieza base.
7. Las demás pantallas.
8. Ayuda, cuando las pantallas ya no cambian de forma.

- **C1. Comprobaciones ejecutables.** Una regla que importa se convierte en una prueba que falla con el lugar y el número. Antes de confiar en ella se la ve fallar una vez con un caso malo. En una app existente se parte del conteo actual, que solo puede bajar. El anexo D cubre desborde, texto cortado, contraste, nombres, motivos, tamaños, título, diálogos fuera de la ventana, recorridos y consola, también en los estados que se abren al pulsar.
- **C2. Revisión visual.** Pasar las pruebas no dice cómo se ve. Se captura cada pantalla en los tamaños de su tipo de app (2), con pocos datos, muchos y ninguno. Cada captura se mira entera y ampliada, y se corrige lo peor. Van dos rondas, y en la segunda revisa alguien que no sabe qué cambió.
- **C3. Causa del defecto.** Se busca cuándo empezó y qué lo produce. Si vuelve después de dos arreglos, se cambia el diseño de la pieza. Una corrección de la persona se aplica a todos los casos iguales y queda como prueba o como regla.
- **C4. Informe de entrega.** Se dice qué quedó hecho, qué quedó débil y qué no se comprobó, por ejemplo en Safari, en Windows o en un teléfono real.

## 11. Lista de entrega

| Tema | Comprobación |
| --- | --- |
| Alcance | Está todo lo pedido, y lo no pedido solo se nombra (Proporción) |
| Tarea | Cada pantalla tiene su frase y pasa la prueba de tres segundos (L1, I1) |
| Dirección | Recargar y volver atrás conservan pestaña, filtros y panel (I9) |
| Cifras | Un nombre tiene un solo valor en toda la app, con base, periodo y su cuenta a la vista (L3, 8) |
| Guardado | Cerrar justo después de escribir no pierde nada, y "Guardado" es cierto (L4, L8) |
| Reversión | Lo reversible ofrece "Deshacer" y lo irreversible nombra su consecuencia (L6) |
| Estados | Carga, vacío, sin resultados, error y deshabilitado con motivo (I3 a I7) |
| Orden | Bordes comunes, una acción principal, sin saltos al cargar (O1, O4, O5) |
| Identidad | Con el nombre tapado, la app se reconoce (V1) |
| Aspecto | Sin valores a mano, sombras de adorno ni franjas laterales (V2, V4) |
| Teclado | Una tarea completa sin ratón, con foco visible (I12) |
| Dispositivos | Tamaños de su tipo de app sin desborde ni texto cortado, y cada tarea completa en su dispositivo principal (2, O8, I13) |
| Ayuda | "?" solo donde corresponde, con todos sus pasos (8) |
| Textos | Sin relleno, sin variantes del glosario, sin términos del código (9) |

## Anexos: piezas de partida

Código probado y sin dependencias. No hace falta volver a escribirlo. Esta orden lo copia a la carpeta actual, un archivo por bloque:

```bash
awk '/^```/{f=""} f{print > f} $2=="archivo:"{f=$3}' <carpeta del skill>/SKILL.md
```

### Anexo A. Tokens

Los tres primeros grupos se cambian por los de la identidad. Los pares de texto y fondo cumplen el contraste de V7.

```css
/* archivo: tokens.css */
:root {
  color-scheme: light;
  /* Identidad: lo único que cambia de una app a otra */
  --marca: #1f4e8c;  --marca-fondo: #e7eef8;  --sobre-marca: #ffffff;
  --letra: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  /* Superficies, líneas y tintas */
  --fondo: #f4f5f7;  --superficie: #ffffff;  --superficie-2: #eceff3;
  --linea: #dde1e7;  --linea-control: #808997;
  --tinta: #1b2129;  --tinta-2: #4a5460;  --tinta-3: #5f6977;
  /* Estados: siempre con icono y palabra */
  --bien: #166534;  --bien-fondo: #e4f4ea;
  --atencion: #7a4a06;  --atencion-fondo: #fdf3d7;
  --peligro: #b42318;  --peligro-fondo: #fdecea;
  --dato: #2f6fb5;  --dato-apoyo: #b7c3d1;
  /* Escalas */
  --e-1: 4px; --e-2: 8px; --e-3: 12px; --e-4: 16px; --e-5: 20px; --e-6: 24px; --e-7: 32px; --e-8: 40px; --e-9: 48px;
  --t-nota: 12px; --t-apoyo: 13px; --t-cuerpo: 15px; --t-seccion: 17px; --t-titulo: 22px; --t-cifra: 28px;
  --r-1: 6px; --r-2: 8px; --r-3: 12px; --r-4: 16px; --r-capsula: 999px;
  --alto-compacto: 28px; --alto-control: 36px; --alto-toque: 44px;
  --sombra-flotante: 0 1px 3px rgb(15 23 42 / .08), 0 12px 32px rgb(15 23 42 / .14);
  --m-pulsar: 120ms; --m-estado: 200ms; --m-panel: 300ms;
  --curva-entra: cubic-bezier(.23, 1, .32, 1);
}
@media (pointer: coarse) { /* app híbrida: tamaño del dedo, y 16 px por el iPhone */
  :root { --alto-compacto: var(--alto-toque); --alto-control: var(--alto-toque); }
  :root :is(input, select, textarea) { font-size: max(16px, 1em); }
}
@media (prefers-reduced-motion: reduce) { :root { --m-pulsar: 1ms; --m-estado: 1ms; --m-panel: 1ms; } }
:focus-visible { outline: 2px solid var(--marca); outline-offset: 2px; }
```

### Anexo B. Manifiesto de navegación

Un archivo sin interfaz con la lista de destinos, cada uno con `id`, `nombre`, `ruta`, `icono`, `grupo`, `diario`, `alias` y `recorrido`, y otra de direcciones retiradas. Las pruebas comprueban identificadores y rutas sin repetir, redirecciones que llegan a un destino y búsqueda por alias y sin tildes.

### Anexo C. Recorrido y explicación por pasos

El botón "?" lleva `data-recorrido="ordenes"` y `data-pasos="3"`, la cantidad de pasos que siempre están a la vista. Cada zona lleva `data-ayuda="etapas"`. Con React se llama a la misma función, y las librerías de recorridos aceptan los mismos datos.

```js
// archivo: ayuda.js
// Los recorridos son datos: cada paso señala un elemento con data-ayuda
export const RECORRIDOS = {
  ordenes: [
    { en: "etapas", titulo: "Etapas de la orden", texto: "Cada orden pasa por cuatro etapas. Pulsa una para ver solo esas órdenes." },
    { en: "lista", titulo: "Órdenes por atender", texto: "Las que vencen antes van primero. Al pulsar una fila se abre su detalle a la derecha." },
    { en: "total", titulo: "Total por cobrar", texto: "Suma repuestos y mano de obra, y resta el adelanto." },
  ],
};
const aLaVista = (en) => [...document.querySelectorAll(`[data-ayuda="${en}"]`)].find((e) => e.getClientRects().length);

export function iniciarRecorrido(pasos = []) {
  const lista = pasos.filter((p) => aLaVista(p.en)), m = 8;
  if (!lista.length) return;
  const d = document.createElement("dialog");
  d.className = "recorrido";
  d.setAttribute("aria-labelledby", "recorrido-titulo");
  d.innerHTML = `<div class="recorrido__foco"></div>
    <section class="recorrido__globo">
      <div aria-live="polite"><h2 id="recorrido-titulo"></h2><p></p></div>
      <footer><span></span><button type="button" data-ir="-1">Anterior</button><button type="button" data-ir="1"></button></footer>
      <button type="button" class="recorrido__cerrar" aria-label="Cerrar la ayuda">×</button>
    </section>`;
  const $ = (s) => d.querySelector(s);
  const [foco, globo, atras, sigue] = [$(".recorrido__foco"), $(".recorrido__globo"), $('[data-ir="-1"]'), $('[data-ir="1"]')];
  let i = 0;
  const ubicar = () => {
    const r = aLaVista(lista[i].en)?.getBoundingClientRect(), alto = globo.offsetHeight, ancho = globo.offsetWidth;
    if (!r) return;
    const x1 = Math.max(4, r.left - m), y1 = Math.max(4, r.top - m), x2 = Math.min(innerWidth - 4, r.right + m), y2 = Math.min(innerHeight - 4, r.bottom + m);
    Object.assign(foco.style, { left: `${x1}px`, top: `${y1}px`, width: `${x2 - x1}px`, height: `${y2 - y1}px` });
    const x = Math.max(m, Math.min(x1, innerWidth - ancho - m)), y = Math.max(m, Math.min(y1, innerHeight - alto - m));
    const cabe = ([a, b]) => a >= m && b >= m && a + ancho <= innerWidth - m && b + alto <= innerHeight - m;
    const lugares = [[x, y2 + m], [x, y1 - m - alto], [x2 + m, y], [x1 - m - ancho, y]]; // debajo, encima, derecha, izquierda
    const [gx, gy] = lugares.find(cabe) ?? [x, innerHeight - alto - m];
    Object.assign(globo.style, { left: `${gx}px`, top: `${gy}px` });
  };
  const mostrar = (n) => {
    if (n >= lista.length) return d.close();
    i = Math.max(0, n);
    const el = aLaVista(lista[i].en);
    el?.scrollIntoView({ block: el.offsetHeight > innerHeight * 0.6 ? "start" : "center" });
    $("h2").textContent = lista[i].titulo;
    $("p").textContent = lista[i].texto;
    $("footer span").textContent = `Paso ${i + 1} de ${lista.length}`;
    atras.style.visibility = i ? "visible" : "hidden";
    sigue.textContent = i === lista.length - 1 ? "Terminar" : "Siguiente";
    ubicar();
    if (!i) sigue.focus();
  };
  d.addEventListener("click", (e) => {
    if (e.target.closest(".recorrido__cerrar")) d.close();
    const ir = e.target.closest("[data-ir]");
    if (ir) mostrar(i + Number(ir.dataset.ir));
  });
  d.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") mostrar(i + 1); if (e.key === "ArrowLeft") mostrar(i - 1); });
  addEventListener("resize", ubicar);
  d.addEventListener("close", () => { removeEventListener("resize", ubicar); d.remove(); }); // el foco vuelve solo al botón "?"
  document.body.append(d);
  d.showModal();
  mostrar(0);
}
```

La escena de una explicación ya está en la página, con la cuenta completa. `explicar` agrega debajo el texto y los botones.

```js
// archivo: explicacion.js
// dibujar(avance) produce siempre la misma imagen para el mismo avance, de 0 a 1
export const tramo = (avance, desde, hasta) => Math.max(0, Math.min(1, (avance - desde) / (hasta - desde)));

export function explicar(caja, pasos, dibujar, alTerminar) { // pasos: [{ titulo, texto, hasta }], el último con hasta: 1
  const quieto = matchMedia("(prefers-reduced-motion: reduce)");
  const pie = Object.assign(document.createElement("div"), { className: "explicacion__pie" });
  pie.innerHTML = `<header><h3></h3><span></span></header><p aria-live="polite"></p>
    <footer><button type="button" data-ir="-1">Anterior</button><button type="button" data-ir="0">Repetir</button><button type="button" data-ir="1"></button></footer>`;
  caja.append(pie);
  const $ = (s) => pie.querySelector(s), fin = (n) => pasos[n]?.hasta ?? 0;
  $("p").style.minHeight = `${Math.max(...pasos.map((x) => { $("p").textContent = x.texto; return $("p").offsetHeight; }))}px`; // los botones no cambian de lugar entre pasos
  let i = 0, cuadro;
  const ir = (n, desde) => {
    if (n >= pasos.length) return alTerminar?.();
    i = Math.max(0, n);
    $("h3").textContent = pasos[i].titulo;
    $("p").textContent = "";
    $("header span").textContent = `Paso ${i + 1} de ${pasos.length}`;
    $('[data-ir="-1"]').style.visibility = i ? "visible" : "hidden";
    $('[data-ir="1"]').textContent = i === pasos.length - 1 ? "Terminar" : "Siguiente";
    cancelAnimationFrame(cuadro);
    const inicio = performance.now();
    const mover = (ahora) => {
      const t = quieto.matches ? 1 : tramo(ahora, inicio, inicio + 1200);
      dibujar(desde + (fin(i) - desde) * (1 - (1 - t) ** 3));
      if (t < 1) cuadro = requestAnimationFrame(mover);
      else $("p").textContent = pasos[i].texto; // el texto aparece cuando el movimiento termina
    };
    mover(inicio);
  };
  pie.addEventListener("click", (e) => {
    const sentido = Number(e.target.closest("[data-ir]")?.dataset.ir ?? NaN);
    if (Number.isNaN(sentido)) return;
    ir(i + sentido, sentido < 0 ? fin(i) : fin(i + sentido - 1));
    if (sentido < 0 && !i) $('[data-ir="1"]').focus(); // "Anterior" acaba de ocultarse
  });
  ir(0, 0);
  $('[data-ir="1"]').focus();
}
```

```css
/* archivo: ayuda.css */
.recorrido { position: fixed; inset: 0; width: 100vw; height: 100vh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: none; overflow: hidden; }
.recorrido::backdrop { background: none; }
.recorrido__foco { position: fixed; border-radius: var(--r-4); box-shadow: 0 0 0 200vmax rgb(15 23 42 / .5); transition: all var(--m-panel) var(--curva-entra); }
.recorrido__globo { position: fixed; box-sizing: border-box; width: min(380px, calc(100vw - 32px)); padding: var(--e-5); background: var(--superficie); color: var(--tinta); border-radius: var(--r-4); box-shadow: var(--sombra-flotante); transition: all var(--m-panel) var(--curva-entra); }
.recorrido__cerrar { position: absolute; top: var(--e-2); right: var(--e-2); }
:is(.recorrido, .explicacion__pie) :is(h2, h3) { margin: 0 var(--e-7) var(--e-2) 0; font-size: var(--t-seccion); font-weight: 600; }
:is(.recorrido, .explicacion__pie) p { margin: 0; line-height: 1.5; color: var(--tinta-2); }
:is(.recorrido, .explicacion__pie) span { font-size: var(--t-apoyo); color: var(--tinta-3); }
:is(.recorrido, .explicacion__pie) footer { display: flex; align-items: center; justify-content: flex-end; gap: var(--e-2); margin-top: var(--e-4); }
.recorrido footer span { margin-right: auto; }
.explicacion__pie header { display: flex; align-items: baseline; justify-content: space-between; }
```

### Anexo D. Comprobación en el navegador

Necesita Playwright. `HIBRIDA` elige los tamaños según el tipo de app (2). Se le pasan todas las pantallas, los paneles y los estados que se abren al pulsar. Antes de medir espera a que haya un H1, a que ninguna zona lleve `aria-busy` y a que termine el movimiento. Termina con código 1 si hay fallas.

```js
// archivo: revisar.mjs
// node revisar.mjs http://localhost:5173 / "/ordenes?orden=12" "/ordenes >> text=Nueva orden"
// Lo que sigue a ">>" se pulsa antes de medir
import { chromium } from "playwright"; // una app híbrida se revisa además con webkit, el motor de Safari
const [base, ...rutas] = process.argv.slice(2);
const HIBRIDA = true; // false en una app solo para computadora
const TAMANOS = [[1024, 600], [1440, 900], [1920, 1080], ...(HIBRIDA ? [[360, 780, "dedo"], [820, 1180, "dedo"]] : [])];
const VETADAS = []; // variantes del glosario y términos del código que no van en pantalla

function medir() {
  const fallas = [];
  const falla = (regla, el, extra = "") => fallas.push(`${regla}: ${el ? `<${el.localName}> "${String(el.textContent.trim() || el.ariaLabel || el.className).replace(/\s+/g, " ").slice(0, 40)}"` : ""} ${extra}`.trim());
  const raiz = document.querySelector("dialog[open], [aria-modal=true]") ?? document.body;
  const todos = [...raiz.querySelectorAll("*")].filter((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getClientRects().length);
  const lienzo = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
  const rgb = (c) => { // cualquier formato de color de CSS
    lienzo.clearRect(0, 0, 1, 1); lienzo.fillStyle = c; lienzo.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = lienzo.getImageData(0, 0, 1, 1).data;
    return { c: [r, g, b], a: a / 255 };
  };
  const luz = (c) => c.map((x) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
  const fondo = (e) => {
    const capas = [];
    for (; e; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.backgroundImage !== "none") return null;
      const f = rgb(s.backgroundColor);
      if (f.a) capas.push(f);
      if (f.a === 1) break;
    }
    return capas.reverse().reduce((b, f) => b.map((x, i) => f.c[i] * f.a + x * (1 - f.a)), [255, 255, 255]);
  };
  const dedo = matchMedia("(pointer: coarse)").matches;
  const sobra = document.documentElement.scrollWidth - document.documentElement.clientWidth, titulos = todos.filter((e) => e.tagName === "H1").length;
  if (sobra > 1) falla("Desborde horizontal", null, `${sobra} px`);
  if (titulos !== 1 && raiz === document.body) falla("Un solo H1", null, `hay ${titulos}`);
  for (const e of document.querySelectorAll("dialog[open], [aria-modal=true], :popover-open")) {
    const r = e.getBoundingClientRect(), fuera = Math.round(Math.max(-r.left, -r.top, r.right - innerWidth, r.bottom - innerHeight));
    if (r.height && fuera > 1) falla("Sale de la ventana", e, `${fuera} px`);
  }
  for (const e of todos) {
    const s = getComputedStyle(e), r = e.getBoundingClientRect();
    const oculto = r.width < 2 || r.height < 2 || /inset\((50|100)%/.test(s.clipPath); // solo para lectores de pantalla
    const texto = !oculto && !e.closest("[aria-hidden=true], math") && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    const control = e.matches("button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=switch], [role=tab]");
    if (!oculto && !control && !e.title && ["hidden", "clip"].includes(s.overflowX) && e.scrollWidth > e.clientWidth + 1) falla(texto ? "Texto cortado" : "Contenido recortado", e, `${e.scrollWidth - e.clientWidth} px`);
    if (texto) {
      if (parseFloat(s.fontSize) < 12) falla("Texto menor de 12 px", e, s.fontSize);
      const f = fondo(e), t = rgb(s.color);
      if (f && !e.closest(":disabled")) {
        const [x, y] = [luz(t.c.map((v, i) => v * t.a + f[i] * (1 - t.a))), luz(f)].sort((a, b) => b - a), k = (x + 0.05) / (y + 0.05);
        if (k < (parseFloat(s.fontSize) >= 24 ? 3 : 4.5)) falla("Contraste bajo", e, k.toFixed(1));
      }
    }
    if (!control || oculto) continue;
    const nombre = [e.textContent, e.ariaLabel, e.getAttribute("aria-labelledby"), e.title].some((x) => x?.trim()) || e.labels?.length || e.querySelector("img[alt]:not([alt=''])");
    if (!nombre) falla("Control sin nombre", e, e.outerHTML.slice(0, 60));
    if (e.matches(":disabled") && !e.title && !e.getAttribute("aria-describedby")) falla("Deshabilitado sin motivo", e);
    const caja = (e.matches("input") && e.closest("label")?.getBoundingClientRect()) || r, area = getComputedStyle(e, "::after"); // su rótulo o un ::after amplían la zona que responde
    const [w, h] = ["width", "height"].map((d) => Math.round(Math.max(r[d], caja[d], area.position === "absolute" ? parseFloat(area[d]) || 0 : 0)));
    if (s.display !== "inline" && Math.min(w, h) < (dedo ? 44 : 24)) falla("Control pequeño", e, `${w}x${h}`);
    if (dedo && e.matches("select, textarea, input") && !/checkbox|radio|range|color|button|submit/.test(e.type) && parseFloat(s.fontSize) < 16) falla("Campo con letra menor de 16 px", e, s.fontSize);
  }
  return [...new Set(fallas)];
}

// Espera 3 segundos como máximo
const asentar = (pagina) => pagina.waitForFunction(() => document.querySelector("h1") && !document.querySelector("[aria-busy=true]")
  && !document.getAnimations().some((a) => a.playState === "running" && a.effect?.getComputedTiming().endTime < Infinity), null, { timeout: 3000 }).catch(() => {});

async function revisarRecorrido(pagina) { // cada paso encuentra su elemento y el globo cabe sin taparlo
  const boton = pagina.locator("[data-recorrido]:visible").first(), pie = pagina.locator(".recorrido footer span"), fallas = [];
  if (!(await boton.count()) || (await boton.evaluate((e) => e.closest("[inert]") || document.querySelector("dialog[open]")))) return fallas;
  const previstos = Number(await boton.getAttribute("data-pasos"));
  await boton.click({ timeout: 1000 }).catch(() => fallas.push('El botón "?" no responde'));
  const vistos = Number((await pie.innerText({ timeout: 1000 }).catch(() => "0")).match(/\d+$/)[0]);
  if (vistos < previstos) fallas.push(`Recorrido incompleto: ${vistos} de ${previstos} pasos`);
  await asentar(pagina);
  if (vistos) fallas.push(...(await pagina.evaluate(medir)));
  for (let i = 1; i <= vistos; i++) {
    await asentar(pagina);
    const [fuera, tapa] = await pagina.evaluate(() => {
      const [g, f] = [".recorrido__globo", ".recorrido__foco"].map((s) => document.querySelector(s).getBoundingClientRect());
      const cruce = Math.max(0, Math.min(g.right, f.right) - Math.max(g.left, f.left)) * Math.max(0, Math.min(g.bottom, f.bottom) - Math.max(g.top, f.top));
      return [g.left < 0 || g.top < 0 || g.right > innerWidth || g.bottom > innerHeight, cruce > f.width * f.height / 2];
    });
    if (fuera || tapa) fallas.push(`Recorrido, paso ${i}: el texto ${fuera ? "sale de la ventana" : "tapa lo que señala"}`);
    await pagina.locator('.recorrido [data-ir="1"]').click();
  }
  return fallas;
}

const navegador = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] }); // la barra de desplazamiento ocupa espacio, como en Chrome para Windows
const salida = await Promise.all(TAMANOS.map(async ([width, height, tactil]) => {
  const movil = tactil === "dedo", lineas = [];
  const contexto = await navegador.newContext({ viewport: { width, height }, hasTouch: movil, isMobile: movil, reducedMotion: "reduce" });
  for (const ruta of rutas) {
    const pagina = await contexto.newPage(), errores = [];
    pagina.on("pageerror", (e) => errores.push(`Error en consola: ${e.message}`));
    pagina.on("console", (m) => m.type() === "error" && errores.push(`Error en consola: ${m.text()}`));
    const [direccion, ...pulsar] = ruta.split(" >> "), fallas = [];
    await pagina.goto(base + direccion);
    await pagina.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {}); // sigue aunque una petición no responda
    await asentar(pagina);
    for (const p of pulsar) {
      await pagina.locator(p).first().click({ timeout: 2000 }).catch(() => fallas.push(`No se pudo pulsar ${p}`));
      await asentar(pagina);
    }
    fallas.push(...(await pagina.evaluate(medir)));
    const texto = await pagina.locator("body").innerText();
    fallas.push(...VETADAS.filter((v) => new RegExp(`(?<!\\p{L})${v}(?!\\p{L})`, "iu").test(texto)).map((v) => `Término vetado: "${v}"`));
    fallas.push(...(await revisarRecorrido(pagina)), ...errores);
    lineas.push(...fallas.map((f) => `${width} ${ruta}  ${f}`));
    await pagina.close();
  }
  return lineas;
}));
await navegador.close();
const lineas = salida.flat();
console.log(lineas.join("\n") || `Sin fallas en ${rutas.length} vistas y ${TAMANOS.length} tamaños`);
process.exitCode = lineas.length ? 1 : 0;
```
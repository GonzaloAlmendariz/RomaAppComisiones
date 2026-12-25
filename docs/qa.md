# RomaApp: control de calidad

Un criterio sin gate se
degrada: si importa, es un script que falla con número.

## Cómo se corren

```bash
npm run check        # build + tests de dominio + gate estático de tokens
npm run dev          # en otra terminal: la app con datos de demostración
npm run qa           # los ocho gates en el navegador, con resumen
npm run qa:carga     # tiempos de carga sobre el build de producción
npm run qa:web       # versión web, con «npm run web:local -- --limpio» en otra terminal
```

Cada gate acepta `--ruta <id>`, `--json`, `--ancho N --alto N`. Salidas: 0 verde,
1 hallazgos, 2 sin servidor o sin navegador. Corren con Playwright contra el
servidor de desarrollo, con datos de demostración, movimiento reducido y
espera de reposo antes de medir. Nunca contra datos reales.

Rutas medidas (`scripts/qa/comun.mjs`): todas las del contrato de navegación
más escenarios que solo existen al interactuar: detalle de una venta abierto,
ficha de vendedor (liquidación, ventas, retirado), periodo cerrado y los cinco
paneles de edición. Los gates de choques y diálogos miden en 1440×900 y 1180×720.
Cada pantalla del menú se mide además sin ventas (`sin-ventas-*`) y con un periodo entre dos años (`entre-anios-*`),
que tiene el nombre más largo. Con esos escenarios, `qa:choques` busca texto que se sale por arriba o por abajo de su caja y
rótulos cortados en un gráfico, y `qa:orden`, columnas que terminan a distinta altura y tablas vacías que no lo dicen.

## Gates

| Gate | Qué exige | Antes | Ahora | Prueba mutante |
|---|---|---|---|---|
| `check:tokens` (estático) | sin `#hex`, `px` > 2, `rem`, `ms` ni tokens indefinidos en CSS; sin tamaños numéricos en JSX (gráficos) | 0 en CSS; los gráficos no se revisaban | 0 | `width={76}` en un gráfico: falla |
| `qa:choques` | piezas que se pisan, texto que se sale o se corta, texto recortado por un contenedor que oculta, texto fuera de su tarjeta, estrujado, control fuera de la ventana, tabla más ancha que su región, scroll horizontal | 22 | 0 (6 016 piezas) | rótulos de nivel sin separar: 3 choques |
| `qa:estetica` | radios en la escalera, sombras que son tokens, cajas elevadas anidadas, alturas de control en la escalera, contraste WCAG sobre el fondo compuesto, iconos 3:1 | 16 | 0 (2 416 textos) | radio 7 px, texto gris claro y botón de 33 px: fallan los tres |
| `qa:dialogos` | foco inicial en el primer campo, botón principal alcanzable, errores con texto, deshabilitados con motivo, cierre con Esc | 8 | 0 (10 aperturas) | sin foco automático: falla foco y Esc |
| `qa:jerga` | palabras vetadas del glosario en texto, nombres accesibles, placeholders y tooltips. No mide los nombres de columna ni los ejemplos de un archivo (`data-dato-archivo`), que se escriben como en el Excel | 2 | 0 (3 083 textos) | «ítems» en el Inicio: falla |
| `qa:textos` | separadores sueltos («·», «—», «→», «…»), punto y coma, comillas angulares o inglesas y valores rotos (undefined, NaN, null) | 0 | 0 | «·» en el Inicio: falla |
| `qa:usabilidad` | tablas de 5 o más filas ordenables, deshabilitados con motivo, destructivos con estilo de peligro, marcas de color con nombre, un título por pantalla | 2 | 0 | «Excluir venta» sin estilo de peligro: falla |
| `qa:datos` | en la hora de Lima: la carga reconoce nuevas, cambiadas, repetidas y ausentes; conserva correcciones; nada se pierde al recargar; dos ventanas no se pisan; un fallo de escritura se avisa y se reintenta; la copia se restaura; la lista inicial quita el recargo y separa las dos comisiones; las reglas por confirmar se anuncian donde hay montos; el Excel de reportes abre, trae una hoja por vendedor y anuncia las reglas por confirmar; un periodo vacío abre sin valores rotos | no existía | 0 (51 comprobaciones) | leer las fechas de Excel en hora local: falla |
| `qa:copias` | la copia automática se configura desde el aviso del Inicio y escribe las ventas; sin permiso se dice y se reanuda; tras borrar los datos del navegador se recuperan; restaurar conserva antes lo actual, en la carpeta o como descarga; las copias sueltas, el Excel cargado y los reportes quedan en su carpeta; las reglas y los montos a medias se conservan, y la copia devuelve los borradores y el perfil. El selector de carpetas se reemplaza por una carpeta interna del navegador | no existía | 0 (21 comprobaciones) | restaurar sin conservar lo actual: falla |
| `qa:recuperacion` | unos datos de una versión posterior, un periodo dañado o la pieza general ausente se dicen y no se reemplazan; una copia cortada se rechaza; una copia completa recupera la app y aparta lo dañado; si el navegador borra los datos con la app abierta, se vuelve a guardar todo | no existía | 0 (9 comprobaciones) | la versión anterior de la app: falla |
| `qa:cierre` | del último caso revisado al cierre: el envío a visto bueno, una consulta, el aviso cuando un total cambia, el cierre bloqueado mientras falte algo, los montos fijos tras recargar y cambiar la ficha de un vendedor, y la reapertura. También los avisos previos: visto bueno de un vendedor mientras a otro le falta revisar, cuotas, saldos y pagos por confirmar, y la diferencia de un periodo cerrado | no existía | 0 (23 comprobaciones) | volver a calcular un periodo cerrado: falla |
| `qa:movimiento` | ocho acciones de uso diario tienen respuesta animada y terminan; al abrir una pantalla las cifras ya están completas; al guardar, la causa se mueve antes que el total y termina en menos de 1 s; con movimiento reducido nada se desplaza; con el procesador 6 veces más lento la mediana no pasa de 34 ms por cuadro | 7 | 0 | la versión anterior de la app: 7 hallazgos |
| `qa:orden` | la barra de una lista en una fila y con controles del mismo alto; montos sin texto en medio y alineados con su título; contenido en el borde de su tarjeta; cifras y gráficos de una fila a la misma altura; "Ver recorrido" siempre en el mismo lugar. En 1180, 1440 y 1920 px | sin medir | 0 (87 vistas) | una columna de gráfico entre dos montos: falla |
| `qa:revision` | en el mes de práctica: las ventas bajo el precio real, las devoluciones y las posibles Provis se aceptan juntas y se pueden deshacer; un cliente con ventas excluidas se confirma o se excluye; el motivo queda en la venta | sin medir | 0 (8 comprobaciones) | una acción que no cambia lo que dice: falla |
| `qa:guia` | la guía responde, pregunta o dice que no entendió; muestra cada tarea sobre los datos propios sin cambiarlos; cada tarea se recorre completa en el mes de práctica, señala su elemento y su texto cabe en la ventana; al hacer lo que pide el paso, avanza solo; un mes completo se revisa, se responde y se cierra; ni los datos guardados ni los borradores cambian, tampoco al recargar. En 1180 y 1440 px | sin medir | 0 (917 comprobaciones) | un paso sin su elemento: falla |
| `qa:carga` | ninguna tarea de más de 150 ms en la segunda carga, también con el volumen de un periodo real (unas 4 000 ventas) | sin medir | con volumen real 105–158 ms, intermitente en CI (170–187 ms); desde el 2026-09-29, 0–107 ms en local | tarea de 250 ms al cargar: falla |
| `qa:escritorio` | la app de escritorio lee un Excel, guarda las ventas y las muestra al cerrarla y volver a abrirla; al cerrar escribe la copia pendiente; la página no puede conectarse a internet ni abrir otra ventana | sin medir | 0 | una carpeta de datos distinta en cada apertura: falla |
| `qa:web` | dos laptops contra el servidor real en esta computadora: ingresar solo con un DNI permitido y su clave, ver en una lo que se guardó en la otra, trabajar sin internet, elegir entre dos versiones con copia de la otra, pasar un borrador, restaurar una copia en línea, exportar, ver y probar como soporte sin guardar, descargar el Excel original, ver un error de la otra laptop, recibir uno que no se pudo leer, reportar un problema y verlo resuelto, cambiar la clave desde la terminal, y que al cerrar sesión no quede nada legible. Necesita `npm run web:local -- --limpio` abierto | no existía | 0 (23 comprobaciones) | los borradores en el navegador y no en la cuenta: falla |

## Qué se corrigió al montar los gates

- Tablas: con la letra más grande no cabían. Ahora cada columna tiene
  prioridad y las secundarias se ocultan cuando falta ancho; el detalle
  completo sigue en el panel de cada fila.
- Por revisar a 1180 px: el panel de detalle ahora flota sobre la tabla en vez
  de dejarla sin espacio.
- Gráficos: los nombres largos del eje se parten en líneas sin pisarse, y todas
  sus medidas salen de los tokens.
- Contraste: las leyendas con valor cero usaban transparencia (3,1:1); ahora
  usan la tinta terciaria (4,5:1).
- Recta de precios: el rótulo ya no se dibuja dentro de la marca de color.
- Botones apagados: dicen por qué, a la vista («Aún no cambiaste nada»,
  «Primero elige el archivo», «Es la primera venta de la lista»).
- «Otras líneas» pasó a «Otras líneas de producto».
- Barra lateral: un solo indicador de la sección activa (antes había borde,
  raya y fondo superpuestos).

## Correcciones a los propios gates

Las pruebas mutantes encontraron dos gates que daban verde sin medir bien:

- `qa:choques` excluía los textos `aria-hidden`, que igual se ven: no detectaba
  los rótulos de nivel pisados. Ahora mide todo lo visible.
- `qa:jerga` usaba `\b`, que en JavaScript no reconoce letras con tilde: no
  detectaba «ítems». Ahora usa límites Unicode.

## Registro de datos (2026-12-24)

`qa:registro` recorre la corrección de una venta, una consulta con su
respuesta, dos cargas seguidas en las que cambia una venta ya revisada, seis archivos de un mismo día que se pliegan y se deshacen juntos, un vendedor sin ventas recientes que se confirma, el efecto de una lista en ventas ya revisadas y un precio que se deja fuera, una venta con dos versiones que espera la elección, una fila oculta y una venta ausente sobre las que ya se decidió, una lista de precios sin fecha clara y con dos columnas para el mismo monto, varios archivos con uno dañado y una fila que queda pendiente, una columna con otro nombre que se recuerda, una lista del periodo siguiente que se guarda, se propone al abrirlo y se quita completa, un precio corregido que la lista reemplazaría y una promoción citada en la venta, dos cargas que se deshacen y una que recupera lo ya revisado, un archivo repartido entre dos periodos, una venta que deja de figurar, el nombre del saludo, la bienvenida con su paso a la guía de uso, el registro de un vendedor desde la
revisión, la tabla de cuotas y descuentos con pegado, lo que devuelve "Deshacer", el paso a la venta siguiente, la cuota
del vendedor, la búsqueda y la ficha de un producto, la confirmación de un producto, la devolución de una venta revisada, la búsqueda de una venta por su documento, el primer día sin datos, la comparación con un Excel de comisiones, el uso con teclado y el orden de las tareas del Inicio.

## Pendiente y límites conocidos

- Solo tema claro: no hay tema oscuro.
- Censo sin gate: no hay paleta de comandos ni atajos de teclado.
- Los gates miden pantallas en reposo y con movimiento reducido; las
  animaciones las revisa `qa:movimiento`.
- En un equipo sin UTF-8, `qa:datos` recibe las descargas con el nombre "download" y falla en
  dos comprobaciones del nombre del archivo. Se corrige con `LC_ALL=C.UTF-8`.
- Falta la revisión por flujos con la persona que usará la app (sección 3 de
  revisores.md): ningún script reemplaza verla usar la demo 15 minutos.
- El workflow `.github/workflows/calidad.yml` queda listo para cuando el
  repositorio tenga remoto.

## Carga inicial en tareas cortas (2026-09-29)

`qa:carga` fallaba de forma intermitente en CI con el volumen de un periodo
real (170–187 ms, tope 150). La tarea larga no era la interfaz: generar los
datos de demostración de dos periodos (unas 8 000 ventas) tomaba unos 130 ms
en frío dentro de la misma tarea que montaba la app. Ahora la carga inicial
es asíncrona, como lo será desde el servidor: `cargarDatosIniciales()` arma
cada periodo en su propia tarea (`datosDemoPorPartes`) y la app se monta
después. Además, el lector de SIEERP solo reemplaza el espacio duro cuando
aparece y no recalcula la lista de columnas por fila. Un test asegura que
`datosDemoPorPartes` produce exactamente lo mismo que `datosDemo`.

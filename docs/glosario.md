# RomaApp: glosario

Palabras que usa la interfaz. Toda pantalla, botón, aviso y reporte usa la
palabra de la columna **Palabra elegida**. Las palabras vetadas no aparecen
en texto visible ni en nombres accesibles.

Estado: **propuesta, 2026-09-28**. Validar con la persona responsable del
proceso: si ella usa otra palabra, se cambia aquí y se aplica en toda la app.

## Conceptos del negocio

| Concepto | Palabra elegida | Vetadas | Motivo |
|---|---|---|---|
| Rango del 22 de un mes al 21 del siguiente | Periodo | mes, ciclo, corte | No coincide con el mes calendario; «mes» induce a error |
| Nombre de un periodo | «Del 22 de diciembre al 21 de enero» | «Ene-26», «2026-01» | Así lo escribe hoy el Excel y no deja dudas |
| Persona que vende | Vendedor | asesor, ejecutivo, agente, usuario | Palabra del requerimiento y del Excel |
| Identificador del vendedor | Código de vendedor | cdVend, ID | |
| Tienda en la que trabaja un vendedor | Local | sucursal, sede | Palabra de Gonzalo (2026-12-24). Un vendedor puede tener varios |
| Columna `PUNTO_DE_VENTA` de SIEERP | Punto de venta | | Es como SIEERP nombra un local. Un local puede tener varios |
| Una fila del archivo de SIEERP: un producto vendido | Venta | línea, línea de venta, ítem, registro, row, operación | Pedido del usuario (2026-09-28): lo que se revisa son ventas. Un documento puede agrupar varias ventas |
| Lo que un vendedor le vendió a un cliente en un día, en uno o varios documentos | Compra | operación, grupo, pedido | Es la unidad de la revisión: la lista, el panel lateral y la pantalla completa. Reúne varias ventas |
| La compra en una tabla, con una fila por producto y la suma al pie | Hoja de la compra | grilla, vista detallada | Se lee como el Excel de la encargada |
| Producto que se entrega sin cobrar y cubre el sobreprecio de la compra | Obsequio | regalo, cortesía | |
| Boleta, factura o nota de crédito | Documento | comprobante, ticket | |
| BV | Boleta | BV (solo como dato en tablas) | |
| FT | Factura | FT (solo como dato en tablas) | |
| NC | Nota de crédito | NC, devolución | La devolución es el hecho; la nota de crédito es el documento |
| Precio cobrado al cliente | Precio de venta | precio unitario, Precio | |
| Precio de referencia para la comisión | Precio real | PV, precio base, precio lista | Palabra del requerimiento |
| Piso de precio | Precio mínimo | precio piso, límite | |
| P1, P2, P3 de los comunicados | Precio mínimo (P1), Precio de tienda (P2), Precio público (P3) | P1, P2, P3 a secas | Las siglas solo se entienden con la nota al pie del comunicado |
| Pantalla con todos los productos | Catálogo de productos | Productos y precios, maestro | |
| Todo lo que se sabe de un producto | Ficha del producto | detalle, perfil | |
| Lista de precios con vigencia | Lista de precios | comunicado, tarifa | «Comunicado N° 61» se guarda como dato de origen |
| Comisión 1 y Comisión 2 | Comisión 1, Comisión 2 | C1, C2, COMI | Se mantienen porque así las conoce el equipo |
| (Precio de venta − precio real) × cantidad | Sobreprecio | SP, margen, diferencia | |
| Montos mínimos de venta del periodo | Cuota (nivel 1, nivel 2) | meta, objetivo, target, «cuota 1», «cuota 2» | El nivel se alcanza; la cuota es una sola |
| Porcentaje de la cuota alcanzado | Avance de cuota | cumplimiento, performance | |
| Días del periodo en que el vendedor trabajó | Días trabajados | días laborados, asistencia | La cuota baja en la misma proporción |
| Días de lunes a sábado con los que se puede contar la cuota | Días laborables | días hábiles, días útiles | |
| Cuota ajustada a los días trabajados | Cuota proporcional | cuota prorrateada, prorrata | |
| Nivel que se reconoce sin haberlo alcanzado | Nivel concedido (por consideración) | excepción, override, nivel forzado | Pide motivo y quién lo confirmó |
| Conjunto de listas del mismo tipo: liquidación, importados, exclusivos, general | Grupo | tipo, categoría, familia | Dentro de un grupo puede haber varias listas |
| Cada entrega de una lista de precios, por ejemplo «Lista 97» | Versión | edición, actualización, carga | Reemplaza a la anterior de la misma lista |
| Fecha desde la que rige una lista de precios | Rige desde | vigencia, fecha efectiva | «Vigencia» solo en el código |
| Monto extra por volumen | (no existe) | bono, incentivo, premio | La empresa no paga bonos |
| Venta con comisión propia, que no depende de la cuota | Venta Provis | PR, producto Provis | Se marca en cada venta. En las observaciones del Excel de entrega se escribe "PR", como en el Excel de la encargada |
| Venta que la app propone marcar como Provis | Posible Provis | sugerencia, candidata, predicción | La app propone y la persona confirma |
| Lo que se decidió antes en ventas del mismo producto y motivo | Decisiones anteriores | antecedentes, precedentes | |
| Lo que paga una venta Provis, hasta el máximo de la tarjeta | Comisión Provis | bono Provis | No lleva retención |
| Productos que se venden juntos con una sola comisión | Paquete | combo, promoción | La lista los trae con una celda de comisión compartida |
| Pago de la comisión Provis | Depósito en tarjeta Provis | PROVIS-DPST | Va aparte del total a pagar |
| Vendedor que no tiene una meta de ventas en el periodo | Sin cuota | CUOTA X | Gana la Comisión 1 por cada venta |
| Vendedor al que falta registrarle la cuota | Cuota pendiente | sin cuota | No es lo mismo que vender sin cuota |
| Resta al total del vendedor | Descuento | deducción, cargo | Celular, préstamo y similares |
| Resta por una falta | Penalidad | multa, sanción | |
| Porcentaje que se guarda del subtotal | Retención | RET, retenido | |
| Aumento del precio base por forma de pago | Recargo | factor, multiplicador | Rige con tarjeta y Cálidda |
| Regla o dato deducido que nadie validó | Por confirmar (dato), provisional (total) | estimado, tentativo, borrador | Se quita con «Confirmar reglas» o «Confirmar producto» |
| Cualquier cambio manual a un monto | Ajuste | override, corrección forzada | |
| Parte del descuento de una compra que no paga el vendedor | La empresa asume | condonado, perdonado, exonerado | Se decide con "Ajustar el descuento" y lleva motivo |
| Cálculo final de un vendedor en un periodo | Liquidación | settlement, cierre de vendedor | |
| Archivo ya hecho, con una hoja por vendedor y su pago al pie | Excel de comisiones | planilla, histórico | |
| Monto final | Total a pagar | neto, payout | Palabra del Excel |
| Preguntas sobre las cuotas de un periodo que todavía no se responden | Cuotas por confirmar | alertas de cuota | La pregunta va en la misma pantalla que las cuotas |
| Pagos que se alejan de los periodos anteriores del mismo vendedor | Pagos por confirmar | anomalías, pagos atípicos, valores fuera de rango | Pueden estar bien: se pregunta, no se señala un error |
| Total en contra del periodo anterior que falta decidir | Saldo por descontar | deuda, arrastre | Se descuenta solo si la persona lo elige |
| Explicación escrita junto a un monto | Nota | comentario, glosa | Sale también en el PDF y en el Excel |
| Aprobación del vendedor | Visto bueno | aprobación, validación, firma, OK | Palabra del requerimiento |

## Estados

| Concepto | Palabra elegida | Vetadas |
|---|---|---|
| Venta calculada sin problemas | Calculada | ok, procesada, válida |
| Venta que nadie ha revisado todavía, con o sin observación | Por revisar | alerta, excepción, incidencia, warning, flag |
| Lo que hay que resolver en una venta antes del cierre | Observación | error, issue, alerta, motivo de revisión |
| El mismo producto de un documento, que el Excel trae más de una vez con datos distintos | Versiones de una misma venta | duplicado, conflicto | Si los datos son iguales, es una fila repetida |
| Venta ya cargada que un archivo posterior no trae | Ausente | perdida, faltante, anulada (no se sabe si lo está) |
| Vendedor cuya última venta cargada quedó atrás de las demás | Por confirmar | atrasado, incompleto, pendiente |
| Vendedor sin ventas en esos días, confirmado por la persona | No vendió | inactivo, vacío |
| Precio de una lista nueva que se aleja de lo conocido | Precio por comprobar | error, anomalía, atípico |
| Venta con una pregunta sin decidir | En consulta | duda, ticket, comentario |
| Texto o monto escrito que todavía no se guarda | Borrador | pendiente, temporal, autoguardado | También se llama borrador al reporte con observaciones por resolver |
| Lo escrito que quedó sin guardar, reunido en el Inicio | Trabajo sin terminar | borradores pendientes | Cada uno se continúa o se descarta |
| Tareas que esperan a que estén todas las ventas | Más adelante | bloqueadas, futuras | No se cuentan entre las pendientes |
| Venta que alguien cambió a mano | Corregida | editada, modificada, overridden |
| Venta que no cuenta para la comisión | Excluida | ignorada, descartada, eliminada |
| Periodo recién abierto | En carga | draft, borrador |
| Periodo con observaciones por resolver | En revisión | pendiente, abierto |
| Periodo enviado a los vendedores | En visto bueno | en aprobación |
| Vendedor que todavía no responde | Pendiente | en espera |
| Vendedor que dio su visto bueno | Recibido | aprobado, firmado |
| Vendedor con una pregunta sobre su liquidación | Con consulta | observado, rechazado |
| Vendedor que no respondió, con su motivo | Sin respuesta | omitido |
| Periodo terminado | Cerrado | finalizado, bloqueado, archivado |
| Problema de la app que todavía no se corrige | Por resolver | abierto, pendiente |
| Problema de la app ya corregido | Resuelto | cerrado, corregido |
| Vendedor que ya no trabaja | Retirado | inactivo, eliminado, dado de baja |
| Cambio que el servidor ya confirmó (versión web) | Guardado en línea | sincronizado, subido, en la nube |
| Cambio guardado en la laptop que aún no se envió (versión web) | Pendiente de envío | offline, en cola |

## Acciones (botones: verbo + objeto)

| Acción | Texto del botón | Vetados |
|---|---|---|
| Crear un periodo | Abrir periodo | Nuevo, Crear, Aceptar |
| Subir archivo de SIEERP | Cargar ventas | Importar, Upload, Subir, Ingestar |
| Aplicar reglas otra vez | Recalcular | Procesar, Ejecutar, Correr |
| Cambiar un monto | Corregir precio, Corregir comisión | Editar, Override |
| Anotar una pregunta sobre una venta | Dejar en consulta | Comentar, Escalar |
| Quitar una venta del cálculo | Excluir venta | Eliminar, Borrar |
| Devolver al cálculo una venta excluida | Incluir venta | Restaurar, Reactivar |
| Aceptar una venta con observación | Marcar como revisada | Aprobar |
| Aceptar un producto en la hoja de la compra (pantalla completa) | Está bien | OK, Conforme |
| Hacer una pregunta sobre la compra abierta | Preguntar sobre esta compra | Asistente, Chat, IA |
| Buscar en todas las ventas del periodo | Buscar en el periodo | Búsqueda global |
| Mostrar el cálculo y la comparación de un producto | Ver todo el detalle | Expandir, Más |
| Tarjetas del producto elegido en la hoja de la compra | Precio, Compensación, Qué revisar | Resumen, Análisis, Recomendación |
| Temas del detalle de una venta | Precios, Pago al vendedor, Cálculo, Decisiones anteriores, Datos de la venta | Más información, Otros |
| Confirmar que cuenta la venta de un cliente con otras excluidas | Sí cuenta | Aprobar cliente, Lista blanca |
| Elegir cuál de las versiones de una venta vale | Usar esta versión | Resolver, Descartar duplicado |
| Confirmar que las versiones son ventas distintas | Contar las dos | Ignorar, Mantener ambas |
| Reabrir una venta marcada como revisada | Quitar revisión | Desmarcar, Reabrir |
| Mostrar qué columnas lleva un archivo | Ver formato | Especificación, Estructura |
| Bajar un Excel con las columnas listas | Descargar plantilla | Template, Modelo |
| Abrir el recorrido guiado de una pantalla | Ver recorrido | Ver cómo funciona |
| Pantalla que explica cómo se hace cada tarea en la app | Guía de uso | Tutorial, Tutoría, Capacitación, Onboarding, Curso, Manual |
| Hacer una tarea de la guía con el mes de ejemplo | Práctica, Practicar | Simulación, Modo demo |
| Mes, ventas y datos que trae la app para practicar | Mes de ejemplo, Datos de ejemplo | inventado, ficticio, falso |
| Revertir una corrección | Quitar corrección | Resetear, Revertir |
| Enviar a vendedores | Enviar a visto bueno | Publicar, Compartir, Submit |
| Aprobar (vendedor) | Dar visto bueno | Aprobar, Aceptar, OK |
| Anotar que un vendedor dio su visto bueno | Registrar visto bueno | Aprobar, Validar |
| Quitar lo que trajo una carga del historial | Deshacer carga | Eliminar carga, Revertir, Rollback |
| Confirmar que el periodo no tuvo más ventas | No hubo más ventas | Completar carga, Finalizar carga |
| Aceptar un pago distinto de lo habitual | Está bien | Ignorar, Omitir alerta |
| Terminar el periodo | Cerrar periodo | Finalizar, Bloquear |
| Devolver un periodo cerrado a revisión | Reabrir periodo | Desbloquear, Restaurar |
| Guardar todos los datos en un archivo | Descargar copia | Exportar, Backup, Respaldar |
| Volver a una copia | Restaurar copia | Importar, Recuperar |
| Elegir dónde quedan las copias, los Excel cargados y los reportes | Elegir carpeta | Vincular, Sincronizar |
| Dejar los datos de ejemplo | Empezar con datos propios | Resetear, Vaciar |
| Avisar que la app no funciona como debería (versión web) | Reportar un problema, Enviar problema | Bug, Ticket, Incidencia, Feedback |
| Entrar a la versión web | Ingresar | Login, Iniciar sesión, Acceder |
| Salir de la versión web | Cerrar sesión | Logout, Desconectar |
| Cerrar la sesión de otra laptop y sacarla de la lista | Retirar | Eliminar, Revocar |
| Ver lo que cambió en cada laptop y elegir | Comparar versiones | Resolver conflicto |
| Poner los pagos de la app junto a los de un Excel ya hecho | Comparar con un Excel | Conciliar, Cotejar, Auditar |
| Descargar reporte | Exportar a Excel, Exportar a PDF | Descargar, Download, Generar |

«Línea de producto» (Porcelanato, Sanitario, Pegamento...) sí se mantiene: es la
columna `Linea` de SIEERP y así la conoce el equipo.

En la versión web se dice **clave**, no contraseña. **Soporte** es el acceso que ve todo
y no modifica. Los **DNI permitidos** y sus claves los define
quien administra la app.

## Redacción de los textos visibles

Quien usa la app domina las ventas y Excel, no necesariamente una plataforma como esta.

- Quien usa la app ya conoce el trabajo. La ayuda no define qué es una cuota o un sobreprecio:
  dice cómo se hace la tarea aquí, con un verbo y el nombre del botón ("Haz clic en
  "Ajustar cuota"").
- Un título, una etiqueta o una columna nombra el dato: «Cálculo del total», no
  «Cómo se llega al total»; «Tareas pendientes», no «Lo que falta».
- Sin posesivos en los títulos y las etiquetas: «Estado de las ventas», «Perfil».
- Una idea por oración. En el texto visible no van punto y coma, rayas, puntos medios,
  puntos suspensivos ni comillas angulares. Las comillas son rectas ("Revisar"). Lo
  comprueba `qa:textos`.
- Si falta un dato, el texto dice qué pasa hasta completarlo: «Hasta completarla, la
  venta suma S/ 0».
- Un subtítulo o una nota va solo si agrega un dato, una consecuencia o una decisión.
- Lo que trae la app para practicar es "de ejemplo": "mes de ejemplo", "datos de ejemplo". No se escribe
  "inventado" ni "ficticio" (pedido de Gonzalo, 2026-12-25). Lo comprueba `qa:jerga`.
- El código va entre paréntesis después del nombre: «Precio público (P3)».

## Jerga técnica vetada en la interfaz

Pueden usarse en el código, nunca en texto visible:

dashboard, dataset, pipeline, motor, engine, snapshot, sync, batch, job,
import, upload, parser, match, lookup, fallback, override, flag, log,
trazabilidad, ETL, query, KPI, workflow.

«Dashboard» se dice **Resumen del periodo**; «log de auditoría» se dice
**Historial de cambios**.

## Formato de cifras y fechas

| Dato | Formato | Ejemplo |
|---|---|---|
| Soles | `S/` + espacio, miles con espacio fino, 2 decimales con coma | S/ 1 234,56 |
| Negativos | Signo menos visible, nunca solo color ni paréntesis | −S/ 120,00 |
| Cantidades | Hasta 2 decimales si la unidad es m² o metro lineal | 86,40 m² |
| Porcentajes | Sin decimales salvo que haga falta | 78 % |
| Fechas | Día y mes con nombre; el año solo si no es el actual | 22 de diciembre de 2025 |
| Unidades | MTK = m², UND = unidad, MTLIN = metro lineal, BOLSA = bolsa | |

Pendiente: confirmar con Finanzas si prefieren coma decimal (formato Perú) o
punto decimal (como en el Excel actual).

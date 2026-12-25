import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datosPractica } from '../domain/practica.js';
import { MODULOS } from '../navigation.js';
import { cerrarPeriodo } from '../store/mutators.js';
import { entender, preguntaQueSigue, segunLoQueHace } from './buscarGuia.js';
import { calcularPeriodo, ESTADO_LINEA } from '../domain/calculo.js';
import { datosDemo } from '../domain/demo.js';
import { tareasWeb } from './guiaWeb.js';
import { GRUPOS_GUIA, prepararTarea, TAREAS_GUIA } from './guia.js';

const mes = datosPractica();
const actual = mes.periodos.at(-1).id;
const tarea = (id) => TAREAS_GUIA.find((t) => t.id === id);

test('cada tarea tiene grupo, pasos y pantallas que existen', () => {
  const grupos = new Set(GRUPOS_GUIA.map((g) => g.id));
  const modulos = new Set(MODULOS.map((m) => m.id));
  assert.equal(new Set(TAREAS_GUIA.map((t) => t.id)).size, TAREAS_GUIA.length);
  for (const t of TAREAS_GUIA) {
    assert.ok(grupos.has(t.grupo), t.id);
    assert.ok(t.pasos.length && t.pasos.every((p) => modulos.has(p.modulo) && p.titulo && p.texto && (p.en || t.sinPractica)), t.id);
  }
});

test('todas las tareas se pueden hacer: si el mes no sirve, el nuevo sí', () => {
  for (const t of TAREAS_GUIA.filter((x) => !x.sinPractica)) {
    const { c, nuevos } = prepararTarea(t, mes, actual);
    assert.ok(!t.falta?.(c) && (!t.sirve || t.sirve(c)), t.id);
    assert.equal(Boolean(nuevos), ['visto-bueno', 'cerrar-periodo'].includes(t.id), t.id);
  }
});

test('desde un periodo cerrado se usa el que está abierto, sin perder lo practicado', () => {
  const { c, nuevos } = prepararTarea(tarea('revisar-venta'), mes, mes.periodos[0].id);
  assert.equal(c.periodo, actual);
  assert.equal(nuevos, null);
});

test('después de cerrar el mes de práctica, se prepara otro para seguir', () => {
  const cerrado = cerrarPeriodo(actual, { fecha: '2026-09-22T00:00:00Z' })(datosPractica('respondido'));
  assert.equal(cerrado.periodos.at(-1).estado, 'cerrado');
  assert.ok(prepararTarea(tarea('revisar-venta'), cerrado, actual).nuevos);
  assert.equal(prepararTarea(tarea('abrir-periodo'), cerrado, actual).nuevos, null);
});

// Preguntas inventadas: "lo que escribe | tareas correctas", o "-" si la guía no lo tiene. Sirven para que un
// cambio de reglas o de frases no empeore lo que ya se entiende.
const PREGUNTAS = `ya tengo el archivo de esta quincena, cómo lo paso|cargar-ventas
al poner el excel me dice que hay repetidas|avisos-carga
cuál fue el último archivo que puse|historial-cargas
en mi excel ya puse cuáles son PR|cargar-marca-pr
los precios cambiaron el lunes|actualizar-precios
la comisión de esta boleta no es esa|corregir-montos
no estoy segura de esta venta|dejar-consulta,revisar-venta
esta venta no tiene que pagar comisión|excluir-venta,corregir-montos
me arrepentí de excluirla|excluir-venta,quitar-revision,deshacer
quiero avanzar las ventas de corrido|pantalla-completa
necesito ubicar el documento B001-55|buscar-venta
contratamos dos vendedoras|registrar-vendedor
se retiró un vendedor a mitad de mes|editar-vendedor
cuál es el precio mínimo del cemento|consultar-producto
crear un código nuevo|registrar-producto,registrar-vendedor
qué cosas modifiqué la semana pasada|consultar-cambios
me falta la cuota de dos vendedores|cuotas-descuentos
tuvo permiso por cinco días|dias-trabajados
cómo saco su comisión de Pedro|comprobar-liquidacion
en mi excel sale otro total|comparar-excel,comprobar-liquidacion
quiero ver si la app paga igual que mi excel|comparar-excel
cuánta plata sale este mes en comisiones|ver-total
quiero el pdf de un solo vendedor|exportar-reportes
ya me firmaron todos|visto-bueno
cómo termino el mes|cerrar-periodo
quiero revisar las comisiones de enero|cambiar-periodo,comprobar-liquidacion
la retención es del ocho por ciento|reglas
quiero tener un respaldo|guardar-copia
comprar una impresora|-
de qué vendedor me falta el archivo|vendedor-atrasado
el comunicado vino con un precio mal puesto|precio-por-comprobar
tengo que poner lo que bajé de sieerp|cargar-ventas
me pasaron las ventas hasta el 15|cargar-ventas
el archivo trae boletas del mes pasado|varios-periodos
me olvidé qué excel ya había puesto|historial-cargas
logística nos avisó de nuevos precios|actualizar-precios
esta venta está con precio raro|corregir-montos,revisar-venta
vendió más barato que lo permitido|revisar-venta,filtrar-revision
la factura fue anulada por el cliente|excluir-venta
le di revisada y no debía|quitar-revision,deshacer
quiero esperar que me confirme mi jefe|dejar-consulta
ya sé qué respondieron de la boleta|respuesta-consulta
quiero ver más grande el detalle|pantalla-completa
dónde encuentro la boleta de un cliente|buscar-venta
tenemos un vendedor más desde el lunes|registrar-vendedor
Rosa ya no trabaja acá|editar-vendedor
cuánto gana el vendedor por vender ese porcelanato|consultar-producto,comprobar-liquidacion
trajeron un modelo que no figura en precios|registrar-producto
hay varios que no tienen precio|completar-producto,filtrar-revision
ese pegamento ya no comisiona|cambiar-producto
quiero saber quién tocó este monto|consultar-cambios
digitar las cuotas del mes|cuotas-descuentos
descontar un adelanto que pidió|cuotas-descuentos,descuentos-vendedor
estuvo de licencia por maternidad|dias-trabajados
entró el día 10|dias-trabajados,registrar-vendedor
le faltaron cien soles para su cuota|reconocer-nivel
el vendedor pregunta por qué le sale tan poco|comprobar-liquidacion
cuánto vendimos este mes|ver-total
necesito un excel para mi jefe|exportar-reportes
imprimir la hoja de cada uno|exportar-reportes
uno de los vendedores no quiere firmar|visto-bueno
ya está todo pagado|cerrar-periodo
necesito tocar un mes cerrado|reabrir-periodo
toca empezar noviembre|abrir-periodo
cuánto se pagó en julio|cambiar-periodo,ver-total
subió el porcentaje de la tarjeta|reglas
tengo miedo de perder todo|guardar-copia
me cambiaron la laptop|restaurar-copia
estos datos no son los míos|datos-propios
mi nombre está mal escrito|perfil
mandar un correo a sunat|-
tengo el reporte de ventas del sistema, dónde lo pongo|cargar-ventas
me falta poner cuánto debe vender cada uno|cuotas-descuentos
hay una boleta que no debería estar|excluir-venta
quiero saber cuánto ganó Carlos|comprobar-liquidacion,ver-total
el gerente autorizó pagarle el nivel 2|reconocer-nivel
estuvo con descanso médico una semana|dias-trabajados
no encuentro una factura del cliente|buscar-venta
el precio de venta es menor al mínimo|revisar-venta,filtrar-revision,corregir-montos
se malogró mi computadora|restaurar-copia
cuándo cargué por última vez|historial-cargas
quiero ver quién llegó a su cuota|ver-total
pasar al siguiente mes|abrir-periodo,cambiar-periodo
necesito que gerencia me confirme una venta|dejar-consulta
hay productos sin comisión|completar-producto
le presté plata a un vendedor|cuotas-descuentos,descuentos-vendedor
entregar las hojas para que firmen|visto-bueno,exportar-reportes
cambié el precio por error|quitar-revision,deshacer,corregir-montos
qué porcentaje se aplica con tarjeta|reglas
poner un producto que acaba de llegar|registrar-producto
qué hora es|-
necesito anular una factura|excluir-venta
cómo calculan la retención|reglas,comprobar-liquidacion
el sistema no reconoce a un vendedor|registrar-vendedor
quiero darle un bono a alguien|descuentos-vendedor
un cliente devolvió la mercadería|devolucion
trabajó solo quince días|dias-trabajados
necesito el excel para contabilidad|exportar-reportes
quién va ganando este mes|ver-total
marqué mal una venta|quitar-revision,deshacer,corregir-montos
el vendedor no está de acuerdo con su pago|visto-bueno
pasar todo a mi laptop nueva|restaurar-copia
dónde veo los precios|consultar-producto
este producto no comisiona|cambiar-producto
estaba escribiendo una corrección y se cerró|retomar-borrador
quitar el ejemplo y poner mis ventas|datos-propios
solo quiero ver las ventas de Rosa|filtrar-revision,buscar-venta
logística cambió precios desde el 10|actualizar-precios
ya terminé de revisar, qué sigue|visto-bueno,cerrar-periodo
cómo ordeno mis vacaciones en la playa|dias-trabajados,-
hola|-
bajo las ventas por vendedor, uno por uno|cargar-por-vendedor
puedo subir varios excel a la vez|cargar-por-vendedor
qué columnas necesita el excel de ventas|ver-formato
dónde descargo la plantilla|ver-formato
el archivo tiene un error en una fila|filas-con-error
no carga el excel|filas-con-error
el precio de un producto cambió desde el 10|cambiar-producto
logística se equivocó en el precio de un producto|cambiar-producto
cómo subo el excel de sieerp|cargar-ventas
quiero meter las ventas de esta semana|cargar-ventas
me mandaron una nueva lista de precios|actualizar-precios
quiero aprobar una venta|revisar-venta
la comisión de esta venta está mal|corregir-montos
el precio que salió no es el correcto|corregir-montos
no sé si esta venta va, quiero preguntar a gerencia|dejar-consulta
entró una chica nueva a ventas|registrar-vendedor
un vendedor renunció|editar-vendedor
Juan salió de vacaciones|dias-trabajados
cómo le descuento el celular a un vendedor|cuotas-descuentos,descuentos-vendedor
poner las metas del mes|cuotas-descuentos
de dónde sale el total de un vendedor|comprobar-liquidacion
quiero imprimir las liquidaciones|exportar-reportes
sacar pdf|exportar-reportes
los vendedores ya firmaron|visto-bueno
quiero cerrar el mes|cerrar-periodo
abrir octubre|abrir-periodo,cambiar-periodo
ver el mes pasado|cambiar-periodo
tengo que corregir algo de un mes que ya cerré|reabrir-periodo
me equivoqué, cómo regreso|deshacer
borré una venta sin querer|excluir-venta,deshacer
guardar una copia por si se malogra la compu|guardar-copia
cambié de computadora y no están mis datos|restaurar-copia
cuánto cuesta un porcelanato|consultar-producto
falta el precio de unos productos|completar-producto
producto que no está en la lista|registrar-producto
cambiar la comisión de un producto|cambiar-producto
le faltó poquito para la meta|reconocer-nivel
cuánto se va a pagar en total|ver-total
qué cambié ayer|consultar-cambios
buscar una boleta|buscar-venta
salen ventas repetidas|avisos-carga
cambiar mi nombre|perfil
subir el recargo de tarjeta|reglas
ver las ventas de una en una en grande|pantalla-completa
vaccaciones|dias-trabajados
prestamo|cuotas-descuentos
ya me contestaron de la venta|respuesta-consulta
hasta qué día tengo cargadas las ventas|historial-cargas
pedir pizza|-
cuál es la capital de Francia|-
ya descargué el reporte de sieerp|cargar-ventas
qué pasa si cargo dos veces lo mismo|avisos-carga
me llegó un correo de logística con precios|actualizar-precios
le pusieron un precio que no era a la venta|corregir-montos
hay una venta rara, voy a preguntarle a mi gerente|dejar-consulta
un cliente devolvió todo|devolucion
marqué la venta equivocada|quitar-revision,deshacer
quiero ver las ventas de cada vendedor una tras otra|pantalla-completa,buscar-venta
una clienta reclama por su factura, cómo la ubico|buscar-venta
ingresó un practicante a ventas|registrar-vendedor
Miguel se fue de la empresa|editar-vendedor
a cuánto está el pegamento|consultar-producto
no sale un producto en la lista de precios|registrar-producto
qué se modificó en este periodo|consultar-cambios
anotar las cuotas nuevas|cuotas-descuentos
descontarle el préstamo a Luis|cuotas-descuentos,descuentos-vendedor
solo trabajó dos semanas|dias-trabajados
mi jefe quiere darle el nivel aunque no llegó|reconocer-nivel
no entiendo cómo salió ese pago|comprobar-liquidacion
total a pagar de todos|ver-total
mandar las comisiones a planillas en excel|exportar-reportes
todos dieron su conforme|visto-bueno
hay que corregir un mes que ya se cerró|reabrir-periodo
empezar el mes de diciembre|abrir-periodo
pasar la app a otra máquina|restaurar-copia
el excel tiene ventas de agosto y setiembre|varios-periodos
bajé tres meses en un solo archivo|varios-periodos
una factura que cargué ya no sale en sieerp|ventas-ausentes
me faltan ventas en el archivo nuevo|ventas-ausentes
qué significa ausente en el archivo|ventas-ausentes
la misma venta está con dos precios distintos en el excel|elegir-version
qué hago si hay dos versiones de una boleta|elegir-version
quiero cargar solo uno de los dos meses del excel|varios-periodos
anularon una factura en sieerp después de cargarla|ventas-ausentes,excluir-venta
dónde quedó guardado el pdf de agosto|encontrar-archivos,exportar-reportes
en qué carpeta están los excel que subí|encontrar-archivos
no encuentro el reporte que exporté ayer|encontrar-archivos,exportar-reportes
reservar un hotel|-
abrimos una tienda en otro distrito|registrar-local
dónde pongo los locales|registrar-local
Rosa ahora está en otra tienda|locales-vendedor
en qué local está cada vendedor|locales-vendedor,registrar-local
creo que me faltan ventas provis|posibles-provis,venta-provis
quiero marcar varias provis de una vez|posibles-provis
esta venta es de un trabajador|cliente-excluido,excluir-venta
qué hice antes con un caso parecido|decisiones-anteriores
quiero anotar por qué excluí una venta|anotar-motivo
aceptar todas las ventas bajo el precio real de Rosa|bajo-precio-vendedor
cómo hago una tabla dinámica|exportar-reportes
pongo un comentario en la celda del préstamo|nota-monto
quiero ver la C2|comision-por-nivel
le dieron un regalo al cliente|venta-provis
vendió un combo|comision-paquete
mandar por whatsapp la liquidación|exportar-reportes,visto-bueno
esa boleta es una transferencia|excluir-venta,cliente-excluido
cuánto le retuvieron a Luis|comprobar-liquidacion
las cuotas son las mismas del mes pasado|confirmar-cuotas
hay un pago que me parece raro|pagos-por-confirmar
llegaron ventas de un mes que ya está cerrado|pagar-lo-pendiente`.split('\n').map((l) => l.split('|')).map(([q, ids]) => [q, ids.split(',')]);

test('una pregunta escrita con palabras propias lleva a su tarea', () => {
  let primeras = 0;
  let mencionadas = 0;
  for (const [q, ids] of PREGUNTAS) {
    const { tipo, tareas } = entender(q);
    const correcta = (t) => Boolean(t) && ids.includes(t.id);
    assert.ok(tareas.length <= 3, q);
    // Dar por entendido algo equivocado es peor que preguntar.
    if (tipo === 'clara') assert.ok(correcta(tareas[0]), `${q}: ${tareas[0].id}`);
    if (ids.includes('-')) { primeras += 1; mencionadas += 1; continue; }
    if (tipo !== 'nada' && correcta(tareas[0])) primeras += 1;
    if (tareas.some(correcta)) mencionadas += 1;
  }
  const parte = (n) => n / PREGUNTAS.length;
  assert.ok(parte(primeras) > 0.9, `${primeras} de ${PREGUNTAS.length} en primer lugar`);
  assert.ok(parte(mencionadas) > 0.97, `${mencionadas} de ${PREGUNTAS.length} entre las tres`);
});

test('el título y cada frase de una tarea la encuentran', () => {
  for (const t of TAREAS_GUIA) for (const frase of [t.titulo, ...t.dice]) { const r = entender(frase); assert.ok(r.tipo !== 'nada' && r.tareas.some((x) => x.id === t.id), `${t.id}: ${frase}`); };
});

// Equivocarse no dice qué tarea es. La lista completa, en orden: lo que corrige aquello que nombró y, al final, deshacer.
const EQUIVOCACIONES = {
  'me equivoqué en un precio': ['corregir-montos', 'cambiar-producto', 'deshacer'],
  'me equivoque en el precio de un producto': ['cambiar-producto', 'corregir-montos', 'deshacer'],
  'puse mal una comisión': ['corregir-montos', 'cambiar-producto', 'deshacer'],
  'me equivoqué en una venta': ['quitar-revision', 'corregir-montos', 'deshacer'],
  'me equivoqué en un descuento': ['cuotas-descuentos', 'descuentos-vendedor', 'deshacer'],
  'me equivoqué en la cuota': ['cuotas-descuentos', 'deshacer'],
  'escribí mal el nombre de un vendedor': ['editar-vendedor', 'perfil', 'deshacer'],
  'le puse mal la fecha de ingreso': ['editar-vendedor', 'actualizar-precios', 'deshacer'],
  'cerré el mes sin querer': ['reabrir-periodo', 'deshacer'],
  'borré una venta sin querer': ['excluir-venta', 'quitar-revision', 'deshacer'],
  'me equivoqué de archivo': ['filas-con-error', 'deshacer-carga', 'deshacer'],
};

test('si escribe que se equivocó en algo, propone cómo corregirlo y no solo deshacer', () => {
  for (const [q, ids] of Object.entries(EQUIVOCACIONES)) {
    const { tipo, tareas } = entender(q);
    assert.deepEqual([tipo, ...tareas.map((t) => t.id)], ['duda', ...ids], q);
  }
  assert.equal(entender('me equivoqué').tareas[0].id, 'deshacer');
});

test('un cambio que puede ser de varias tareas no se da por entendido', () => {
  for (const q of ['cambiar la cuota', 'cambiar el precio', 'cambiar la fecha', 'corregir una carga', 'corregir una venta', 'cambiar la comisión', 'modificar un descuento']) {
    const { tipo, tareas } = entender(q);
    assert.ok(tipo === 'duda' && tareas.length > 1, q);
  }
});

test('sin pregunta no propone nada, y con palabras vacías dice que no entendió', () => {
  assert.equal(entender('  ').tipo, 'todo');
  assert.equal(entender('cómo hago').tipo, 'nada');
});

test('primero van las tareas de la venta abierta, después lo pendiente y la pantalla', () => {
  const datos = datosDemo();
  const periodo = datos.periodos.at(-1);
  const calculo = calcularPeriodo(datos, periodo);
  const con = (obs) => calculo.lineas.find((l) => l.estado === ESTADO_LINEA.POR_REVISAR && l.observaciones.length === 1 && l.observaciones[0] === obs);
  const ids = (desde) => segunLoQueHace(desde, { datos, periodo, calculo }).map((s) => s.id);
  assert.equal(ids(`/revisar?linea=${encodeURIComponent(con('VENDEDOR_DESCONOCIDO').id)}`)[0], 'registrar-vendedor');
  assert.equal(ids(`/revisar?linea=${encodeURIComponent(con('SIN_COMISION_CONFIGURADA').id)}`)[0], 'corregir-montos');
  assert.equal(ids('/productos')[0], 'completar-producto');
  assert.equal(ids('/configuracion/perfil')[0], 'perfil');
  assert.ok(ids('').length <= 4 && ids('').includes('revisar-venta'));
});

test('preguntar qué sigue muestra lo pendiente, y no una tarea con palabras parecidas', () => {
  for (const q of ['ya cargué las ventas y ahora qué', '¿y ahora qué hago?', 'qué me falta', 'qué falta para cerrar', 'por dónde empiezo', 'qué sigue', 'cómo sigo', 'qué tengo que hacer hoy']) assert.ok(preguntaQueSigue(q), q);
  for (const q of ['qué falta revisar', 'falta un producto', 'qué hago con las ventas en amarillo', 'ahora está en otra tienda', 'qué sigue después de revisar', '']) assert.ok(!preguntaQueSigue(q), q);
});

test('la guía de la versión web no manda a instalar ni a elegir una carpeta', () => {
  const web = tareasWeb(TAREAS_GUIA);
  const modulos = new Set(MODULOS.map((m) => m.id));
  assert.equal(new Set(web.map((t) => t.id)).size, web.length);
  for (const t of web) {
    assert.ok(t.pasos.length && t.pasos.every((p) => modulos.has(p.modulo) && p.titulo && p.texto && (p.en || t.sinPractica)), t.id);
    const visible = [t.titulo, t.resumen, ...t.pasos.flatMap((p) => [p.titulo, p.texto])].join(' ');
    assert.doesNotMatch(visible, /elegir carpeta|carpeta que elegiste|elige una carpeta|instala|disco externo/i, t.id);
    assert.ok(t.pasos.every((p) => p.en !== 'copia-automatica'), t.id);
  }
});

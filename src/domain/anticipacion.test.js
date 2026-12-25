import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tareasPendientes } from './analisis.js';
import { situacionDeLaCarga } from './avanceCarga.js';
import { AVISO_PAGO, pagosPorConfirmar, saldosPorDescontar } from './avisosPago.js';
import { calcularPeriodo } from './calculo.js';
import { RESPUESTA, situacionDelCierre } from './cierre.js';
import { comisionPorNivel } from './comisionPorNivel.js';
import { CASO_CUOTA, cuotasPendientes, cuotasPorConfirmar } from './cuotasPorConfirmar.js';
import { datosDemo } from './demo.js';
import { CONCEPTO_DIFERENCIA, diferenciasDelCierre } from './diferenciaCerrado.js';
import { OBS } from './observaciones.js';
import { armarReporte } from './reporte.js';
import { trabajoSinTerminar } from './trabajoSinTerminar.js';
import * as m from '../store/mutators.js';

const ACTUAL = '2026-09';
const ANTERIOR = '2026-08';
const DESPUES = '2026-10-01';
const periodo = (datos, id = ACTUAL) => datos.periodos.find((p) => p.id === id);
const calcular = (datos, id) => calcularPeriodo(datos, periodo(datos, id));
const con = (datos, id, cambio) => ({ ...datos, periodos: datos.periodos.map((p) => (p.id === id ? cambio(p) : p)) });
const vendedor = (datos, codigo, cambio) => ({ ...datos, vendedores: datos.vendedores.map((v) => (v.codigo === codigo ? { ...v, ...cambio } : v)) });
const revisado = () => { const d = datosDemo(); return m.todos(...periodo(d).lineas.map((l) => m.marcarRevisada(ACTUAL, l.id)), m.confirmarReglas(ACTUAL))(d); };
const sinCuota = (codigo) => (p) => ({ ...p, config: { ...p.config, cuotas: Object.fromEntries(Object.entries(p.config.cuotas).filter(([c]) => c !== codigo)) } });
const tareas = (datos, id = ACTUAL, hoy = DESPUES) => new Map(tareasPendientes({ datos, periodo: periodo(datos, id), calculo: calcular(datos, id), hoy }).map((t) => [t.id, t]));

test('las cuotas copiadas se confirman en cada periodo', () => {
  const datos = m.abrirPeriodo('2026-10')(datosDemo());
  const casos = () => cuotasPorConfirmar(d, periodo(d, '2026-10'));
  let d = datos;
  assert.deepEqual(casos().map((c) => [c.tipo, c.de]), [[CASO_CUOTA.COPIADAS, ACTUAL]]);
  d = m.confirmarAviso('2026-10', casos()[0].clave, casos()[0].valor)(datos);
  assert.equal(casos().length, 0);
  d = m.abrirPeriodo('2026-11')(d);
  assert.equal(cuotasPorConfirmar(d, periodo(d, '2026-11')).length, 1);
});

test('quien vendió sin cuota el periodo anterior se pregunta otra vez, y su respuesta basta', () => {
  let d = con(con(datosDemo(), ANTERIOR, (p) => ({ ...sinCuota('14')(p), ajustesCuota: { 14: { sinCuota: true } } })), ACTUAL, sinCuota('14'));
  const casos = () => cuotasPorConfirmar(d, periodo(d)).filter((c) => c.tipo === CASO_CUOTA.SIN_CUOTA);
  assert.deepEqual(casos().map((c) => c.codigo), ['14']);
  assert.deepEqual(cuotasPendientes(periodo(d), calcular(d)).map((c) => c.codigo), ['14']);
  d = m.fijarAjusteCuota(ACTUAL, '14', { sinCuota: true })(d);
  assert.equal(casos().length + cuotasPendientes(periodo(d), calcular(d)).length, 0);
});

test('pregunta por la fecha de ingreso solo si no la tiene y no vendió antes', () => {
  const sinHistoria = con(con(datosDemo(), ANTERIOR, (p) => ({ ...p, lineas: p.lineas.filter((l) => l.codigoVendedor !== '09') })),
    ACTUAL, (p) => ({ ...p, lineas: p.lineas.filter((l) => l.codigoVendedor !== '09' || l.fecha >= '2026-09-07') }));
  const casos = (d) => cuotasPorConfirmar(d, periodo(d)).filter((c) => c.tipo === CASO_CUOTA.INGRESO);
  assert.equal(casos(sinHistoria).length, 0);
  const d = vendedor(sinHistoria, '09', { fechaIngreso: null });
  const [caso] = casos(d);
  assert.equal(caso.codigo, '09');
  assert.ok(caso.primeraVenta >= '2026-09-07');
  assert.equal(casos(m.confirmarAviso(ACTUAL, caso.clave, caso.valor)(d)).length, 0);
  assert.equal(casos(vendedor(datosDemo(), '09', { fechaIngreso: null })).length, 0);
});

test('una venta anterior a la fecha de ingreso queda por revisar', () => {
  const d = vendedor(datosDemo(), '09', { fechaIngreso: '2026-09-07' });
  const lineas = calcular(d).lineas.filter((l) => l.codigoVendedor === '09');
  assert.ok(lineas.some((l) => l.fecha < '2026-09-07'));
  for (const l of lineas) assert.equal(l.observaciones.includes(OBS.ANTERIOR_A_INGRESO), l.fecha < '2026-09-07', l.id);
});

test('un monto fuera de lo habitual se avisa hasta que se confirma, y vuelve si cambia otra vez', () => {
  const avisos = (d) => pagosPorConfirmar(d, periodo(d), calcular(d)).filter((a) => a.tipo === AVISO_PAGO.MONTO);
  assert.equal(avisos(revisado()).length, 0);
  let d = m.fijarMonto(ACTUAL, '05', 'CELULAR', 420000)(revisado());
  const [a] = avisos(d);
  assert.deepEqual([a.codigo, a.concepto, a.valor, a.antes], ['05', 'CELULAR', 420000, 4200]);
  d = m.confirmarAviso(ACTUAL, a.clave, a.valor)(d);
  assert.equal(avisos(d).length, 0);
  assert.equal(avisos(m.fijarMonto(ACTUAL, '05', 'CELULAR', 430000)(d)).length, 1);
});

test('sin periodos cerrados no hay pagos que comparar', () => {
  const d = m.fijarMonto(ACTUAL, '05', 'CELULAR', 420000)(revisado());
  const solo = { ...d, periodos: d.periodos.slice(-1) };
  assert.deepEqual(pagosPorConfirmar(solo, periodo(solo), calcular(solo)), []);
});

test('llegar a la cuota después de un periodo sin llegar no se avisa como comisión rara', () => {
  const d = con(revisado(), ACTUAL, (p) => ({ ...p, config: { ...p.config, cuotas: { ...p.config.cuotas, '02': [100, 200] } } }));
  assert.equal(calcular(d, ANTERIOR).liquidaciones.find((l) => l.codigoVendedor === '02').nivelCuota, 0);
  assert.ok(!pagosPorConfirmar(d, periodo(d), calcular(d)).some((a) => a.codigo === '02' && a.tipo === AVISO_PAGO.COMISION));
});

test('un saldo en contra queda pendiente hasta descontarlo o decidir que no', () => {
  const d = datosDemo();
  const saldos = (x) => saldosPorDescontar(x, periodo(x));
  const [a] = saldos(d);
  assert.equal(-a.valor, calcular(d, ANTERIOR).liquidaciones.find((l) => l.codigoVendedor === a.codigo).totalAPagar);
  const sigue = (x) => saldos(x).some((s) => s.codigo === a.codigo);
  assert.equal(sigue(m.fijarMonto(ACTUAL, a.codigo, 'SALDO_ANTERIOR', a.valor)(d)), false);
  assert.equal(sigue(m.confirmarAviso(ACTUAL, a.clave, a.valor)(d)), false);
});

test('una carga parcial no se da por completa', () => {
  const d = con(datosDemo(), ACTUAL, (p) => ({ ...p, lineas: p.lineas.filter((l) => l.fecha <= '2026-09-05' && l.codigoVendedor === '02') }));
  const s = situacionDeLaCarga(d, periodo(d), '2026-09-07');
  assert.deepEqual(s.faltan.map((v) => v.codigo).sort(), ['05', '09', '14', '21']);
  assert.equal(s.alDia, false);
  assert.equal(tareas(d, ACTUAL, '2026-09-07').get('carga').cantidad, 1);
});

test('si faltan los últimos días, se confirma que no hubo más ventas', () => {
  const d = con(datosDemo(), ACTUAL, (p) => ({ ...p, lineas: p.lineas.filter((l) => l.fecha <= '2026-09-08') }));
  const s = situacionDeLaCarga(d, periodo(d), DESPUES);
  assert.deepEqual([s.faltan.length, s.terminado, s.completa], [0, true, false]);
  const c = m.confirmarAviso(ACTUAL, 'carga', s.hasta)(d);
  assert.equal(situacionDeLaCarga(c, periodo(c), DESPUES).completa, true);
});

test('con el periodo en curso, el visto bueno va en Más adelante', () => {
  const d = con(revisado(), ACTUAL, (p) => ({ ...p, lineas: p.lineas.filter((l) => l.codigoVendedor !== '99') }));
  assert.equal(tareas(d, ACTUAL, '2026-09-20').get('visto-bueno').luego, true);
  const listo = con(d, ACTUAL, (p) => ({ ...p, sinVentas: { '02': { ultima: p.lineas.filter((l) => l.codigoVendedor === '02').map((l) => l.fecha).sort().at(-1), hasta: '2026-09-21' } } }));
  assert.equal(tareas(listo).get('visto-bueno').luego, undefined);
});

test('si falta el precio de la mayoría de los productos, una sola tarea pide la lista', () => {
  const d = con(datosDemo(), ACTUAL, (p) => ({ ...p, productos: p.productos.slice(0, 2) }));
  const t = tareas(d);
  assert.ok(t.get('lista-precios').cantidad > 5 && t.get('lista-precios').ventas > 0);
  assert.equal(t.has('productos-desconocidos'), false);
  assert.equal(t.get('revisar').trasLaLista, true);
});

test('cada vendedor listo puede dar su visto bueno aunque a otro le falte revisar, y el cierre los exige todos', () => {
  const inicial = datosDemo();
  const pendiente = calcular(inicial).lineas.find((l) => l.codigoVendedor === '14' && l.estado === 'por-revisar');
  let d = m.todos(...periodo(inicial).lineas.filter((l) => l.id !== pendiente.id).map((l) => m.marcarRevisada(ACTUAL, l.id)), m.confirmarReglas(ACTUAL))(inicial);
  const s = () => situacionDelCierre(periodo(d), calcular(d));
  const de = (codigo) => s().respuestas.find((r) => r.codigo === codigo);
  assert.equal(s().listos, s().respuestas.length - 1);
  assert.deepEqual([de('14').estado, de('14').porRevisar], [RESPUESTA.POR_REVISAR, 1]);
  for (const r of s().respuestas.filter((x) => x.codigo !== '14')) d = m.registrarVistoBueno(ACTUAL, r.codigo, { estado: RESPUESTA.RECIBIDO, fecha: '2026-09-23', total: r.total })(d);
  assert.deepEqual([de('05').estado, s().faltan, s().listo], [RESPUESTA.RECIBIDO, 1, false]);
  assert.notEqual(periodo(m.cerrarPeriodo(ACTUAL, { fecha: '2026-10-02T00:00:00Z' })(d)).estado, 'cerrado');
  d = m.marcarRevisada(ACTUAL, pendiente.id)(d);
  assert.equal(de('14').estado, RESPUESTA.PENDIENTE);
  assert.equal(de('05').estado, RESPUESTA.RECIBIDO);
});

test('al reabrir se conserva lo que se pagó', () => {
  let d = revisado();
  for (const r of situacionDelCierre(periodo(d), calcular(d)).respuestas) d = m.registrarVistoBueno(ACTUAL, r.codigo, { estado: RESPUESTA.RECIBIDO, fecha: '2026-09-23', total: r.total })(d);
  d = m.cerrarPeriodo(ACTUAL, { fecha: '2026-10-02T00:00:00Z' })(d);
  assert.equal(periodo(d).estado, 'cerrado');
  const pagado = calcular(d).liquidaciones.find((l) => l.codigoVendedor === '05').totalAPagar;
  d = m.fijarMonto(ACTUAL, '05', 'CELULAR', 9900)(m.reabrirPeriodo(ACTUAL)(d));
  const r = situacionDelCierre(periodo(d), calcular(d)).respuestas;
  assert.equal(r.find((x) => x.codigo === '05').pagado, pagado);
  assert.equal(r.find((x) => x.codigo === '21').pagado, undefined);
});

test('la diferencia de un periodo cerrado se propone una sola vez y no lo cambia', () => {
  const d = con(datosDemo(), ANTERIOR, (p) => ({ ...p, config: { ...p.config, cuotas: { ...p.config.cuotas, 21: [100, 200] } } }));
  const completo = periodo(d, ANTERIOR);
  const tardias = completo.lineas.filter((l) => l.codigoVendedor === '21' && l.cantidad > 0 && l.precioVenta > 0).slice(-3);
  const ids = new Set(tardias.map((l) => l.id));
  const cerrado = { ...completo, lineas: completo.lineas.filter((l) => !ids.has(l.id)) };
  const parcial = con(d, ANTERIOR, () => cerrado);
  const [x] = diferenciasDelCierre(parcial, cerrado, tardias);
  const comisiones = (datos) => calcular(datos, ANTERIOR).liquidaciones.find((l) => l.codigoVendedor === '21').comisiones;
  assert.equal(x.diferencia, comisiones(d) - comisiones(parcial));
  assert.equal(x.ventas.length, 3);
  const pagada = m.decidirDiferencia(ACTUAL, { de: ANTERIOR, vendedor: '21', ventas: x.ventas, monto: 1500, nota: '3 ventas del periodo anterior.' })(parcial);
  assert.equal(periodo(pagada).montos['21'][CONCEPTO_DIFERENCIA], 1500);
  assert.equal(periodo(pagada, ANTERIOR), cerrado);
  assert.deepEqual(diferenciasDelCierre(pagada, cerrado, tardias), []);
});

test('la comisión de cada nivel se ve antes de alcanzarlo y no cambia el cálculo', () => {
  const d = revisado();
  const liq = (datos, codigo) => calcular(datos).liquidaciones.find((l) => l.codigoVendedor === codigo);
  const niveles = comisionPorNivel(d, periodo(d), liq(d, '02'));
  for (const n of [1, 2]) assert.equal(niveles[n].total, liq(m.fijarAjusteCuota(ACTUAL, '02', { nivel: n })(d), '02').comisiones);
  assert.ok(niveles[1].total > liq(d, '02').comisiones);
  assert.equal(comisionPorNivel(d, periodo(d), liq(d, '05')), null);
});

test('la nota de un monto sale en el reporte solo si hay monto', () => {
  const nota = (d) => armarReporte({ datos: d, periodo: periodo(d), calculo: calcular(d), codigos: ['05'] }).vendedores[0].filas.find((f) => f.codigo === 'CELULAR').nota;
  const d = m.todos(m.fijarMonto(ACTUAL, '05', 'CELULAR', 5000), m.fijarNota(ACTUAL, '05', 'CELULAR', ' Equipo nuevo '))(datosDemo());
  assert.equal(nota(d), 'Equipo nuevo');
  assert.equal(nota(m.fijarMonto(ACTUAL, '05', 'CELULAR', 0)(d)), undefined);
  assert.equal(nota(m.fijarNota(ACTUAL, '05', 'CELULAR', '')(d)), undefined);
});

test('el trabajo sin terminar une borradores y consultas, sin lo que ya no se puede retomar', () => {
  const inicial = datosDemo();
  const venta = periodo(inicial).lineas[0];
  const d = con(inicial, ACTUAL, (p) => ({ ...p, lineas: p.lineas.map((l) => (l.id === venta.id ? { ...l, consulta: { a: 'Gerencia', pregunta: '¿Quién aprobó el precio?' } } : l)) }));
  const lista = trabajoSinTerminar(d, [
    { tipo: 'descuentos', periodo: ACTUAL, id: '05', fecha: '2026-09-20T10:00:00Z' },
    { tipo: 'correccion', periodo: ACTUAL, id: venta.id, fecha: '2026-09-21T10:00:00Z' },
    { tipo: 'correccion', periodo: ACTUAL, id: 'no-existe', fecha: '2026-09-22T10:00:00Z' },
    { tipo: 'descuentos', periodo: ANTERIOR, id: '05', fecha: '2026-09-22T10:00:00Z' },
  ]);
  assert.deepEqual(lista.map((x) => x.clave.split('|')[0]), ['correccion', 'descuentos', 'consultas']);
  assert.equal(lista[2].detalle, '¿Quién aprobó el precio?');
  assert.ok(!lista[2].lugar);
});

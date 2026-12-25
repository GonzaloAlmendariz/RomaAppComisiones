import test from 'node:test';
import assert from 'node:assert/strict';
import { elegirDelExcel } from '../store/mutators.js';
import { calcularPeriodo } from './calculo.js';
import { compararPagos, resumenComparacion, textoDelGrupo, TIPOS } from './comparacionExcel.js';
import { casosElegidos, elegir } from './eleccionExcel.js';
import { hojasDeExcelAnterior } from './ejemplo.js';
import { leerPagosDeExcel } from './excelAnterior.js';
import { datosPractica, MOMENTO } from './practica.js';

const datos = datosPractica(MOMENTO.REVISADO);
const periodo = datos.periodos.at(-1);
const calculo = calcularPeriodo(datos, periodo);
const con = (p) => ({ ...datos, periodos: datos.periodos.map((x) => (x.id === p.id ? p : x)) });

/** El Excel que dice lo mismo que la app: cada pago con sus ventas y su pie, en céntimos. */
const igualALaApp = (c = calculo, p = periodo) => c.liquidaciones.map((l) => ({
  hoja: l.vendedor.nombre, codigo: l.codigoVendedor, nombre: l.vendedor.nombre, periodo: p.id, nivel: l.nivelCuota,
  total: l.totalAPagar, otros: 0, montos: Object.fromEntries(l.filas.map((f) => [f.codigo, f.monto])),
  ventas: c.lineas.filter((x) => x.codigoVendedor === l.codigoVendedor && x.estado !== 'excluida').map((x) => ({
    tipoDoc: x.tipoDoc, serie: x.serie, numero: x.numero, codigoProducto: x.codigoProducto, descripcion: x.descripcion, fecha: x.fecha,
    cantidad: x.cantidad, precioReal: x.precioReal, comision: x.comision, marcaPR: x.provis === true,
  })),
}));
const comparar = (pagos, p = periodo, hojas) => { const d = con(p); return compararPagos(d, p, calcularPeriodo(d, p), pagos, hojas); };
const casosDe = (filas) => filas.flatMap((f) => f.grupos.flatMap((g) => g.casos));
const total = (p, codigo) => calcularPeriodo(con(p), p).liquidaciones.find((l) => l.codigoVendedor === codigo).totalAPagar;
const pagoDe = (pagos, codigo) => pagos.find((x) => x.codigo === codigo);
const conCuota = calculo.liquidaciones.find((l) => l.nivelCuota === 2 && l.vendedor.nombre) ?? calculo.liquidaciones.find((l) => l.nivelCuota);
const COD = conCuota.codigoVendedor;
const retencion = conCuota.filas.find((f) => f.tipo === 'porcentaje');
/** Cambia el pago de un vendedor. «cambio» devuelve lo que se mueve en sus comisiones y en el pie, y el total sigue la cuenta del Excel. */
const alterar = (cambio) => {
  const pagos = igualALaApp();
  const p = pagoDe(pagos, COD);
  const { comisiones = 0, pie = 0 } = cambio(p);
  p.montos.COMISIONES += comisiones;
  p.montos.SUBTOTAL += comisiones;
  const retenido = -Math.round((p.montos.SUBTOTAL * retencion.porcentaje) / 100);
  p.total += comisiones + pie + retenido - p.montos[retencion.codigo];
  p.montos[retencion.codigo] = retenido;
  return pagos;
};
const deElla = (filas) => filas.find((f) => f.codigo === COD);

/** Lo que se exige ante cualquier diferencia: con el Excel da su total, con la app da el de antes, y al quitar la elección todo vuelve. */
function sirveParaElegir(pagos, nombre) {
  const f = deElla(comparar(pagos));
  assert.equal(f.estado, 'por-elegir', nombre);
  const casos = f.grupos.flatMap((g) => g.casos);
  const conExcel = elegir(periodo, casos, 'excel');
  assert.ok(Math.abs(total(conExcel, COD) - pagoDe(pagos, COD).total) <= 100, `${nombre}: ${total(conExcel, COD)} y ${pagoDe(pagos, COD).total}`);
  assert.equal(deElla(comparar(pagos, conExcel)).pendientes, 0, `${nombre}: con el Excel no queda nada por elegir`);
  const conApp = elegir(periodo, casos, 'app');
  assert.equal(total(conApp, COD), conCuota.totalAPagar, nombre);
  assert.equal(deElla(comparar(pagos, conApp)).estado, 'elegido', nombre);
  const devuelto = elegirDelExcel(periodo.id, casos, null)(con(conExcel)).periodos.find((x) => x.id === periodo.id);
  assert.equal(total(devuelto, COD), conCuota.totalAPagar, `${nombre}: al quitar lo elegido vuelve el total de antes`);
  assert.deepEqual(casosElegidos(devuelto), []);
  return f;
}

test('un Excel con los mismos pagos no pide elegir nada', () => {
  const filas = comparar(igualALaApp());
  assert.equal(filas.length, calculo.liquidaciones.length);
  assert.deepEqual(filas.filter((f) => f.estado !== 'iguales').map((f) => [f.nombre, f.grupos]), []);
  assert.equal(resumenComparacion(filas), `Los ${filas.length} pagos coinciden.`);
});

test('el Excel de ejemplo trae diferencias de varios motivos, y primero van los que faltan elegir', () => {
  const { pagos } = leerPagosDeExcel(hojasDeExcelAnterior(calculo));
  const filas = comparar(pagos);
  const pendientes = filas.filter((f) => f.estado === 'por-elegir');
  assert.equal(pendientes.length, 4);
  assert.deepEqual(filas.slice(0, 4), pendientes);
  assert.match(resumenComparacion(filas), /Falta elegir en 4 vendedores/);
  assert.deepEqual([...new Set(casosDe(filas).map((c) => c.tipo))].sort(), ['bajo-precio', 'comision', 'monto:CELULAR', 'nivel', 'provis']);
  const conExcel = elegir(periodo, casosDe(filas), 'excel');
  assert.ok(comparar(pagos, conExcel).every((f) => f.estado === 'iguales'));
});

const unaVenta = (p) => p.ventas.find((v) => v.comision > 500 && v.tipoDoc !== 'NC');
const CASOS = {
  'otra comisión en una venta': alterar((p) => { const v = unaVenta(p); const comisiones = v.comision; v.comision *= 2; return { comisiones }; }),
  'una venta sin comisión': alterar((p) => { const v = unaVenta(p); const comisiones = -v.comision; v.comision = 0; return { comisiones }; }),
  'una venta que falta en el Excel': alterar((p) => { const v = unaVenta(p); p.ventas = p.ventas.filter((x) => x !== v); return { comisiones: -v.comision }; }),
  'una venta repetida en el Excel': alterar((p) => { const v = unaVenta(p); p.ventas.push({ ...v }); return { comisiones: v.comision }; }),
  'el total de comisiones escrito a mano': alterar(() => ({ comisiones: 6100 })),
  'otra retención': (() => { const pagos = igualALaApp(); const p = pagoDe(pagos, COD); const r = -Math.round(p.montos.SUBTOTAL * 0.3); p.total += r - p.montos[retencion.codigo]; p.montos[retencion.codigo] = r; return pagos; })(),
  'otro descuento': alterar((p) => { p.montos.CELULAR = (p.montos.CELULAR ?? 0) - 3000; return { pie: -3000 }; }),
  'un monto con otro nombre': alterar((p) => { p.otros = -4500; return { pie: -4500 }; }),
  'el total escrito a mano': alterar(() => ({ pie: 7700 })),
};
for (const [nombre, pagos] of Object.entries(CASOS)) test(`elegir con ${nombre}`, () => { sirveParaElegir(pagos, nombre); });

test('un descuento distinto se nombra con su concepto', () => {
  const [g] = deElla(comparar(CASOS['otro descuento'])).grupos;
  assert.equal(g.tipo, 'monto:CELULAR');
  assert.equal(textoDelGrupo(g, periodo.config.conceptos), 'Descuento por celular');
});

test('si después de elegir la app cambia uno de los dos datos, vuelve a preguntar', () => {
  const pagos = CASOS['otro descuento'];
  const casos = deElla(comparar(pagos)).grupos.flatMap((g) => g.casos);
  const conApp = elegir(periodo, casos, 'app');
  assert.equal(deElla(comparar(pagos, conApp)).pendientes, 0);
  const otros = structuredClone(pagos);
  const p = pagoDe(otros, COD);
  p.montos.CELULAR -= 1000; p.total -= 1000;
  assert.equal(deElla(comparar(otros, conApp)).pendientes, 1);
});

test('elegir dos veces lo mismo no cambia nada, y se puede pasar de un lado al otro', () => {
  const pagos = CASOS['otra comisión en una venta'];
  const casos = deElla(comparar(pagos)).grupos.flatMap((g) => g.casos);
  const una = elegir(periodo, casos, 'excel');
  assert.equal(total(elegir(una, casos, 'excel'), COD), total(una, COD));
  assert.equal(total(elegir(una, casos, 'app'), COD), conCuota.totalAPagar);
  assert.equal(total(elegir(elegir(una, casos, 'app'), casos, 'excel'), COD), total(una, COD));
});

test('elegir en un vendedor no cambia el pago de los demás', () => {
  const casos = deElla(comparar(CASOS['otro descuento'])).grupos.flatMap((g) => g.casos);
  const p = elegir(periodo, casos, 'excel');
  for (const l of calculo.liquidaciones) if (l.codigoVendedor !== COD) assert.equal(total(p, l.codigoVendedor), l.totalAPagar);
});

test('una corrección hecha a mano antes de elegir vuelve al quitar lo elegido', () => {
  const linea = calculo.lineas.find((l) => l.codigoVendedor === COD && l.comision > 500 && l.tipoDoc !== 'NC');
  const correccion = { comision1: 700, motivo: 'Acuerdo' };
  const corregido = { ...periodo, lineas: periodo.lineas.map((l) => (l.id === linea.id ? { ...l, correccion } : l)) };
  const pagos = CASOS['otra comisión en una venta'];
  const casos = deElla(comparar(pagos, corregido)).grupos.flatMap((g) => g.casos);
  const devuelto = elegirDelExcel(periodo.id, casos, null)(con(elegir(corregido, casos, 'excel'))).periodos.find((x) => x.id === periodo.id);
  assert.deepEqual(devuelto.lineas.find((l) => l.id === linea.id).correccion, correccion);
});

test('una venta que la app no tiene se dice y no se puede tomar del Excel', () => {
  const pagos = alterar((p) => { p.ventas.push({ ...unaVenta(p), numero: '9999999', comision: 900 }); return { comisiones: 900 }; });
  const g = deElla(comparar(pagos)).grupos.find((x) => x.tipo === 'solo-excel');
  assert.equal(g.casos.length, 1);
  assert.equal(g.casos[0].cambio ?? null, null);
  assert.ok(TIPOS['solo-excel'].sinExcel);
});

test('un vendedor en dos hojas se compara con la que se elija, y el que está en un solo lado se dice', () => {
  const pagos = igualALaApp();
  const copia = { ...structuredClone(pagos[0]), hoja: 'Copia', total: pagos[0].total + 5000 };
  const ajeno = { ...structuredClone(pagos[1]), codigo: '888', hoja: 'Otra' };
  const todos = [...pagos.slice(0, -1), copia, ajeno];
  const filas = comparar(todos);
  assert.equal(new Set(filas.map((f) => f.codigo)).size, filas.length);
  assert.equal(filas.find((f) => f.codigo === '888').estado, 'solo-excel');
  assert.equal(filas.find((f) => f.codigo === pagos.at(-1).codigo).estado, 'solo-app');
  assert.deepEqual(filas.find((f) => f.codigo === pagos[0].codigo).hojas, [pagos[0].hoja, 'Copia']);
  assert.equal(comparar(todos, periodo, { [pagos[0].codigo]: 'Copia' }).find((f) => f.codigo === pagos[0].codigo).excel, copia.total);
});

test('un periodo sin pagos en el Excel no inventa diferencias', () => {
  assert.ok(comparar([]).every((f) => f.estado === 'solo-app' && !f.grupos.length));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularPeriodo } from './calculo.js';
import { compraCompleta, comprasDelPeriodo, comprasParaUnir, obsequioPosible, resumirCompra } from './compras.js';
import { datosDemo } from './demo.js';
import { resultadoDeVenta } from './resultadoVenta.js';
import { seguimientoDelSobreprecio } from './sobreprecio.js';
import { ajustarDescuento, corregirLinea, separarDeCompra, unirACompra } from '../store/mutators.js';

const ID = '2026-09';
/** ventas: [id, documento, cliente, precio de venta, precio real, más datos]. Todas pagan S/ 1 por unidad. */
function calcular(ventas, cambio = (d) => d) {
  const base = datosDemo(ID);
  const demo = base.periodos.find((p) => p.id === ID);
  const modelo = demo.lineas.find((l) => l.codigoVendedor === '02' && l.tipoDoc === 'BV');
  const periodo = {
    ...demo, montos: {},
    lineas: ventas.map(([id, numero, codigoCliente, precioVenta, , mas]) => ({ ...modelo, id, numero, codigoCliente, codigoProducto: id.toUpperCase(), descripcion: id, precioVenta, cantidad: 1, total: precioVenta, fecha: '2026-09-01', formaPago: '00 CONTADO', ...mas })),
    productos: ventas.map(([id, , , , precioBase]) => ({ codigo: id.toUpperCase(), descripcion: id, unidad: 'UND', precioBase, precioTienda: null, precioMinimo: null, comision1: 100, comision2: null })),
    config: { ...demo.config, cuotas: { '02': [1, 1e9] } },
  };
  const datos = cambio({ ...base, periodos: [periodo] });
  const c = calcularPeriodo(datos, datos.periodos[0]);
  return { c, datos, liq: c.liquidaciones.find((l) => l.codigoVendedor === '02'), linea: (id) => c.lineas.find((l) => l.id === id) };
}
const juego = [['espejo', '1', 'A1', 9000, 13000], ['mueble', '1', 'A1', 20000, 14000]];

test('en un juego, un producto compensa al otro: se pagan las dos comisiones y lo que sobra no', () => {
  const { c, liq, linea } = calcular(juego);
  const compra = compraCompleta(c.lineas, linea('espejo'));
  assert.deepEqual([compra.enContra, compra.aFavor, compra.resultado, compra.compensacion], [4000, 6000, 2000, 'completa']);
  assert.deepEqual([liq.comisiones, liq.sinCompensar, liq.totalAPagar], [200, 0, 100]);
});

test('dos documentos del mismo cliente y día son una compra; otro cliente u otro día, no', () => {
  const en = (mas, cliente = 'A1') => calcular([juego[0], ['mueble', '2', cliente, 20000, 14000, mas]]).liq.sinCompensar;
  assert.equal(en({}), 0);
  assert.equal(en({}, 'B2'), 4000);
  assert.equal(en({ fecha: '2026-09-02' }), 4000);
  // Sin un cliente identificado no se sabe si son la misma persona.
  assert.equal(calcular([['espejo', '1', '00000000', 9000, 13000], ['mueble', '2', '00000000', 20000, 14000]]).liq.sinCompensar, 4000);
});

test('la encargada une compras de otro cliente y las separa', () => {
  const ventas = [juego[0], ['mueble', '2', 'B2', 20000, 14000]];
  const { c, linea } = calcular(ventas);
  const compra = compraCompleta(c.lineas, linea('espejo'));
  const [otra] = comprasParaUnir(c.lineas, compra);
  assert.deepEqual([otra.mismoCliente, otra.mismoDia, otra.resultado], [false, true, 6000]);
  const unir = unirACompra(ID, otra.documentos.map((d) => d.clave), compra.clave, { motivo: 'Movilidad', otroCliente: true });
  const unida = calcular(ventas, unir);
  assert.equal(unida.liq.sinCompensar, 0);
  assert.equal(compraCompleta(unida.c.lineas, unida.linea('espejo')).documentos.length, 2);
  assert.equal(calcular(ventas, (d) => separarDeCompra(ID, otra.documentos[0].clave)(unir(d))).liq.sinCompensar, 4000);
  // Un documento que la app juntó sola también se puede separar.
  const juntos = [juego[0], ['mueble', '2', 'A1', 20000, 14000]];
  const documento = compraCompleta(calcular(juntos).c.lineas, calcular(juntos).linea('mueble')).documentos[1].clave;
  const separar = separarDeCompra(ID, documento);
  assert.equal(calcular(juntos, separar).liq.sinCompensar, 4000);
  // También después de volver a unirlo.
  const grupo = compraCompleta(calcular(juntos).c.lineas, calcular(juntos).linea('espejo')).clave;
  const deNuevo = (d) => unirACompra(ID, [documento], grupo)(separar(d));
  assert.equal(calcular(juntos, deNuevo).liq.sinCompensar, 0);
  assert.equal(calcular(juntos, (d) => separar(deNuevo(d))).liq.sinCompensar, 4000);
});

test('se puede separar el documento al que se unieron otros', () => {
  // Sin cliente identificado, la clave de la compra es la del propio documento.
  const ventas = [['espejo', '1', '', 15000, 19000], ['mueble', '2', '', 20000, 14000]];
  const { c, linea } = calcular(ventas);
  const [primero, segundo] = ['espejo', 'mueble'].map((id) => compraCompleta(c.lineas, linea(id)));
  const unir = unirACompra(ID, [segundo.documentos[0].clave], primero.clave);
  assert.equal(calcular(ventas, unir).liq.sinCompensar, 0);
  assert.equal(calcular(ventas, (d) => separarDeCompra(ID, primero.documentos[0].clave)(unir(d))).liq.sinCompensar, 4000);
});

test('un obsequio toma su precio de lista y lo cubre la compra', () => {
  const ventas = [...juego, ['cruceta', '1', 'A1', 0, 1500]];
  const { c, linea } = calcular(ventas);
  const o = obsequioPosible(linea('cruceta'), compraCompleta(c.lineas, linea('cruceta')));
  assert.deepEqual(o, { precioReal: 1500, valor: 1500, alcanza: true });
  const con = calcular(ventas, corregirLinea(ID, 'cruceta', { precioReal: o.precioReal }));
  assert.deepEqual([con.liq.comisiones, con.liq.sinCompensar, compraCompleta(con.c.lineas, con.linea('mueble')).resultado], [300, 0, 500]);
  assert.equal(obsequioPosible(linea('espejo'), compraCompleta(c.lineas, linea('espejo'))), null);
});

test('una devolución va con la compra que devuelve, y sin ella no descuenta', () => {
  const nota = (ref) => ['mueble', '9', 'A1', 20000, 14000, { id: 'n', tipoDoc: 'NC', serie: 'N1', cantidad: -1, total: -20000, fecha: '2026-09-05', refTipoDoc: 'BV', refSerie: ref ? undefined : 'X', refNumero: '1' }];
  const lineas = calcular(juego).datos.periodos[0].lineas;
  const nc = { ...lineas[1], id: 'n', tipoDoc: 'NC', serie: 'N1', numero: '9', fecha: '2026-09-05', refTipoDoc: 'BV', refSerie: lineas[1].serie, refNumero: '1' };
  const compras = comprasDelPeriodo({ lineas: [...lineas, nc] });
  assert.equal(compras.get('n'), compras.get('espejo'));
  const sola = calcular([[...nota(false)]]);
  assert.equal(sola.liq.sinCompensar, 0);
});

test('una venta excluida o sin precio real se ve y no cuenta en el resultado', () => {
  const v = (id, sobreprecio, mas) => ({ id, codigoVendedor: '02', fecha: '2026-09-01', tipoDoc: 'BV', serie: 'B1', numero: '1', total: 1000, comision: 100, precioReal: 900, estado: 'calculada', sobreprecio, ...mas });
  const r = resumirCompra('x', [v('a', -300), v('b', 100), v('c', 900, { estado: 'excluida' }), v('d', null, { precioReal: null })]);
  assert.deepEqual([r.ventas.length, r.compensacion, r.falta, r.total, r.sinComparar.map((l) => l.id)], [4, 'parcial', 200, 3000, ['d']]);
});

test('la encargada ajusta cuánto se descuenta por una compra y la empresa asume el resto', () => {
  const ventas = [['espejo', '1', 'A1', 9000, 13000], ['mueble', '1', 'A1', 15000, 14000]];
  const { c, liq, linea } = calcular(ventas);
  const compra = compraCompleta(c.lineas, linea('espejo'));
  assert.deepEqual([compra.sinCubrir, compra.falta, compra.asumido, liq.sinCompensar], [3000, 3000, 0, 3000]);

  const ajustar = (descontar) => ajustarDescuento(ID, compra.clave, { descontar, faltaba: 3000, motivo: 'Autorizado por gerencia' });
  const parte = calcular(ventas, ajustar(1000));
  const ajustada = compraCompleta(parte.c.lineas, parte.linea('espejo'));
  assert.deepEqual([ajustada.falta, ajustada.asumido, ajustada.resultado, parte.liq.sinCompensar], [1000, 2000, -3000, 1000]);
  // El seguimiento por venta y el resultado de cada una suman lo mismo que la liquidación.
  const suyas = parte.c.lineas.filter((l) => l.codigoVendedor === '02');
  const s = seguimientoDelSobreprecio(suyas);
  assert.deepEqual([s.compensado, s.asumido, s.porDescontar], [1000, 2000, 1000]);
  assert.equal(resultadoDeVenta(parte.linea('espejo'), parte.c.lineas, parte.liq).asumido, 2000);

  assert.equal(calcular(ventas, ajustar(0)).liq.sinCompensar, 0);
  assert.equal(calcular(ventas, (d) => ajustarDescuento(ID, compra.clave, null)(ajustar(0)(d))).liq.sinCompensar, 3000);
});

test('si la compra cambia después del ajuste, solo se asume lo que se había decidido', () => {
  const clave = compraCompleta(calcular([juego[0]]).c.lineas, calcular([juego[0]]).linea('espejo')).clave;
  const con = (ventas) => calcular(ventas, ajustarDescuento(ID, clave, { descontar: 1000, faltaba: 4000, motivo: 'Movilidad' })).liq.sinCompensar;
  assert.equal(con([juego[0]]), 1000);
  // Falta S/ 10 más: lo nuevo se descuenta.
  assert.equal(con([juego[0], ['balde', '1', 'A1', 4000, 5000]]), 2000);
  // Falta menos de lo que se asumía: no queda nada por descontar, y tampoco se paga de más.
  assert.equal(con([juego[0], ['balde', '1', 'A1', 7000, 5000]]), 0);
  assert.equal(con(juego), 0);
});

// Lo que la ayuda promete sobre cada archivo tiene que ser lo que la app lee. Todos los datos son inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import leerExcel from 'read-excel-file/node';
import { leerHojasSieerp } from './carga.js';
import { lecturasDeNumero } from './dinero.js';
import { columnasVisibles, FORMATOS, letraDe, simple } from './formatos.js';
import { leerHojasDePrecios, leerListaPrecios } from './listasPrecios.js';
import { leerPegado } from './registro.js';
import { aFechaIso, COLUMNAS_SIEERP, DATO_DE_COLUMNA, NECESARIAS_PARA_EL_PAGO, OBLIGATORIAS } from './sieerp.js';
import { plantillaExcel } from '../reportes/plantillas.js';

const ventas = FORMATOS.ventas.columnas;
const conEjemplo = ventas.filter((c) => c.ejemplo);
const hojaDeVentas = (nombre = (c) => c.columna, filas = [0, 1, 2]) => [{ data: [conEjemplo.map(nombre), ...filas.map((i) => conEjemplo.map((c) => c.ejemplo[i]))] }];
const conCelda = (columna, valor) => { const [{ data }] = hojaDeVentas(undefined, [0]); data[1][conEjemplo.findIndex((c) => c.columna === columna)] = valor; return leerHojasSieerp([{ data }]); };

test('las columnas obligatorias que se muestran son las que exige la lectura', () => {
  assert.deepEqual(ventas.filter((c) => c.obligatoria).map((c) => c.columna).sort(), [...OBLIGATORIAS, ...NECESARIAS_PARA_EL_PAGO].sort());
  for (const c of ventas.flatMap((x) => x.columnas ?? [x.columna])) assert.ok(c in COLUMNAS_SIEERP, c);
  for (const c of OBLIGATORIAS) assert.ok(DATO_DE_COLUMNA[c]);
});

test('ningún nombre equivalente señala dos datos', () => {
  for (const [id, f] of Object.entries(FORMATOS)) {
    const nombres = f.columnas.flatMap((c) => [...(c.columnas ?? [c.columna]), ...(c.otros ?? [])].map(simple));
    const repetidos = nombres.filter((n, i) => nombres.indexOf(n) !== i);
    assert.deepEqual(repetidos, [], id);
  }
});

test('el ejemplo de ventas se lee completo, con los nombres de SIEERP y con cada nombre equivalente', () => {
  const base = leerHojasSieerp(hojaDeVentas());
  assert.deepEqual([base.errores, base.lineas.length, base.equivalentes], [[], 3, []]);
  for (const c of conEjemplo) {
    for (const otro of c.otros ?? []) {
      const r = leerHojasSieerp(hojaDeVentas((x) => (x === c ? otro.toUpperCase() : x.columna)));
      assert.deepEqual([r.errores, r.lineas], [[], base.lineas], otro);
    }
  }
});

test('dos columnas para el mismo dato no se eligen al azar, salvo que una tenga el nombre de SIEERP', () => {
  const [{ data }] = hojaDeVentas((c) => (c.columna === 'cdVend' ? 'Cod Vendedor' : c.columna));
  const doble = (nombre) => [{ data: data.map((f, i) => [...f, i ? '99' : nombre]) }];
  assert.match(leerHojasSieerp(doble('Código de vendedor')).errores[0].mensaje, /más de una columna para "cdVend" \(código de vendedor\)/);
  const r = leerHojasSieerp(doble('cdVend'));
  assert.deepEqual([...new Set(r.lineas.map((l) => l.codigoVendedor))], ['99']);
});

test('un dato que no se entiende dice la celda, lo que trae y cómo corregirlo', () => {
  const [e] = conCelda('Cantidad', 'diez').errores;
  assert.equal(e.celda, `${letraDe(conEjemplo.findIndex((c) => c.columna === 'Cantidad'))}2`);
  assert.match(e.mensaje, /"diez".*por ejemplo 10/);
  assert.match(conCelda('Precio', null).errores[0].mensaje, /El precio está vacío/);
  assert.match(conCelda('Fecha', '09/22/2026').errores[0].mensaje, /día, mes y año/);
  assert.match(conCelda('Codigo', '9.1E+06').errores[0].mensaje, /abrevió el código/);
  assert.match(conCelda('Codigo', new Date('2026-09-01')).errores[0].mensaje, /en una fecha/);
  assert.match(conCelda('Tdoc', 'XX').errores[0].mensaje, /Usa BV/);
});

test('códigos con apóstrofo o con decimales en cero se leen como el código', () => {
  assert.equal(conCelda('Codigo', "'0009001").lineas[0].codigoProducto, '0009001');
  assert.equal(conCelda('Codigo', '9001.0').lineas[0].codigoProducto, '9001');
});

test('fechas con el mes en letras', () => {
  for (const f of ['22 de setiembre de 2026', '22-set-2026', '22-sep-26', '22 septiembre 2026', '22/SET/2026', '22 de setiembre del 2026']) assert.equal(aFechaIso(f), '2026-09-22', f);
  for (const f of ['31 de setiembre de 2026', '22 de brumario de 2026', '22 ma 2026']) assert.equal(aFechaIso(f), null, f);
});

test('montos con apóstrofo de miles y con el signo antes del símbolo', () => {
  assert.deepEqual(lecturasDeNumero("1'250.50"), [1250.5]);
  assert.deepEqual(lecturasDeNumero("S/ 1'250,000"), [NaN]);
  assert.deepEqual(lecturasDeNumero('-S/ 20.00'), [-20]);
});

const precios = columnasVisibles('precios');
const filaDe = (i) => precios.map((c) => c.ejemplo[i]);

test('el ejemplo de la lista de precios se lee con cada nombre equivalente', () => {
  const base = leerListaPrecios([precios.map((c) => c.columna), filaDe(0), filaDe(1)]);
  assert.deepEqual([base.errores, base.items.length], [[], 2]);
  for (const c of precios) {
    for (const otro of c.otros ?? []) {
      const r = leerListaPrecios([precios.map((x) => (x === c ? otro : x.columna)), filaDe(0), filaDe(1)]);
      assert.deepEqual([r.errores, r.items], [[], base.items], otro);
    }
  }
});

test('lista de precios con encabezados en dos filas y repetidos por sección en otro orden', () => {
  const r = leerListaPrecios([
    ['LISTA DEMO'], ['Código', 'Producto', 'PRECIOS', null, null], [null, null, 'P1', 'P2', 'P3'],
    ['0001', 'UNO', 10, 11, 12], ['SANITARIOS'], ['Producto', 'Código', 'P3', 'P2', 'P1'], ['DOS', '0002', 22, 21, 20],
  ]);
  assert.deepEqual(r.errores, []);
  assert.deepEqual(r.items.map((i) => [i.codigo, i.descripcion, i.p1, i.p3]), [['0001', 'UNO', 1000, 1200], ['0002', 'DOS', 2000, 2200]]);
});

test('la lista de precios dice todas las columnas que faltan y la celda de cada error', () => {
  const falta = leerListaPrecios([['Ref', 'Producto', 'P1', 'P2'], ['1', 'UNO', 1, 2]]).errores[0].mensaje;
  assert.match(falta, /"Código".*"P3" \(precio público\).*no se reconocen: "Ref"/);
  const r = leerListaPrecios([['Código', 'Producto', 'P1', 'P2', 'P3'], ['1', 'UNO', 10, 'consultar', 12], ['2', 'DOS', 10, 11, null]]);
  assert.deepEqual(r.errores.map((e) => e.celda), ['D2', 'E3']);
  assert.match(leerHojasDePrecios([{ data: [] }]).errores[0].mensaje, /vacío/);
});

const FILAS = [{ codigo: '01' }, { codigo: '02' }, { codigo: '05' }];
const COLUMNAS = [{ id: 'cuota1', nombre: 'Cuota nivel 1', corto: 'Nivel 1' }, { id: 'cuota2', nombre: 'Cuota nivel 2', corto: 'Nivel 2' }, { id: 'CELULAR', nombre: 'Descuento por celular', corto: 'Celular', signo: -1 }];
const pegar = (t, desde = { fila: 2, columna: 2 }) => leerPegado(t, FILAS, COLUMNAS, desde);
const valores = (r) => r.celdas.map((c) => [c.codigo, c.columna, c.texto]);

test('cuotas pegadas con sus encabezados: cada monto va a su vendedor y columna, desde cualquier celda', () => {
  const r = pegar('Celular\tCuota nivel 2\tVendedor\tCódigo\tCuota nivel 1\tNotas\n-42\t200,000\tAna Demo\t2\t180,000\tver\n\t130000\tLuis Demo\t05\t110000\t');
  assert.equal(r.error, null);
  assert.deepEqual(valores(r), [['02', 'CELULAR', '42'], ['02', 'cuota2', '200,000'], ['02', 'cuota1', '180,000'], ['05', 'cuota2', '130000'], ['05', 'cuota1', '110000']]);
  assert.deepEqual(r.ignoradas, ['Notas']);
});

test('cuotas pegadas sin encabezados pero con nombre: el nombre no se toma como monto', () => {
  assert.deepEqual(valores(pegar('01\tAna Demo\t100\t200\n02\tLuis Demo\t300\t400', { fila: 0, columna: 0 })), [['01', 'cuota1', '100'], ['01', 'cuota2', '200'], ['02', 'cuota1', '300'], ['02', 'cuota2', '400']]);
});

test('cuotas con encabezados incompletos: no se pega nada y se dice por qué', () => {
  assert.match(pegar('Vendedor\tCuota nivel 1\nAna\t100').error, /Falta la columna "Código"/);
  assert.match(pegar('Código\tMeta\n01\t100').error, /no son de esta tabla/);
  assert.match(pegar('Código\tCuota nivel 1\n01\t100\n1\t200').error, /repetido/);
  assert.match(pegar('Código\tNivel 1\tCuota nivel 1\n01\t100\t200').error, /dos columnas/);
});

const COLORES = { primario: '#123456', 'sobre-primario': '#ffffff' };
const abrir = async (blob) => leerExcel(Buffer.from(await blob.arrayBuffer()));

test('la plantilla de precios, llena, se lee sin errores, y vacía no trae productos', async () => {
  const llena = await abrir(await plantillaExcel('precios', COLORES, [0, 1].map((i) => Object.fromEntries(precios.map((c) => [c.campo, c.ejemplo[i]])))));
  const r = leerHojasDePrecios(llena);
  assert.deepEqual([r.errores, r.items.map((i) => i.codigo)], [[], ['0009001', '0009002']]);
  assert.equal(leerHojasDePrecios(await abrir(await plantillaExcel('precios', COLORES))).items.length, 0);
});

test('la plantilla de cuotas trae los encabezados que reconoce el pegado', async () => {
  const [{ data }] = await abrir(await plantillaExcel('cuotas', COLORES, [{ codigo: '02', vendedor: 'Ana Demo', cuota1: 180000, cuota2: null }]));
  const r = pegar(data.map((f) => f.map((c) => c ?? '').join('\t')).join('\n'));
  assert.deepEqual([r.error, valores(r)], [null, [['02', 'cuota1', '180000']]]);
});

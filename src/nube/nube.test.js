import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { datosDemo } from '../domain/demo.js';
import { ConflictoDeDatos } from '../store/almacen.js';
import { CLAVE_BORRADORES } from '../store/borradores.js';
import { crearAdministrador } from './administrador.js';
import { crearCodigo, errorDeClave, normalizarCodigo } from './cripto.js';
import { nombreDeLaptop } from './cuenta.js';
import { crearMemoriaNube, unirExtras } from './memoriaNube.js';
import { crearLaptop, crearServidor, ORIGEN } from './prueba.js';
import { crearSoporte, pantallaDe, sinDatos } from './soporte.js';
import { atender } from '../../servidor/src/api.js';

const DNI = '40000001';
const CLAVE = 'lluvia mesa tren azul';
const OTRA = 'puente lana sol verde';
const MIN = 60000;
const motivo = (m) => (e) => e.motivo === m;
const demo = () => { const d = datosDemo('2026-09'); return { ...d, periodos: d.periodos.map((p) => ({ ...p, lineas: p.lineas.slice(0, 5) })) }; };
const cambiar = (datos, id, estado) => ({ ...datos, periodos: datos.periodos.map((p) => (p.id === id ? { ...p, estado } : p)) });

async function conCuenta() {
  const servidor = await crearServidor();
  await servidor.administrador.poner({ dni: DNI, clave: CLAVE });
  const trabajo = crearLaptop(servidor);
  const llave = await trabajo.cuenta.entrar({ dni: DNI, clave: CLAVE });
  return { servidor, trabajo, llave, codigo: servidor.codigo };
}
async function conDos() {
  const base = await conCuenta();
  const casa = crearLaptop(base.servidor, { red: '10.0.0.2' });
  const llaveCasa = await casa.cuenta.entrar({ dni: DNI, clave: CLAVE });
  return { ...base, casa, a: base.trabajo.almacen(base.llave), b: casa.almacen(llaveCasa) };
}
const eventos = (s) => s.exec('SELECT evento FROM accesos ORDER BY n').toArray().map((x) => x.evento);

describe('ingreso', () => {
  it('solo ingresan los DNI permitidos, cada uno con su clave y con los mismos datos', async () => {
    const servidor = await crearServidor();
    const l = crearLaptop(servidor);
    assert.equal((await l.cuenta.situacion()).paso, 'sin-accesos');
    const admin = servidor.administrador;
    await admin.poner({ dni: DNI, clave: CLAVE });
    await admin.poner({ dni: '4000 0002', clave: OTRA });
    assert.deepEqual((await admin.listar()).map((u) => u.dni), [DNI, '40000002']);
    await assert.rejects(l.cuenta.entrar({ dni: '40000003', clave: CLAVE }), motivo('clave'));
    await assert.rejects(l.cuenta.entrar({ dni: DNI, clave: OTRA }), motivo('clave'));
    const a = l.almacen(await l.cuenta.entrar({ dni: DNI, clave: CLAVE }));
    await a.guardar(demo());
    await a.enLinea.sincronizar();
    const m = crearLaptop(servidor, { red: '10.0.0.2' });
    const b = m.almacen(await m.cuenta.entrar({ dni: '40000002', clave: OTRA }));
    await b.enLinea.sincronizar();
    assert.equal((await b.leer()).datos.periodos.length, 2);
    await admin.quitar('40000002');
    assert.deepEqual(await admin.listar(), [{ dni: DNI, soporte: false }]);
    await assert.rejects(m.servicio.canal('datos').indice(), motivo('sin-sesion'));
    await assert.rejects(m.cuenta.entrar({ dni: '40000002', clave: OTRA }), motivo('clave'));
    await a.enLinea.sincronizar();
    assert.equal(a.enLinea.estado().estado, 'enviado');
  });

  it('sin el código de administrador no se ven ni se cambian los accesos', async () => {
    const { servidor, trabajo } = await conCuenta();
    // Ni siquiera con una sesión abierta en la app.
    const ajeno = crearAdministrador({ servicio: trabajo.servicio, codigo: crearCodigo() });
    await assert.rejects(ajeno.listar(), motivo('administrador'));
    await assert.rejects(ajeno.quitar(DNI), motivo('administrador'));
    servidor.env.ADMIN_HASH = undefined;
    await assert.rejects(servidor.administrador.listar(), motivo('administrador'));
  });

  it('una laptop nueva entra solo con el DNI y la clave, y sin ellos no recibe nada', async () => {
    const { servidor } = await conCuenta();
    const nueva = crearLaptop(servidor, { red: '10.0.0.3' });
    assert.equal((await nueva.cuenta.situacion()).paso, 'ingreso');
    await assert.rejects(nueva.servicio.canal('datos').indice(), motivo('sin-sesion'));
    await assert.rejects(nueva.cuenta.entrar({ dni: '40000002', clave: CLAVE }), motivo('clave'));
    await nueva.cuenta.entrar({ dni: DNI, clave: CLAVE });
    assert.equal((await nueva.cuenta.situacion()).paso, 'dentro');
  });

  it('espera cada vez más tras claves equivocadas y se reinicia al entrar', async () => {
    const { servidor, trabajo } = await conCuenta();
    const fallar = () => trabajo.cuenta.entrar({ dni: DNI, clave: 'otra clave cualquiera' });
    for (let i = 0; i < 4; i += 1) await assert.rejects(fallar(), motivo('clave'));
    await assert.rejects(fallar(), (e) => e.motivo === 'espera' && e.espera === 30);
    // Durante la espera no entra ni la clave correcta.
    await assert.rejects(trabajo.cuenta.entrar({ dni: DNI, clave: CLAVE }), motivo('espera'));
    servidor.reloj.ahora += MIN;
    await assert.rejects(fallar(), (e) => e.espera === 60);
    servidor.reloj.ahora += 2 * MIN;
    await trabajo.cuenta.entrar({ dni: DNI, clave: CLAVE });
    await assert.rejects(fallar(), motivo('clave'));
  });

  it('limita los intentos de una laptop desconocida, sin impedir el ingreso en la conocida', async () => {
    const { servidor, trabajo } = await conCuenta();
    const ajena = crearLaptop(servidor, { red: '10.9.9.9' });
    for (let i = 0; i < 8; i += 1) await assert.rejects(ajena.cuenta.entrar({ dni: DNI, clave: `clave ajena ${i}` }), motivo('clave'));
    // La clave correcta tampoco sirve durante la espera, y borrar las cookies no la reinicia.
    ajena.cookies.clear();
    await assert.rejects(ajena.cuenta.entrar({ dni: DNI, clave: CLAVE }), motivo('espera'));
    await trabajo.cuenta.entrar({ dni: DNI, clave: CLAVE });
    // Desde muchas redes a la vez también se detiene.
    for (let i = 0; i < 52; i += 1) await servidor.nucleo.entrar({ red: `r${i}`, equipo: null, nombre: 'X', cuenta: '', clave: 'x', huellaEquipo: `e${i}`, huellaSesion: `s${i}` });
    await assert.rejects(crearLaptop(servidor, { red: '10.8.8.8' }).cuenta.entrar({ dni: DNI, clave: CLAVE }), motivo('espera'));
    await trabajo.cuenta.entrar({ dni: DNI, clave: CLAVE });
  });

  it('al cambiar el código de administrador el anterior no sirve, y los accesos y los datos siguen', async () => {
    const { servidor, trabajo, codigo, a } = await conDos();
    await a.guardar(demo());
    await a.enLinea.sincronizar();
    const nuevo = crearCodigo();
    await servidor.administrador.cambiarCodigo(nuevo);
    await assert.rejects(servidor.administrador.listar(), motivo('administrador'));
    const admin = crearAdministrador({ servicio: trabajo.servicio, codigo: nuevo });
    assert.deepEqual((await admin.listar()).map((u) => u.dni), [DNI]);
    await admin.poner({ dni: '40000002', clave: OTRA });
    const otra = crearLaptop(servidor, { red: '10.0.0.4' });
    const c = otra.almacen(await otra.cuenta.entrar({ dni: '40000002', clave: OTRA }));
    await c.enLinea.sincronizar();
    assert.equal((await c.leer()).datos.periodos.length, 2);
    assert.notEqual(codigo, nuevo);
    // También sin ningún acceso definido, como recién publicada.
    const vacio = await crearServidor();
    await vacio.administrador.cambiarCodigo(nuevo);
    await assert.rejects(vacio.administrador.poner({ dni: DNI, clave: CLAVE }), motivo('administrador'));
  });

  it('al cambiar la clave se cierran las sesiones, los datos siguen y la anterior no sirve', async () => {
    const { servidor, trabajo, a } = await conDos();
    await a.guardar(demo());
    await a.enLinea.sincronizar();
    await servidor.administrador.poner({ dni: DNI, clave: OTRA });
    await assert.rejects(trabajo.servicio.canal('datos').indice(), motivo('sin-sesion'));
    // La app abierta intenta renovar una vez y no gasta los intentos de quien ingresa con la clave nueva.
    for (let i = 0; i < 8; i += 1) assert.equal(await trabajo.cuenta.renovar(), false);
    await assert.rejects(trabajo.cuenta.entrar({ dni: DNI, clave: CLAVE }), motivo('clave'));
    const b = trabajo.almacen(await trabajo.cuenta.entrar({ dni: DNI, clave: OTRA }));
    assert.equal((await b.leer()).datos.periodos.length, 2);
  });

  it('una laptop retirada pierde el acceso y la actual no se puede retirar', async () => {
    const { trabajo, casa } = await conDos();
    const { equipos } = await trabajo.servicio.accesos();
    const [propia, otra] = [equipos.find((e) => e.actual), equipos.find((e) => !e.actual)];
    await assert.rejects(trabajo.servicio.enviar('/retirar', { id: propia.id }), motivo('laptop'));
    await trabajo.servicio.enviar('/retirar', { id: otra.id });
    await assert.rejects(casa.servicio.canal('datos').indice(), motivo('sin-sesion'));
    assert.equal((await casa.cuenta.situacion()).paso, 'ingreso');
  });

  it('la sesión vence sin uso, y las peticiones de otro sitio se rechazan', async () => {
    const { servidor, trabajo } = await conCuenta();
    servidor.reloj.ahora += 46 * MIN;
    assert.equal((await trabajo.cuenta.situacion()).paso, 'ingreso');
    const r = await atender(new Request(`${ORIGEN}/api/salir`, { method: 'POST', headers: { origin: 'https://otro.sitio' } }), servidor.nucleo, servidor.env);
    assert.equal(r.status, 403);
  });

  it('sin internet entra con la clave correcta y rechaza otra', async () => {
    const { trabajo } = await conCuenta();
    trabajo.conectada = false;
    await assert.rejects(trabajo.cuenta.entrar({ dni: DNI, clave: 'otra clave cualquiera' }), motivo('clave'));
    await trabajo.cuenta.entrar({ dni: DNI, clave: CLAVE });
    assert.equal((await trabajo.cuenta.situacion()).paso, 'dentro');
  });

  it('el servidor no recibe el DNI, la clave, el código ni datos legibles', async () => {
    const { servidor, codigo, a } = await conDos();
    await a.guardar(demo());
    await a.enLinea.sincronizar();
    const todo = ['ajustes', 'usuarios', 'equipos', 'sesiones', 'accesos', 'canales', 'piezas', 'trozos']
      .flatMap((t) => servidor.exec(`SELECT * FROM ${t}`).toArray().flatMap((f) => Object.values(f)))
      .map((v) => (v instanceof Uint8Array ? Buffer.from(v).toString('latin1') : String(v))).join('\n');
    for (const secreto of [DNI, CLAVE, codigo, normalizarCodigo(codigo), 'vendedores', 'lineas']) assert.ok(!todo.includes(secreto), secreto);
    assert.deepEqual(eventos(servidor), ['dni-agregado', 'laptop-nueva', 'laptop-nueva']);
  });

  it('describe por qué no sirve una clave', () => {
    assert.match(errorDeClave('corta', DNI), /Faltan 3/);
    assert.match(errorDeClave('abcdefg', DNI), /Falta 1 carácter\./);
    assert.match(errorDeClave(`hola ${DNI} mesa`, DNI), /DNI/);
    assert.match(errorDeClave('123 987 456 11', DNI), /letras/);
    assert.match(errorDeClave('contraseña segura', DNI), /común/);
    assert.equal(errorDeClave(CLAVE, DNI), null);
  });
});

it('nombra la laptop por su sistema y su navegador', () => {
  assert.equal(nombreDeLaptop('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0'), 'Windows, Edge');
  assert.equal(nombreDeLaptop('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15'), 'Mac, Safari');
  assert.equal(nombreDeLaptop(''), 'Laptop');
});

describe('datos en dos laptops', () => {
  it('lo guardado en una aparece en la otra', async () => {
    const { a, b } = await conDos();
    assert.equal(await b.leer(), null);
    const datos = demo();
    const r = await a.guardar(datos);
    assert.equal(a.enLinea.estado().estado, 'pendiente');
    await a.enLinea.sincronizar();
    assert.equal(a.enLinea.estado().estado, 'enviado');
    assert.equal(a.enLinea.hayPendientes(), false);
    await b.enLinea.sincronizar();
    const leido = await b.leer();
    assert.deepEqual(leido.datos, JSON.parse(JSON.stringify(datos)));
    assert.equal(leido.guardado, r.guardado);
  });

  it('conserva en línea una copia por día, y restaurar guarda antes lo actual', async () => {
    const { servidor, a } = await conDos();
    const dia = (n) => `2026-10-${String(n).padStart(2, '0')}T15:00:00.000Z`;
    // El guardado lleva la fecha de la laptop: aquí se confirma cada día a mano, como lo haría ella.
    const enviar = async (n, valor) => {
      const envio = crypto.randomUUID();
      servidor.nucleo.recibir(envio, 'general', new TextEncoder().encode(valor));
      const { revision } = servidor.nucleo.indice('datos');
      assert.equal(servidor.nucleo.confirmar('datos', envio, { base: revision, nombres: ['general'], borrar: [], guardado: dia(n) }).revision, revision + 1);
    };
    await enviar(1, 'uno'); await enviar(1, 'uno, corregido'); await enviar(2, 'dos'); await enviar(5, 'cinco');
    const copias = servidor.nucleo.copias();
    assert.deepEqual(copias.map((c) => c.fecha), [dia(2), dia(1)]);
    const texto = (id) => new TextDecoder().decode(servidor.nucleo.piezaDeCopia(id, 'general')[0]);
    assert.equal(texto(copias[1].id), 'uno, corregido');
    // Lo reemplazado el mismo día no ocupa espacio: quedan dos copias y lo vigente.
    assert.equal(servidor.exec('SELECT COUNT(*) AS n FROM trozos').toArray()[0].n, 3);
    assert.equal(a.enLinea.estado().estado, 'enviado');
  });

  it('una copia en línea se abre y devuelve los datos completos', async () => {
    const { a, b } = await conDos();
    const datos = demo();
    const r = await a.guardar(datos);
    await a.enLinea.conservarActuales();
    await a.guardar(cambiar(datos, '2026-09', 'en-revision'), { anterior: datos, revision: r.revision });
    await a.enLinea.sincronizar();
    const [copia] = await b.enLinea.copias();
    assert.equal(copia.tipo, 'antes de restaurar');
    assert.deepEqual(await b.enLinea.abrirCopia(copia.id), JSON.parse(JSON.stringify(datos)));
  });

  it('de las copias quedan 30 y la última de cada mes, sin restos', async () => {
    const { servidor } = await conDos();
    let base = 0;
    for (let i = 0; i < 100; i += 1) {
      const envio = crypto.randomUUID();
      servidor.nucleo.recibir(envio, 'general', new TextEncoder().encode(`dia ${i}`));
      base = servidor.nucleo.confirmar('datos', envio, { base, nombres: ['general'], borrar: [], guardado: new Date(Date.UTC(2026, 0, 1 + i, 15)).toISOString() }).revision;
    }
    const dias = servidor.nucleo.copias().map((c) => c.fecha.slice(0, 10));
    assert.equal(dias[0], '2026-04-09');
    assert.deepEqual(dias.slice(30), ['2026-02-28', '2026-01-31']);
    assert.equal(servidor.exec('SELECT COUNT(*) AS n FROM trozos').toArray()[0].n, 33);
  });

  it('solo viaja el periodo que cambió, y un periodo borrado desaparece', async () => {
    const { servidor, a, b } = await conDos();
    const datos = demo();
    let r = await a.guardar(datos);
    await a.enLinea.sincronizar();
    const nuevos = cambiar(datos, '2026-09', 'en-revision');
    r = await a.guardar(nuevos, { anterior: datos, revision: r.revision });
    await a.enLinea.sincronizar();
    assert.deepEqual(servidor.nucleo.indice('datos').piezas.map((p) => [p.nombre, p.revision]), [['general', 1], ['periodo:2026-08', 1], ['periodo:2026-09', 2]]);
    await b.enLinea.sincronizar();
    await a.guardar({ ...nuevos, periodos: nuevos.periodos.slice(1) }, { anterior: nuevos, revision: r.revision });
    await a.enLinea.sincronizar();
    await b.enLinea.sincronizar();
    assert.deepEqual((await b.leer()).datos.periodos.map((p) => p.id), ['2026-09']);
  });

  it('sin internet guarda, y envía al volver', async () => {
    const { trabajo, a, b } = await conDos();
    trabajo.conectada = false;
    const datos = demo();
    const r = await a.guardar(datos);
    await a.enLinea.sincronizar();
    assert.deepEqual([a.enLinea.estado().estado, a.enLinea.estado().sinConexion], ['pendiente', true]);
    await a.guardar(cambiar(datos, '2026-09', 'en-revision'), { anterior: datos, revision: r.revision });
    trabajo.conectada = true;
    await a.enLinea.sincronizar();
    assert.deepEqual([a.enLinea.estado().estado, a.enLinea.estado().sinConexion], ['enviado', false]);
    await b.enLinea.sincronizar();
    assert.equal((await b.leer()).datos.periodos[1].estado, 'en-revision');
  });

  async function enConflicto() {
    const x = await conDos();
    const datos = demo();
    await x.a.guardar(datos);
    await x.a.enLinea.sincronizar();
    await x.b.enLinea.sincronizar();
    const [ra, rb] = [await x.a.leer(), await x.b.leer()];
    await x.a.guardar(cambiar(ra.datos, '2026-08', 'en-carga'), { anterior: ra.datos, revision: ra.revision });
    await x.b.guardar(cambiar(rb.datos, '2026-09', 'en-revision'), { anterior: rb.datos, revision: rb.revision });
    await x.a.enLinea.sincronizar();
    await x.b.enLinea.sincronizar();
    return x;
  }
  const estados = async (x) => (await x.leer()).datos.periodos.map((p) => p.estado);

  it('con cambios en las dos no reemplaza nada hasta que se elige', async () => {
    const { a, b } = await enConflicto();
    assert.equal(b.enLinea.estado().estado, 'conflicto');
    assert.equal((await estados(b))[1], 'en-revision');
    assert.equal((await b.enLinea.verServidor()).datos.periodos[0].estado, 'en-carga');
    await b.enLinea.usarEnLinea();
    assert.deepEqual(await estados(b), await estados(a));
    assert.equal(b.enLinea.estado().estado, 'enviado');
  });

  it('en un conflicto también puede quedar lo de esta laptop', async () => {
    const { a, b } = await enConflicto();
    const propio = await estados(b);
    await b.enLinea.usarLaptop();
    await a.enLinea.sincronizar();
    assert.deepEqual(await estados(a), propio);
    assert.deepEqual(await estados(b), propio);
  });

  it('si se pierde la respuesta de un envío aplicado, no lo toma por un conflicto', async () => {
    const { trabajo, a } = await conDos();
    const datos = demo();
    const r = await a.guardar(datos);
    trabajo.perderRespuesta = (metodo, ruta) => metodo === 'POST' && ruta.startsWith('/api/datos/');
    await a.enLinea.sincronizar();
    assert.equal(a.enLinea.estado().estado, 'pendiente');
    // Además se sigue trabajando antes de reintentar.
    await a.guardar(cambiar(datos, '2026-09', 'en-revision'), { anterior: datos, revision: r.revision });
    await a.enLinea.sincronizar();
    assert.equal(a.enLinea.estado().estado, 'enviado');
  });

  it('dos ventanas de la misma laptop no se pisan', async () => {
    const { a, trabajo, llave } = await conDos();
    const datos = demo();
    const r = await a.guardar(datos);
    const otra = trabajo.almacen(llave);
    await otra.guardar(cambiar(datos, '2026-09', 'en-revision'), { anterior: datos, revision: r.revision });
    await assert.rejects(a.guardar(datos, { anterior: datos, revision: r.revision }), ConflictoDeDatos);
  });

  it('si el navegador borra lo guardado con la app abierta, se vuelve a guardar todo', async () => {
    const { trabajo, a, b } = await conDos();
    const datos = demo();
    const r = await a.guardar(datos);
    await a.enLinea.sincronizar();
    trabajo.deposito.mapa.clear();
    await a.guardar(cambiar(datos, '2026-09', 'en-revision'), { anterior: datos, revision: r.revision });
    await a.enLinea.sincronizar();
    assert.equal(a.enLinea.estado().estado, 'enviado');
    await b.enLinea.sincronizar();
    assert.equal((await b.leer()).datos.periodos.length, 2);
  });

  it('restaurar una copia reemplaza también lo que está en línea', async () => {
    const { a, b } = await conDos();
    const datos = demo();
    await a.guardar(datos);
    await a.enLinea.sincronizar();
    await a.restaurar({ ...datos, periodos: datos.periodos.slice(1) });
    await b.enLinea.sincronizar();
    assert.deepEqual((await b.leer()).datos.periodos.map((p) => p.id), ['2026-09']);
  });

  it('el servidor no puede cambiar una pieza por otra', async () => {
    const { servidor, a, b } = await conDos();
    await a.guardar(demo());
    await a.enLinea.sincronizar();
    servidor.exec("UPDATE trozos SET nombre = CASE nombre WHEN 'periodo:2026-08' THEN 'x' ELSE nombre END");
    servidor.exec("UPDATE trozos SET nombre = 'periodo:2026-08' WHERE nombre = 'periodo:2026-09'");
    servidor.exec("UPDATE trozos SET nombre = 'periodo:2026-09' WHERE nombre = 'x'");
    const { error } = console;
    console.error = () => {};
    await b.enLinea.sincronizar();
    console.error = error;
    assert.equal(await b.leer(), null);
  });
});

describe('borradores y perfil', () => {
  const memoria = (l, llave) => crearMemoriaNube({ llave, deposito: l.deposito, canal: l.servicio.canal('extras'), automatico: false });

  it('pasan de una laptop a la otra', async () => {
    const { trabajo, casa, llave } = await conDos();
    const [a, b] = [await memoria(trabajo, llave), await memoria(casa, await casa.cuenta.entrar({ dni: DNI, clave: CLAVE }))];
    const cambios = [];
    b.alCambiar((k) => cambios.push(k));
    a.setItem('romaapp:perfil', '{"nombre":"Marta"}');
    assert.equal(a.hayPendientes(), true);
    await a.sincronizar();
    assert.equal(a.hayPendientes(), false);
    await b.sincronizar();
    assert.equal(b.getItem('romaapp:perfil'), '{"nombre":"Marta"}');
    assert.deepEqual(cambios, ['romaapp:perfil']);
    assert.equal((await memoria(casa, await casa.cuenta.entrar({ dni: DNI, clave: CLAVE }))).getItem('romaapp:perfil'), '{"nombre":"Marta"}');
  });

  it('une los borradores escritos en las dos y no revive uno ya quitado', () => {
    const e = (fecha) => ({ valor: { x: fecha }, fecha });
    const de = (valor, fecha, base) => ({ [CLAVE_BORRADORES]: { valor: JSON.stringify(valor), fecha, base } });
    const r = unirExtras(de({ quitado: e('01'), casa: e('05') }, '05', '00'), de({ trabajo: e('06') }, '06', '03'));
    assert.deepEqual(Object.keys(JSON.parse(r[CLAVE_BORRADORES].valor)).sort(), ['casa', 'trabajo']);
  });
});

describe('soporte', () => {
  const SOPORTE = '40000005';
  async function conSoporte() {
    const x = await conDos();
    await x.servidor.administrador.poner({ dni: SOPORTE, clave: OTRA, soporte: true });
    const mio = crearLaptop(x.servidor, { red: '10.0.0.5' });
    const llaveMia = await mio.cuenta.entrar({ dni: SOPORTE, clave: OTRA });
    return { ...x, mio, llaveMia };
  }
  const de = (l, llave, mas = {}) => crearSoporte({ llave, deposito: l.deposito, servicio: l.servicio, version: 'abc1234', laptop: 'Windows, Edge', pantalla: () => '/vendedores/V0123', ...mas });

  it('ve los datos y el servidor rechaza que los modifique hasta pedirlo', async () => {
    const { servidor, trabajo, a, mio, llaveMia } = await conSoporte();
    await a.guardar(demo());
    await a.enLinea.sincronizar();
    const { soporte, soloLectura, persona } = await mio.cuenta.permisos();
    assert.deepEqual([soporte, soloLectura], [true, true]);
    // El perfil se guarda por persona: cada DNI tiene la suya.
    assert.notEqual(persona, (await trabajo.cuenta.permisos()).persona);
    const c = mio.almacen(llaveMia);
    await c.enLinea.sincronizar();
    const leido = await c.leer();
    assert.equal(leido.datos.periodos.length, 2);
    // Aunque la pantalla lo intentara, el servidor no lo acepta.
    const cambiado = cambiar(leido.datos, '2026-09', 'en-revision');
    const r = await c.guardar(cambiado, { anterior: leido.datos, revision: leido.revision });
    const antes = servidor.nucleo.indice('datos').revision;
    await c.enLinea.sincronizar();
    assert.equal(servidor.nucleo.indice('datos').revision, antes);
    await assert.rejects(mio.servicio.copias.crear(), motivo('solo-lectura'));
    await assert.rejects(mio.servicio.enviar('/retirar', { id: crypto.randomUUID() }), motivo('solo-lectura'));
    await mio.cuenta.permitirCambios(true);
    assert.equal((await mio.cuenta.permisos()).soloLectura, false);
    await c.enLinea.sincronizar();
    assert.equal(servidor.nucleo.indice('datos').revision, antes + 1);
    assert.ok(r.revision);
    await mio.cuenta.permitirCambios(false);
    await assert.rejects(mio.servicio.copias.crear(), motivo('solo-lectura'));
    assert.ok(eventos(servidor).includes('soporte-modifica'));
  });

  it('un ingreso nuevo de soporte vuelve a ser solo para ver, y un DNI de trabajo no puede pedirlo', async () => {
    const { trabajo, mio } = await conSoporte();
    await mio.cuenta.permitirCambios(true);
    await mio.cuenta.salir();
    await mio.cuenta.entrar({ dni: SOPORTE, clave: OTRA });
    assert.equal((await mio.cuenta.permisos()).soloLectura, true);
    await assert.rejects(mio.servicio.copias.crear(), motivo('solo-lectura'));
    await assert.rejects(trabajo.servicio.enviar('/edicion', { activa: true }), motivo('soporte'));
  });

  it('en solo lectura los cambios son de prueba y no salen de la ventana', async () => {
    const { servidor, trabajo, a, mio, llaveMia } = await conSoporte();
    const datos = demo();
    const r = await a.guardar(datos);
    await a.enLinea.sincronizar();
    const c = mio.almacen(llaveMia, { soloLectura: true });
    await c.enLinea.sincronizar();
    let llegadas = 0;
    c.alCambiar(() => { llegadas += 1; });
    const leido = await c.leer();
    await c.guardar(cambiar(leido.datos, '2026-09', 'en-revision'), { anterior: leido.datos, revision: leido.revision });
    assert.deepEqual([c.enLinea.estado().probando, c.enLinea.hayPendientes()], [true, false]);
    await a.guardar(cambiar(datos, '2026-08', 'en-carga'), { anterior: datos, revision: r.revision });
    await a.enLinea.sincronizar();
    await c.enLinea.sincronizar();
    assert.equal(llegadas, 0);
    assert.equal((await c.leer()).datos.periodos[0].estado, 'en-carga');
    await assert.rejects(c.restaurar(datos), motivo('solo-lectura'));
    assert.equal(servidor.nucleo.indice('datos').revision, 2);
    assert.ok(trabajo);
  });

  it('recibe el Excel original, cifrado, también si se eligió sin internet', async () => {
    const { servidor, trabajo, llave, mio, llaveMia } = await conSoporte();
    const deElla = de(trabajo, llave);
    trabajo.conectada = false;
    await deElla.conservar(new File(['contenido del excel'], 'Ventas Marta.xlsx'));
    trabajo.conectada = true;
    await deElla.enviar();
    await deElla.conservar(new File(['contenido del excel'], 'Ventas Marta.xlsx'));
    const mia = de(mio, llaveMia, { soloLectura: true });
    const lista = await mia.archivos();
    assert.deepEqual(lista.map((x) => [x.nombre, x.pantalla]), [['Ventas Marta.xlsx', '/vendedores/(código)']]);
    assert.equal(new TextDecoder().decode(await mia.abrirArchivo(lista[0].id)), 'contenido del excel');
    const guardado = servidor.exec('SELECT ficha, contenido FROM archivos JOIN archivos_trozos USING (id)').toArray().map((f) => f.ficha + Buffer.from(f.contenido).toString('latin1')).join('');
    assert.ok(!/Marta|excel/.test(guardado));
    // Lo que soporte elija en una prueba no se conserva.
    await mia.conservar(new File(['otro'], 'prueba.xlsx'));
    assert.equal((await mia.archivos()).length, 1);
  });

  it('de los Excel quedan los 60 más recientes, sin restos', async () => {
    const { nucleo, exec } = await crearServidor();
    for (let i = 0; i < 70; i += 1) nucleo.guardarArchivo(`id-${i}`, 'f', new Uint8Array(10).buffer);
    assert.deepEqual([nucleo.archivos().length, nucleo.archivos()[0].id, nucleo.archivo('id-9')], [60, 'id-69', null]);
    assert.equal(exec('SELECT COUNT(*) AS n FROM archivos_trozos').toArray()[0].n, 60);
  });

  it('el registro dice qué falló y dónde, sin datos de clientes ni repeticiones', async () => {
    const { trabajo, llave, mio, llaveMia } = await conSoporte();
    const deElla = de(trabajo, llave);
    const falla = new TypeError('No se encontró "Marta Rojas" con documento 40000001');
    await deElla.anotar(falla);
    await deElla.anotar(falla);
    const [e, ...otros] = await de(mio, llaveMia, { soloLectura: true }).errores();
    assert.equal(otros.length, 0);
    assert.deepEqual([e.mensaje, e.pantalla, e.version, e.laptop], ['TypeError: No se encontró (texto) con documento (número)', '/vendedores/(código)', 'abc1234', 'Windows, Edge']);
    assert.equal(sinDatos("Cannot read properties of undefined (reading 'lineas')"), "Cannot read properties of undefined (reading 'lineas')");
    assert.equal(pantallaDe('/configuracion/datos'), '/configuracion/datos');
  });

  it('un problema llega a soporte con su pantalla y la falla reciente, cifrado, y vuelve resuelto', async () => {
    const { servidor, trabajo, llave, mio, llaveMia } = await conSoporte();
    const deElla = de(trabajo, llave);
    await deElla.anotar(new Error('Falla de prueba'));
    assert.equal(await deElla.reportar({ texto: '  El total de Marta no cambió ', impide: true, ruta: '/revisar?linea=F001-1' }), true);
    const mia = de(mio, llaveMia, { soloLectura: true });
    const { lista: [p, ...otros] } = await mia.problemas();
    assert.equal(otros.length, 0);
    assert.deepEqual([p.texto, p.impide, p.ruta, p.laptop, p.estado, p.fallas.map((f) => f.mensaje)], ['El total de Marta no cambió', true, '/revisar?linea=F001-1', 'Windows, Edge', 'por-resolver', ['Error: Falla de prueba']]);
    assert.ok(!/Marta|revisar/.test(servidor.exec('SELECT contenido FROM problemas').toArray()[0].contenido));
    // Soporte lo marca sin permitir cambios en los datos, y un DNI de trabajo no puede.
    await assert.rejects(trabajo.servicio.enviar('/problemas/estado', { id: p.id, resuelto: true }), motivo('soporte'));
    await mia.resolver(p.id, true);
    assert.equal((await deElla.problemas()).lista[0].estado, 'resuelto');
    await mia.resolver(p.id, false);
    assert.equal((await deElla.problemas()).lista[0].estado, 'por-resolver');
    await assert.rejects(mia.resolver(crypto.randomUUID(), true), motivo('problema'));
  });

  it('sin internet un problema queda pendiente y se envía una sola vez', async () => {
    const { trabajo, llave } = await conSoporte();
    const deElla = de(trabajo, llave);
    trabajo.conectada = false;
    assert.equal(await deElla.reportar({ texto: 'No carga', ruta: '/carga' }), false);
    const antes = await deElla.problemas();
    assert.deepEqual([antes.sinConexion, antes.lista.map((p) => p.estado)], [true, ['pendiente']]);
    trabajo.conectada = true;
    // Llegó, pero se perdió la respuesta: se envía otra vez y no se repite.
    trabajo.perderRespuesta = (m, ruta) => ruta === '/api/problemas' && m === 'POST';
    await deElla.enviar();
    assert.deepEqual((await deElla.problemas()).lista.map((p) => p.estado), ['por-resolver']);
    await deElla.enviar();
    assert.equal((await deElla.problemas()).lista.length, 1);
    assert.ok(![...trabajo.deposito.mapa.keys()].some((k) => k.startsWith('problema:')));
  });

  it('acepta el texto más largo que permite el formulario', async () => {
    const { trabajo, llave } = await conSoporte();
    const deElla = de(trabajo, llave);
    for (let i = 0; i < 4; i += 1) await deElla.anotar(new Error(`${'ñ'.repeat(290)} ${'abc'[i % 3]}`));
    const texto = '€'.repeat(2000);
    assert.equal(await deElla.reportar({ texto, ruta: `/revisar?buscar=${'x'.repeat(400)}` }), true);
    assert.equal((await deElla.problemas()).lista[0].texto, texto);
  });

  it('al llegar al límite de problemas salen primero los resueltos', async () => {
    const { nucleo } = await crearServidor();
    for (let i = 0; i < 500; i += 1) nucleo.guardarProblema({ id: `id-${i}`, contenido: 'c' });
    nucleo.resolverProblema({ soporte: true }, { id: 'id-499', resuelto: true });
    nucleo.guardarProblema({ id: 'nuevo', contenido: 'c' });
    const ids = nucleo.problemas().map((p) => p.id);
    assert.deepEqual([ids.length, ids.includes('id-499'), ids.includes('id-0'), ids[0]], [500, false, true, 'nuevo']);
  });
});

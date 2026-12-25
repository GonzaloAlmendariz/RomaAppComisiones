// Almacén de la versión web. Cumple la interfaz de store/almacen.js: escribe primero en la laptop, cifrado, y
// después envía al servidor lo que cambió. Sin internet se sigue trabajando y el envío queda pendiente.
//
// Dos números distintos: la revisión local cambia con cada guardado de esta laptop; «base» es la última
// revisión del servidor que esta laptop conoce. Si el servidor avanzó y aquí también hay cambios, no se mezcla
// ni se reemplaza nada: la persona elige.
//
// enLinea.estado: 'enviado' | 'enviando' | 'pendiente' | 'conflicto' | 'sin-sesion'

import { armar, ConflictoDeDatos, diferencia, separar, unir } from '../store/almacen.js';
import { cifrar, descifrar } from './cripto.js';
import { Rechazo, SinConexion } from './servicio.js';

const ESTADO = 'datos:estado';
const PIEZA = 'datos:pieza:';
const GENERAL = 'general';
const PERIODO = 'periodo:';
const VACIO = { local: 0, guardado: null, base: 0, sucias: {}, borradas: {}, envio: null };

const conflicto = () => Object.assign(new ConflictoDeDatos('Otra ventana guardó cambios después.'), { definitivo: true });
const hayCambios = (e) => Object.keys(e.sucias).length + Object.keys(e.borradas).length > 0;
const hastaRevision = (marcas, hasta) => Object.fromEntries(Object.entries(marcas).filter(([, r]) => r > hasta));
const enTurno = (fn) => (globalThis.navigator?.locks ? navigator.locks.request('romaapp-web:envio', fn) : fn());

export function crearAlmacenNube({ llave, deposito, canal, copias = null, soloLectura = false, espera = 1200, automatico = true, avisar = globalThis.BroadcastChannel && new BroadcastChannel('romaapp-web:datos'), idNuevo = () => crypto.randomUUID() }) {
  const oyentes = new Set();
  const enLinea = new Set();
  let ultimo = VACIO; // Respaldo por si el navegador borra lo guardado con la app abierta.
  let actual = { estado: 'enviado', enviado: null, sinConexion: false };
  let reloj = null;
  let probando = false; // Acceso de soporte con cambios que no se guardan.
  let turno = Promise.resolve();

  const poner = (estado, mas = {}) => { actual = { ...actual, ...mas, estado }; enLinea.forEach((f) => f()); };
  const leerEstado = async () => { ultimo = await deposito.leer(ESTADO) ?? VACIO; return ultimo; };
  const cifrarTodas = (pares) => Promise.all(pares.map(async ([nombre, valor]) => [nombre, await cifrar(llave, nombre, valor)]));
  const avisarCambio = (local) => {
    // Lo que se está probando no se reemplaza con lo que llega: se sale de la prueba volviendo a cargar.
    if (probando) return;
    oyentes.forEach((f) => f(local));
    avisar?.postMessage(local);
  };
  const programar = (en = espera) => { clearTimeout(reloj); if (automatico) reloj = setTimeout(() => sincronizar(), en); };

  /** Trae lo que cambió en el servidor. No toca nada si mientras tanto se guardó algo aquí. */
  async function bajar(estado, indice, { descartar = false } = {}) {
    const desde = descartar ? -1 : estado.base;
    const nuevas = await Promise.all(indice.piezas.filter((p) => p.revision > desde).map(async (p) => [p.nombre, await canal.bajar(p.nombre, p.revision)]));
    // Se comprueba que se puedan leer antes de reemplazar lo que hay.
    for (const [nombre, bytes] of nuevas) await descifrar(llave, nombre, bytes);
    const vigentes = new Set(indice.piezas.map((p) => PIEZA + p.nombre));
    const siguiente = { ...VACIO, local: estado.local + 1, guardado: indice.guardado, base: indice.revision };
    const listo = await deposito.enUna(async (t) => {
      const hay = await t.leer(ESTADO) ?? VACIO;
      if (hay.local !== estado.local || (hayCambios(hay) && !descartar)) return false;
      const claves = await t.claves(PIEZA);
      for (const k of claves) if (!vigentes.has(k)) t.quitar(k);
      for (const [nombre, bytes] of nuevas) t.poner(PIEZA + nombre, bytes);
      t.poner(ESTADO, siguiente);
      return true;
    });
    if (listo) { ultimo = siguiente; avisarCambio(siguiente.local); }
    return listo;
  }

  /** Piezas legibles → datos de la app. */
  const datosDe = (valores) => unir(Object.fromEntries(valores)[GENERAL], valores.filter(([n]) => n !== GENERAL).map(([, v]) => v));

  async function subir(estado) {
    const envio = { id: idNuevo(), hasta: estado.local };
    const nombres = Object.keys(estado.sucias);
    const piezas = await deposito.enUna(async (t) => {
      const hay = await t.leer(ESTADO);
      if (hay?.local !== estado.local) return null;
      const r = [];
      for (const n of nombres) r.push([n, await t.leer(PIEZA + n)]);
      t.poner(ESTADO, { ...hay, envio });
      return r;
    });
    if (!piezas) return; // Se guardó algo más: la vuelta siguiente lo incluye.
    await Promise.all(piezas.map(([n, bytes]) => canal.subir(envio.id, n, bytes)));
    const { revision } = await canal.confirmar(envio.id, { base: estado.base, nombres, borrar: Object.keys(estado.borradas), guardado: estado.guardado });
    await acusar(envio, revision);
  }

  /** El servidor aplicó el envío: deja de estar pendiente lo que iba en él. */
  const acusar = (envio, revision) => deposito.enUna(async (t) => {
    const hay = await t.leer(ESTADO);
    ultimo = { ...hay, base: revision, envio: null, sucias: hastaRevision(hay.sucias, envio.hasta), borradas: hastaRevision(hay.borradas, envio.hasta) };
    t.poner(ESTADO, ultimo);
  }).then(() => avisar?.postMessage(ultimo.local));

  async function vuelta() {
    for (let i = 0; i < 20; i += 1) {
      let estado = await leerEstado();
      const indice = await canal.indice();
      if (estado.envio && indice.envio === estado.envio.id) { await acusar(estado.envio, indice.revision); estado = await leerEstado(); }
      const pendiente = hayCambios(estado);
      // Son cambios de otra persona que usó esta laptop: se envían cuando ella ingrese.
      if (pendiente && soloLectura) return 'pendiente';
      if (indice.revision !== estado.base) {
        if (pendiente) return 'conflicto';
        await bajar(estado, indice);
      } else if (pendiente) {
        poner('enviando');
        await subir(estado).catch((e) => { if (!(e instanceof Rechazo) || e.estado !== 409) throw e; });
      } else return 'enviado';
    }
    return 'pendiente';
  }

  /** Iguala la laptop y el servidor. Nunca falla: lo que no se pudo queda dicho en el estado. */
  function sincronizar() {
    clearTimeout(reloj);
    turno = turno.then(() => enTurno(vuelta)).then(
      (estado) => {
        poner(estado, { sinConexion: false, ...(estado === 'enviado' ? { enviado: new Date().toISOString() } : {}) });
        if (estado === 'pendiente') programar(20000);
      },
      async (e) => {
        const pendiente = hayCambios(await leerEstado().catch(() => ultimo));
        if (e instanceof Rechazo && e.estado === 401) { poner('sin-sesion', { sinConexion: false }); return; }
        if (!(e instanceof SinConexion)) console.error(e);
        poner(pendiente ? 'pendiente' : 'enviado', { sinConexion: true });
        if (pendiente) programar(20000);
      },
    );
    return turno;
  }

  /** Escribe en la laptop las piezas ya cifradas y las deja por enviar. */
  async function escribir({ piezas, borrar, revision, completo }) {
    const siguiente = { local: revision + 1, guardado: new Date().toISOString() };
    await deposito.enUna(async (t) => {
      const hay = await t.leer(ESTADO);
      if (hay?.local === siguiente.local && hay.guardado === siguiente.guardado) return;
      if (hay && hay.local !== revision && !completo) throw conflicto();
      const local = Math.max(siguiente.local, (hay?.local ?? 0) + 1);
      const previo = hay ?? ultimo;
      const quitar = new Set(borrar);
      if (completo) for (const k of await t.claves(PIEZA)) if (!piezas.some(([n]) => PIEZA + n === k)) quitar.add(k.slice(PIEZA.length));
      const sucias = { ...previo.sucias };
      const borradas = { ...previo.borradas };
      for (const [n, bytes] of piezas) { t.poner(PIEZA + n, bytes); sucias[n] = local; delete borradas[n]; }
      for (const n of quitar) { t.quitar(PIEZA + n); borradas[n] = local; delete sucias[n]; }
      siguiente.local = local;
      ultimo = { ...previo, local, guardado: siguiente.guardado, sucias, borradas };
      t.poner(ESTADO, ultimo);
    });
    avisar?.postMessage(siguiente.local);
    if (actual.estado !== 'conflicto' && actual.estado !== 'sin-sesion') poner(actual.estado === 'enviando' ? 'enviando' : 'pendiente');
    programar();
    return { revision: siguiente.local, guardado: siguiente.guardado };
  }

  const almacen = {
    async leer() {
      return deposito.enUna(async (t) => {
        const estado = await t.leer(ESTADO);
        const piezas = [];
        for (const k of await t.claves(PIEZA)) piezas.push([k.slice(PIEZA.length), await t.leer(k)]);
        return { estado, piezas };
      }).then(async ({ estado, piezas }) => {
        if (estado) ultimo = estado;
        if (!piezas.length) return null;
        const valores = new Map(await Promise.all(piezas.map(async ([n, bytes]) => [n, await descifrar(llave, n, bytes)])));
        const general = valores.get(GENERAL);
        return armar(general && { datos: general, revision: estado.local, guardado: estado.guardado }, [...valores].filter(([n]) => n.startsWith(PERIODO)).map(([, v]) => v));
      });
    },

    async guardar(datos, { anterior = null, revision = 0 } = {}) {
      if (soloLectura) {
        if (!probando) { probando = true; poner(actual.estado, { probando }); }
        return { revision, guardado: ultimo.guardado };
      }
      const hay = await deposito.leer(ESTADO);
      if (hay && hay.local !== revision) throw conflicto();
      // Si el navegador borró lo guardado con la app abierta, se escribe completo lo que hay en la ventana.
      const base = hay ? anterior : null;
      const { escribir: periodos, borrar } = diferencia(datos, base);
      const { general } = separar(datos);
      const antes = base && separar(base).general;
      const cambioGeneral = !antes || [...new Set([...Object.keys(general), ...Object.keys(antes)])].some((k) => general[k] !== antes[k]);
      const piezas = await cifrarTodas([...(cambioGeneral ? [[GENERAL, general]] : []), ...periodos.map((p) => [PERIODO + p.id, p])]);
      return escribir({ piezas, borrar: borrar.map((id) => PERIODO + id), revision, completo: !base });
    },

    async restaurar(datos) {
      if (soloLectura) throw new Rechazo(403, { error: 'solo-lectura' });
      const { general, periodos } = separar(datos);
      const piezas = await cifrarTodas([[GENERAL, general], ...[...periodos].map(([id, p]) => [PERIODO + id, p])]);
      await escribir({ piezas, borrar: [], revision: (await leerEstado()).local, completo: true });
      await sincronizar();
    },

    alCambiar(fn) {
      oyentes.add(fn);
      const oir = (e) => { fn(e.data); leerEstado().then((e2) => { if (!hayCambios(e2) && actual.estado === 'pendiente') poner('enviado'); }); };
      avisar?.addEventListener('message', oir);
      return () => { oyentes.delete(fn); avisar?.removeEventListener('message', oir); };
    },

    enLinea: {
      estado: () => actual,
      suscribir: (f) => { enLinea.add(f); return () => enLinea.delete(f); },
      hayPendientes: () => !soloLectura && hayCambios(ultimo),
      sincronizar,
      /** Los datos del servidor, para comparar antes de elegir en un conflicto. */
      async verServidor() {
        const indice = await canal.indice();
        const valores = await Promise.all(indice.piezas.map(async (p) => [p.nombre, await descifrar(llave, p.nombre, await canal.bajar(p.nombre, p.revision))]));
        return { guardado: indice.guardado, datos: datosDe(valores) };
      },
      /** Copias que el servidor conserva, de la más reciente a la más antigua: [{ id, fecha, tipo }]. */
      copias: () => copias.listar(),
      async abrirCopia(id) {
        return datosDe(await Promise.all((await copias.piezas(id)).map(async (n) => [n, await descifrar(llave, n, await copias.bajar(id, n))])));
      },
      /** Antes de restaurar: envía lo pendiente y conserva una copia de lo actual. */
      async conservarActuales() {
        await sincronizar();
        if (actual.estado !== 'enviado' || actual.sinConexion) throw new SinConexion();
        await copias.crear();
      },
      /** Conflicto: queda lo que está en línea y se deja lo de esta laptop. */
      async usarEnLinea() {
        await bajar(await leerEstado(), await canal.indice(), { descartar: true });
        await sincronizar();
      },
      /** Conflicto: queda lo de esta laptop y reemplaza lo que está en línea. */
      async usarLaptop() {
        const indice = await canal.indice();
        await deposito.enUna(async (t) => {
          const hay = await t.leer(ESTADO);
          const propias = (await t.claves(PIEZA)).map((k) => k.slice(PIEZA.length));
          ultimo = {
            ...hay, base: indice.revision, envio: null,
            sucias: Object.fromEntries(propias.map((n) => [n, hay.local])),
            borradas: Object.fromEntries(indice.piezas.filter((p) => !propias.includes(p.nombre)).map((p) => [p.nombre, hay.local])),
          };
          t.poner(ESTADO, ultimo);
        });
        await sincronizar();
      },
    },
  };
  return almacen;
}

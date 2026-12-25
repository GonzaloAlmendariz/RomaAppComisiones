// Rutas del servidor. Aquí se valida cada petición; las decisiones están en nucleo.js.
import { LIMITES } from './nucleo.js';

const EQUIPO = '__Host-equipo';
const SESION = '__Host-sesion';
const HEX = /^[0-9a-f]{64}$/;
const SOBRE = /^[A-Za-z0-9_-]{40,400}$/;
const CIFRADO = /^[A-Za-z0-9_-]{40,4000}$/;
/** Un problema lleva hasta 2 000 caracteres escritos, más la pantalla y las fallas recientes. */
const PROBLEMA = /^[A-Za-z0-9_-]{40,18000}$/;
const ID = /^[0-9a-f-]{36}$/;
const PIEZA = /^(general|extras|periodo:\d{4}-\d{2})$/;
const CANALES = ['datos', 'extras'];

const CABECERAS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const json = (cuerpo, estado = 200, cookies = []) => {
  const r = Response.json(cuerpo, { status: estado, headers: CABECERAS });
  for (const c of cookies) r.headers.append('set-cookie', c);
  return r;
};
const piezaEn = (trozos) => new Response(new Blob(trozos), { headers: { ...CABECERAS, 'content-type': 'application/octet-stream' } });
const ESTADO_DE = { espera: 429, conflicto: 409, cambio: 409, incompleto: 409, envio: 409, laptop: 404, dni: 404, problema: 404 };
const fallo = (r) => json({ error: r.error, ...(r.espera ? { espera: Math.ceil(r.espera / 1000) } : {}) }, ESTADO_DE[r.error] ?? 403);

const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
export const huella = async (texto) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)));
const secreto = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const galleta = (nombre, valor, dias) => `${nombre}=${valor}; Path=/; Secure; HttpOnly; SameSite=Strict${dias === undefined ? '' : `; Max-Age=${Math.round(dias * 86400)}`}`;
const leerGalletas = (request) => Object.fromEntries((request.headers.get('cookie') ?? '').split(';').map((c) => c.trim().split('=')).filter(([k, v]) => k && v));

/** Campos del cuerpo que cumplen su forma, o null si alguno falta o no la cumple. */
async function campos(request, formas) {
  if (Number(request.headers.get('content-length') ?? 0) > 20000) return null;
  const cuerpo = await request.json().catch(() => null);
  if (!cuerpo || typeof cuerpo !== 'object') return null;
  const r = {};
  for (const [k, forma] of Object.entries(formas)) {
    const bien = typeof forma === 'function' ? forma(cuerpo[k]) : typeof cuerpo[k] === 'string' && forma.test(cuerpo[k]);
    if (!bien) return null;
    r[k] = cuerpo[k];
  }
  return r;
}
/** Contenido de una pieza o de un archivo, o null si está vacío o pasa del límite. */
async function cuerpoDe(request) {
  if (Number(request.headers.get('content-length') ?? 0) > LIMITES.pieza) return null;
  const bytes = await request.arrayBuffer();
  return bytes.byteLength && bytes.byteLength <= LIMITES.pieza ? bytes : null;
}
const nombreEquipo = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 60;
const nombresDePieza = (v) => Array.isArray(v) && v.length <= 600 && v.every((n) => typeof n === 'string' && PIEZA.test(n));

export async function atender(request, nucleo, env) {
  const url = new URL(request.url);
  const ruta = `${request.method} ${url.pathname.replace(/^\/api/, '')}`;
  // Una página de otro sitio no puede pedir cambios con las credenciales de esta laptop.
  if (request.method !== 'GET' && request.headers.get('origin') !== url.origin) return json({ error: 'origen' }, 403);

  const galletas = leerGalletas(request);
  const red = await huella(`red:${request.headers.get('cf-connecting-ip') ?? 'local'}`);
  const huellaEquipo = galletas[EQUIPO] && await huella(galletas[EQUIPO]);
  const huellaSesion = galletas[SESION] && await huella(galletas[SESION]);
  const equipo = nucleo.equipo(huellaEquipo);
  const sesion = nucleo.sesion(huellaSesion, equipo);
  const nuevaSesion = secreto();
  const nuevoEquipo = secreto();
  const huellaNuevoEquipo = await huella(nuevoEquipo);
  const cookieSesion = galleta(SESION, nuevaSesion);
  // El navegador borra una cookie a los 400 días: cada ingreso renueva la de la laptop.
  const cookieEquipo = galleta(EQUIPO, equipo ? galletas[EQUIPO] : nuevoEquipo, 390);
  const mal = () => json({ error: 'peticion' }, 400);

  if (ruta === 'GET /estado') return json({ cuenta: nucleo.hayUsuarios(), sesion: Boolean(sesion), soporte: Boolean(sesion?.soporte), soloLectura: Boolean(sesion?.soloLectura) });

  // Los DNI permitidos se definen desde la terminal de quien publica (servidor/scripts/accesos.mjs), nunca desde la app.
  if (ruta.startsWith('POST /administrar')) {
    const formas = {
      'POST /administrar': {},
      'POST /administrar/poner': { cuenta: HEX, dni: SOBRE, clave: HEX, sobreClave: SOBRE, sobreCodigo: SOBRE, soporte: (v) => typeof v === 'boolean' },
      'POST /administrar/quitar': { cuenta: HEX },
      'POST /administrar/codigo': { nuevo: HEX, sobreCodigo: SOBRE },
    }[ruta];
    const c = formas && await campos(request, { ...formas, admin: HEX });
    if (!c) return mal();
    const vigente = nucleo.huellaAdmin() ?? env.ADMIN_HASH;
    if (!vigente || await huella(c.admin) !== vigente) return json({ error: 'administrador' }, 403);
    if (ruta === 'POST /administrar') return json(nucleo.administrar());
    if (c.nuevo) return json(nucleo.cambiarCodigo({ ...c, nuevo: await huella(c.nuevo) }));
    const r = c.clave ? nucleo.ponerUsuario({ ...c, clave: await huella(c.clave) }) : nucleo.quitarUsuario(c);
    return r.error ? fallo(r) : json(r);
  }

  if (ruta === 'POST /entrar') {
    const c = await campos(request, { cuenta: HEX, clave: HEX, equipo: nombreEquipo });
    if (!c) return mal();
    const r = nucleo.entrar({ red, equipo, nombre: c.equipo, cuenta: c.cuenta, clave: await huella(c.clave), huellaEquipo: huellaNuevoEquipo, huellaSesion: await huella(nuevaSesion) });
    return r.error ? fallo(r) : json(r, 200, [cookieEquipo, cookieSesion]);
  }

  // Desde aquí, solo con la sesión abierta.
  if (!sesion) return json({ error: 'sin-sesion' }, 401);

  if (ruta === 'POST /salir') { nucleo.salir(huellaSesion, equipo, sesion.cuenta); return json({ ok: true }, 200, [galleta(SESION, '', 0)]); }
  if (ruta === 'POST /edicion') {
    const c = await campos(request, { activa: (v) => typeof v === 'boolean' });
    if (!c) return mal();
    const r = nucleo.edicion(sesion, equipo, c.activa);
    return r.error ? fallo(r) : json(r);
  }
  if (ruta === 'POST /errores') {
    const c = await campos(request, { lista: (v) => Array.isArray(v) && v.length > 0 && v.length <= 10 && v.every((t) => typeof t === 'string' && CIFRADO.test(t)) });
    return c ? json(nucleo.anotarErrores(c.lista)) : mal();
  }
  // Marcar un problema como resuelto no toca los datos de la encargada: soporte puede hacerlo sin permitir cambios.
  if (ruta === 'POST /problemas/estado') {
    const c = await campos(request, { id: ID, resuelto: (v) => typeof v === 'boolean' });
    if (!c) return mal();
    const r = nucleo.resolverProblema(sesion, c);
    return r.error ? fallo(r) : json(r);
  }
  // El acceso de soporte no modifica nada hasta pedirlo: lo decide el servidor, no la pantalla.
  if (sesion.soloLectura && request.method !== 'GET') return json({ error: 'solo-lectura' }, 403);

  if (ruta === 'GET /errores') return json(nucleo.errores());
  if (ruta === 'GET /problemas') return json(nucleo.problemas());
  if (ruta === 'POST /problemas') {
    const c = await campos(request, { id: ID, contenido: PROBLEMA });
    return c ? json(nucleo.guardarProblema(c)) : mal();
  }
  if (ruta === 'GET /archivos') return json(nucleo.archivos());
  const [, archivo] = url.pathname.match(/^\/api\/archivos\/([0-9a-f-]{36})$/) ?? [];
  if (archivo && request.method === 'GET') {
    const trozos = nucleo.archivo(archivo);
    return trozos ? piezaEn(trozos) : json({ error: 'ruta' }, 404);
  }
  if (archivo && request.method === 'PUT') {
    const ficha = url.searchParams.get('ficha') ?? '';
    const bytes = CIFRADO.test(ficha) ? await cuerpoDe(request) : null;
    return bytes ? json(nucleo.guardarArchivo(archivo, ficha, bytes)) : json({ error: 'tamano' }, 413);
  }

  if (ruta === 'GET /accesos') return json(nucleo.accesos(equipo));
  if (ruta === 'POST /retirar') {
    const c = await campos(request, { id: ID });
    if (!c) return mal();
    const r = nucleo.retirar(c.id, equipo, sesion.cuenta);
    return r.error ? fallo(r) : json(r);
  }

  if (ruta === 'GET /copias') return json(nucleo.copias());
  if (ruta === 'POST /copias') return json(nucleo.copiarAhora());
  const [, copia, deCopia] = url.pathname.match(/^\/api\/copias\/([0-9a-f-]{36})(?:\/(.+))?$/) ?? [];
  if (copia && request.method === 'GET') {
    if (!deCopia) return json(nucleo.piezasDeCopia(copia));
    const trozos = nucleo.piezaDeCopia(copia, decodeURIComponent(deCopia));
    return trozos ? piezaEn(trozos) : json({ error: 'ruta' }, 404);
  }

  const [, canal, resto] = url.pathname.match(/^\/api\/datos\/([a-z]+)(?:\/(.+))?$/) ?? [];
  if (!CANALES.includes(canal)) return json({ error: 'ruta' }, 404);
  if (request.method === 'GET' && !resto) return json(nucleo.indice(canal));
  if (request.method === 'GET') {
    const trozos = nucleo.pieza(canal, decodeURIComponent(resto), Number(url.searchParams.get('revision')));
    return trozos ? piezaEn(trozos) : json({ error: 'cambio' }, 409);
  }
  const [envio, nombre] = (resto ?? '').split('/').map(decodeURIComponent);
  if (!ID.test(envio)) return json({ error: 'ruta' }, 404);
  if (request.method === 'PUT' && PIEZA.test(nombre ?? '')) {
    const bytes = await cuerpoDe(request);
    if (!bytes) return json({ error: 'tamano' }, 413);
    const r = nucleo.recibir(envio, nombre, bytes);
    return r.error ? fallo(r) : json(r);
  }
  if (request.method === 'POST' && !nombre) {
    const c = await campos(request, { base: (v) => Number.isInteger(v) && v >= 0, nombres: nombresDePieza, borrar: nombresDePieza, guardado: /^\d{4}-\d\d-\d\dT[\d:.]+Z$/ });
    if (!c) return mal();
    const r = nucleo.confirmar(canal, envio, c);
    return r.error ? fallo(r) : json(r);
  }
  return json({ error: 'ruta' }, 404);
}

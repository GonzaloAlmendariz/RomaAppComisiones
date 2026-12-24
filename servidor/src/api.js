// Rutas del servidor. Aquí se valida cada petición; las decisiones están en nucleo.js.
import { LIMITES } from './nucleo.js';

const EQUIPO = '__Host-equipo';
const SESION = '__Host-sesion';
const HEX = /^[0-9a-f]{64}$/;
const SOBRE = /^[A-Za-z0-9_-]{40,400}$/;
const ID = /^[0-9a-f-]{36}$/;
const PIEZA = /^(general|extras|periodo:\d{4}-\d{2})$/;
const CANALES = ['datos', 'extras'];

const CABECERAS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const json = (cuerpo, estado = 200, cookies = []) => {
  const r = Response.json(cuerpo, { status: estado, headers: CABECERAS });
  for (const c of cookies) r.headers.append('set-cookie', c);
  return r;
};
const ESTADO_DE = { espera: 429, conflicto: 409, 'ya-existe': 409, incompleto: 409, envio: 409, laptop: 404 };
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
  const cookieSesion = galleta(SESION, nuevaSesion);
  const mal = () => json({ error: 'peticion' }, 400);

  if (ruta === 'GET /estado') return json({ cuenta: nucleo.hayCuenta(), equipo: Boolean(equipo), sesion: Boolean(sesion) });

  if (ruta === 'POST /alta') {
    const c = await campos(request, { alta: HEX, cuenta: HEX, clave: HEX, codigo: HEX, sobreClave: SOBRE, sobreCodigo: SOBRE, equipo: nombreEquipo });
    if (!c) return mal();
    const r = nucleo.alta({
      ...c, red, permitido: Boolean(env.ALTA_HASH) && await huella(c.alta) === env.ALTA_HASH, clave: await huella(c.clave), codigo: await huella(c.codigo),
      huellaEquipo: await huella(nuevoEquipo), huellaSesion: await huella(nuevaSesion),
    });
    return r.error ? fallo(r) : json(r, 200, [galleta(EQUIPO, nuevoEquipo, 390), cookieSesion]);
  }

  if (ruta === 'POST /laptop') {
    const c = await campos(request, { cuenta: HEX, codigo: HEX, equipo: (v) => (v === undefined ? Boolean(equipo) : nombreEquipo(v)) });
    if (!c) return mal();
    // Al reponer la clave no se pide el nombre: la laptop conserva el que tenía.
    c.equipo ??= equipo.nombre;
    const r = nucleo.autorizarEquipo({ ...c, red, codigo: await huella(c.codigo), huellaEquipo: await huella(nuevoEquipo), anterior: equipo });
    return r.error ? fallo(r) : json(r, 200, [galleta(EQUIPO, nuevoEquipo, 390)]);
  }

  // Desde aquí, solo una laptop autorizada.
  if (!equipo) return json({ error: 'sin-autorizar' }, 401);

  if (ruta === 'POST /entrar') {
    const c = await campos(request, { cuenta: HEX, clave: HEX });
    if (!c) return mal();
    const r = nucleo.entrar({ ...c, equipo, clave: await huella(c.clave), huellaSesion: await huella(nuevaSesion) });
    // El navegador borra la autorización a los 400 días: cada ingreso la renueva.
    return r.error ? fallo(r) : json(r, 200, [galleta(EQUIPO, galletas[EQUIPO], 390), cookieSesion]);
  }
  if (ruta === 'POST /clave-olvidada') {
    const c = await campos(request, { cuenta: HEX, codigo: HEX, clave: HEX, sobreClave: SOBRE });
    if (!c) return mal();
    const r = nucleo.cambiarClave({ ...c, red, equipo, codigo: await huella(c.codigo), clave: await huella(c.clave), huellaSesion: await huella(nuevaSesion) });
    return r.error ? fallo(r) : json(r, 200, [cookieSesion]);
  }

  // Desde aquí, solo con la sesión abierta.
  if (!sesion) return json({ error: 'sin-sesion' }, 401);

  if (ruta === 'POST /clave') {
    const c = await campos(request, { actual: HEX, clave: HEX, sobreClave: SOBRE });
    if (!c) return mal();
    const r = nucleo.cambiarClave({ red, equipo, actual: await huella(c.actual), clave: await huella(c.clave), sobreClave: c.sobreClave, huellaSesion: await huella(nuevaSesion) });
    return r.error ? fallo(r) : json(r, 200, [cookieSesion]);
  }
  if (ruta === 'POST /codigo') {
    const c = await campos(request, { actual: HEX, codigo: HEX, sobreCodigo: SOBRE });
    if (!c) return mal();
    const r = nucleo.cambiarCodigo({ equipo, actual: await huella(c.actual), codigo: await huella(c.codigo), sobreCodigo: c.sobreCodigo });
    return r.error ? fallo(r) : json(r);
  }
  if (ruta === 'POST /salir') { nucleo.salir(huellaSesion, equipo); return json({ ok: true }, 200, [galleta(SESION, '', 0)]); }
  if (ruta === 'GET /accesos') return json(nucleo.accesos(equipo));
  if (ruta === 'POST /retirar') {
    const c = await campos(request, { id: ID });
    if (!c) return mal();
    const r = nucleo.retirar(c.id, equipo);
    return r.error ? fallo(r) : json(r);
  }

  const [, canal, resto] = url.pathname.match(/^\/api\/datos\/([a-z]+)(?:\/(.+))?$/) ?? [];
  if (!CANALES.includes(canal)) return json({ error: 'ruta' }, 404);
  if (request.method === 'GET' && !resto) return json(nucleo.indice(canal));
  if (request.method === 'GET') {
    const trozos = nucleo.pieza(canal, decodeURIComponent(resto), Number(url.searchParams.get('revision')));
    return trozos ? new Response(new Blob(trozos), { headers: { ...CABECERAS, 'content-type': 'application/octet-stream' } }) : json({ error: 'cambio' }, 409);
  }
  const [envio, nombre] = (resto ?? '').split('/').map(decodeURIComponent);
  if (!ID.test(envio)) return json({ error: 'ruta' }, 404);
  if (request.method === 'PUT' && PIEZA.test(nombre ?? '')) {
    if (Number(request.headers.get('content-length') ?? 0) > LIMITES.pieza) return json({ error: 'tamano' }, 413);
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > LIMITES.pieza) return json({ error: 'tamano' }, 413);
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

// DNI permitidos y sus claves en la versión web. Los cambios valen al momento, sin publicar otra vez.
//   npm run web:accesos             en la app publicada
//   npm run web:accesos -- --codigo-nuevo  además cambia el código de administrador
//   npm run web:accesos -- --local  en la de esta computadora (npm run web:local)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { crearAdministrador, servicioEn } from '../../src/nube/administrador.js';
import { crearCodigo, errorDeClave, errorDeDni, normalizarCodigo, normalizarDni } from '../../src/nube/cripto.js';
import { Rechazo, SinConexion } from '../../src/nube/servicio.js';

/** Solo para pruebas en esta computadora. La publicación genera el suyo. */
export const CODIGO_LOCAL = '00000-11111-22222-33333-44444';
/** Carpeta fuera del repositorio: el ingreso a Cloudflare y el código de administrador. */
export const propia = join(homedir(), '.comisiones-roma-cloudflare');
export const archivo = join(propia, 'administrador.json');
mkdirSync(propia, { recursive: true, mode: 0o700 });

export const leerAdministrador = () => { try { return JSON.parse(readFileSync(archivo, 'utf8')); } catch { return {}; } };
export const guardarAdministrador = (datos) => writeFileSync(archivo, `${JSON.stringify(datos, null, 2)}\n`, { mode: 0o600 });
export const preguntar = async (texto) => {
  const leer = createInterface({ input: process.stdin, output: process.stdout });
  try { return (await leer.question(texto)).trim(); } finally { leer.close(); }
};
/** Repite la pregunta hasta que la respuesta sirva. Vacío cancela. */
const pedir = async (texto, errorDe) => {
  for (;;) {
    const v = await preguntar(texto);
    const error = v && errorDe(v);
    if (!error) return v;
    console.log(`  ${error}.`);
  }
};
const esperar = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

/**
 * Recién publicada, una dirección nueva tarda en tener su certificado y el código en llegar a todo Cloudflare.
 * Un rechazo se reintenta menos que una falla de conexión.
 */
async function conPaciencia(fn) {
  for (let i = 1; ; i += 1) {
    try { return await fn(); } catch (e) {
      if (i >= (e instanceof Rechazo ? 8 : 36)) throw e;
      if (i === 1) console.log('\nEsperando a que la app responda. Puede tardar hasta 3 minutos.');
      await esperar(5000);
    }
  }
}

/** Cambia el código guardado en esta computadora. Anota el nuevo antes de enviarlo, por si se pierde la respuesta. */
export async function cambiarCodigo({ direccion, codigo }) {
  const nuevo = crearCodigo();
  const admin = crearAdministrador({ servicio: servicioEn(direccion), codigo });
  await conPaciencia(admin.listar);
  guardarAdministrador({ codigo, direccion, nuevo });
  try { await conPaciencia(() => admin.cambiarCodigo(nuevo)); } catch (e) {
    if (await codigoVigente({ codigo, direccion, nuevo }) !== nuevo) throw e;
  }
  guardarAdministrador({ codigo: nuevo, direccion });
  console.log(`\nEl código de administrador cambió y el anterior ya no sirve. Está en ${archivo}`);
  return nuevo;
}
/** Si la vez anterior se perdió la respuesta, averigua cuál de los dos códigos vale. */
export async function codigoVigente({ direccion, codigo, nuevo }) {
  if (!nuevo) return codigo;
  const vale = await crearAdministrador({ servicio: servicioEn(direccion), codigo: nuevo }).listar().then(() => true, (e) => { if (e instanceof Rechazo) return false; throw e; });
  guardarAdministrador({ direccion, codigo: vale ? nuevo : codigo });
  return vale ? nuevo : codigo;
}
/** Explica la falla en una línea, sin el error de Node. */
export const textoDeFalla = (e) => (e instanceof Rechazo && e.motivo === 'administrador' ? 'El código de administrador no es el de esta app.'
  : e instanceof SinConexion ? 'La app todavía no responde. En una dirección nueva puede tardar varios minutos.' : `No se pudo completar. (${e.message})`);

export async function administrarAccesos({ direccion, codigo, soloSiFaltan = false }) {
  const admin = crearAdministrador({ servicio: servicioEn(direccion), codigo });
  let lista = await conPaciencia(admin.listar);
  if (soloSiFaltan && lista.length) return;
  const ponerClave = async (dni, soporte) => {
    const clave = await pedir(`Clave para ${dni} (mínimo 8 caracteres, con letras): `, (c) => errorDeClave(c, dni));
    if (!clave) return;
    await admin.poner({ dni, clave, soporte });
    console.log(`Listo. ${dni} ya puede ingresar con esa clave.`);
  };
  /** Enter conserva el que tenía, o el de trabajo si es nuevo. */
  const pedirRol = async (soporte = false) => {
    console.log('\nTipo de acceso:\n  T. Trabajo: ve y modifica, con su nombre y su cargo\n  S. Soporte: ve todo para corregir fallas y no modifica. No aparece como responsable');
    const r = await pedir(`Escribe T o S (Enter para ${soporte ? 'soporte' : 'trabajo'}): `, (v) => (/^[ts]$/i.test(v) ? null : 'Escribe T o S'));
    return r ? /^s$/i.test(r) : soporte;
  };
  const agregar = async () => {
    const dni = normalizarDni(await pedir('\nDNI permitido: ', errorDeDni));
    if (dni) await ponerClave(dni, await pedirRol());
  };
  if (!lista.length) await agregar();
  for (;;) {
    lista = await admin.listar();
    console.log(`\nDNI permitidos en ${direccion}`);
    lista.forEach(({ dni, soporte }, i) => console.log(`  ${i + 1}. ${dni}${soporte ? ' (soporte)' : ''}`));
    if (!lista.length) console.log('  Ninguno');
    const r = (await preguntar('\nEscribe A para agregar un DNI, un número para cambiar su clave o su acceso, Q y el número para quitarlo (Q1), o Enter para terminar: ')).toUpperCase();
    if (!r) return;
    const elegido = lista[Number(r.replace(/^Q\s*/, '')) - 1];
    if (r === 'A') await agregar();
    else if (!elegido) console.log('Esa opción no está en la lista.');
    else if (!r.startsWith('Q')) await ponerClave(elegido.dni, await pedirRol(elegido.soporte));
    else if (/^s[ií]$/i.test(await preguntar(`Escribe SI para quitar ${elegido.dni}. Los datos no se borran: `))) await admin.quitar(elegido.dni);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const local = process.argv.includes('--local');
  const datos = local ? { direccion: `http://localhost:${process.env.PUERTO ?? '8787'}`, codigo: CODIGO_LOCAL } : leerAdministrador();
  try {
    if (!datos.codigo || !datos.direccion) {
      console.log('En esta computadora faltan datos para administrar los accesos.');
      datos.direccion ??= (await pedir('Dirección de la app (https://...): ', (d) => (/^https:\/\/[a-z0-9.-]+\/?$/i.test(d) ? null : 'La dirección empieza con https://'))).replace(/\/$/, '');
      if (datos.direccion) datos.codigo ??= await pedir('Código de administrador: ', (c) => (normalizarCodigo(c) ? null : 'Tiene 25 letras y números'));
      if (!datos.codigo || !datos.direccion) process.exit(1);
      await crearAdministrador({ servicio: servicioEn(datos.direccion), codigo: datos.codigo }).listar();
      guardarAdministrador(datos);
    }
    datos.codigo = await codigoVigente(datos);
    if (process.argv.includes('--codigo-nuevo') && !local) datos.codigo = await cambiarCodigo(datos);
    await administrarAccesos(datos);
  } catch (e) {
    console.error(`\n${textoDeFalla(e)}\nEspera unos minutos y vuelve a ejecutar: npm run web:accesos${process.argv.includes('--codigo-nuevo') ? ' -- --codigo-nuevo' : ''}`);
    process.exit(1);
  }
}

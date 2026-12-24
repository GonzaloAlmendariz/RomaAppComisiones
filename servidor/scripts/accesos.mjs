// DNI permitidos y sus claves en la versión web. Los cambios valen al momento, sin publicar otra vez.
//   npm run web:accesos             en la app publicada
//   npm run web:accesos -- --local  en la de esta computadora (npm run web:local)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { crearAdministrador, servicioEn } from '../../src/nube/administrador.js';
import { errorDeClave, errorDeDni, normalizarCodigo, normalizarDni } from '../../src/nube/cripto.js';
import { Rechazo } from '../../src/nube/servicio.js';

/** Solo para pruebas en esta computadora. La publicación genera el suyo. */
export const CODIGO_LOCAL = '00000-11111-22222-33333-44444';
/** Carpeta fuera del repositorio: el ingreso a Cloudflare y el código de administrador. */
export const propia = join(homedir(), '.comisiones-roma-cloudflare');
const archivo = join(propia, 'administrador.json');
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

/** Recién publicada, la app puede tardar cerca de un minuto en responder. */
async function conPaciencia(fn) {
  for (let i = 0; ; i += 1) {
    try { return await fn(); } catch (e) {
      if (i === 12) throw e;
      if (i === 0) console.log('\nEsperando a que la app responda');
      await esperar(5000);
    }
  }
}

export async function administrarAccesos({ direccion, codigo, paciencia = true }) {
  const admin = crearAdministrador({ servicio: servicioEn(direccion), codigo });
  let lista = await (paciencia ? conPaciencia(admin.listar) : admin.listar());
  const ponerClave = async (dni) => {
    const clave = await pedir(`Clave para ${dni} (mínimo 8 caracteres, con letras): `, (c) => errorDeClave(c, dni));
    if (!clave) return;
    await admin.poner({ dni, clave });
    console.log(`Listo. ${dni} ya puede ingresar con esa clave.`);
  };
  const agregar = async () => {
    const dni = normalizarDni(await pedir('\nDNI permitido: ', errorDeDni));
    if (dni) await ponerClave(dni);
  };
  if (!lista.length) await agregar();
  for (;;) {
    lista = await admin.listar();
    console.log(`\nDNI permitidos en ${direccion}`);
    lista.forEach((dni, i) => console.log(`  ${i + 1}. ${dni}`));
    if (!lista.length) console.log('  Ninguno');
    const r = (await preguntar('\nEscribe A para agregar un DNI, un número para cambiar su clave, Q y el número para quitarlo (Q1), o Enter para terminar: ')).toUpperCase();
    if (!r) return;
    const elegido = lista[Number(r.replace(/^Q\s*/, '')) - 1];
    if (r === 'A') await agregar();
    else if (!elegido) console.log('Esa opción no está en la lista.');
    else if (!r.startsWith('Q')) await ponerClave(elegido);
    else if (/^s[ií]$/i.test(await preguntar(`Escribe SI para quitar ${elegido}. Los datos no se borran: `))) await admin.quitar(elegido);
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
    await administrarAccesos({ ...datos, paciencia: false });
  } catch (e) {
    console.error(e instanceof Rechazo && e.motivo === 'administrador' ? '\nEl código de administrador no es el de esta app.' : `\nNo se pudo completar. Comprueba el internet y vuelve a ejecutar este comando. (${e.message})`);
    process.exit(1);
  }
}

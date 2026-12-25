// Publica la versión web en la cuenta de Cloudflare que se elija. Se puede repetir: los datos no se tocan.
// El ingreso a esta cuenta se guarda aparte, así que el de otras apps en la misma computadora no cambia.
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { huella } from '../src/api.js';
import { conCodigo, crearCodigo } from '../../src/nube/cripto.js';
import { administrarAccesos, archivo, cambiarCodigo, codigoVigente, guardarAdministrador, leerAdministrador, preguntar, propia, textoDeFalla } from './accesos.mjs';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const resultado = join(propia, 'publicacion.ndjson');
const entorno = { ...process.env, HOME: propia, USERPROFILE: propia, XDG_CONFIG_HOME: propia, npm_config_cache: process.env.npm_config_cache ?? join(homedir(), '.npm'), WRANGLER_SEND_METRICS: 'false', WRANGLER_OUTPUT_FILE_PATH: resultado };
// Una clave de otra cuenta en el entorno valdría más que el ingreso.
for (const k of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_API_KEY', 'CLOUDFLARE_EMAIL', 'CLOUDFLARE_ACCOUNT_ID', 'CF_API_TOKEN', 'CF_ACCOUNT_ID']) delete entorno[k];

/** Con «ver», wrangler usa esta terminal y puede preguntar. Sin él, se lee lo que responde. */
const correr = (args, { entrada, ver = false } = {}) => {
  const r = spawnSync('npx', ['--yes', 'wrangler@4', ...args], { cwd: `${raiz}servidor`, env: entorno, encoding: 'utf8', input: entrada, stdio: ver ? 'inherit' : [entrada === undefined ? 'inherit' : 'pipe', 'pipe', 'pipe'] });
  return { bien: r.status === 0, salida: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};
const terminar = (texto) => { console.log(`\n${texto}`); process.exit(1); };
const cuentasDe = (salida) => [...salida.matchAll(/│\s*(.+?)\s*│\s*([0-9a-f]{32})\s*│/g)].map(([, nombre, id]) => ({ nombre, id }));

let elegida;
while (!elegida) {
  let quien = correr(['whoami']);
  if (/not authenticated/i.test(quien.salida)) {
    console.log('\nSe abre el navegador para dar permiso en Cloudflare, con la cuenta nueva.');
    while (!correr(['login'], { ver: true }).bien) {
      console.log('\nNo se completó el ingreso. Abre https://dash.cloudflare.com en el navegador e ingresa con la cuenta nueva.');
      if (/^n/i.test(await preguntar('Cuando esté abierta, presiona Enter para intentarlo otra vez (o escribe N para salir): '))) terminar('No se publicó nada.');
    }
    quien = correr(['whoami']);
  }
  const cuentas = cuentasDe(quien.salida);
  if (!cuentas.length) terminar(`No se encontró ninguna cuenta de Cloudflare.\n${quien.salida}`);
  console.log('\nCuentas de Cloudflare:');
  cuentas.forEach((c, i) => console.log(`  ${i + 1}. ${c.nombre}`));
  console.log('  0. Ingresar con otra cuenta');
  const n = await preguntar('\nNúmero de la cuenta propia de Comisiones Roma: ');
  if (n === '0') correr(['logout'], { ver: true });
  else if (cuentas[Number(n) - 1]) elegida = cuentas[Number(n) - 1];
  else terminar('No se publicó nada.');
}
const si = await preguntar(`Se publicará en "${elegida.nombre}". Escribe SI para continuar: `);
if (!/^s[ií]$/i.test(si)) terminar('No se publicó nada.');
entorno.CLOUDFLARE_ACCOUNT_ID = elegida.id;

if (spawnSync('npm', ['run', 'build:web'], { cwd: raiz, stdio: 'inherit' }).status) terminar('No se pudo compilar la app.');
rmSync(resultado, { force: true });
if (!correr(['deploy'], { ver: true }).bien) terminar('No se pudo publicar. El motivo aparece arriba.');
let direccion;
try { direccion = readFileSync(resultado, 'utf8').match(/https:\/\/[a-z0-9.-]+\.workers\.dev/)?.[0]; } catch { /* se muestra la que imprimió wrangler */ }

const secretos = correr(['secret', 'list']);
if (!secretos.bien) terminar('La app se publicó, pero no se pudo comprobar el código de administrador. Vuelve a ejecutar este comando.');
const guardado = leerAdministrador();
let { codigo } = guardado;
const primera = !secretos.salida.includes('ADMIN_HASH');
if (primera) {
  codigo ??= crearCodigo();
  // Se guarda antes de enviarlo: sin él no se podrían definir los accesos.
  guardarAdministrador({ codigo, direccion });
  if (!correr(['secret', 'put', 'ADMIN_HASH'], { entrada: await huella((await conCodigo(codigo)).prueba) }).bien) terminar('La app se publicó, pero no se pudo guardar el código de administrador. Vuelve a ejecutar este comando.');
  // No se muestra: lo que sale en la terminal se suele copiar y pegar.
  console.log(`\nEl código de administrador permite definir los DNI y sus claves. Está en ${archivo}`);
  console.log('Guarda una copia de ese archivo en un lugar seguro y no lo compartas.');
} else if (codigo && direccion) guardarAdministrador({ ...guardado, direccion });
console.log(`\nLa app ya se publicó en ${direccion ?? 'la dirección que aparece arriba'}`);
if (codigo && direccion) {
  try {
    codigo = await codigoVigente({ ...guardado, codigo, direccion });
    if (process.argv.includes('--codigo-nuevo')) codigo = await cambiarCodigo({ codigo, direccion });
    await administrarAccesos({ codigo, direccion, soloSiFaltan: true });
  } catch (e) {
    terminar(`${textoDeFalla(e)}\nLa publicación ya quedó hecha. En unos minutos, define los accesos con: npm run web:accesos${process.argv.includes('--codigo-nuevo') ? ' -- --codigo-nuevo' : ''}`);
  }
}
console.log('\nPara ver o cambiar los DNI permitidos y sus claves: npm run web:accesos');

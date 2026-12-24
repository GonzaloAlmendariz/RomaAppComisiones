// Publica la versión web en la cuenta de Cloudflare que se elija. Se puede repetir: los datos no se tocan.
// No cierra la sesión de Cloudflare ni cambia nada de otras apps.
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { huella } from '../src/api.js';
import { crearCodigo, pruebaDeAlta } from '../../src/nube/cripto.js';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const entorno = { ...process.env };
const correr = (args, { entrada, ver = true } = {}) => {
  const r = spawnSync('npx', ['--yes', 'wrangler@4', ...args], { cwd: `${raiz}servidor`, env: entorno, encoding: 'utf8', input: entrada, stdio: [entrada === undefined ? 'inherit' : 'pipe', 'pipe', 'pipe'] });
  if (ver) process.stdout.write(`${r.stdout}${r.stderr}`);
  return { bien: r.status === 0, salida: `${r.stdout}${r.stderr}` };
};
const leer = createInterface({ input: process.stdin, output: process.stdout });
const terminar = (texto) => { console.log(`\n${texto}`); process.exit(1); };

let quien = correr(['whoami'], { ver: false });
if (/not authenticated/i.test(quien.salida)) {
  spawnSync('npx', ['--yes', 'wrangler@4', 'login'], { stdio: 'inherit' });
  quien = correr(['whoami'], { ver: false });
}
const cuentas = [...quien.salida.matchAll(/│\s*(.+?)\s*│\s*([0-9a-f]{32})\s*│/g)].map(([, nombre, id]) => ({ nombre, id }));
if (!cuentas.length) terminar('No se encontró ninguna cuenta de Cloudflare. Comprueba el ingreso con "npx wrangler whoami".');
console.log('\nCuentas de Cloudflare:');
cuentas.forEach((c, i) => console.log(`  ${i + 1}. ${c.nombre}`));
const elegida = cuentas[Number(await leer.question('\nNúmero de la cuenta propia de Comisiones Roma: ')) - 1];
if (!elegida) terminar('No se publicó nada.');
if ((await leer.question(`Se publicará en "${elegida.nombre}". Escribe SI para continuar: `)).trim().toUpperCase() !== 'SI') terminar('No se publicó nada.');
entorno.CLOUDFLARE_ACCOUNT_ID = elegida.id;

if (spawnSync('npm', ['run', 'build:web'], { cwd: raiz, stdio: 'inherit' }).status) terminar('No se pudo compilar la app.');
const publicada = correr(['deploy']);
if (!publicada.bien) terminar('No se pudo publicar.');
const direccion = publicada.salida.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/)?.[0];

const secretos = correr(['secret', 'list'], { ver: false });
if (!secretos.bien) terminar('La app se publicó, pero no se pudo comprobar el código de alta. Vuelve a ejecutar este comando.');
if (!secretos.salida.includes('ALTA_HASH')) {
  const codigo = crearCodigo();
  if (!correr(['secret', 'put', 'ALTA_HASH'], { entrada: await huella(await pruebaDeAlta(codigo)), ver: false }).bien) terminar('La app se publicó, pero no se pudo guardar el código de alta. Vuelve a ejecutar este comando.');
  console.log(`\nCódigo de alta: ${codigo}\nSirve una sola vez, para crear la cuenta de la encargada. No se vuelve a mostrar.`);
}
console.log(`\nLa app está en ${direccion ?? 'la dirección que aparece arriba'}`);
leer.close();

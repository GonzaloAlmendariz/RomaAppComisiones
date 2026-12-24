// Levanta la versión web en esta computadora, con el servidor real y sin cuenta de Cloudflare.
//   npm run web:local            conserva lo guardado en servidor/.wrangler
//   npm run web:local -- --limpio  empieza sin cuenta
import { spawn, spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { huella } from '../src/api.js';
import { pruebaDeAlta } from '../../src/nube/cripto.js';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const servidor = `${raiz}servidor`;
// Solo para pruebas en esta computadora. La publicación genera el suyo.
export const ALTA_LOCAL = '00000-11111-22222-33333-44444';
if (process.argv.includes('--limpio')) rmSync(`${servidor}/.wrangler/state`, { recursive: true, force: true });
if (!process.argv.includes('--sin-compilar') && spawnSync('npm', ['run', 'build:web'], { cwd: raiz, stdio: 'inherit' }).status) process.exit(1);
writeFileSync(`${servidor}/.dev.vars`, `ALTA_HASH=${await huella(await pruebaDeAlta(ALTA_LOCAL))}\n`);
console.log(`\nEnlace para crear la cuenta de prueba: http://localhost:${process.env.PUERTO ?? '8787'}/#cuenta=${ALTA_LOCAL}\n`);
const [orden, ...antes] = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', '--yes', 'wrangler@4'];
const hijo = spawn(orden, [...antes, 'dev', '--port', process.env.PUERTO ?? '8787'], { cwd: servidor, stdio: 'inherit' });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill(s));
hijo.on('exit', (c) => process.exit(c ?? 0));

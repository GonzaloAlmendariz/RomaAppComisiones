// Levanta la versión web en esta computadora, con el servidor real y sin cuenta de Cloudflare.
//   npm run web:local            conserva lo guardado en servidor/.wrangler
//   npm run web:local -- --limpio  empieza sin DNI permitidos ni datos
import { spawn, spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { huella } from '../src/api.js';
import { CODIGO_LOCAL } from './accesos.mjs';
import { conCodigo } from '../../src/nube/cripto.js';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const servidor = `${raiz}servidor`;
if (process.argv.includes('--limpio')) rmSync(`${servidor}/.wrangler/state`, { recursive: true, force: true });
if (!process.argv.includes('--sin-compilar') && spawnSync('npm', ['run', 'build:web'], { cwd: raiz, stdio: 'inherit' }).status) process.exit(1);
writeFileSync(`${servidor}/.dev.vars`, `ADMIN_HASH=${await huella((await conCodigo(CODIGO_LOCAL)).prueba)}\n`);
console.log('\nLos DNI de prueba se definen en otra terminal con: npm run web:accesos -- --local\n');
const [orden, ...antes] = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', '--yes', 'wrangler@4'];
const hijo = spawn(orden, [...antes, 'dev', '--port', process.env.PUERTO ?? '8787'], { cwd: servidor, stdio: 'inherit' });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => hijo.kill(s));
hijo.on('exit', (c) => process.exit(c ?? 0));

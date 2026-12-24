// Crea el instalador de Windows en escritorio/salida/. Funciona desde Mac, Linux o Windows.
// Uso: npm run windows:instalador. La versión es la del package.json de la raíz.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const aqui = fileURLToPath(new URL('.', import.meta.url));
const raiz = fileURLToPath(new URL('../', import.meta.url));
const { version } = JSON.parse(readFileSync(`${raiz}package.json`, 'utf8'));
const correr = (programa, args, cwd) => execFileSync(programa, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });

if (!existsSync(`${raiz}node_modules`)) correr('npm', ['ci'], raiz);
if (!existsSync(`${aqui}node_modules`)) correr('npm', ['ci'], aqui);
correr('npm', ['run', 'build'], raiz);
correr('npx', ['electron-builder', '--win', '--config', 'electron-builder.json', `-c.extraMetadata.version=${version}`], aqui);
console.log(`Listo: escritorio/salida/Instalar-Comisiones-Roma-${version}.exe`);

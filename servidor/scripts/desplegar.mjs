// Publicación automática (.github/workflows/publicar.yml). Sube dist-web y el servidor, comprueba que la app responda
// y, si no, vuelve a la versión anterior. No pregunta nada y no toca los datos, los accesos ni los secretos.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
if (!process.env.CLOUDFLARE_API_TOKEN || !process.env.CLOUDFLARE_ACCOUNT_ID) {
  console.log('::notice::No se publicó: faltan CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID en los secretos del repositorio. Pasos en servidor/LEEME.md.');
  process.exit(0);
}
const resultado = join(mkdtempSync(join(tmpdir(), 'publicar-')), 'salida.ndjson');
const [orden, ...antes] = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', '--yes', `wrangler@${process.env.WRANGLER_VERSION ?? 4}`];
/** El registro es público: sin la dirección de la app ni el identificador de la cuenta. */
const ocultar = (t) => t.replace(/[a-z0-9.-]+\.workers\.dev/gi, '(dirección)').replace(/\b[0-9a-f]{32}\b/gi, '(cuenta)');
const correr = (...args) => {
  const r = spawnSync(orden, [...antes, ...args], { cwd: `${raiz}servidor`, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: resultado } });
  console.log(ocultar(`${r.stdout ?? ''}${r.stderr ?? ''}`));
  return r.status === 0;
};
const terminar = (texto) => { console.log(`::error::${texto}`); process.exit(1); };

if (!correr('deploy')) terminar('No se pudo publicar. La app sigue con la versión anterior.');
const direccion = readFileSync(resultado, 'utf8').match(/https:\/\/[a-z0-9.-]+\.workers\.dev/)?.[0];
if (!direccion) terminar('Se publicó, pero no se encontró la dirección para comprobarla.');

const pagina = readFileSync(`${raiz}dist-web/index.html`, 'utf8');
/** La página publicada es la de esta versión y el servidor responde. */
const responde = async () => {
  const pedir = (ruta) => fetch(direccion + ruta, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  const [app, estado] = await Promise.all([pedir('/').then((r) => r.text()), pedir('/api/estado').then((r) => r.json())]);
  return app === pagina && typeof estado.cuenta === 'boolean';
};
const PAUSA = Number(process.env.PAUSA ?? 6000);
for (let i = 0; i < 15; i += 1) {
  if (await responde().catch(() => false)) { console.log('La versión nueva está publicada y responde.'); process.exit(0); }
  await new Promise((ok) => { setTimeout(ok, PAUSA); });
}
terminar(correr('rollback', '--yes', '--message', 'La versión nueva no respondió') ? 'La versión nueva no respondió. Se volvió a la anterior.' : 'La versión nueva no respondió y no se pudo volver a la anterior. Hazlo en Cloudflare, en Deployments.');

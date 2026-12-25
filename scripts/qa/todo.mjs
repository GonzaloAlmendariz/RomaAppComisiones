// Corre todos los gates visuales en orden y resume. Necesita la app levantada con «npm run dev».
import { spawnSync } from 'node:child_process';

const GATES = [
  ['qa:choques', ['scripts/qa/choques.mjs']],
  ['qa:estetica', ['scripts/qa/estetica.mjs']],
  ['qa:dialogos', ['scripts/qa/dialogos.mjs']],
  ['qa:jerga', ['scripts/qa/textos.mjs', '--modo', 'jerga']],
  ['qa:textos', ['scripts/qa/textos.mjs', '--modo', 'textos']],
  ['qa:usabilidad', ['scripts/qa/usabilidad.mjs']],
  ['qa:datos', ['scripts/qa/datos.mjs']],
  ['qa:copias', ['scripts/qa/copias.mjs']],
  ['qa:recuperacion', ['scripts/qa/recuperacion.mjs']],
  ['qa:registro', ['scripts/qa/registro.mjs']],
  ['qa:revision', ['scripts/qa/revision.mjs']],
  ['qa:guia', ['scripts/qa/guia.mjs']],
  ['qa:cierre', ['scripts/qa/cierre.mjs']],
  ['qa:movimiento', ['scripts/qa/movimiento.mjs']],
  ['qa:orden', ['scripts/qa/orden.mjs']],
];
let peor = 0;
const resumen = [];
for (const [nombre, args] of GATES) {
  const r = spawnSync('node', args, { encoding: 'utf8' });
  process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  resumen.push(`${r.status === 0 ? 'verde' : r.status === 2 ? 'sin infraestructura' : 'ROJO'}  ${nombre}`);
  peor = Math.max(peor, r.status ?? 1);
  if (r.status === 2) break;
}
console.log(`\nResumen\n  ${resumen.join('\n  ')}`);
process.exit(peor);

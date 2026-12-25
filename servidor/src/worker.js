// Entrada del servidor: las rutas /api van al objeto que guarda la cuenta; lo demás son los archivos de la app.
import { atender } from './api.js';
import { crearNucleo } from './nucleo.js';

export class Cuenta {
  constructor(ctx, env) {
    this.env = env;
    this.nucleo = crearNucleo(ctx.storage.sql, { transaccion: (fn) => ctx.storage.transactionSync(fn) });
  }

  fetch(request) { return atender(request, this.nucleo, this.env); }
}

export default {
  fetch(request, env) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    return env.CUENTA.get(env.CUENTA.idFromName('accesos')).fetch(request);
  },
};

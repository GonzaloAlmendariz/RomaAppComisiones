// Borradores y perfil de la cuenta. Tiene la forma de localStorage: se lee de inmediato y se escribe cifrado en la
// laptop y en el servidor. No comparte revisión con los datos, así que escribir un borrador no produce un conflicto.

import { CLAVE_BORRADORES } from '../store/borradores.js';
import { cifrar, descifrar } from './cripto.js';
import { Rechazo } from './servicio.js';

const LOCAL = 'extras';
const PIEZA = 'extras';

const objeto = (t) => { try { const v = JSON.parse(t ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

/** Une dos versiones: de cada clave queda la última escrita. De los borradores, el último de cada lugar. */
export function unirExtras(a, b) {
  const r = { ...a };
  for (const [clave, entrada] of Object.entries(b)) {
    const previa = r[clave];
    if (!previa) { r[clave] = entrada; continue; }
    const [vieja, nueva] = previa.fecha > entrada.fecha ? [entrada, previa] : [previa, entrada];
    if (clave !== CLAVE_BORRADORES) { r[clave] = nueva; continue; }
    const [v, n] = [objeto(vieja.valor), objeto(nueva.valor)];
    // Un borrador que solo está en la versión vieja se conserva si es posterior a la nueva; si no, ya se había quitado.
    const rescatados = Object.fromEntries(Object.entries(v).filter(([k, e]) => (n[k] ? e.fecha > n[k].fecha : e.fecha > (nueva.base ?? ''))));
    r[clave] = { ...nueva, valor: JSON.stringify({ ...n, ...rescatados }) };
  }
  return r;
}

export async function crearMemoriaNube({ llave, deposito, canal, soloLectura = false, espera = 1500, automatico = true, ahora = () => new Date().toISOString(), idNuevo = () => crypto.randomUUID() }) {
  const oyentes = new Set();
  let { base = 0, sincronizado = '', sucia = false, valores = {} } = await deposito.leer(LOCAL)
    .then((b) => b && descifrar(llave, LOCAL, b)).catch(() => null) ?? {};
  let reloj = null;
  let turno = Promise.resolve();

  const escribir = async () => { await deposito.poner(LOCAL, await cifrar(llave, LOCAL, { base, sincronizado, sucia, valores })); };

  async function vuelta() {
    for (let i = 0; i < 5; i += 1) {
      const indice = await canal.indice();
      if (indice.revision !== base) {
        const pieza = indice.piezas.find((p) => p.nombre === PIEZA);
        const remotos = pieza ? await descifrar(llave, PIEZA, await canal.bajar(PIEZA, pieza.revision)) : {};
        const antes = valores;
        valores = sucia ? unirExtras(remotos, valores) : remotos;
        base = indice.revision;
        sincronizado = ahora();
        await escribir();
        for (const k of new Set([...Object.keys(antes), ...Object.keys(valores)])) if (antes[k]?.valor !== valores[k]?.valor) oyentes.forEach((f) => f(k));
      }
      if (!sucia || soloLectura) return;
      const envio = idNuevo();
      const enviados = valores;
      await canal.subir(envio, PIEZA, await cifrar(llave, PIEZA, enviados));
      const r = await canal.confirmar(envio, { base, nombres: [PIEZA], borrar: [], guardado: ahora() })
        .catch((e) => { if (e instanceof Rechazo && e.estado === 409) return null; throw e; });
      if (r) { base = r.revision; sincronizado = ahora(); if (valores === enviados) sucia = false; await escribir(); }
    }
  }
  const sincronizar = () => {
    clearTimeout(reloj);
    turno = turno.then(vuelta).catch(() => { if (sucia) programar(20000); });
    return turno;
  };
  const programar = (en = espera) => { clearTimeout(reloj); if (automatico) reloj = setTimeout(sincronizar, en); };

  const cambiar = (clave, entrada) => {
    valores = { ...valores, [clave]: entrada };
    if (soloLectura) return;
    sucia = true;
    turno = turno.then(escribir).catch((e) => console.error(e));
    programar();
  };
  return {
    getItem: (clave) => valores[clave]?.valor ?? null,
    setItem: (clave, valor) => cambiar(clave, { valor: String(valor), fecha: ahora(), base: sincronizado }),
    alCambiar: (f) => { oyentes.add(f); },
    hayPendientes: () => sucia && !soloLectura,
    sincronizar,
  };
}

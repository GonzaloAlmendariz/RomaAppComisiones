// Peticiones al servidor. Un fallo de red y un rechazo del servidor son cosas distintas: el primero permite seguir sin internet.

export class SinConexion extends Error {}
export class Rechazo extends Error {
  constructor(estado, { error = 'servidor', espera } = {}) { super(`Servidor: ${error}`); this.estado = estado; this.motivo = error; this.espera = espera; }
}

export function crearServicio({ buscar = (...a) => fetch(...a), tope = 30000 } = {}) {
  async function pedir(metodo, ruta, { cuerpo, bytes, limite = tope } = {}) {
    let r;
    try {
      r = await buscar(`/api${ruta}`, {
        method: metodo, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(limite),
        ...(cuerpo ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) } : {}),
        ...(bytes ? { headers: { 'content-type': 'application/octet-stream' }, body: bytes } : {}),
      });
    } catch (e) { throw new SinConexion(e.message); }
    if (r.ok) return r;
    // Una falla del servidor o una red con página de acceso no son una respuesta de la app.
    const detalle = r.headers.get('content-type')?.includes('json') ? await r.json().catch(() => null) : null;
    if (!detalle || r.status >= 500) throw new SinConexion(`Estado ${r.status}`);
    throw new Rechazo(r.status, detalle);
  }
  const leerJson = async (r) => {
    const v = await (await r).json().catch(() => null);
    if (!v) throw new SinConexion('Respuesta ilegible');
    return v;
  };
  return {
    estado: () => leerJson(pedir('GET', '/estado', { limite: 8000 })),
    enviar: (ruta, cuerpo = {}) => leerJson(pedir('POST', ruta, { cuerpo })),
    accesos: () => leerJson(pedir('GET', '/accesos')),
    errores: () => leerJson(pedir('GET', '/errores')),
    problemas: () => leerJson(pedir('GET', '/problemas')),
    archivos: {
      listar: () => leerJson(pedir('GET', '/archivos')),
      bajar: async (id) => new Uint8Array(await (await pedir('GET', `/archivos/${id}`)).arrayBuffer()),
      subir: (id, ficha, bytes) => pedir('PUT', `/archivos/${id}?ficha=${ficha}`, { bytes, limite: 90000 }),
    },
    copias: {
      listar: () => leerJson(pedir('GET', '/copias')),
      piezas: (id) => leerJson(pedir('GET', `/copias/${id}`)),
      bajar: async (id, nombre) => new Uint8Array(await (await pedir('GET', `/copias/${id}/${encodeURIComponent(nombre)}`)).arrayBuffer()),
      crear: () => leerJson(pedir('POST', '/copias')),
    },
    /** Un canal guarda un conjunto de piezas con su propia revisión. */
    canal: (canal) => ({
      indice: () => leerJson(pedir('GET', `/datos/${canal}`, { limite: 12000 })),
      bajar: async (nombre, revision) => new Uint8Array(await (await pedir('GET', `/datos/${canal}/${encodeURIComponent(nombre)}?revision=${revision}`)).arrayBuffer()),
      subir: (envio, nombre, bytes) => pedir('PUT', `/datos/${canal}/${envio}/${encodeURIComponent(nombre)}`, { bytes, limite: 90000 }),
      confirmar: (envio, cuerpo) => leerJson(pedir('POST', `/datos/${canal}/${envio}`, { cuerpo })),
    }),
  };
}

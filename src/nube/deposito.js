// Base de datos del navegador para la versión web. Todo lo que contiene datos está cifrado.
const TABLA = 'todo';
const pedido = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export function crearDeposito(nombre = 'romaapp-web') {
  let base = null;
  const conectar = async () => {
    if (base) return base;
    const r = indexedDB.open(nombre, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLA);
    const nueva = await pedido(r);
    const soltar = () => { if (base === nueva) base = null; };
    nueva.onversionchange = () => { nueva.close(); soltar(); };
    nueva.onclose = soltar;
    base = nueva;
    return nueva;
  };
  /** Una transacción: fn recibe la tabla y encadena sus pedidos. Queda escrito todo o nada. */
  const enUna = async (fn) => {
    const intento = async () => {
      const t = (await conectar()).transaction(TABLA, 'readwrite', { durability: 'strict' });
      return new Promise((ok, no) => {
        let error = null;
        let valor;
        t.oncomplete = () => ok(valor);
        t.onabort = () => no(error ?? t.error ?? new Error('No se pudo guardar.'));
        const parar = (e) => { error = e; t.abort(); };
        Promise.resolve(fn({
          leer: (k) => pedido(t.objectStore(TABLA).get(k)),
          poner: (k, v) => { t.objectStore(TABLA).put(v, k); },
          quitar: (k) => { t.objectStore(TABLA).delete(k); },
          claves: (prefijo) => pedido(t.objectStore(TABLA).getAllKeys(IDBKeyRange.bound(prefijo, `${prefijo}\uffff`))),
        })).then((v) => { valor = v; }, parar);
      });
    };
    // Tras un disco lleno la conexión queda inservible: el segundo intento usa una nueva.
    try { return await intento(); } catch (e) {
      if (e.definitivo) throw e;
      base?.close();
      base = null;
      return intento();
    }
  };
  return { enUna, leer: (k) => enUna((t) => t.leer(k)), poner: (k, v) => enUna((t) => t.poner(k, v)), quitar: (k) => enUna((t) => t.quitar(k)) };
}

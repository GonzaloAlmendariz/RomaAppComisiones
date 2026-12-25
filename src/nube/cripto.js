// Cifrado de la versión web. Todo ocurre en la laptop: el servidor recibe claves derivadas y piezas ilegibles.
//
//   llave de datos          al azar, cifra cada pieza. Nunca sale sin cifrar.
//   clave                   la define quien administra, una por DNI. Abre el "sobre" que contiene la llave de datos.
//   código de administrador  lo tiene quien publica: abre otro sobre con lo mismo y permite definir los DNI y sus claves.

const VUELTAS = 600000;
const LETRAS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Sin I, L, O ni U, que se confunden al copiar.
const LARGO_CODIGO = 25;

const enBytes = (t) => new TextEncoder().encode(t);
export const enHex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const enTexto = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deTexto = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const azar = (n) => crypto.getRandomValues(new Uint8Array(n));

const semilla = (bytes) => crypto.subtle.importKey('raw', bytes, 'HKDF', false, ['deriveBits', 'deriveKey']);
const hkdf = (sal, uso) => ({ name: 'HKDF', hash: 'SHA-256', salt: sal, info: enBytes(`comisiones-roma:${uso}`) });
const llaveDe = (de, sal, uso) => crypto.subtle.deriveKey(hkdf(sal, uso), de, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
const pruebaDe = async (de, sal, uso) => enHex(await crypto.subtle.deriveBits(hkdf(sal, uso), de, 256));

async function cerrar(llave, bytes, contexto) {
  const iv = azar(12);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enBytes(contexto) }, llave, bytes));
  const r = new Uint8Array(12 + cifrado.length);
  r.set(iv);
  r.set(cifrado, 12);
  return r;
}
const abrir = async (llave, bytes, contexto) => new Uint8Array(await crypto.subtle.decrypt(
  { name: 'AES-GCM', iv: bytes.subarray(0, 12), additionalData: enBytes(contexto) }, llave, bytes.subarray(12),
));

export const normalizarDni = (t) => String(t).replace(/[\s.-]/g, '').toUpperCase();
/** Identificador de un DNI permitido: el servidor no recibe el DNI. */
export const cuentaDe = async (dni) => enHex(await crypto.subtle.digest('SHA-256', enBytes(`comisiones-roma:cuenta:${normalizarDni(dni)}`)));

/** Código nuevo, en cinco grupos de cinco. */
export function crearCodigo() {
  const letras = [...azar(LARGO_CODIGO)].map((b) => LETRAS[b % 32]);
  return Array.from({ length: 5 }, (_, i) => letras.slice(i * 5, i * 5 + 5).join('')).join('-');
}
/** Admite minúsculas, espacios y las letras que se confunden. Devuelve '' si no tiene la forma de un código. */
export function normalizarCodigo(t) {
  const limpio = String(t).toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return limpio.length === LARGO_CODIGO && [...limpio].every((c) => LETRAS.includes(c)) ? limpio : '';
}

const raizDe = async (cuenta, clave) => new Uint8Array(await crypto.subtle.deriveBits(
  { name: 'PBKDF2', hash: 'SHA-256', salt: enBytes(`clave:${cuenta}`), iterations: VUELTAS },
  await crypto.subtle.importKey('raw', enBytes(clave.normalize('NFC')), 'PBKDF2', false, ['deriveBits']), 256,
));

/** Lo que sale de la clave: la prueba que recibe el servidor y la llave de su sobre, que no se deduce de ella. */
export async function conClave(cuenta, clave) {
  const de = await semilla(await raizDe(cuenta, clave));
  const sal = enBytes(cuenta);
  return { prueba: await pruebaDe(de, sal, 'ingreso'), sobre: await llaveDe(de, sal, 'sobre-clave') };
}
/** Lo que sale del código de administrador. */
export async function conCodigo(codigo) {
  const de = await semilla(enBytes(normalizarCodigo(codigo)));
  const sal = enBytes('administrador');
  return { prueba: await pruebaDe(de, sal, 'codigo'), sobre: await llaveDe(de, sal, 'sobre-codigo') };
}

/** Contenido de los sobres: la llave de datos. */
export const crearContenido = () => azar(32);
export const cerrarSobre = async (llave, contenido, tipo) => enTexto(await cerrar(llave, contenido, tipo));
export const abrirSobre = (llave, sobre, tipo) => abrir(llave, deTexto(sobre), tipo);

/** Un texto corto, como un DNI, cifrado con la llave de datos. */
export const cerrarTexto = async (llave, texto, tipo) => enTexto(await cerrar(llave, enBytes(texto), tipo));
export const abrirTexto = async (llave, texto, tipo) => new TextDecoder().decode(await abrir(llave, deTexto(texto), tipo));

/** La llave queda en el navegador en una forma que permite usarla, pero no leerla ni copiarla. */
export const llaveDeDatos = (contenido) => crypto.subtle.importKey('raw', contenido, 'AES-GCM', false, ['encrypt', 'decrypt']);

const pasar = async (bytes, por) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(por)).arrayBuffer());
/** Valor → bytes comprimidos y cifrados. «nombre» queda ligado a la pieza: una no puede pasar por otra. */
export const cifrar = async (llave, nombre, valor) => cerrar(llave, await pasar(enBytes(JSON.stringify(valor)), new CompressionStream('gzip')), nombre);
export const descifrar = async (llave, nombre, bytes) => JSON.parse(new TextDecoder().decode(await pasar(await abrir(llave, new Uint8Array(bytes), nombre), new DecompressionStream('gzip'))));

/** Un archivo ya comprimido, como un Excel. */
export const cifrarBytes = (llave, nombre, bytes) => cerrar(llave, bytes, nombre);
export const descifrarBytes = (llave, nombre, bytes) => abrir(llave, bytes, nombre);

const COMUNES = ['123456', '654321', 'qwerty', 'contrase', 'password', 'comision', 'abcdef', 'ceramic', 'roma20', '111111', '000000'];
const LARGO_CLAVE = 8;
export const errorDeDni = (dni) => (/^[0-9A-Z]{8,12}$/.test(normalizarDni(dni)) ? null : 'El DNI tiene 8 dígitos. Un carné de extranjería, 9');
/** Por qué no sirve una clave, o null si sirve. */
export function errorDeClave(clave, dni) {
  if (clave.length < LARGO_CLAVE) return `Faltan ${LARGO_CLAVE - clave.length} caracteres. El mínimo es ${LARGO_CLAVE}`.replace('Faltan 1 caracteres', 'Falta 1 carácter');
  const simple = clave.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const doc = normalizarDni(dni).toLowerCase();
  if (doc && simple.replace(/[\s.-]/g, '').includes(doc)) return 'La clave no puede incluir el DNI';
  if (/^[\d\s./-]+$/.test(simple)) return 'La clave necesita letras además de números';
  if (new Set(simple).size < 5 || COMUNES.some((c) => simple.includes(c))) return 'La clave es muy común. Prueba con dos o tres palabras que no se relacionen entre sí';
  return null;
}

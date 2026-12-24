// Versión web: decide si corresponde ingresar, abre los datos de la cuenta y monta la app.
import { crearAlmacenNube } from './almacenNube.js';
import { crearCuenta, nombreDeLaptop } from './cuenta.js';
import { normalizarCodigo } from './cripto.js';
import { crearDeposito } from './deposito.js';
import { Ingreso } from './Ingreso.jsx';
import { crearMemoriaNube } from './memoriaNube.js';
import { crearServicio } from './servicio.js';
import { usarMemoria } from '../store/memoria.js';

const CADA = 30000;
const esperar = (promesa, ms) => Promise.race([promesa, new Promise((ok) => { setTimeout(ok, ms); })]);

export async function entrar(raiz) {
  if (import.meta.env.PROD) navigator.serviceWorker?.register('/sin-internet.js').catch((e) => console.error(e));
  const servicio = crearServicio();
  const deposito = crearDeposito();
  const cuenta = crearCuenta({ servicio, deposito, nombre: nombreDeLaptop(navigator.userAgent) });
  const abrir = (llave) => abrirApp(raiz, { servicio, deposito, cuenta, llave }).catch((e) => { console.error(e); raiz.render(<Ingreso paso="falla" />); });

  // El enlace para crear la cuenta trae el código después de "#", que el navegador no envía al servidor.
  const codigoDeAlta = normalizarCodigo(new URLSearchParams(window.location.hash.slice(1)).get('cuenta') ?? '');
  if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);

  const situacion = await cuenta.situacion().catch((e) => { console.error(e); return { paso: 'falla' }; });
  if (situacion.paso === 'dentro') abrir(situacion.llave);
  else raiz.render(<Ingreso {...situacion} cuenta={cuenta} codigoDeAlta={codigoDeAlta} onEntrar={abrir} />);
}

async function abrirApp(raiz, { servicio, deposito, cuenta, llave }) {
  raiz.render(<Ingreso paso="abriendo" />);
  const almacen = crearAlmacenNube({ llave, deposito, canal: servicio.canal('datos'), copias: servicio.copias });
  const memoria = await crearMemoriaNube({ llave, deposito, canal: servicio.canal('extras') });
  // Con una conexión lenta se abre con lo que hay en la laptop, y lo demás llega después.
  const primera = Promise.all([almacen.enLinea.sincronizar(), memoria.sincronizar()]);
  await esperar(primera, await deposito.leer('datos:estado') ? 6000 : 60000);
  usarMemoria(memoria);

  const alDia = () => Promise.all([almacen.enLinea.sincronizar(), memoria.sincronizar()]);
  const enLinea = {
    ...almacen.enLinea,
    cuenta,
    accesos: servicio.accesos,
    retirar: (id) => servicio.enviar('/retirar', { id }),
    async salir() {
      await esperar(alDia(), 10000);
      if ((almacen.enLinea.hayPendientes() || memoria.hayPendientes())
        && !window.confirm('Hay cambios sin enviar. Quedan cifrados en esta laptop y se envían al ingresar otra vez aquí. ¿Cerrar sesión?')) return;
      await cuenta.salir();
      window.location.reload();
    },
  };
  // La app se descarga recién al ingresar: la pantalla de ingreso carga rápido.
  const { montar } = await import('../arranque.jsx');
  await montar(raiz, { almacen, enLinea });
  vigilar({ cuenta, enLinea, alDia });
}

/** Trae lo guardado en la otra laptop, renueva la sesión y la cierra si nadie usa la app. */
function vigilar({ cuenta, enLinea, alDia }) {
  let usada = Date.now();
  let renovada = 0;
  const usar = () => { if (Date.now() - usada > 60000) { usada = Date.now(); cuenta.usar(); } };
  for (const evento of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(evento, usar, { passive: true });
  const revisar = async () => {
    if (await cuenta.vencida()) { window.location.reload(); return; }
    if (document.visibilityState === 'visible') alDia();
  };
  setInterval(revisar, CADA);
  window.addEventListener('online', revisar);
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? revisar() : alDia()));
  // Tras trabajar sin internet el servidor ya no reconoce la sesión: se abre otra sin pedir la clave de nuevo.
  enLinea.suscribir(async () => {
    if (enLinea.estado().estado !== 'sin-sesion' || Date.now() - renovada < 60000) return;
    renovada = Date.now();
    if (await cuenta.renovar()) alDia();
  });
}

// Versión web: decide si corresponde ingresar, abre los datos de la cuenta y monta la app.
import { crearAlmacenNube } from './almacenNube.js';
import { crearCuenta, nombreDeLaptop } from './cuenta.js';
import { abrirTexto } from './cripto.js';
import { crearDeposito } from './deposito.js';
import { Ingreso } from './Ingreso.jsx';
import { crearMemoriaNube } from './memoriaNube.js';
import { crearServicio } from './servicio.js';
import { crearSoporte, escucharErrores } from './soporte.js';
import { usarMemoria } from '../store/memoria.js';

const CADA = 30000;
const esperar = (promesa, ms) => Promise.race([promesa, new Promise((ok) => { setTimeout(ok, ms); })]);

export async function entrar(raiz) {
  if (import.meta.env.PROD) navigator.serviceWorker?.register('/sin-internet.js').catch((e) => console.error(e));
  const servicio = crearServicio();
  const deposito = crearDeposito();
  const cuenta = crearCuenta({ servicio, deposito, nombre: nombreDeLaptop(navigator.userAgent) });
  const abrir = (llave) => abrirApp(raiz, { servicio, deposito, cuenta, llave }).catch((e) => { console.error(e); raiz.render(<Ingreso paso="falla" />); });

  const situacion = await cuenta.situacion().catch((e) => { console.error(e); return { paso: 'falla' }; });
  if (situacion.paso === 'dentro') abrir(situacion.llave);
  else raiz.render(<Ingreso {...situacion} cuenta={cuenta} onEntrar={abrir} />);
}

/** Los borradores son de la cuenta y el perfil es de cada DNI. Soporte no tiene perfil: firma como "Soporte". */
const conPerfilDe = (memoria, persona, esSoporte) => {
  const fijos = esSoporte ? { 'romaapp:perfil': JSON.stringify({ nombre: 'Soporte', presentacion: false }), 'romaapp:bienvenida': 'vista' } : {};
  const propia = (k) => (['romaapp:perfil', 'romaapp:bienvenida'].includes(k) ? `${k}:${persona.slice(0, 16)}` : k);
  return { ...memoria, getItem: (k) => fijos[k] ?? memoria.getItem(propia(k)), setItem: (k, v) => { if (!fijos[k]) memoria.setItem(propia(k), v); } };
};

async function abrirApp(raiz, { servicio, deposito, cuenta, llave }) {
  raiz.render(<Ingreso paso="abriendo" />);
  const { persona, soporte: esSoporte, soloLectura } = await cuenta.permisos();
  const almacen = crearAlmacenNube({ soloLectura, llave, deposito, canal: servicio.canal('datos'), copias: servicio.copias });
  const memoria = await crearMemoriaNube({ soloLectura, llave, deposito, canal: servicio.canal('extras') });
  // Con una conexión lenta se abre con lo que hay en la laptop, y lo demás llega después.
  const primera = Promise.all([almacen.enLinea.sincronizar(), memoria.sincronizar()]);
  await esperar(primera, await deposito.leer('datos:estado') ? 6000 : 60000);
  usarMemoria(conPerfilDe(memoria, persona, esSoporte));
  const soporte = crearSoporte({ llave, deposito, servicio, soloLectura, version: __VERSION_APP__, laptop: nombreDeLaptop(navigator.userAgent), pantalla: () => window.location.pathname });
  escucharErrores(soporte);

  const alDia = () => Promise.all([almacen.enLinea.sincronizar(), memoria.sincronizar(), soporte.enviar()]);
  const enLinea = {
    ...almacen.enLinea,
    cuenta,
    soporte: esSoporte,
    soloLectura,
    version: __VERSION_APP__,
    conservarExcel: soporte.conservar,
    anotarFalla: soporte.anotar,
    archivos: soporte.archivos,
    abrirArchivo: soporte.abrirArchivo,
    errores: soporte.errores,
    reportar: soporte.reportar,
    problemas: soporte.problemas,
    resolver: soporte.resolver,
    async permitirCambios(activa) {
      await alDia();
      await cuenta.permitirCambios(activa);
      window.location.reload();
    },
    // El servidor guarda los DNI cifrados: solo se leen aquí.
    async accesos() {
      const { equipos, registro, usuarios } = await servicio.accesos();
      const dni = new Map(await Promise.all(usuarios.map(async (u) => [u.cuenta, await abrirTexto(llave, u.dni, 'dni')])));
      return { equipos, personas: usuarios.map((u) => ({ dni: dni.get(u.cuenta), soporte: u.soporte })), registro: registro.map((r) => ({ ...r, dni: dni.get(r.cuenta) })) };
    },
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

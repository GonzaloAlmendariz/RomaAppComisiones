import { useLocation, useNavigate } from 'react-router-dom';
import { IconAyuda } from '../lib/icons.js';
import { RECORRIDO_GENERAL } from '../lib/recorridoGeneral.js';
import { RECORRIDOS } from '../lib/recorridos.js';
import { contenidoPaso } from '../lib/visualesRecorrido.js';
import { moduloDeRuta, rutaDe } from '../navigation.js';
import { usePeriodo } from '../store/DatosContext.jsx';
import { leerMedidas } from '../lib/tokens.js';

async function crearGuia(opciones) {
  const [{ driver }] = await Promise.all([import('driver.js'), import('driver.js/dist/driver.css')]);
  return driver({
    showProgress: true,
    progressText: 'Paso {{current}} de {{total}}',
    nextBtnText: 'Siguiente',
    prevBtnText: 'Anterior',
    doneBtnText: 'Terminar',
    allowClose: true,
    overlayOpacity: 0.45,
    // El resalte rodea tarjetas con margen: su radio es el de la tarjeta más ese margen, así las curvas quedan paralelas.
    stagePadding: leerMedidas().espacio2,
    stageRadius: leerMedidas().radioSuperficie + leerMedidas().espacio2,
    popoverClass: 'recorrido',
    ...opciones,
  });
}

const aLaVista = (en) => [...document.querySelectorAll(`[data-recorrido="${en}"]`)].find((e) => e.getClientRects().length);

/** Espera a que la pantalla de la parada termine de abrir. Pasado el plazo, señala su enlace en el menú. */
async function elementoDe(parada) {
  const limite = performance.now() + 3000;
  while (performance.now() < limite) {
    const abierta = moduloDeRuta(window.location.pathname)?.id === parada.modulo && !document.querySelector('.principal [aria-busy="true"]') && document.querySelector('.principal h1');
    const elemento = aLaVista(parada.en);
    if (abierta && elemento) return elemento;
    if (abierta && performance.now() > limite - 2000) break;
    await new Promise((listo) => { setTimeout(listo, 40); });
  }
  return aLaVista(`menu-${parada.modulo}`) ?? aLaVista('persona');
}

/** Recorrido por la app: cada paso abre su pantalla. ir(modulo) navega conservando el periodo. */
async function iniciarRecorridoGeneral(ir) {
  let elemento;
  let ocupado = false;
  const mostrar = async (guia, i) => {
    if (ocupado) return;
    if (!RECORRIDO_GENERAL[i]) { guia.destroy(); return; }
    ocupado = true;
    const parada = RECORRIDO_GENERAL[i];
    if (moduloDeRuta(window.location.pathname)?.id !== parada.modulo) ir(parada.modulo);
    const destino = await elementoDe(parada);
    ocupado = false;
    if (cerrado) return;
    elemento = destino;
    if (guia.isActive()) guia.moveTo(i); else guia.drive(i);
  };
  let cerrado = false;
  const guia = await crearGuia({
    steps: RECORRIDO_GENERAL.map((p) => ({ element: () => elemento, popover: { title: p.titulo, description: p.texto } })),
    onNextClick: (_, __, { driver }) => mostrar(driver, driver.getActiveIndex() + 1),
    onPrevClick: (_, __, { driver }) => mostrar(driver, driver.getActiveIndex() - 1),
    onDestroyed: () => { cerrado = true; },
  });
  await mostrar(guia, 0);
}

/** Devuelve la función que inicia el recorrido por la app en el periodo abierto. */
export function useRecorridoGeneral() {
  const navegar = useNavigate();
  const { idPeriodo } = usePeriodo();
  return () => iniciarRecorridoGeneral((modulo) => navegar(rutaDe(modulo, { periodo: idPeriodo })));
}

/** Inicia el recorrido guiado de una pantalla. Solo incluye los pasos cuyo elemento está a la vista. */
export async function iniciarRecorrido(idModulo) {
  const pasos = (RECORRIDOS[idModulo] ?? [])
    .map((p) => ({ ...p, elemento: document.querySelector(`[data-recorrido="${p.en}"]`) }))
    .filter((p) => p.elemento);
  if (!pasos.length) return;
  const guia = await crearGuia({
    steps: pasos.map((p) => ({
      element: p.elemento,
      popover: { title: p.titulo, description: contenidoPaso(p), popoverClass: p.visual ? 'recorrido recorrido--visual' : 'recorrido' },
    })),
  });
  guia.drive();
}

/** Botón «Ver recorrido» de la pantalla actual; no aparece si la pantalla no tiene recorrido. */
export function BotonRecorrido() {
  const { pathname, search } = useLocation();
  const modulo = moduloDeRuta(pathname);
  if (!modulo || !RECORRIDOS[modulo.id]) return null;
  const id = modulo.id === 'revisar' && new URLSearchParams(search).get('vista') === 'completa' ? 'revisar-completa' : modulo.id;
  return (
    <button type="button" className="boton boton--ayuda" onClick={() => iniciarRecorrido(id)}>
      <IconAyuda className="icono" aria-hidden="true" />
      <span>Ver recorrido</span>
    </button>
  );
}

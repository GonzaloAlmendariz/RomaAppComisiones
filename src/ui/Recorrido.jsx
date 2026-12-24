import { useLocation } from 'react-router-dom';
import { IconAyuda } from '../lib/icons.js';
import { RECORRIDOS } from '../lib/recorridos.js';
import { contenidoPaso } from '../lib/visualesRecorrido.js';
import { moduloDeRuta } from '../navigation.js';
import { leerMedidas } from '../lib/tokens.js';

export async function crearGuia(opciones) {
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

/** Elemento marcado con data-recorrido que se ve ahora en la pantalla. */
export const aLaVista = (en) => [...document.querySelectorAll(`[data-recorrido="${en}"]`)].find((e) => e.getClientRects().length);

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

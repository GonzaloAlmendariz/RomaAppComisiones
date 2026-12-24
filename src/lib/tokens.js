// Lee los tokens de color desde el CSS generado, para librerías que necesitan
// valores concretos (Recharts dibuja en SVG). Así el color sigue viniendo de identity.json.
import { useMemo } from 'react';

const NOMBRES = [
  'dato-magnitud', 'dato-pista', 'dato-total', 'dato-negativo', 'dato-listo', 'dato-corregido',
  'dato-pendiente', 'dato-excluido', 'tinta-1', 'tinta-2', 'tinta-3', 'borde', 'borde-fuerte',
  'superficie-1', 'superficie-2', 'primario', 'primario-suave', 'zona-base', 'zona-nivel-1', 'zona-nivel-2',
  'sobre-primario', 'advertencia', 'advertencia-fondo', 'peligro', 'exito',
  // Reportes: etiquetas de nivel y bandas de color.
  'primario-fuerte', 'primario-borde', 'sobre-primario-suave', 'superficie-3', 'advertencia-texto', 'exito-fondo', 'exito-texto',
  'info-fondo', 'info-texto', 'neutro-fondo', 'neutro-texto', 'corregido-fondo', 'corregido-texto',
];

export function leerColores() {
  const estilo = getComputedStyle(document.documentElement);
  return Object.fromEntries(NOMBRES.map((n) => [n, estilo.getPropertyValue(`--color-${n}`).trim()]));
}

export function useColores() {
  return useMemo(() => leerColores(), []);
}

/** Tono de dato (magnitud, negativo, listo...) → color concreto. */
export function colorDeTono(colores, tono) {
  if (tono === 'subtotal') return colores['dato-excluido'];
  return colores[`dato-${tono}`] ?? colores['dato-magnitud'];
}

/** Medidas numéricas de los tokens (px o ms), para librerías que no aceptan var(--x). */
const MEDIDAS = {
  pie: '--texto-pie', nota: '--texto-nota', cuerpo: '--texto-cuerpo',
  espacio1: '--espacio-1', espacio2: '--espacio-2', espacio3: '--espacio-3', espacio4: '--espacio-4',
  espacio5: '--espacio-5', espacio6: '--espacio-6', espacio8: '--espacio-8', espacio9: '--espacio-9',
  radioInterior: '--radio-interior', radioTarjeta: '--radio-tarjeta', radioSuperficie: '--radio-superficie',
  radioPieza: '--radio-pieza', barraGrafico: '--alto-barra-grafico', columnaGrafico: '--alto-columna-grafico', altoFila: '--alto-cta',
  ejeNombres: '--ancho-eje-nombres', ejeValores: '--ancho-eje-valores', valorGrafico: '--ancho-valor-grafico',
  textoCuota: '--ancho-texto-cuota', pesoFuerte: '--peso-fuerte',
};

export function leerMedidas() {
  const estilo = getComputedStyle(document.documentElement);
  return Object.fromEntries(Object.entries(MEDIDAS).map(([k, v]) => [k, parseFloat(estilo.getPropertyValue(v)) || 0]));
}

export function useMedidas() {
  return useMemo(() => leerMedidas(), []);
}

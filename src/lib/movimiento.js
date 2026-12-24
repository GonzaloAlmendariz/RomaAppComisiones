// Tiempos del movimiento al guardar, en segundos (docs/decisiones.md, § 7): primero la causa y
// después su consecuencia.

/** Avance de una cifra o una barra hasta su nuevo valor. */
export const PASO_CAMBIO = { duration: 0.3, ease: [0.2, 0.8, 0.2, 1] };

/** Espera de una consecuencia para que antes se note su causa. */
export const ESPERA_CAUSA = 0.25;

/** Entre un concepto de la liquidación y el siguiente. */
export const ENTRE_CONCEPTOS = 0.05;

/** Cifras de arriba que resumen la liquidación: cambian después de su última fila. */
export const esperaDelTotal = (filas) => filas * ENTRE_CONCEPTOS + 0.05;

// Un Excel con las ventas de un año tarda varios segundos en leerse: se hace fuera del hilo de la pantalla.
import leerExcel from 'read-excel-file/web-worker';
import { leerHojasSieerp } from '../domain/carga.js';
import { leerLibro } from './libro.js';

const ILEGIBLE = 'No se pudo leer. Ábrelo en Excel, guárdalo otra vez y vuelve a elegirlo.';

self.onmessage = async ({ data: { archivos, opciones } }) => {
  const hojas = [];
  const fallas = [];
  for (const file of archivos) {
    try {
      hojas.push(...await leerLibro(file, leerExcel));
    } catch {
      fallas.push({ archivo: file.name, mensaje: ILEGIBLE });
    }
  }
  try {
    if (!hojas.length) { self.postMessage({ lineas: [], errores: [], fallas }); return; }
    const leido = leerHojasSieerp(hojas, opciones);
    self.postMessage({ ...leido, fallas: [...fallas, ...leido.fallas] });
  } catch {
    self.postMessage({ lineas: [], errores: [], fallas: archivos.map((f) => ({ archivo: f.name, mensaje: ILEGIBLE })) });
  }
};

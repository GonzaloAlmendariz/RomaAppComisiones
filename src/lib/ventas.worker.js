// Un Excel con las ventas de un año tarda varios segundos en leerse: se hace fuera del hilo de la pantalla.
import leerExcel from 'read-excel-file/web-worker';
import { leerHojasSieerp } from '../domain/carga.js';
import { leerLibro } from './libro.js';

self.onmessage = async ({ data: archivos }) => {
  const hojas = [];
  for (const file of archivos) {
    try {
      hojas.push(...await leerLibro(file, leerExcel));
    } catch {
      self.postMessage({ ilegible: file.name });
      return;
    }
  }
  try {
    self.postMessage({ leido: leerHojasSieerp(hojas) });
  } catch {
    self.postMessage({ ilegible: archivos[0].name });
  }
};

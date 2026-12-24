// El Excel de comisiones pesa unos 10 MB: se lee fuera del hilo de la pantalla para no bloquearla.
import leerExcel from 'read-excel-file/web-worker';
import { leerListaInicial } from '../domain/listaInicial.js';

self.onmessage = async (e) => {
  try {
    self.postMessage(leerListaInicial(await leerExcel(e.data)));
  } catch {
    self.postMessage({ productos: [], error: 'No se pudo leer el archivo. Ábrelo en Excel, guárdalo otra vez y vuelve a elegirlo.' });
  }
};

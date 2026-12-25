// Lee los pagos de un Excel de comisiones ya hecho. Pesa varios MB: se lee fuera del hilo de la pantalla.
import leerExcel from 'read-excel-file/web-worker';
import { leerPagosDeExcel } from '../domain/excelAnterior.js';

self.onmessage = async (e) => {
  try {
    self.postMessage(leerPagosDeExcel(await leerExcel(e.data)));
  } catch {
    self.postMessage({ pagos: [], error: 'No se pudo leer el archivo. Ábrelo en Excel, guárdalo otra vez y vuelve a elegirlo.' });
  }
};

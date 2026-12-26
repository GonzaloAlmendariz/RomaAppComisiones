// El Excel de comisiones pesa unos 10 MB: se lee fuera del hilo de la pantalla para no bloquearla.
import leerExcel from 'read-excel-file/web-worker';
import { leerListaInicial } from '../domain/listaInicial.js';
import { traeListaDePrecios } from '../domain/listasPrecios.js';

// Recibe { file, periodos: [{ id, hasta }] } y devuelve una lista por periodo, cada una con las ventas hasta su último día.
// Si el archivo es una lista de precios, devuelve { esListaDePrecios: true }.
self.onmessage = async ({ data: { file, periodos } }) => {
  try {
    const hojas = await leerExcel(file);
    const listas = periodos.map((p) => [p.id, leerListaInicial(hojas, p)]);
    if (listas.every(([, l]) => l.ajeno) && traeListaDePrecios(hojas)) self.postMessage({ esListaDePrecios: true });
    else self.postMessage({ listas: Object.fromEntries(listas) });
  } catch {
    self.postMessage({ error: 'No se pudo leer el archivo. Ábrelo en Excel, guárdalo otra vez y vuelve a elegirlo.' });
  }
};

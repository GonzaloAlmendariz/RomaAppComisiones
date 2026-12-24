// Listas de ventas que comparten la comparación de un archivo y la vista previa de deshacer una carga.

import { TIPOS_DOC } from '../domain/sieerp.js';
import { fechaCorta, plural, soles } from '../lib/formato.js';
import { documento, nombreCampo, valorCampo } from './apoyoRevision.jsx';

const TOPE_CAMBIOS = 60;

/** Datos de cada venta antes y después de cargar un archivo o de deshacer una carga. */
export function Cambios({ cambiadas, titulo = 'Ventas con cambios', notaDe = (c) => (c.antes.correccion ? 'Conserva su corrección' : ''), estados = ['Excluida', 'Incluida otra vez'], rotulos = ['Antes', 'Ahora'] }) {
  return (
    <section aria-label={titulo}>
      <h3 className="seccion-form__titulo">{titulo}</h3>
      <table className="tabla-cambios">
        <thead>
          <tr><th scope="col">Venta</th><th scope="col">Dato</th><th scope="col" className="fin">{rotulos[0]}</th><th scope="col" className="fin">{rotulos[1]}</th></tr>
        </thead>
        <tbody>
          {cambiadas.slice(0, TOPE_CAMBIOS).flatMap((cambio) => {
            const { antes, despues, campos, regresa } = cambio;
            const nota = notaDe(cambio);
            const filas = [...campos.map((c) => [nombreCampo(c), valorCampo(c, antes[c]), valorCampo(c, despues[c])]), ...(regresa ? [['Estado', ...estados]] : [])];
            return filas.map(([dato, a, b], i) => (
              <tr key={`${antes.id}-${dato}`}>
                {i === 0 && (
                  <td rowSpan={filas.length} className="tabla-cambios__producto">
                    <strong>{despues.descripcion || despues.codigoProducto}</strong>
                    <span className="nota">{TIPOS_DOC[despues.tipoDoc]} {documento(despues)}{nota && `. ${nota}`}</span>
                  </td>
                )}
                <td>{dato}</td><td className="fin">{a}</td><td className="fin"><strong>{b}</strong></td>
              </tr>
            ));
          })}
        </tbody>
      </table>
      {cambiadas.length > TOPE_CAMBIOS && <p className="nota">Y {plural(cambiadas.length - TOPE_CAMBIOS, 'venta más', 'ventas más')}.</p>}
    </section>
  );
}

/** Lista plegada de ventas. «notaDe» agrega un dato a cada una. */
export function ListaVentas({ titulo, ventas, detalle, notaDe, abierta = false }) {
  return (
    <details className="detalle-plegable" open={abierta}>
      <summary>{titulo}</summary>
      {detalle && <p className="nota">{detalle}</p>}
      <ul>
        {ventas.slice(0, TOPE_CAMBIOS).map((l) => (
          <li key={l.id}><strong>{l.descripcion || l.codigoProducto}</strong> <span className="nota">{TIPOS_DOC[l.tipoDoc]} {documento(l)}, {fechaCorta(l.fecha)}, {soles(l.total)}{notaDe && `. ${notaDe(l)}`}</span></li>
        ))}
        {ventas.length > TOPE_CAMBIOS && <li className="nota">Y {plural(ventas.length - TOPE_CAMBIOS, 'venta más', 'ventas más')}</li>}
      </ul>
    </details>
  );
}

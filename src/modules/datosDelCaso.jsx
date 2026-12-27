// Lo que se comprueba de una venta antes de decidir: sus datos, con lo que falta, y el pago del vendedor con ella y sin ella.

import { ESTADO_LINEA } from '../domain/calculo.js';
import { comprobarCaso } from '../domain/caso.js';
import { soles } from '../lib/formato.js';
import { IconComision, IconDocumento, IconFecha, IconMarcarRevisada, IconPerfil, IconPrecio, IconProducto, IconRegla, IconVendedor } from '../lib/icons.js';
import { excluirLinea } from '../store/mutators.js';
import { useEfecto } from '../store/DatosContext.jsx';
import { Chip } from '../ui/ui.jsx';
import { datoDelCaso, ESTADO_DATO, resumenDatos } from './textosCaso.js';

const ICONO_DATO = { vendedor: IconVendedor, cliente: IconPerfil, fecha: IconFecha, documento: IconDocumento, producto: IconProducto, precioReal: IconRegla, precioVenta: IconPrecio, comision: IconComision };
const TONO_DATO = { falta: 'peligro', confirmar: 'advertencia', resuelto: 'exito', espera: 'neutro' };

export function DatosDelCaso({ linea, vendedor }) {
  const datos = comprobarCaso(linea);
  return (
    <section className="caso-bloque" aria-labelledby="caso-datos">
      <div className="caso-bloque__cabecera">
        <h3 id="caso-datos">Datos de la venta</h3>
        <span className="nota">{resumenDatos(datos)}</span>
      </div>
      <ul className="caso-datos">
        {/* El cliente ya está en la cabecera: aquí solo si hay que decidir algo sobre él. */}
        {datos.filter((d) => d.id !== 'cliente' || d.estado !== 'completo').map((d) => {
          const Icono = ICONO_DATO[d.id];
          const [nombre, valor] = datoDelCaso(d, linea, { vendedor });
          return (
            <li key={d.id} className={`caso-dato caso-dato--${d.estado}`}>
              <Icono className="icono" aria-hidden="true" />
              <span className="caso-dato__nombre">{nombre}</span>
              <strong>{valor}</strong>
              {d.estado === 'completo'
                ? <span className="caso-dato__completo"><IconMarcarRevisada className="icono" aria-hidden="true" /><span className="solo-lectores">{ESTADO_DATO.completo}</span></span>
                : <Chip tono={TONO_DATO[d.estado]}>{ESTADO_DATO[d.estado]}</Chip>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Lo que recibe el vendedor con la venta y sin ella, antes de decidir. */
export function EfectoDelCaso({ linea, periodo, calculo, nombre }) {
  const excluida = linea.estado === ESTADO_LINEA.EXCLUIDA;
  const efecto = useEfecto(calculo, periodo.id, excluirLinea(periodo.id, linea.id, !excluida), `${linea.id}|${excluida}`);
  const total = calculo.liquidaciones.find((l) => l.codigoVendedor === linea.codigoVendedor)?.totalAPagar ?? 0;
  const despues = efecto?.vendedores.get(linea.codigoVendedor)?.despues;
  return (
    <p className="caso-efecto" data-recorrido="caso-efecto" aria-live="polite">
      {despues !== undefined && <>{excluida ? 'Si se incluye' : 'Si se excluye'}, el pago de {nombre} en el periodo {despues === total ? <>sigue en <strong>{soles(total)}</strong></> : <>pasa de {soles(total)} a <strong>{soles(despues)}</strong></>}.</>}
    </p>
  );
}

import { useMemo, useRef, useState } from 'react';
import { nombreTotal } from '../../domain/calculo.js';
import { llevarALosSiguientes, quitarLista } from '../../domain/listasAplicadas.js';
import { fecha, numero, plural } from '../../lib/formato.js';
import { useDatos, useEfecto } from '../../store/DatosContext.jsx';
import { quitarListaDelPeriodo, registrar, todos } from '../../store/mutators.js';
import { Efecto, PanelLateral } from '../../ui/formulario.jsx';
import { Boton } from '../../ui/ui.jsx';
import { PeriodosSiguientes } from './PeriodosSiguientes.jsx';

/** Quita completa una lista de precios aplicada por error, con su efecto a la vista. */
export function QuitarLista({ lista, periodo, calculo, onCerrar }) {
  const { datos, mutate } = useDatos();
  // Al cerrar, el panel conserva su contenido mientras se retira.
  const visible = useRef(null);
  if (lista) visible.current = lista;
  const l = visible.current;
  const [siguientes, setSiguientes] = useState(true);
  const r = useMemo(() => (lista ? quitarLista(periodo, lista.id) : null), [lista, periodo]);
  const cambia = Boolean(r) && (r.cambian + r.agregados > 0 || JSON.stringify(r.periodo.paquetes) !== JSON.stringify(periodo.paquetes));
  const enSiguientes = useMemo(() => (cambia ? llevarALosSiguientes(datos, periodo, r.periodo, { quitar: lista.lista }).filter((x) => x.cambian.length) : []), [cambia, r, datos]);
  const conSiguientes = siguientes && enSiguientes.length > 0;
  const efecto = useEfecto(calculo, periodo.id, cambia ? quitarListaDelPeriodo(periodo.id, l) : null, l?.id ?? '');
  if (!l) return null;

  const quitar = () => {
    mutate(todos(quitarListaDelPeriodo(periodo.id, l, { siguientes: conSiguientes }), registrar({ accion: 'quitar-lista-precios', periodo: periodo.id, lista: l.lista, desde: l.desde, ...(conSiguientes ? { siguientes: true } : {}) })),
      { mensaje: `Quitaste ${l.lista}.`, pagos: { periodo, calculo } });
    onCerrar();
  };
  return (
    <PanelLateral abierto={Boolean(lista)} onCerrar={onCerrar} antetitulo={`Desde el ${fecha(l.desde)}`} titulo={`Quitar ${l.lista}`}
      pie={<><Boton onClick={onCerrar}>Cancelar</Boton><Boton variante="primario" onClick={quitar} disabled={!cambia} motivo="No queda ningún precio de esta lista">Quitar lista</Boton></>}>
      <div className="formulario-panel" data-recorrido="quitar-lista">
        {r && <p>{r.cambian > 0 ? <><strong>{plural(r.cambian, 'producto vuelve', 'productos vuelven')} al precio y la comisión que {r.cambian === 1 ? 'tenía' : 'tenían'} antes de esta lista.</strong></> : 'Ningún producto conserva el precio de esta lista.'}{r.agregados > 0 && ` ${plural(r.agregados, 'producto que agregó la lista sale', 'productos que agregó la lista salen')} del catálogo.`}</p>}
        {efecto && <Efecto titulo="Resultado al quitarla" filas={[['Ventas con observación', efecto.porRevisar, (n) => numero(n, 0)], [nombreTotal(periodo), efecto.total]]} />}
        <PeriodosSiguientes cambios={enSiguientes} activo={siguientes} onCambio={setSiguientes} quitar />
        {r?.conservan.length > 0 && (
          <details className="detalle-plegable detalle-plegable--alerta">
            <summary>{plural(r.conservan.length, 'producto conserva su precio', 'productos conservan su precio')}</summary>
            <p className="nota">Cambiaron después de aplicar la lista, a mano o con otra. Si hace falta, corrígelos en su ficha.</p>
            <ul>{r.conservan.slice(0, 80).map((p) => <li key={p.codigo}><strong>{p.descripcion}</strong> <span className="nota">Código {p.codigo}</span></li>)}</ul>
          </details>
        )}
      </div>
    </PanelLateral>
  );
}

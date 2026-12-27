import { useRef, useState } from 'react';
import { idNuevo } from '../../domain/gruposDeListas.js';
import { plural } from '../../lib/formato.js';
import { useDatos } from '../../store/DatosContext.jsx';
import { guardarListaDePrecios, registrar, todos } from '../../store/mutators.js';
import { CampoSelect, PanelLateral } from '../../ui/formulario.jsx';
import { Boton } from '../../ui/ui.jsx';
import { DatosDeLista } from './ListaDelArchivo.jsx';

const PROPIA = 'propia';

/** Nombre y grupo de una lista, o la lista a la que pertenecen sus versiones si se cargaron aparte. */
export function EditarLista({ lista, listas, periodo, onCerrar }) {
  const { datos, mutate } = useDatos();
  const visible = useRef(null); // al cerrar, el panel conserva su contenido mientras se retira
  if (lista) visible.current = lista;
  const l = visible.current;
  const [valores, setValores] = useState({ grupo: l?.grupo ?? '', nombre: l?.nombre ?? '' });
  const [pertenece, setPertenece] = useState(PROPIA);
  if (!l) return null;
  const otras = listas.filter((x) => x.id !== l.id);
  const nombre = valores.nombre.trim();
  const repetido = otras.some((x) => x.nombre.toLowerCase() === nombre.toLowerCase());
  const destino = otras.find((x) => x.id === pertenece);
  const cambia = Boolean(destino) || nombre !== l.nombre || valores.grupo.trim() !== l.grupo;
  const versiones = l.versiones.map((v) => v.nombre);

  const guardar = () => {
    const final = destino ? { id: destino.id, nombre: destino.nombre, grupo: destino.grupo, versiones } : { id: l.suelta ? idNuevo(datos) : l.id, nombre, grupo: valores.grupo, versiones };
    mutate(todos(guardarListaDePrecios(final), registrar({ accion: 'editar-lista-precios', periodo: periodo.id, lista: final.nombre })),
      { mensaje: destino ? `${versiones.join(' y ')} ${versiones.length === 1 ? 'pasó' : 'pasaron'} a ${destino.nombre}.` : `Guardaste ${nombre}.` });
    onCerrar();
  };
  return (
    <PanelLateral abierto={Boolean(lista)} onCerrar={onCerrar} hayCambios={cambia} antetitulo={plural(versiones.length, 'versión cargada', 'versiones cargadas')} titulo={`Editar ${l.nombre}`}
      pie={<><Boton onClick={onCerrar}>Cancelar</Boton><Boton variante="primario" onClick={guardar} disabled={!cambia || (!destino && (!nombre || repetido))} motivo={!cambia ? 'Todavía no hay cambios' : !nombre ? 'Falta el nombre de la lista' : 'Ya hay una lista con ese nombre'}>Guardar</Boton></>}>
      <div className="formulario-panel" data-recorrido="editar-lista">
        {otras.some((x) => !x.suelta) && (
          <CampoSelect etiqueta="Lista a la que pertenece" valor={pertenece} onCambio={setPertenece} opciones={[[PROPIA, 'Es una lista propia'], ...otras.filter((x) => !x.suelta).map((x) => [x.id, `Es una versión de ${x.nombre}`])]} />
        )}
        {!destino && <DatosDeLista listas={otras} grupo={valores.grupo} nombre={valores.nombre} onCambio={setValores} error={repetido ? 'Ya hay una lista con ese nombre' : undefined} />}
        <p className="nota">Los precios y las fechas no cambian.</p>
      </div>
    </PanelLateral>
  );
}

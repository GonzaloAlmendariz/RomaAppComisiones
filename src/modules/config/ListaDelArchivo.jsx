import { useState } from 'react';
import { GRUPOS, nombreNuevo, versionEnFecha } from '../../domain/gruposDeListas.js';
import { fecha, plural } from '../../lib/formato.js';
import { CampoSelect, CampoTexto, Segmentado } from '../../ui/formulario.jsx';

const OTRO = 'otro';
export const NUEVA = 'nueva';

/** Grupo y nombre de una lista. El grupo se elige o se escribe, y el nombre se propone según el grupo. */
export function DatosDeLista({ listas, grupo, nombre, onCambio, error }) {
  const conocidos = [...new Set([...GRUPOS, ...listas.map((l) => l.grupo).filter(Boolean)])];
  const [escribe, setEscribe] = useState(Boolean(grupo) && !conocidos.includes(grupo));
  const elegir = (g) => {
    const propuesto = !nombre || nombre === nombreNuevo(listas, grupo);
    setEscribe(g === OTRO);
    onCambio({ grupo: g === OTRO ? '' : g, nombre: propuesto && g !== OTRO ? nombreNuevo(listas, g) : nombre });
  };
  return (
    <>
      <CampoSelect etiqueta="Grupo" valor={escribe ? OTRO : grupo} onCambio={elegir} opciones={[['', 'Elegir grupo'], ...conocidos.map((g) => [g, g]), [OTRO, 'Otro grupo']]} />
      {escribe && <CampoTexto etiqueta="Nombre del grupo" valor={grupo} onCambio={(g) => onCambio({ grupo: g, nombre })} maxLength={40} />}
      <CampoTexto etiqueta="Nombre de la lista" valor={nombre} onCambio={(n) => onCambio({ grupo, nombre: n })} error={error} placeholder="Liquidación 1" maxLength={60} />
    </>
  );
}

function motivoDe(propuesta) {
  if (!propuesta) return 'Sus productos no coinciden con los de ninguna lista cargada: parece una lista nueva.';
  const { lista, motivo } = propuesta;
  if (motivo === 'reemplaza') return `El archivo dice que reemplaza a la ${propuesta.version}, que es de ${lista.nombre}.`;
  if (motivo === 'nombre') return `Ya cargaste una versión con ese nombre en ${lista.nombre}.`;
  return `Trae ${propuesta.comunes} de los ${plural(propuesta.total, 'producto', 'productos')} de ${lista.nombre}.`;
}

/**
 * A qué lista pertenece el archivo: una que ya existe, y entonces la actualiza, o una nueva.
 * @param propuesta la que reconoció la app, null si parece nueva, o undefined si la persona ya la había elegido
 */
export function ListaDelArchivo({ listas, propuesta, destino, onDestino, grupo, nombre, onDatos, error, fechaVigente }) {
  const elegida = listas.find((l) => l.id === destino);
  const version = elegida && versionEnFecha(elegida, fechaVigente);
  return (
    <section className="formulario-panel" aria-label="Lista del archivo" data-recorrido="lista-destino">
      <div className="seccion-form__campos seccion-form__campos--dos">
        {listas.length > 0 && <CampoSelect etiqueta="Lista que se actualiza" ancho="completo" valor={destino} onCambio={onDestino}
          opciones={[...listas.map((l) => [l.id, l.suelta || l.nombre.startsWith(l.grupo) ? l.nombre : `${l.nombre}, ${l.grupo}`]), [NUEVA, 'Ninguna, es una lista nueva']]} />}
        {(!elegida || elegida.suelta || !elegida.grupo) && <DatosDeLista listas={listas.filter((l) => l.id !== destino)} grupo={grupo} nombre={nombre} onCambio={onDatos} error={error} />}
      </div>
      {listas.length > 0 && (
        <p className="nota">
          {propuesta !== undefined && `${motivoDe(propuesta)} `}
          {elegida ? `${version && propuesta?.motivo !== 'reemplaza' ? `Reemplaza a la versión ${version.nombre}, que rige desde el ${fecha(version.desde)}. ` : ''}Las demás listas no cambian.` : 'Se suma a las demás, que no cambian.'}
        </p>
      )}
    </section>
  );
}

export const ESTA = 'esta';
export const OTRA = 'otra';

/** Productos que ya tienen precio de otra lista: una pregunta por lista y, si hace falta, producto por producto. */
export function ProductosEnOtraLista({ grupos, nombre, elegidas, onElegir, descripcionDe }) {
  return (
    <section className="formulario-panel" aria-label="Productos que están en otra lista" data-recorrido="lista-repetidos">
      <h3 className="seccion-form__titulo">Productos que están en otra lista</h3>
      <p className="nota">Un producto usa el precio de una sola lista. Si no eliges, rige la que estás cargando.</p>
      {grupos.map((g) => {
        const valores = new Set(g.codigos.map((c) => elegidas[c] ?? ESTA));
        const opciones = [[ESTA, nombre], [OTRA, g.lista.nombre]];
        return (
          <div key={g.lista.id} className="por-comprobar">
            <strong>{plural(g.codigos.length, 'producto también está', 'productos también están')} en {g.lista.nombre}</strong>
            <Segmentado etiqueta={g.codigos.length === 1 ? '¿Qué lista rige su precio?' : '¿Qué lista rige sus precios?'} valor={valores.size === 1 ? [...valores][0] : ''} onCambio={(v) => onElegir(g.codigos, v)} opciones={opciones} />
            <details className="detalle-plegable">
              <summary>{g.codigos.length === 1 ? 'Ver el producto' : 'Ver los productos y elegir uno por uno'}</summary>
              {g.codigos.length === 1 ? <p>{descripcionDe(g.codigos[0])}</p>
                : <div className="formulario-panel">{g.codigos.map((c) => <Segmentado key={c} etiqueta={descripcionDe(c)} valor={elegidas[c] ?? ESTA} onCambio={(v) => onElegir([c], v)} opciones={opciones} />)}</div>}
            </details>
          </div>
        );
      })}
    </section>
  );
}

/** Productos que la versión nueva ya no trae. No se retiran: siguen con su último precio. */
export function ProductosQueSalen({ codigos, nombre, descripcionDe }) {
  return (
    <details className="detalle-plegable detalle-plegable--alerta" data-recorrido="lista-salen">
      <summary>{plural(codigos.length, 'producto ya no viene', 'productos ya no vienen')} en {nombre}</summary>
      <p className="nota">{codigos.length === 1 ? 'Conserva' : 'Conservan'} su último precio y su comisión, por si se {codigos.length === 1 ? 'vende un saldo' : 'venden saldos'}. Si otra lista los trae, se actualizan al cargarla.</p>
      <ul>{codigos.map((c) => <li key={c}><strong>{descripcionDe(c)}</strong> <span className="nota">Código {c}</span></li>)}</ul>
    </details>
  );
}

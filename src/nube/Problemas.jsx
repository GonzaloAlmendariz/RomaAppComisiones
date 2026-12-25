import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fechaHora, plural } from '../lib/formato.js';
import { IconCopiar } from '../lib/icons.js';
import { Boton, Chip, Region } from '../ui/ui.jsx';
import { textoDeError } from './errores.js';
import { EstadoProblema } from './ReportarProblema.jsx';
import { avisarProblemas, useProblemas } from './useProblemas.js';

/** Todo lo que hace falta para buscar la causa, listo para pegar. */
export const textoDe = (p) => [p.texto, '', `Fecha: ${p.cuando}`, `Pantalla: ${p.ruta}`, `Versión: ${p.version}`, `Laptop: ${p.laptop}`, ...(p.impide ? ['Impide trabajar: sí'] : []),
  ...p.fallas.map((f) => `Falla: ${f.cuando} ${f.mensaje} ${f.lugares.join(' ')}`)].join('\n');

function Problema({ p, onResolver }) {
  const [copiado, setCopiado] = useState(false);
  const [enCurso, setEnCurso] = useState(false);
  const resuelto = p.estado === 'resuelto';
  const copiar = () => navigator.clipboard.writeText(textoDe(p)).then(() => setCopiado(true), () => {});
  const resolver = async () => { setEnCurso(true); await onResolver(p.id, !resuelto); setEnCurso(false); };
  return (
    <li className="problema">
      <p className="problema__datos"><EstadoProblema estado={p.estado} />{p.impide && <Chip tono="peligro">Impide trabajar</Chip>}<span className="nota">{fechaHora(p.cuando)}. {p.laptop}. Versión {p.version}</span></p>
      <p className="problema__texto">{p.texto}</p>
      {p.fallas.length > 0 && <ul className="lista-simple nota">{p.fallas.map((f) => <li key={f.cuando + f.mensaje}>{f.mensaje}</li>)}</ul>}
      <div className="problema__acciones">
        <Link className="enlace" to={p.ruta}>Abrir pantalla</Link>
        <Boton icono={IconCopiar} onClick={copiar}>{copiado ? 'Copiado' : 'Copiar detalle'}</Boton>
        {p.estado !== 'pendiente' && <Boton onClick={resolver} disabled={enCurso} motivo="Guardando">{resuelto ? 'Marcar por resolver' : 'Marcar como resuelto'}</Boton>}
      </div>
    </li>
  );
}

/** Lo que la encargada reportó. Solo lo ve el acceso de soporte. */
export function Problemas({ enLinea }) {
  const { lista, sinConexion, falla: sinLeer } = useProblemas();
  const [falla, setFalla] = useState('');
  const resolver = (id, resuelto) => enLinea.resolver(id, resuelto).then(() => { setFalla(''); avisarProblemas(); }, (e) => setFalla(textoDeError(e)));
  const abiertos = (lista ?? []).filter((p) => p.estado !== 'resuelto');
  const resueltos = (lista ?? []).filter((p) => p.estado === 'resuelto');
  const vacio = sinLeer ? 'No se pudieron leer.' : !lista ? 'Cargando' : sinConexion ? 'Se muestran con conexión.' : 'Ninguno por resolver.';
  return (
    <Region titulo="Problemas reportados" subtitulo="Al marcar uno como resuelto, quien lo envió lo ve en su formulario">
      {falla && <p className="error" role="alert">{falla}</p>}
      {abiertos.length ? <ul className="problemas">{abiertos.map((p) => <Problema key={p.id} p={p} onResolver={resolver} />)}</ul> : <p role="status">{vacio}</p>}
      {resueltos.length > 0 && (
        <details className="problemas-resueltos">
          <summary>{plural(resueltos.length, 'problema resuelto', 'problemas resueltos')}</summary>
          <ul className="problemas">{resueltos.map((p) => <Problema key={p.id} p={p} onResolver={resolver} />)}</ul>
        </details>
      )}
    </Region>
  );
}

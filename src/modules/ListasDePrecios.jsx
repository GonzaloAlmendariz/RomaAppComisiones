import { useMemo } from 'react';
import { calendarioDeListas, cambiosDeLista } from '../domain/calendarioListas.js';
import { porGrupo, versionEnFecha } from '../domain/gruposDeListas.js';
import { mesDe } from '../domain/periodo.js';
import { fecha, fechaCorta, plural } from '../lib/formato.js';
import { IconCargar, IconProducto } from '../lib/icons.js';
import { FiltroSegmentos } from '../ui/lista.jsx';
import { Boton, EmptyState, Region } from '../ui/ui.jsx';

const MESES = ['3', '6', '12'];
const pct = (x) => `${(x * 100).toFixed(3)}%`;
const mayuscula = (t) => t[0].toUpperCase() + t.slice(1);

/** Qué cambió frente a la versión anterior. */
function cambioDe(version, anterior) {
  if (!anterior) return 'Primera versión';
  const partes = [version.entran.length && `${version.entran.length === 1 ? 'entra' : 'entran'} ${version.entran.length}`, version.salen.length && `${version.salen.length === 1 ? 'sale' : 'salen'} ${version.salen.length}`].filter(Boolean);
  return partes.length ? mayuscula(partes.join(' y ')) : 'Los mismos productos';
}

function Vigentes({ listas, periodo, soloLectura, onCargar, onEditar, onVerProductos }) {
  return (
    <table className="tabla-cambios tabla-listas" aria-label="Listas de precios vigentes">
      <thead><tr><th scope="col">Grupo</th><th scope="col">Lista</th><th scope="col">Versión vigente</th><th scope="col">Rige desde</th><th scope="col" className="fin">Productos</th>{!soloLectura && <th scope="col"><span className="solo-lectores">Acciones</span></th>}</tr></thead>
      {porGrupo(listas).map(({ grupo, listas: suyas }) => (
        <tbody key={grupo}>
          {suyas.map((l, i) => {
            const v = versionEnFecha(l, periodo.hasta);
            return (
              <tr key={l.id}>
                {i === 0 && <th scope="rowgroup" rowSpan={suyas.length} className="tabla-listas__grupo">{grupo}</th>}
                <td><strong>{l.nombre}</strong></td>
                <td>{v ? v.nombre : 'Todavía no rige'}</td>
                <td>{v ? `${v.sinFecha ? 'Antes del ' : ''}${fecha(v.desde)}` : ''}</td>
                <td className="fin">{v && <button type="button" className="enlace" aria-label={`Ver los productos de ${l.nombre}`} onClick={() => onVerProductos(l.id)}>{v.codigos.size}</button>}</td>
                {!soloLectura && (
                  <td className="fin tabla-listas__acciones">
                    <Boton variante="fantasma" aria-label={`${l.grupo ? 'Editar' : 'Elegir grupo de'} ${l.nombre}`} onClick={() => onEditar(l.id)}>{l.grupo ? 'Editar' : 'Elegir grupo'}</Boton>
                    <Boton aria-label={`Actualizar ${l.nombre}`} onClick={() => onCargar(l.id)}>Actualizar</Boton>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

/** Una fila por lista y un tramo por versión, desde el día en que empezó a regir hasta que otra la reemplazó. */
function Calendario({ calendario, periodo }) {
  const { meses, filas, desde, hasta } = calendario;
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86400000 + 1;
  const [a, b] = [periodo.desde, periodo.hasta].map((x) => (Date.parse(x) - Date.parse(desde)) / 86400000);
  const [inicio, fin] = [Math.max(0, a), Math.min(dias, b + 1)];
  return (
    <div className="calendario-listas" role="group" aria-label="Calendario de listas de precios">
      <div className="calendario-listas__meses" aria-hidden="true">
        {meses.map((m) => <span key={m.id} style={{ insetInlineStart: pct(m.inicio), inlineSize: pct(m.ancho) }}>{mayuscula(mesDe(m.desde)).slice(0, meses.length > 6 ? 3 : 20)}{(m.id.endsWith('-01') || m === meses[0]) && ` ${m.id.slice(0, 4)}`}</span>)}
      </div>
      {porGrupo(filas.map((f) => ({ ...f, grupo: f.lista.grupo }))).map((g) => (
        <div key={g.grupo} className="calendario-listas__grupo">
          <h3>{g.grupo}</h3>
          <ul>{g.listas.map(({ lista, tramos }) => (
            <li key={lista.id}>
              <span className="calendario-listas__lista">{lista.nombre}</span>
              <span className="calendario-listas__pista">
                {fin > inicio && <i className="calendario-listas__periodo" style={{ insetInlineStart: pct(inicio / dias), inlineSize: pct((fin - inicio) / dias) }} />}
                {meses.slice(1).map((m) => <i key={m.id} className="calendario-listas__linea" style={{ insetInlineStart: pct(m.inicio) }} />)}
                {tramos.map((t) => {
                  const texto = `${t.version.nombre}, ${t.version.sinFecha ? 'desde antes del' : 'desde el'} ${fecha(t.version.desde)}${t.version.hasta ? ` hasta el ${fecha(t.version.hasta)}` : ''}`;
                  return (
                    <span key={`${t.version.desde}|${t.version.nombre}`} className={`calendario-listas__tramo${t.sigue ? ' calendario-listas__tramo--rige' : ''}`} title={texto} style={{ insetInlineStart: pct(t.inicio), inlineSize: pct(t.ancho) }}>
                      <span aria-hidden="true">{t.version.nombre}</span><span className="solo-lectores">{texto}</span>
                    </span>
                  );
                })}
              </span>
            </li>
          ))}</ul>
        </div>
      ))}
      <p className="calendario-listas__leyenda nota"><span><i className="calendario-listas__muestra calendario-listas__muestra--rige" />Versión que sigue vigente</span><span><i className="calendario-listas__muestra" />Versión reemplazada</span><span><i className="calendario-listas__muestra calendario-listas__muestra--periodo" />Periodo abierto en pantalla</span></p>
    </div>
  );
}

/** Todas las listas de precios: la versión vigente de cada una y el calendario de los últimos meses. */
export function ListasDePrecios({ listas, periodo, soloLectura, meses, onMeses, onCargar, onEditar, onVerProductos }) {
  const cuantos = MESES.includes(meses) ? meses : '6';
  const calendario = useMemo(() => calendarioDeListas(listas, periodo, Number(cuantos)), [listas, periodo, cuantos]);
  const cambios = useMemo(() => cambiosDeLista(listas, calendario), [listas, calendario]);
  if (!listas.length) {
    return (
      <Region>
        <EmptyState icono={IconProducto} titulo="Todavía no hay listas de precios cargadas" accion={!soloLectura && <Boton variante="primario" icono={IconCargar} onClick={() => onCargar()}>Cargar lista de precios</Boton>}>
          Al cargar cada una, indica su grupo, por ejemplo liquidación o general. Aquí verás cuál rige y desde cuándo.
        </EmptyState>
      </Region>
    );
  }
  return (
    <div className="listas-precios">
      <Region titulo="Listas vigentes" subtitulo={`Al ${fecha(periodo.hasta)}. Cada lista se actualiza por separado.`} data-recorrido="listas-vigentes">
        <Vigentes listas={listas} periodo={periodo} soloLectura={soloLectura} onCargar={onCargar} onEditar={onEditar} onVerProductos={onVerProductos} />
      </Region>
      <Region titulo="Calendario de listas" data-recorrido="calendario-listas"
        acciones={<FiltroSegmentos etiqueta="Meses del calendario" valor={cuantos} onCambio={onMeses} opciones={MESES.map((id) => ({ id, nombre: `${id} meses` }))} />}>
        <Calendario calendario={calendario} periodo={periodo} />
      </Region>
      <Region titulo="Cambios de lista" subtitulo={`Desde el ${fecha(calendario.desde)}, del más reciente al más antiguo.`} data-recorrido="cambios-de-lista">
        {!cambios.length ? <p>Ninguna lista cambió en estos meses.</p> : (
          <table className="tabla-cambios" aria-label="Cambios de lista">
            <thead><tr><th scope="col">Rige desde</th><th scope="col">Grupo</th><th scope="col">Lista</th><th scope="col">Versión</th><th scope="col">Reemplaza a</th><th scope="col" className="fin">Productos</th><th scope="col">Cambio de productos</th></tr></thead>
            <tbody>{cambios.map(({ lista, version, anterior }) => (
              <tr key={`${lista.id}|${version.desde}|${version.nombre}`}>
                <td>{version.sinFecha ? `Antes del ${fechaCorta(version.desde)}` : fechaCorta(version.desde)}</td><td>{lista.grupo || 'Sin grupo'}</td><td><strong>{lista.nombre}</strong></td><td>{version.nombre}</td>
                <td>{anterior?.nombre ?? ''}</td><td className="fin">{version.codigos.size}</td><td>{cambioDe(version, anterior)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <p className="nota">{plural(cambios.length, 'cambio', 'cambios')} en {cuantos} meses.</p>
      </Region>
    </div>
  );
}

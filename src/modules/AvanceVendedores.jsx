import { AVANCE } from '../domain/avanceVentas.js';
import { fecha, fechaCorta, fechaHora, nombrePropio, plural } from '../lib/formato.js';
import { IconCargar, IconDeshacer } from '../lib/icons.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { useDatos } from '../store/DatosContext.jsx';
import { marcarSinVentas, registrar, todos } from '../store/mutators.js';
import { Boton, Chip, DataTable, Region, SinDato } from '../ui/ui.jsx';

const SITUACION = {
  [AVANCE.POR_CONFIRMAR]: ['advertencia', 'Por confirmar'],
  [AVANCE.NO_VENDIO]: ['neutro', 'No vendió'],
  [AVANCE.AL_DIA]: ['exito', 'Al día'],
};

const COLUMNAS = [
  { id: 'vendedor', titulo: 'Vendedor', celda: (v) => <span className="celda-doble"><strong>{nombrePropio(v.nombre) || 'Sin nombre'}</strong><span className="nota">Código {v.codigo}</span></span> },
  { id: 'ultima', titulo: 'Última venta', celda: (v) => (v.ultima ? fechaCorta(v.ultima) : <SinDato texto="Sin ventas" />) },
  { id: 'cargado', titulo: 'Última carga', prioridad: 2, celda: (v) => (v.cargado ? fechaHora(v.cargado) : <SinDato texto="Sin archivo" />) },
  { id: 'situacion', titulo: 'Situación', celda: (v) => { const [tono, nombre] = SITUACION[v.situacion]; return <Chip tono={tono}>{nombre}</Chip>; } },
];

/** Hasta qué fecha está cargado cada vendedor. Quien quedó atrás va a la vista y los demás, plegados. */
export function AvanceVendedores({ periodo, avance, onCargar }) {
  const { mutate } = useDatos();
  const { perfil } = usePerfil();
  if (!avance.hasta) return null;
  const cerrado = periodo.estado === 'cerrado';
  const pendientes = avance.vendedores.filter((v) => v.situacion === AVANCE.POR_CONFIRMAR);
  const resto = avance.vendedores.filter((v) => v.situacion !== AVANCE.POR_CONFIRMAR);

  const marcar = (v, marca) => mutate(todos(
    marcarSinVentas(periodo.id, v.codigo, marca),
    registrar({ accion: marca ? 'sin-ventas' : 'quitar-sin-ventas', periodo: periodo.id, vendedor: v.codigo, persona: perfil.nombre }),
  ), { mensaje: marca ? `${nombrePropio(v.nombre)} queda sin ventas hasta el ${fecha(avance.hasta)}.` : `${nombrePropio(v.nombre)} vuelve a quedar por confirmar.` });

  const conAcciones = cerrado ? COLUMNAS : [...COLUMNAS, {
    id: 'acciones', titulo: <span className="solo-lectores">Acciones</span>, alinear: 'fin',
    celda: (v) => (v.situacion === AVANCE.AL_DIA ? null : (
      <span className="acciones-fila">
        {v.situacion === AVANCE.NO_VENDIO
          ? <Boton icono={IconDeshacer} aria-label={`Quitar "No vendió" de ${nombrePropio(v.nombre)}`} onClick={() => marcar(v, null)}>Quitar</Boton>
          : (
            <>
              <Boton aria-label={`${nombrePropio(v.nombre)} no vendió`} onClick={() => marcar(v, { ultima: v.ultima, hasta: avance.hasta })}>No vendió</Boton>
              <Boton icono={IconCargar} aria-label={`Cargar el archivo de ${nombrePropio(v.nombre)}`} onClick={onCargar}>Cargar su archivo</Boton>
            </>
          )}
      </span>
    )),
  }];
  const tabla = (filas, etiqueta) => <DataTable etiqueta={etiqueta} columnas={conAcciones} filas={filas} idFila={(v) => v.codigo} virtual={false} />;

  return (
    <Region titulo="Ventas por vendedor" data-recorrido="carga-vendedores"
      subtitulo={pendientes.length
        ? `${plural(pendientes.length, 'vendedor no tiene', 'vendedores no tienen')} ventas recientes. Los demás llegan al ${fecha(avance.hasta)}.`
        : `Todos los vendedores están al día, con ventas hasta el ${fecha(avance.hasta)}.`}>
      <div className="formulario-panel">
        {pendientes.length > 0 && tabla(pendientes, 'Vendedores por confirmar')}
        {pendientes.length > 0 && <p className="nota">Carga su archivo de SIEERP o indica que no vendió. Si después llegan ventas suyas, se cargan igual.</p>}
        {resto.length > 0 && (
          <details className="detalle-plegable">
            <summary>{pendientes.length ? (resto.length === 1 ? 'El otro vendedor' : `Los otros ${resto.length} vendedores`) : `Última venta de cada vendedor`}</summary>
            {tabla(resto, 'Vendedores sin nada por confirmar')}
          </details>
        )}
      </div>
    </Region>
  );
}

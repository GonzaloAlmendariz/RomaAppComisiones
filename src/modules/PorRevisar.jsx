import { useMemo, useState } from 'react';
import { cargasDelFiltro, cargasPorDia, diaDeCarga, esDeCarga } from '../domain/carga.js';
import { comprasPorRevisar, pendienteEnCompra, primeraPorRevisar } from '../domain/caso.js';
import { ESTADO_LINEA, faltaRevisar } from '../domain/calculo.js';
import { compraDe } from '../domain/compras.js';
import { textoConsultas } from '../domain/consultas.js';
import { useNavigate } from 'react-router-dom';
import { nombrePeriodo } from '../domain/periodo.js';
import { grupoObs, GRUPOS_OBS, LISTA_OBS, TEXTO_OBS } from '../domain/observaciones.js';
import { useConsulta } from '../lib/consulta.js';
import { fechaCorta, fechaHora, nombrePropio, plural, porcentajeTexto } from '../lib/formato.js';
import { IconAmpliar, IconMarcarRevisada, IconObservacion, IconRevisar } from '../lib/icons.js';
import { usePeriodo } from '../store/DatosContext.jsx';
import { useBorradoresDeVentas } from '../store/useBorrador.js';
import { Boton, Chip, CifraAnimada, DataTable, EmptyState, Monto, ordenarFilas, PageHeader, Region, SinDato } from '../ui/ui.jsx';
import { BarraLista, FiltroLista } from '../ui/lista.jsx';
import { Insignia, Medidor } from '../ui/viz.jsx';
import { progresoRevision } from '../domain/analisis.js';
import { rutaDe } from '../navigation.js';
import { ESPERA_CAUSA } from '../lib/movimiento.js';
import { BotonCopiar, datosParaConsulta } from './apoyoRevision.jsx';
import { colaDeVentas, documento, ReglasPorConfirmar } from './comun.jsx';
import { useBuscador } from './Buscador.jsx';
import { clienteDe, faltaPrecioReal } from './compra.jsx';
import { useGrupoPorRevisar } from './gruposRevision.jsx';
import { InspectorCompra } from './InspectorCompra.jsx';
import { RevisionCompleta } from './RevisionCompleta.jsx';

/** Valor del filtro de motivo que muestra las ventas con algo escrito y sin guardar. */
const CON_BORRADOR = 'con-borrador';
const CON_OBSERVACION = 'con-observacion';
const SIN_OBSERVACION = 'sin-observacion';
const NOMBRES = { [CON_BORRADOR]: 'Con borrador', [CON_OBSERVACION]: 'Con alguna observación', [SIN_OBSERVACION]: 'Sin observaciones' };
const nombreMotivo = (obs) => NOMBRES[obs] ?? TEXTO_OBS[obs]?.nombre;
/** Compras con alguna observación por resolver. Esos dos filtros son de la compra entera, y los demás, de cada venta. */
const comprasObservadas = (lineas) => new Set(lineas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR).map((l) => compraDe(l)));
function cumpleMotivo(l, obs, borradores, observadas) {
  if (!obs) return true;
  if (obs === CON_BORRADOR) return borradores.has(l.id);
  if (obs === CON_OBSERVACION) return observadas.has(compraDe(l));
  return obs === SIN_OBSERVACION ? !observadas.has(compraDe(l)) : l.observaciones.includes(obs);
}

const motivosDe = (compra) => LISTA_OBS.filter((o) => compra.pendientes.some((l) => l.observaciones.includes(o)));

/** Todas las observaciones de la compra, una por línea. La que se eligió en el filtro va primero. */
function Motivos({ codigos, elegido, conBorrador }) {
  if (!codigos.length && !conBorrador) return <span className="nota">Sin observaciones</span>;
  return (
    <ul className="celda-motivos">
      {[...codigos].sort((a, b) => (b === elegido) - (a === elegido)).map((c) => <li key={c}><IconObservacion className="icono" aria-hidden="true" />{TEXTO_OBS[c].nombre}</li>)}
      {conBorrador && <li><Chip tono="info">Con borrador</Chip></li>}
    </ul>
  );
}

export default function PorRevisar() {
  const { periodo, calculo } = usePeriodo();
  const borradores = useBorradoresDeVentas(periodo);
  const [params, cambiar] = useConsulta(['linea', 'vista']);
  const observadas = useMemo(() => comprasObservadas(calculo.lineas), [calculo]);
  if (params.get('vista') !== 'completa') return <ListaPorRevisar periodo={periodo} calculo={calculo} params={params} cambiar={cambiar} />;
  const obs = params.get('obs') ?? '';
  const cargas = cargasDelFiltro(periodo, params.get('carga'));
  return (
    <RevisionCompleta periodo={periodo} calculo={calculo} params={params} cambiar={cambiar}
      incluye={(l) => cumpleMotivo(l, obs, borradores, observadas) && (!cargas.length || cargas.some((c) => esDeCarga(l, c)))}
      filtro={[obs && nombreMotivo(obs), cargas.length > 0 && 'una carga'].filter(Boolean).join(' y ')}
      onQuitarFiltro={() => cambiar({ obs: '', carga: '' })} />
  );
}

function ListaPorRevisar({ periodo, calculo, params, cambiar }) {
  const navegar = useNavigate();
  const [orden, setOrden] = useState(null);
  const borradores = useBorradoresDeVentas(periodo);
  const obs = params.get('obs') ?? '';
  const vendedor = params.get('vendedor') ?? '';
  // Una carga que ya salió del historial no filtra.
  const elegidas = cargasDelFiltro(periodo, params.get('carga'));
  const carga = elegidas.length ? params.get('carga') : '';
  const idLinea = params.get('linea');

  // En un periodo cerrado ya no se revisa nada.
  const cerrado = periodo.estado === 'cerrado';
  const lineas = useMemo(() => (cerrado ? [] : calculo.lineas), [cerrado, calculo]);
  const pendientes = useMemo(() => lineas.filter(faltaRevisar), [lineas]);
  const observadas = useMemo(() => comprasObservadas(lineas), [lineas]);
  // Se revisa por compra: una fila y una unidad en los filtros es lo que un cliente llevó en un día.
  const compras = useMemo(() => comprasPorRevisar(lineas), [lineas]);
  const cuantasCompras = (cumple) => compras.filter((c) => c.pendientes.some(cumple)).length;
  const opcionesMotivo = useMemo(() => {
    const cuantas = (o) => cuantasCompras((l) => l.observaciones.includes(o));
    const escritas = cuantasCompras((l) => borradores.has(l.id));

    return [{ id: '', nombre: 'Todas', cantidad: compras.length },
      ...(escritas || obs === CON_BORRADOR ? [{ id: CON_BORRADOR, nombre: nombreMotivo(CON_BORRADOR), cantidad: escritas }] : []),
      { id: CON_OBSERVACION, nombre: nombreMotivo(CON_OBSERVACION), cantidad: observadas.size },
      { id: SIN_OBSERVACION, nombre: nombreMotivo(SIN_OBSERVACION), cantidad: compras.length - observadas.size },
      ...GRUPOS_OBS.flatMap((grupo) => LISTA_OBS.filter((o) => grupoObs(o) === grupo)
        .map((o) => ({ id: o, nombre: TEXTO_OBS[o].nombre, cantidad: cuantas(o), grupo, ayuda: TEXTO_OBS[o].ayuda }))
        .filter((o) => o.cantidad || o.id === obs))];
  }, [compras, obs, borradores, observadas]);
  const vendedoresPorCodigo = useMemo(() => new Map(calculo.liquidaciones.map((l) => [l.codigoVendedor, nombrePropio(l.vendedor.nombre)])), [calculo]);

  const progreso = useMemo(() => progresoRevision(calculo.lineas, { cerrado }), [calculo, cerrado]);
  const nombreDe = (codigo) => vendedoresPorCodigo.get(codigo) ?? codigo;
  const opcionesVendedor = [{ id: '', nombre: 'Todos', cantidad: compras.length },
    ...[...new Set([...pendientes.map((l) => l.codigoVendedor), ...(vendedor ? [vendedor] : [])])]
      .map((c) => ({ id: c, nombre: nombreDe(c), cantidad: cuantasCompras((l) => l.codigoVendedor === c) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))];
  // Los archivos de un mismo día son una sola carga: con uno por vendedor, la lista sería muy larga.
  const dias = cargasPorDia([...(periodo.cargas ?? [])].reverse());
  const deAlguna = (l, ids) => ids.some((id) => esDeCarga(l, id));
  const nombreDia = (g) => (g.cargas.length > 1 ? `${fechaCorta(g.dia)}, ${g.cargas.length} archivos` : fechaHora(g.cargas[0].fecha));
  const opcionesCarga = [{ id: '', nombre: 'Todas', cantidad: compras.length },
    ...dias.map((g, i) => ({ id: g.cargas.length > 1 ? g.dia : g.cargas[0].id, nombre: `${i ? '' : 'La última, '}${nombreDia(g)}`, cantidad: cuantasCompras((l) => deAlguna(l, g.cargas.map((c) => c.id))) })),
    // Se puede llegar desde el historial con uno solo de los archivos de un día.
    ...(carga && elegidas.length === 1 && !dias.some((g) => g.cargas.length === 1 && g.cargas[0].id === carga) ? [{ id: carga, nombre: `Un archivo del ${fechaCorta(diaDeCarga(carga))}`, cantidad: cuantasCompras((l) => esDeCarga(l, carga)) }] : [])];
  const sinRespuesta = pendientes.filter((l) => l.observaciones.includes('EN_CONSULTA') && !l.consulta.respuesta);
  const ampliar = () => cambiar({ vista: 'completa', linea: idLinea ?? '' });
  const quitarFiltros = () => cambiar({ obs: '', vendedor: '', carga: '' });
  const columnas = [
    {
      id: 'cliente', titulo: 'Compra', valor: clienteDe,
      celda: (c) => (
        <span className="celda-doble celda-compra">
          <strong className="celda-producto">{clienteDe(c)}</strong>
          <span className="nota">{c.pendientes.find(cumple)?.descripcion}{c.ventas.length > 1 && ` y ${plural(c.ventas.length - 1, 'producto más', 'productos más')}`}</span>
        </span>
      ),
    },
    { id: 'fecha', prioridad: 2, titulo: 'Fecha', valor: (c) => c.fecha, celda: (c) => <span className="celda-doble"><span>{fechaCorta(c.fecha)}</span><span className="nota">{c.documentos.length > 1 ? `${c.documentos.length} documentos` : documento(c.primera)}</span></span> },
    { id: 'vendedor', prioridad: 2, titulo: 'Vendedor', valor: (c) => nombreDe(c.primera.codigoVendedor), celda: (c) => nombreDe(c.primera.codigoVendedor) },
    { id: 'total', prioridad: 3, titulo: 'Total', alinear: 'fin', valor: (c) => c.total, celda: (c) => <Monto centimos={c.total} /> },
    { id: 'resultado', titulo: 'Sobreprecio', alinear: 'fin', valor: (c) => (faltaPrecioReal(c) ? null : c.resultado), celda: (c) => (faltaPrecioReal(c) ? <SinDato texto="Sin precio real" /> : <Monto centimos={c.resultado} />) },
    { id: 'obs', titulo: 'Observaciones', valor: (c) => motivosDe(c).join(), celda: (c) => <Motivos codigos={motivosDe(c)} elegido={obs} conBorrador={c.pendientes.some((l) => borradores.has(l.id))} /> },
  ];

  // El orden se conoce aquí para que «siguiente» sea la compra que se ve debajo.
  const cumple = (l) => cumpleMotivo(l, obs, borradores, observadas) && (!vendedor || l.codigoVendedor === vendedor) && (!carga || deAlguna(l, elegidas));
  const filas = ordenarFilas(compras.filter((c) => c.pendientes.some(cumple)), columnas, orden);
  // La venta elegida puede haber salido de la lista (ya revisada): se sigue mostrando en el panel.
  const elegida = calculo.lineas.find((l) => l.id === idLinea) ?? null;
  const buscador = useBuscador({ periodo, calculo, linea: elegida, onAbrir: (id) => cambiar({ linea: id }) });
  const idCompra = elegida && compraDe(elegida);
  /** Una compra se abre en su primera venta que cumple los filtros. */
  const abrir = (id) => cambiar({ linea: primeraPorRevisar(filas.find((c) => c.id === id)?.pendientes.filter(cumple) ?? [])?.id ?? '' });
  const cola = colaDeVentas({ filas, idLinea: idCompra, continuar: true, ir: abrir });
  const alResolver = (resueltas) => {
    const otra = pendienteEnCompra(compras.find((c) => c.id === idCompra), resueltas);
    if (otra) cambiar({ linea: otra.id });
    else cola.onResuelta(new Set([idCompra, ...filas.filter((c) => c.pendientes.every((l) => resueltas.has(l.id))).map((c) => c.id)]));
  };

  const filtro = [obs && `"${nombreMotivo(obs)}"`, vendedor && nombreDe(vendedor), carga && 'Carga'].filter(Boolean).join(' de ');
  const grupo = useGrupoPorRevisar({ periodo, calculo, obs, vendedor, carga, nombreDe, cambiar });
  const vacio = pendientes.length ? (
    <EmptyState icono={IconMarcarRevisada} titulo={`Sin compras por revisar con el filtro ${filtro}`}
      accion={<Boton variante="primario" onClick={quitarFiltros}>Ver las {compras.length} compras por revisar</Boton>} />
  ) : calculo.lineas.length ? (
    <EmptyState icono={IconMarcarRevisada} titulo="Sin ventas por revisar"
      accion={<Boton variante="primario" onClick={() => navegar(rutaDe('reportes', { periodo: periodo.id }))}>Ir a Reportes</Boton>}>
      Todas las ventas del periodo están calculadas, corregidas o excluidas.
    </EmptyState>
  ) : (
    <EmptyState icono={IconRevisar} titulo="El periodo no tiene ventas"
      accion={<Boton variante="primario" onClick={() => navegar(rutaDe('carga', { periodo: periodo.id }))}>Ir a Carga de ventas</Boton>} />
  );

  return (
    <div className="pagina pagina--workbench">
      <PageHeader antetitulo={nombrePeriodo(periodo)} titulo="Por revisar" estado={<ReglasPorConfirmar periodo={periodo} />}
        acciones={<>{calculo.lineas.length > 0 && buscador.boton}{pendientes.length > 0 && <Boton variante="primario" icono={IconAmpliar} onClick={ampliar} data-recorrido="ampliar">Revisar en pantalla completa</Boton>}</>} />
      {buscador.panel}
      {progreso.total > 0 && (
        <div className="franja-revision" key={periodo.id} data-recorrido="avance">
          <Insignia icono={IconRevisar} />
          <p className="franja-revision__cifra"><CifraAnimada valor={progreso.fraccion} formato={porcentajeTexto} retraso={ESPERA_CAUSA} /></p>
          <Medidor fraccion={progreso.fraccion} etiqueta="Avance de la revisión" />
          <p className="franja-revision__detalle">{progreso.resueltas} de {plural(progreso.total, 'venta revisada', 'ventas revisadas')}</p>
        </div>
      )}
      <div className="filtros-revision">
        <BarraLista etiqueta="Filtros de las compras por revisar" visibles={filas.length} total={compras.length} unidad={['compra', 'compras']}
          filtrada={Boolean(obs || vendedor || carga)} onQuitar={quitarFiltros}
          accion={sinRespuesta.length > 0 && <BotonCopiar texto={() => textoConsultas(sinRespuesta, datosParaConsulta)}>{`Copiar ${plural(sinRespuesta.length, 'consulta', 'consultas')}`}</BotonCopiar>}>
          <FiltroLista etiqueta="Observaciones" valor={obs} onCambio={(id) => cambiar({ obs: id })} data-recorrido="motivos" opciones={opcionesMotivo} />
          <FiltroLista etiqueta="Vendedor" valor={vendedor} onCambio={(id) => cambiar({ vendedor: id })} opciones={opcionesVendedor} />
          {dias.length > 0 && <FiltroLista etiqueta="Carga" valor={carga} onCambio={(id) => cambiar({ carga: id })} opciones={opcionesCarga} />}
        </BarraLista>
        {grupo}
      </div>
      <div className={`area ${elegida ? 'area--con-inspector area--ficha' : ''}`}>
        <Region desplazable data-recorrido="tabla-revisar">
          <DataTable etiqueta="Compras por revisar" columnas={columnas} filas={filas} seleccion={idCompra}
            onSeleccionar={abrir} accion="Revisar" orden={orden} onOrden={setOrden} vacio={vacio} />
        </Region>
        {elegida && (
          <InspectorCompra linea={elegida} unidad="compra" periodo={periodo} calculo={calculo} editable={periodo.estado !== 'cerrado'} onCerrar={() => cambiar({ linea: '' })} onAmpliar={ampliar} onPreguntar={buscador.preguntar} {...cola} onResuelta={alResolver} />
        )}
      </div>
    </div>
  );
}

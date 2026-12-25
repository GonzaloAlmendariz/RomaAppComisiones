import { useMemo, useState } from 'react';
import { cargasDelFiltro, cargasPorDia, diaDeCarga, esDeCarga } from '../domain/carga.js';
import { textoConsultas } from '../domain/consultas.js';
import { useNavigate } from 'react-router-dom';
import { nombrePeriodo } from '../domain/periodo.js';
import { grupoObs, GRUPOS_OBS, LISTA_OBS, TEXTO_OBS } from '../domain/observaciones.js';
import { useConsulta } from '../lib/consulta.js';
import { cantidad, fechaCorta, fechaHora, nombrePropio, plural, porcentajeTexto } from '../lib/formato.js';
import { IconAmpliar, IconMarcarRevisada, IconRevisar } from '../lib/icons.js';
import { usePeriodo } from '../store/DatosContext.jsx';
import { useBorradoresDeVentas } from '../store/useBorrador.js';
import { Boton, Chip, CifraAnimada, DataTable, EmptyState, Monto, ordenarFilas, PageHeader, Region, SinDato } from '../ui/ui.jsx';
import { BarraLista, FiltroLista } from '../ui/lista.jsx';
import { Insignia, Medidor } from '../ui/viz.jsx';
import { progresoRevision } from '../domain/analisis.js';
import { rutaDe } from '../navigation.js';
import { ESPERA_CAUSA } from '../lib/movimiento.js';
import { BotonCopiar, datosParaConsulta } from './apoyoRevision.jsx';
import { colaDeVentas, documento, InspectorLinea, Observaciones, ReglasPorConfirmar } from './comun.jsx';
import { useGrupoPorRevisar } from './gruposRevision.jsx';
import { RevisionCompleta } from './RevisionCompleta.jsx';
import { TIPOS_DOC } from '../domain/sieerp.js';

/** Valor del filtro de motivo que muestra las ventas con algo escrito y sin guardar. */
const CON_BORRADOR = 'con-borrador';
const nombreMotivo = (obs) => (obs === CON_BORRADOR ? 'Con borrador' : TEXTO_OBS[obs]?.nombre);
const cumpleMotivo = (l, obs, borradores) => !obs || (obs === CON_BORRADOR ? borradores.has(l.id) : l.observaciones.includes(obs));

export default function PorRevisar() {
  const { periodo, calculo } = usePeriodo();
  const borradores = useBorradoresDeVentas(periodo);
  const [params, cambiar] = useConsulta(['linea', 'vista']);
  if (params.get('vista') !== 'completa') return <ListaPorRevisar periodo={periodo} calculo={calculo} params={params} cambiar={cambiar} />;
  const obs = params.get('obs') ?? '';
  const cargas = cargasDelFiltro(periodo, params.get('carga'));
  return (
    <RevisionCompleta periodo={periodo} calculo={calculo} params={params} cambiar={cambiar}
      incluye={(l) => cumpleMotivo(l, obs, borradores) && (!cargas.length || cargas.some((c) => esDeCarga(l, c)))}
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

  const pendientes = useMemo(() => calculo.lineas.filter((l) => l.estado === 'por-revisar'), [calculo]);
  const opcionesMotivo = useMemo(() => {
    const cuantas = (o) => pendientes.filter((l) => l.observaciones.includes(o)).length;
    const escritas = pendientes.filter((l) => borradores.has(l.id)).length;
    return [{ id: '', nombre: 'Todos', cantidad: pendientes.length },
      ...(escritas || obs === CON_BORRADOR ? [{ id: CON_BORRADOR, nombre: nombreMotivo(CON_BORRADOR), cantidad: escritas }] : []),
      ...GRUPOS_OBS.flatMap((grupo) => LISTA_OBS.filter((o) => grupoObs(o) === grupo)
        .map((o) => ({ id: o, nombre: TEXTO_OBS[o].nombre, cantidad: cuantas(o), grupo, ayuda: TEXTO_OBS[o].ayuda }))
        .filter((o) => o.cantidad || o.id === obs))];
  }, [pendientes, obs, borradores]);
  const vendedoresPorCodigo = useMemo(() => new Map(calculo.liquidaciones.map((l) => [l.codigoVendedor, nombrePropio(l.vendedor.nombre)])), [calculo]);

  const progreso = useMemo(() => progresoRevision(calculo.lineas), [calculo]);
  const nombreDe = (codigo) => vendedoresPorCodigo.get(codigo) ?? codigo;
  const opcionesVendedor = [{ id: '', nombre: 'Todos', cantidad: pendientes.length },
    ...[...new Set([...pendientes.map((l) => l.codigoVendedor), ...(vendedor ? [vendedor] : [])])]
      .map((c) => ({ id: c, nombre: nombreDe(c), cantidad: pendientes.filter((l) => l.codigoVendedor === c).length }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))];
  // Los archivos de un mismo día son una sola carga: con uno por vendedor, la lista sería muy larga.
  const dias = cargasPorDia([...(periodo.cargas ?? [])].reverse());
  const deAlguna = (l, ids) => ids.some((id) => esDeCarga(l, id));
  const nombreDia = (g) => (g.cargas.length > 1 ? `${fechaCorta(g.dia)}, ${g.cargas.length} archivos` : fechaHora(g.cargas[0].fecha));
  const opcionesCarga = [{ id: '', nombre: 'Todas', cantidad: pendientes.length },
    ...dias.map((g, i) => ({ id: g.cargas.length > 1 ? g.dia : g.cargas[0].id, nombre: `${i ? '' : 'La última, '}${nombreDia(g)}`, cantidad: pendientes.filter((l) => deAlguna(l, g.cargas.map((c) => c.id))).length })),
    // Se puede llegar desde el historial con uno solo de los archivos de un día.
    ...(carga && elegidas.length === 1 && !dias.some((g) => g.cargas.length === 1 && g.cargas[0].id === carga) ? [{ id: carga, nombre: `Un archivo del ${fechaCorta(diaDeCarga(carga))}`, cantidad: pendientes.filter((l) => esDeCarga(l, carga)).length }] : [])];
  const sinRespuesta = pendientes.filter((l) => l.observaciones.includes('EN_CONSULTA') && !l.consulta.respuesta);
  const ampliar = () => cambiar({ vista: 'completa', linea: idLinea ?? '' });
  const quitarFiltros = () => cambiar({ obs: '', vendedor: '', carga: '' });
  const columnas = [
    {
      id: 'producto', titulo: 'Producto', valor: (l) => l.descripcion,
      celda: (l) => (
        <span className="celda-doble">
          <strong className="celda-producto">{l.descripcion}</strong>
          <span className="nota">{TIPOS_DOC[l.tipoDoc]} {documento(l)}</span>
        </span>
      ),
    },
    { id: 'fecha', prioridad: 3, titulo: 'Fecha', valor: (l) => l.fecha, celda: (l) => fechaCorta(l.fecha) },
    { id: 'vendedor', prioridad: 2, titulo: 'Vendedor', valor: (l) => nombreDe(l.codigoVendedor), celda: (l) => nombreDe(l.codigoVendedor) },
    { id: 'cantidad', prioridad: 3, titulo: 'Cantidad', alinear: 'fin', valor: (l) => l.cantidad, celda: (l) => cantidad(l.cantidad, l.unidad) },
    { id: 'pr', prioridad: 2, titulo: 'Precio real', alinear: 'fin', valor: (l) => l.precioReal, celda: (l) => (l.precioReal === null ? <SinDato texto="Sin precio real" /> : <Monto centimos={l.precioReal} />) },
    { id: 'pv', titulo: 'Precio de venta', alinear: 'fin', valor: (l) => l.precioVenta, celda: (l) => <Monto centimos={l.precioVenta} /> },
    { id: 'obs', titulo: 'Motivo', valor: (l) => l.observaciones.join(), celda: (l) => (
      <span className="lista-chips"><Observaciones codigos={l.observaciones} />{borradores.has(l.id) && <Chip tono="info">Con borrador</Chip>}</span>
    ) },
  ];

  // El orden se conoce aquí para que «siguiente» sea la venta que se ve debajo.
  const filas = ordenarFilas(pendientes.filter((l) => cumpleMotivo(l, obs, borradores) && (!vendedor || l.codigoVendedor === vendedor) && (!carga || deAlguna(l, elegidas))), columnas, orden);
  // La línea elegida puede haber salido de la lista (ya revisada): se sigue mostrando en el panel.
  const elegida = calculo.lineas.find((l) => l.id === idLinea) ?? null;
  const cola = colaDeVentas({ filas, idLinea, continuar: true, ir: (id) => cambiar({ linea: id }) });

  const filtro = [obs && `"${nombreMotivo(obs)}"`, vendedor && nombreDe(vendedor), carga && 'Carga'].filter(Boolean).join(' de ');
  const grupo = useGrupoPorRevisar({ periodo, calculo, obs, vendedor, carga, nombreDe, cambiar });
  const vacio = pendientes.length ? (
    <EmptyState icono={IconMarcarRevisada} titulo={`Sin ventas por revisar con el filtro ${filtro}`}
      accion={<Boton variante="primario" onClick={quitarFiltros}>Ver las {pendientes.length} ventas por revisar</Boton>} />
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
        acciones={pendientes.length > 0 && <Boton variante="primario" icono={IconAmpliar} onClick={ampliar} data-recorrido="ampliar">Revisar en pantalla completa</Boton>} />
      {progreso.total > 0 && (
        <div className="franja-revision" key={periodo.id} data-recorrido="avance">
          <Insignia icono={IconRevisar} />
          <p className="franja-revision__cifra"><CifraAnimada valor={progreso.fraccion} formato={porcentajeTexto} retraso={ESPERA_CAUSA} /></p>
          <Medidor fraccion={progreso.fraccion} etiqueta="Avance de la revisión" />
          <p className="franja-revision__detalle">{progreso.resueltas} de {plural(progreso.total, 'venta resuelta', 'ventas resueltas')}</p>
        </div>
      )}
      <BarraLista etiqueta="Filtros de las ventas por revisar" visibles={filas.length} total={pendientes.length} unidad={['venta', 'ventas']}
        filtrada={Boolean(obs || vendedor || carga)} onQuitar={quitarFiltros}
        accion={sinRespuesta.length > 0 && <BotonCopiar texto={() => textoConsultas(sinRespuesta, datosParaConsulta)}>{`Copiar ${plural(sinRespuesta.length, 'consulta', 'consultas')}`}</BotonCopiar>}>
        <FiltroLista etiqueta="Motivo" valor={obs} onCambio={(id) => cambiar({ obs: id })} data-recorrido="motivos" opciones={opcionesMotivo} />
        <FiltroLista etiqueta="Vendedor" valor={vendedor} onCambio={(id) => cambiar({ vendedor: id })} opciones={opcionesVendedor} />
        {dias.length > 0 && <FiltroLista etiqueta="Carga" valor={carga} onCambio={(id) => cambiar({ carga: id })} opciones={opcionesCarga} />}
      </BarraLista>
      {grupo}
      <div className={`area ${elegida ? 'area--con-inspector' : ''}`}>
        <Region desplazable data-recorrido="tabla-revisar">
          <DataTable etiqueta="Ventas por revisar" columnas={columnas} filas={filas} seleccion={idLinea}
            onSeleccionar={(id) => cambiar({ linea: id })} accion="Revisar" orden={orden} onOrden={setOrden} vacio={vacio} />
        </Region>
        {elegida && (
          <InspectorLinea linea={elegida} periodo={periodo} calculo={calculo} editable={periodo.estado !== 'cerrado'} onCerrar={() => cambiar({ linea: '' })} onAmpliar={ampliar} vendedor={nombreDe(elegida.codigoVendedor)} {...cola} />
        )}
      </div>
    </div>
  );
}

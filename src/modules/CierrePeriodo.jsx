import { useState } from 'react';
import { Link } from 'react-router-dom';
import { faltaRevisar, nombreTotal } from '../domain/calculo.js';
import { compraDe } from '../domain/compras.js';
import { RESPUESTA, situacionDelCierre } from '../domain/cierre.js';
import { pagosPorConfirmar } from '../domain/avisosPago.js';
import { cuotasPendientes } from '../domain/cuotasPorConfirmar.js';
import { sumar } from '../domain/dinero.js';
import { hoyIso, nombrePeriodo } from '../domain/periodo.js';
import { enLista, fecha, fechaCorta, plural, soles } from '../lib/formato.js';
import { IconAlDia, IconInfo } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos } from '../store/DatosContext.jsx';
import { cambiarEstadoPeriodo, cerrarPeriodo, reabrirPeriodo, registrar, registrarVistoBueno, todos } from '../store/mutators.js';
import { useBorrador } from '../store/useBorrador.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { BorradorRecuperado, EstadoBorrador } from '../ui/borrador.jsx';
import { Banner, CampoFecha, CampoParrafo, Efecto, PanelLateral, Segmentado } from '../ui/formulario.jsx';
import { Boton, Chip, DataTable, Ficha, Monto, Region, SinDato } from '../ui/ui.jsx';
import { Medidor } from '../ui/viz.jsx';
import { PagosPorConfirmar, resumenDeAvisos } from './porConfirmar.jsx';

const ESTADOS = {
  [RESPUESTA.PENDIENTE]: { nombre: 'Pendiente', tono: 'neutro' },
  [RESPUESTA.RECIBIDO]: { nombre: 'Recibido', tono: 'exito' },
  [RESPUESTA.CONSULTA]: { nombre: 'Con consulta', tono: 'advertencia' },
  [RESPUESTA.SIN_RESPUESTA]: { nombre: 'Sin respuesta', tono: 'corregido' },
  [RESPUESTA.POR_REVISAR]: { nombre: 'Con observación', tono: 'advertencia' },
};
const OPCIONES = [[RESPUESTA.RECIBIDO, 'Visto bueno'], [RESPUESTA.CONSULTA, 'Con consulta'], [RESPUESTA.SIN_RESPUESTA, 'Sin respuesta']];
const NOTA = {
  [RESPUESTA.RECIBIDO]: ['Nota (opcional)', null],
  [RESPUESTA.CONSULTA]: ['Consulta del vendedor', 'Escribe la consulta del vendedor.'],
  [RESPUESTA.SIN_RESPUESTA]: ['Motivo', 'Escribe por qué no respondió.'],
};

/** Respuesta de un vendedor: visto bueno, consulta o sin respuesta, con su fecha y una nota. */
function PanelRespuesta({ r, periodo, onGuardar, onCerrar }) {
  const inicial = { estado: r.estado === RESPUESTA.PENDIENTE ? RESPUESTA.CONSULTA : r.estado, fecha: r.fecha ?? hoyIso(), nota: r.nota };
  const borrador = useBorrador({ tipo: 'visto-bueno', periodo: periodo.id, id: r.codigo }, inicial, { secundarios: ['estado', 'fecha'] });
  const { b, setB } = borrador;
  const [intentado, setIntentado] = useState(false);
  const cambiar = (campo) => (valor) => setB((x) => ({ ...x, [campo]: valor }));
  const [etiqueta, falta] = NOTA[b.estado];
  const errores = {
    ...(falta && !b.nota.trim() ? { nota: falta } : {}),
    ...(!b.fecha || b.fecha > hoyIso() ? { fecha: 'Elige una fecha hasta hoy.' } : {}),
  };
  const guardar = (e) => {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(errores).length) return;
    borrador.terminar();
    onGuardar({ ...b, nota: b.nota.trim() });
  };
  return (
    <PanelLateral abierto onCerrar={onCerrar} antetitulo={r.nombre} titulo="Respuesta del vendedor"
      pie={(
        <>
          <EstadoBorrador borrador={borrador} onDescartado={onCerrar} />
          <Boton onClick={onCerrar}>Cerrar</Boton>
          <Boton variante="primario" type="submit" form="form-respuesta">Guardar respuesta</Boton>
        </>
      )}>
      <form id="form-respuesta" className="formulario-panel" onSubmit={guardar} noValidate>
        <BorradorRecuperado borrador={borrador} />
        <Efecto titulo={nombreTotal(periodo)} filas={[['Liquidación del periodo', { antes: r.totalAntes ?? r.total, despues: r.total }]]} />
        <Segmentado etiqueta="Respuesta" valor={b.estado} onCambio={cambiar('estado')} opciones={OPCIONES} />
        <CampoFecha etiqueta="Fecha" valor={b.fecha} onCambio={cambiar('fecha')} max={hoyIso()} error={intentado ? errores.fecha : undefined} />
        <CampoParrafo etiqueta={etiqueta} valor={b.nota} onCambio={cambiar('nota')} error={errores.nota} mostrar={intentado} />
        <Link className="enlace" to={rutaDe('vendedores', { codigo: r.codigo, periodo: periodo.id, vista: 'calculo' })}>Ver el cálculo de {r.nombre}</Link>
      </form>
    </PanelLateral>
  );
}

/** Confirmación del cierre o de la reapertura, con lo que implica. */
function PanelCierre({ reabrir, periodo, calculo, s, avisos, onAceptar, onCerrar }) {
  const sinCuota = reabrir ? [] : cuotasPendientes(periodo, calculo);
  // Ventas sin observación que nadie marcó como revisadas: se avisa y se puede cerrar igual.
  const sinRevisar = reabrir ? [] : calculo.lineas.filter(faltaRevisar);
  const sinRespuesta = s.respuestas.filter((r) => r.estado === RESPUESTA.SIN_RESPUESTA).length;
  return (
    <PanelLateral abierto onCerrar={onCerrar} antetitulo={nombrePeriodo(periodo)} titulo={reabrir ? 'Reapertura del periodo' : 'Cierre del periodo'}
      pie={(
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" onClick={onAceptar}>{reabrir ? 'Reabrir periodo' : 'Cerrar periodo'}</Boton>
        </>
      )}>
      <div className="formulario-panel" data-recorrido="confirmar-cierre">
        <Ficha filas={[
          [nombreTotal(periodo), soles(sumar(s.respuestas.map((r) => r.total)))],
          ['Vendedores', s.respuestas.length],
          !reabrir && sinRespuesta > 0 && ['Vendedores sin respuesta', sinRespuesta],
        ]} />
        {sinRevisar.length > 0 && (
          <Banner>
            <strong>{sinRevisar.length === 1 ? 'Queda' : 'Quedan'} {plural(sinRevisar.length, 'venta', 'ventas')} sin revisar, en {plural(new Set(sinRevisar.map(compraDe)).size, 'compra', 'compras')}.</strong> No {sinRevisar.length === 1 ? 'tiene' : 'tienen'} observaciones. Si cierras ahora, se {sinRevisar.length === 1 ? 'paga' : 'pagan'} con los montos calculados.{' '}
            <Link className="enlace" to={rutaDe('revisar', { periodo: periodo.id })}>Revisar ventas</Link>
          </Banner>
        )}
        {sinCuota.length > 0 && (
          <Banner>
            <strong>{sinCuota.length === 1 ? 'Hay una cuota pendiente' : `Hay ${sinCuota.length} cuotas pendientes`}: {enLista(sinCuota.map((v) => v.nombre))}.</strong> Sin cuota registrada, sus ventas se pagan con la Comisión 1.{' '}
            <Link className="enlace" to={rutaDe('vendedores', { periodo: periodo.id, vista: 'montos' })}>Ver cuotas</Link>
          </Banner>
        )}
        {!reabrir && periodo.filasPendientes?.length > 0 && (
          <Banner>
            <strong>{plural(periodo.filasPendientes.length, 'venta no se cargó', 'ventas no se cargaron')} por un dato dañado en el Excel.</strong> Si cierras ahora, no {periodo.filasPendientes.length === 1 ? 'cuenta' : 'cuentan'} en ninguna comisión.{' '}
            <Link className="enlace" to={rutaDe('carga', { periodo: periodo.id })}>Ver {periodo.filasPendientes.length === 1 ? 'la fila' : 'las filas'}</Link>
          </Banner>
        )}
        {!reabrir && avisos.length > 0 && (
          <section aria-label="Pagos por confirmar antes del cierre">
            <h3 className="avisos__titulo">Pagos por confirmar</h3>
            <PagosPorConfirmar avisos={avisos} periodo={periodo} calculo={calculo} />
          </section>
        )}
        <Banner tono="info" icono={IconInfo}>
          {reabrir
            ? 'El periodo vuelve a revisión y sus montos se calculan otra vez con los datos actuales. Se borran los vistos buenos registrados. Lo que se pagó a cada vendedor se conserva, para compararlo.'
            : 'Los montos quedan fijos, aunque después cambien las reglas, la lista de precios o los datos de un vendedor. El periodo se puede reabrir, y al hacerlo se borran los vistos buenos.'}
        </Banner>
      </div>
    </PanelLateral>
  );
}

/** Paso final del periodo: envío a visto bueno, respuesta de cada vendedor, cierre y reapertura. */
export function CierreDelPeriodo({ periodo, calculo }) {
  const { datos, mutate } = useDatos();
  const { perfil } = usePerfil();
  const [panel, setPanel] = useState(null); // código de un vendedor, 'cerrar' o 'reabrir'
  const s = situacionDelCierre(periodo, calculo);
  const cerrado = periodo.estado === 'cerrado';
  const enviado = periodo.estado === 'en-visto-bueno';
  const anio = Number(periodo.hasta.slice(0, 4));
  const quitarPanel = () => setPanel(null);
  const anotar = (accion, extra = {}) => registrar({ accion, periodo: periodo.id, persona: perfil.nombre, ...extra });

  // La liquidación de un vendedor se puede entregar apenas termina el periodo, aunque a otro le falten ventas por revisar.
  const terminado = hoyIso() > periodo.hasta;
  const avisos = cerrado || !(s.listos && (terminado || enviado || s.revisado)) ? [] : pagosPorConfirmar(datos, periodo, calculo)
    .filter((a) => !calculo.liquidaciones.some((l) => l.codigoVendedor === a.codigo && l.porRevisar));
  const pagos = avisos.length > 0 && (
    <Region titulo="Pagos por confirmar" subtitulo={resumenDeAvisos(avisos.length)} className="region--avisos" data-recorrido="pagos-por-confirmar">
      <PagosPorConfirmar avisos={avisos} periodo={periodo} calculo={calculo} />
      {avisos.length < s.listos && <p className="nota avisos__demas">Los demás pagos se parecen a los de sus periodos anteriores.</p>}
    </Region>
  );
  const enviar = <Boton data-recorrido="enviar-visto-bueno" variante="primario" onClick={() => mutate(todos(cambiarEstadoPeriodo(periodo.id, 'en-visto-bueno'), anotar('enviar-a-visto-bueno')), { mensaje: 'El periodo pasó a visto bueno.' })}>Enviar a visto bueno</Boton>;

  if (!cerrado && !enviado && !terminado) {
    if (!s.revisado) return null;
    return (
      <>
        {pagos}
        <Banner tono="info" icono={IconAlDia} accion={enviar}>
          <strong>No quedan observaciones por resolver.</strong> Entrega a cada vendedor su liquidación en PDF y registra aquí su respuesta.
        </Banner>
      </>
    );
  }

  const responder = (r, { nota, ...respuesta }) => {
    mutate(todos(
      // Con todo revisado, la primera respuesta deja el periodo en visto bueno.
      ...(s.revisado && !enviado ? [cambiarEstadoPeriodo(periodo.id, 'en-visto-bueno'), anotar('enviar-a-visto-bueno')] : []),
      registrarVistoBueno(periodo.id, r.codigo, { ...respuesta, ...(nota ? { nota } : {}), persona: perfil.nombre, total: r.total }),
      anotar('registrar-visto-bueno', { vendedor: r.codigo, respuesta: respuesta.estado, total: r.total }),
    ), { mensaje: respuesta.estado === RESPUESTA.RECIBIDO ? `Registraste el visto bueno de ${r.nombre}.` : `Guardaste la respuesta de ${r.nombre}.` });
    quitarPanel();
  };
  const cerrar = () => {
    const total = sumar(s.respuestas.map((r) => r.total));
    mutate(todos(cerrarPeriodo(periodo.id, { fecha: new Date().toISOString(), persona: perfil.nombre }), anotar('cerrar-periodo', { total })), { mensaje: 'Cerraste el periodo. Sus montos quedaron fijos.' });
    quitarPanel();
  };
  const reabrir = () => {
    mutate(todos(reabrirPeriodo(periodo.id), anotar('reabrir-periodo', { vistosBuenos: periodo.vistosBuenos ?? {} })), { mensaje: 'El periodo volvió a revisión.' });
    quitarPanel();
  };

  const n = s.respuestas.length;
  const dieron = s.respuestas.filter((r) => r.estado === RESPUESTA.RECIBIDO).length;
  const motivo = s.porRevisar ? `${s.porRevisar === 1 ? 'Queda' : 'Quedan'} ${plural(s.porRevisar, 'venta', 'ventas')} con observación por resolver`
    : s.faltan ? `${s.faltan === 1 ? 'Falta' : 'Faltan'} ${plural(s.faltan, 'respuesta', 'respuestas')}`
      : s.reglasPorConfirmar ? 'Faltan confirmar las reglas de cálculo' : undefined;
  const elegido = s.respuestas.find((r) => r.codigo === panel);

  const columnas = [
    { id: 'nombre', titulo: 'Vendedor', valor: (r) => r.nombre,
      celda: (r) => <Link className="enlace" to={rutaDe('vendedores', { codigo: r.codigo, periodo: periodo.id })}>{r.nombre}</Link> },
    { id: 'total', titulo: nombreTotal(periodo), alinear: 'fin', valor: (r) => r.total,
      celda: (r) => (
        <span className="celda-doble celda-doble--fin">
          <Monto centimos={r.total} simbolo fuerte />
          {r.totalAntes !== undefined && <span className="nota">Antes: {soles(r.totalAntes)}</span>}
          {r.pagado !== undefined && <span className="nota">En el cierre anterior: {soles(r.pagado)}</span>}
        </span>
      ) },
    { id: 'estado', titulo: 'Visto bueno', valor: (r) => ESTADOS[r.estado].nombre,
      celda: (r) => (
        <span className="celda-doble cierre__estado">
          <Chip tono={ESTADOS[r.estado].tono}>{r.estado === RESPUESTA.POR_REVISAR ? plural(r.porRevisar, 'venta con observación', 'ventas con observación') : ESTADOS[r.estado].nombre}</Chip>
          {r.estado === RESPUESTA.CONSULTA && r.porRevisar > 0 && <span className="nota">Tiene {plural(r.porRevisar, 'venta', 'ventas')} con observación.</span>}
          {r.nota && <span className="nota">{r.nota}</span>}
          {r.estado === RESPUESTA.PENDIENTE && r.totalAntes !== undefined && <span className="nota">El total cambió después de su respuesta.</span>}
        </span>
      ) },
    { id: 'fecha', titulo: 'Fecha', valor: (r) => r.fecha, celda: (r) => (r.fecha ? fechaCorta(r.fecha, anio) : <SinDato texto="Sin respuesta" />) },
    ...(cerrado ? [] : [{ id: 'acciones', titulo: <span className="solo-lectores">Acciones</span>, alinear: 'fin',
      celda: (r) => (
        <span className="cierre__acciones">
          {r.estado === RESPUESTA.POR_REVISAR ? (
            <Link className="boton boton--secundario" aria-label={`Revisar ventas de ${r.nombre}`} to={rutaDe('revisar', { periodo: periodo.id, vendedor: r.codigo })}><span>Revisar ventas</span></Link>
          ) : r.estado === RESPUESTA.PENDIENTE ? (
            <>
              <Boton variante="fantasma" aria-label={`Otra respuesta de ${r.nombre}`} onClick={() => setPanel(r.codigo)}>Otra respuesta</Boton>
              <Boton aria-label={`Registrar visto bueno de ${r.nombre}`} onClick={() => responder(r, { estado: RESPUESTA.RECIBIDO, fecha: hoyIso() })}>Registrar visto bueno</Boton>
            </>
          ) : (
            <Boton variante={r.estado === RESPUESTA.CONSULTA ? 'secundario' : 'fantasma'} aria-label={`${r.estado === RESPUESTA.CONSULTA ? 'Ver consulta' : 'Cambiar respuesta'} de ${r.nombre}`} onClick={() => setPanel(r.codigo)}>
              {r.estado === RESPUESTA.CONSULTA ? 'Ver consulta' : 'Cambiar respuesta'}
            </Boton>
          )}
        </span>
      ) }]),
  ];

  return (
    <>
      {pagos}
      <Region titulo={cerrado ? 'Periodo cerrado' : 'Visto bueno de los vendedores'} data-recorrido="vistos-buenos"
        subtitulo={cerrado
          ? `${periodo.cierre ? `Cerrado el ${fecha(periodo.cierre.fecha.slice(0, 10), 0)}${periodo.cierre.persona ? ` por ${periodo.cierre.persona}` : ''}. ` : ''}Los montos están fijos.`
          : `${s.listos < n ? `${s.listos} de ${plural(n, 'liquidación está lista', 'liquidaciones están listas')} para entregar. ` : 'Entrega a cada vendedor su liquidación en PDF. '}${dieron} de ${n} ${n === 1 ? 'dio' : 'dieron'} su visto bueno.`}
        acciones={(
          <span className="cierre__acciones" data-recorrido="cerrar-periodo">
            {cerrado
              ? <Boton onClick={() => setPanel('reabrir')}>Reabrir periodo</Boton>
              : s.revisado && !enviado && !s.listo ? enviar
              : <Boton variante="primario" disabled={!s.listo} motivo={motivo} onClick={() => setPanel('cerrar')}>Cerrar periodo</Boton>}
          </span>
        )}>
        {!cerrado && <div className="cierre__medidor"><Medidor fraccion={n ? (n - s.faltan) / n : 0} etiqueta="Vendedores con respuesta" /></div>}
        {(!cerrado || periodo.vistosBuenos) && <DataTable etiqueta="Visto bueno de cada vendedor" columnas={columnas} filas={s.respuestas} idFila={(r) => r.codigo} virtual={false} />}
      </Region>
      {elegido && !cerrado && <PanelRespuesta key={elegido.codigo} r={elegido} periodo={periodo} onCerrar={quitarPanel} onGuardar={(b) => responder(elegido, b)} />}
      {(panel === 'cerrar' && s.listo) || (panel === 'reabrir' && cerrado)
        ? <PanelCierre reabrir={panel === 'reabrir'} periodo={periodo} calculo={calculo} s={s} avisos={avisos} onCerrar={quitarPanel} onAceptar={panel === 'reabrir' ? reabrir : cerrar} /> : null}
    </>
  );
}

import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { calcularPeriodo, nombreTotal } from '../domain/calculo.js';
import { compararDeshacerVarias, deshacerCargas, IMPEDIMENTO } from '../domain/deshacerCarga.js';
import { nombrePeriodo } from '../domain/periodo.js';
import { fecha, fechaHora, nombrePropio, numero, plural } from '../lib/formato.js';
import { IconDeshacer } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos, useEfecto } from '../store/DatosContext.jsx';
import { Banner, Efecto, PanelLateral } from '../ui/formulario.jsx';
import { Boton } from '../ui/ui.jsx';
import { Cambios, ListaVentas } from './apoyoCarga.jsx';

/** Lo que la persona decidió sobre una venta, en una línea. */
function decisiones(l) {
  return [
    l.revisada && 'Revisada', l.correccion && 'Corregida', l.excluida && !l.ausente && 'Excluida',
    l.consulta && (l.consulta.respuesta ? 'Con consulta respondida' : 'En consulta'),
  ].filter(Boolean).join(', ');
}

function notaDeCambio({ antes, despues }) {
  if (despues.cambio?.deshecha && despues.cambio.porConfirmar) return `${decisiones({ ...antes, revisada: false })}. Vuelve a Por revisar`;
  if (antes.revisada && !despues.revisada) return 'Pierde la marca de revisada';
  if (!antes.revisada && despues.revisada) return 'Vuelve a estar revisada';
  return decisiones(despues);
}

function Impedimento({ r, onElegir }) {
  const navegar = useNavigate();
  if (r.impedimento === IMPEDIMENTO.CERRADO) {
    return (
      <Banner accion={<Boton onClick={() => navegar(rutaDe('reportes', { periodo: r.periodo.id }))}>Ir a Reportes</Boton>}>
        <strong>El periodo está cerrado y conserva sus montos.</strong> Para deshacer esta carga, primero reabre el periodo en Reportes.
      </Banner>
    );
  }
  if (r.impedimento === IMPEDIMENTO.POSTERIOR) {
    return (
      <Banner accion={<Boton onClick={() => onElegir(r.posterior.id)}>Ver la carga posterior</Boton>}>
        <strong>Después se cargó {r.posterior.archivo} en este periodo.</strong> Esa carga, del {fechaHora(r.posterior.fecha)}, se comparó con las ventas de esta. Primero hay que deshacer la posterior.
      </Banner>
    );
  }
  return (
    <Banner>
      <strong>Esta carga se hizo con una versión anterior de la app.</strong> No se guardaron los datos previos de sus ventas, que son necesarios para deshacerla. Las ventas que no correspondan se pueden excluir en Por revisar.
    </Banner>
  );
}

function VistaPrevia({ r, efecto, origen }) {
  const { salen, decididas, vuelven, incluidas, vendedores } = r;
  return (
    <div className="formulario-panel" data-recorrido="deshacer-carga">
      {origen}
      <div className="resumen-cambios">
        <div><strong>{numero(salen.length, 0)}</strong><span>Salen</span></div>
        <div><strong>{numero(vuelven.length, 0)}</strong><span>Con datos anteriores</span></div>
        <div><strong>{numero(incluidas.length, 0)}</strong><span>Incluidas otra vez</span></div>
        <div className={decididas.length ? 'resumen-cambios--alerta' : ''}><strong>{numero(decididas.length, 0)}</strong><span>Salen con decisiones</span></div>
      </div>

      {decididas.length > 0 && (
        <>
          <Banner>
            <strong>{plural(decididas.length, 'venta que sale ya está revisada, corregida, excluida o en consulta.', 'ventas que salen ya están revisadas, corregidas, excluidas o en consulta.')}</strong> Esa decisión se guarda. Si la venta llega en otra carga de este periodo, la recupera. Si llega con otros datos, vuelve a Por revisar.
          </Banner>
          <ListaVentas titulo={`${plural(decididas.length, 'venta que sale con su decisión', 'ventas que salen con su decisión')}`} abierta ventas={decididas} notaDe={decisiones} />
        </>
      )}
      {r.porConfirmar > 0 && (
        <Banner>
          <strong>{plural(r.porConfirmar, 'venta conserva', 'ventas conservan')} lo que se decidió después de la carga.</strong> {r.porConfirmar === 1 ? 'Recupera sus datos anteriores y vuelve' : 'Recuperan sus datos anteriores y vuelven'} a Por revisar para confirmar la corrección o la consulta.
        </Banner>
      )}

      {salen.length > 0 && <ListaVentas titulo={`${plural(salen.length, 'venta que trajo esta carga sale', 'ventas que trajo esta carga salen')} del periodo`} ventas={salen} />}
      {vuelven.length > 0 && <Cambios cambiadas={vuelven} titulo="Ventas con sus datos anteriores" notaDe={notaDeCambio} rotulos={['Con esta carga', 'Al deshacer']} estados={['Incluida', 'Excluida, ausente en el archivo']} />}
      {incluidas.length > 0 && (
        <ListaVentas titulo={`${plural(incluidas.length, 'venta excluida por esta carga se incluye', 'ventas excluidas por esta carga se incluyen')} otra vez`} ventas={incluidas} />
      )}
      {r.informativas > 0 && (
        <p className="nota">{plural(r.informativas, 'venta recupera', 'ventas recuperan')} datos que no afectan el pago, como el punto de venta.</p>
      )}
      {r.versiones > 0 && (
        <p className="nota">{plural(r.versiones, 'venta queda', 'ventas quedan')} sin las otras versiones que trajo el archivo.</p>
      )}
      {r.sinProvis > 0 && (
        <p className="nota">{plural(r.sinProvis, 'venta deja', 'ventas dejan')} de estar {r.sinProvis === 1 ? 'marcada' : 'marcadas'} como Provis, porque la marca venía del archivo.</p>
      )}
      {r.sinSenal.length > 0 && (
        <p className="nota">{plural(r.sinSenal.length, 'venta deja', 'ventas dejan')} de figurar como ausente y recupera su estado anterior, salvo que ya se haya decidido sobre ella.</p>
      )}
      {r.conSenal.length > 0 && (
        <p className="nota">{plural(r.conSenal.length, 'venta vuelve', 'ventas vuelven')} a figurar como ausente en el archivo.</p>
      )}
      {vendedores.length > 0 && (
        <p className="nota">{vendedores.length === 1 ? 'Se quita el vendedor agregado con esta carga' : 'Se quitan los vendedores agregados con esta carga'}: {vendedores.map((v) => `${nombrePropio(v.nombre)} (${v.codigo})`).join(', ')}.</p>
      )}

      {efecto && (
        <Efecto titulo="Resultado al deshacer" filas={[
          ['Ventas con observación', efecto.porRevisar, (n) => numero(n, 0)],
          [nombreTotal(r.periodo), efecto.total],
        ]} />
      )}
    </div>
  );
}

/** Panel que muestra qué pasa al deshacer una carga del historial, y la deshace. */
export function DeshacerCarga({ carga, onElegir }) {
  const { datos, mutate } = useDatos();
  const idPeriodo = carga?.periodo;
  const idCarga = carga?.id;
  const ids = carga?.ids ?? [idCarga]; // todos los archivos de un día, o uno
  const r = useMemo(() => (idCarga ? compararDeshacerVarias(datos, idPeriodo, ids) : null), [datos, idPeriodo, idCarga, ids.length]);
  // La carga puede ser de un periodo distinto del elegido en la barra lateral.
  const periodo = datos.periodos.find((p) => p.id === idPeriodo);
  const calculo = useMemo(() => (periodo ? calcularPeriodo(datos, periodo) : null), [datos, periodo]);
  const posible = Boolean(r && !r.impedimento);
  const efecto = useEfecto(calculo, idPeriodo, posible ? deshacerCargas(idPeriodo, ids) : null, idCarga);

  const aplicar = () => {
    const partes = [
      r.salen.length && plural(r.salen.length, 'venta retirada', 'ventas retiradas'),
      r.vuelven.length && `${numero(r.vuelven.length, 0)} con sus datos anteriores`,
      r.incluidas.length && plural(r.incluidas.length, 'incluida otra vez', 'incluidas otra vez'),
    ].filter(Boolean).join(', ');
    mutate(deshacerCargas(idPeriodo, ids), { mensaje: `Deshiciste la carga de ${carga.archivo}${partes ? `: ${partes}` : ''}.`, pagos: { periodo, calculo } });
    onElegir('');
  };

  const origen = carga && <p className="nota">{carga.cargas ? `${carga.archivo} cargados el ${fecha(carga.dia)}: ${carga.cargas.map((c) => c.archivo).join(', ')}` : `${carga.archivo}, cargado el ${fechaHora(carga.fecha)}${carga.persona ? ` por ${carga.persona}` : ''}`}</p>;

  return (
    <PanelLateral abierto={Boolean(r)} ancho="amplio" antetitulo={periodo && nombrePeriodo(periodo)} titulo="Deshacer carga" onCerrar={() => onElegir('')}
      pie={<>
        <Boton onClick={() => onElegir('')}>{posible ? 'Cancelar' : 'Cerrar'}</Boton>
        {posible && <Boton variante="primario" icono={IconDeshacer} onClick={aplicar}>Deshacer carga</Boton>}
      </>}>
      {r && (posible
        ? <VistaPrevia r={r} efecto={efecto} origen={origen} />
        : <div className="formulario-panel" data-recorrido="deshacer-carga">{origen}<Impedimento r={r} onElegir={onElegir} /></div>)}
    </PanelLateral>
  );
}

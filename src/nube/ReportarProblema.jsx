import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { fechaHora } from '../lib/formato.js';
import { IconAlDia, IconSinGuardar } from '../lib/icons.js';
import { useEnLinea } from '../store/DatosContext.jsx';
import { useBorrador } from '../store/useBorrador.js';
import { BorradorRecuperado, EstadoBorrador } from '../ui/borrador.jsx';
import { Banner, CampoParrafo, Interruptor, PanelLateral } from '../ui/formulario.jsx';
import { Boton, Chip } from '../ui/ui.jsx';
import { TOPE_PROBLEMA } from './soporte.js';
import { avisarProblemas, useProblemas } from './useProblemas.js';

const LUGAR = { tipo: 'problema', periodo: '', id: 'nuevo' };
const VACIO = { texto: '', impide: '' };
const SI = 'si';
const A_LA_VISTA = 5;
const RESULTADO = {
  enviado: ['exito', IconAlDia, 'Problema enviado. Aquí mismo verás cuando esté resuelto.'],
  pendiente: ['advertencia', IconSinGuardar, 'No se pudo enviar todavía. Quedó guardado en esta laptop y se envía solo al volver la conexión.'],
  falla: ['peligro', undefined, 'No se pudo guardar en esta laptop. Lo escrito sigue aquí. Vuelve a intentarlo.'],
};

export const ESTADOS = { pendiente: ['advertencia', 'Pendiente de envío'], 'por-resolver': ['info', 'Por resolver'], resuelto: ['exito', 'Resuelto'] };
export function EstadoProblema({ estado }) {
  const [tono, nombre] = ESTADOS[estado];
  return <Chip tono={tono}>{nombre}</Chip>;
}

function Anteriores({ abierto }) {
  const { lista } = useProblemas(abierto);
  if (!lista?.length) return null;
  return (
    <section className="problemas-previos" aria-label="Problemas reportados">
      <h3 className="seccion-form__titulo">Problemas reportados</h3>
      <ul className="lista-simple">
        {lista.slice(0, A_LA_VISTA).map((p) => (
          <li key={p.id}>
            <p className="problema__texto">{p.texto}</p>
            <p className="problema__datos"><EstadoProblema estado={p.estado} /><span className="nota">{fechaHora(p.cuando)}</span></p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** La encargada escribe qué pasó. La pantalla, la laptop, la versión y las fallas recientes las agrega la app. */
export default function ReportarProblema({ abierto, onCerrar }) {
  const { reportar } = useEnLinea();
  const { pathname, search } = useLocation();
  const borrador = useBorrador(LUGAR, VACIO, { activo: abierto, secundarios: ['impide'] });
  const { b, setB } = borrador;
  const [intentado, setIntentado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const falta = b.texto.trim() ? undefined : 'Escribe qué pasó.';

  const cambiar = (campo) => (v) => { setResultado(null); setB((x) => ({ ...x, [campo]: v })); };
  const cerrar = () => { setResultado(null); setIntentado(false); onCerrar(); };
  const enviar = async (e) => {
    e.preventDefault();
    setIntentado(true);
    if (falta || enviando) return;
    setEnviando(true);
    try {
      const llego = await reportar({ texto: b.texto, impide: b.impide === SI, ruta: `${pathname}${search}` });
      setB(VACIO);
      borrador.terminar();
      setIntentado(false);
      setResultado(llego ? 'enviado' : 'pendiente');
      avisarProblemas();
    } catch (x) { console.error(x); setResultado('falla'); }
    setEnviando(false);
  };
  const [tono, icono, mensaje] = RESULTADO[resultado] ?? [];

  return (
    <PanelLateral abierto={abierto} onCerrar={cerrar} titulo="Reportar un problema"
      pie={(
        <>
          <EstadoBorrador borrador={borrador} />
          <Boton onClick={cerrar}>Cerrar</Boton>
          <Boton variante="primario" type="submit" form="form-problema" disabled={enviando} motivo="Enviando">Enviar problema</Boton>
        </>
      )}>
      <form id="form-problema" className="formulario-panel" onSubmit={enviar} noValidate>
        {mensaje && <Banner tono={tono} icono={icono}>{mensaje}</Banner>}
        <BorradorRecuperado borrador={borrador} />
        <div className="seccion-form__campos">
          <CampoParrafo etiqueta="¿Qué pasó?" data-foco rows={6} maxLength={TOPE_PROBLEMA} valor={b.texto} onCambio={cambiar('texto')} error={falta} mostrar={intentado}
            placeholder="Ejemplo: corregí el precio de una venta y el total del vendedor no cambió." />
          <Interruptor etiqueta="No puedo seguir trabajando" activo={b.impide === SI} onCambio={(v) => cambiar('impide')(v ? SI : '')} />
          <p className="nota">Se envían también la pantalla abierta, la fecha y la laptop.</p>
        </div>
      </form>
      <Anteriores abierto={abierto} />
    </PanelLateral>
  );
}

import { situacionDeLaCarga } from '../domain/avanceCarga.js';
import { fecha } from '../lib/formato.js';
import { IconInfo } from '../lib/icons.js';
import { useDatos } from '../store/DatosContext.jsx';
import { confirmarAviso, registrar, todos } from '../store/mutators.js';
import { Banner } from '../ui/formulario.jsx';
import { Boton } from '../ui/ui.jsx';

/** El periodo terminó y sus últimos días no tienen ventas: se cargan o se confirma que no las hubo. */
export function CargaCompleta({ periodo }) {
  const { datos, mutate } = useDatos();
  if (periodo.estado === 'cerrado') return null;
  const { hasta, faltan, terminado, alDia } = situacionDeLaCarga(datos, periodo);
  if (!hasta || !terminado || alDia || faltan.length) return null;
  return (
    <Banner tono="info" icono={IconInfo} data-recorrido="carga-completa"
      accion={<Boton onClick={() => mutate(todos(confirmarAviso(periodo.id, 'carga', hasta), registrar({ accion: 'confirmar-carga', periodo: periodo.id })), { mensaje: 'Confirmaste que no faltan ventas.' })}>No hubo más ventas</Boton>}>
      <strong>Hay ventas hasta el {fecha(hasta)} y el periodo terminó el {fecha(periodo.hasta)}.</strong> Comprueba en SIEERP si falta cargar los últimos días.
    </Banner>
  );
}

import { nombrePeriodo } from '../../domain/periodo.js';
import { plural } from '../../lib/formato.js';
import { Interruptor } from '../../ui/formulario.jsx';

/**
 * Un periodo que ya se abrió empezó con los precios de este: pregunta si el cambio vale también ahí.
 * @param cambios lo que devuelve llevarALosSiguientes, solo los periodos que cambian
 */
export function PeriodosSiguientes({ cambios, activo, onCambio, quitar = false }) {
  if (!cambios.length) return null;
  const donde = cambios.length === 1 ? `el periodo ${nombrePeriodo(cambios[0].antes).replace(/^D/, 'd')}` : `los ${cambios.length} periodos siguientes`;
  const productos = Math.max(...cambios.map((x) => x.cambian.length));
  const conservan = Math.max(...cambios.map((x) => x.conservan.length));
  return (
    <Interruptor etiqueta={`${quitar ? 'Quitarla' : 'Aplicarla'} también en ${donde}`} activo={activo} onCambio={onCambio}
      detalle={`${cambios.length === 1 ? 'Ya está abierto y empezó' : 'Ya están abiertos y empezaron'} con los precios de este. ${plural(productos, 'producto cambia', 'productos cambian')} ahí.${conservan ? ` ${plural(conservan, 'producto ya tiene otro precio y lo conserva', 'productos ya tienen otro precio y lo conservan')}.` : ''}`} />
  );
}

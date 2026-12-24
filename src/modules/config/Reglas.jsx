import { useState } from 'react';
import { nombreTotal } from '../../domain/calculo.js';
import { redondear } from '../../domain/dinero.js';
import { RECARGOS_PREDETERMINADOS } from '../../domain/reglas.js';
import { nombrePeriodo } from '../../domain/periodo.js';
import { leerDecimal, validarReglas } from '../../domain/validacion.js';
import { numero, soles } from '../../lib/formato.js';
import { useDatos, useEfecto, usePeriodo } from '../../store/DatosContext.jsx';
import { confirmarReglas, guardarReglas, registrar, todos } from '../../store/mutators.js';
import { usePerfil } from '../../store/PerfilContext.jsx';
import { Banner, BarraCambios, CampoTexto, Efecto, Seccion } from '../../ui/formulario.jsx';
import { Boton, Chip, Region } from '../../ui/ui.jsx';

const TIPO = {
  comisiones: 'Comisión por unidad × cantidad, sumada en todas sus ventas',
  monto: 'Monto que se indica para cada vendedor',
  sobreprecio: '(Precio de venta − precio real) × cantidad, sumado en todas sus ventas. Se resta solo si el saldo es negativo',
  subtotal: 'Resultado parcial',
  porcentaje: 'Subtotal × porcentaje',
  total: 'Monto que recibe el vendedor',
};

const recargosDe = (config) => config.recargos ?? RECARGOS_PREDETERMINADOS;

function aBorrador(config) {
  const ret = config.conceptos.find((c) => c.codigo === 'RETENCION');
  return {
    recargos: Object.fromEntries(recargosDe(config).map((r) => [r.formaPago, String(r.porcentaje).replace('.', ',')])),
    retencion: String(ret?.porcentaje ?? 0),
  };
}

export default function ReglasConfig() {
  const { mutate } = useDatos();
  const { perfil } = usePerfil();
  const { periodo, calculo } = usePeriodo();
  const cerrado = periodo.estado === 'cerrado';
  const inicial = aBorrador(periodo.config);
  const [b, setB] = useState(inicial);
  const [base, setBase] = useState(periodo.id);
  if (base !== periodo.id) { setBase(periodo.id); setB(inicial); }

  const valores = {
    recargos: recargosDe(periodo.config).map((r) => ({ ...r, porcentaje: leerDecimal(b.recargos[r.formaPago]) })),
    retencion: leerDecimal(b.retencion),
  };
  const errores = validarReglas(valores);
  const hayCambios = JSON.stringify(b) !== JSON.stringify(inicial);
  const ejemplo = (pct) => (Number.isFinite(pct) ? `S/ 39,00 de lista queda en ${soles(redondear(3900 * (1 + pct / 100)))}` : 'Escribe un número');

  const efecto = useEfecto(calculo, periodo.id, hayCambios && !cerrado && !Object.keys(errores).length ? guardarReglas(periodo.id, valores) : null, JSON.stringify(b));

  const guardar = () => {
    if (Object.keys(errores).length) return;
    mutate(todos(guardarReglas(periodo.id, valores), registrar({ accion: 'editar-reglas', periodo: periodo.id, ...valores })),
      { mensaje: 'Guardaste las reglas del periodo y se recalcularon las comisiones.', pagos: { periodo, calculo } });
  };

  const confirmar = () => mutate(todos(confirmarReglas(periodo.id), registrar({ accion: 'confirmar-reglas', periodo: periodo.id, persona: perfil.nombre })),
    { mensaje: 'Confirmaste las reglas del periodo.' });

  return (
    <div className="config__documento">
      <div className="config__periodo">
        <span>Reglas del periodo del {nombrePeriodo(periodo).replace(/^Del /, '')}</span>
        {cerrado && <Chip>Periodo cerrado, solo lectura</Chip>}
      </div>

      {periodo.config.porConfirmar && (
        <Banner accion={<Boton onClick={confirmar} disabled={hayCambios} motivo="Guarda antes los cambios">Confirmar reglas</Boton>}>
          <strong>Reglas provisionales.</strong> Se basan en las respuestas del cuestionario. Falta definir si el sobreprecio negativo se descuenta antes o después de la retención, si se retiene cuando el subtotal es negativo y si los documentos anulados se excluyen siempre. Confírmalas antes de pagar.
        </Banner>
      )}

      <Region titulo="Cálculo" data-recorrido="reglas-calculo">
        <form className="formulario-panel" onSubmit={(e) => { e.preventDefault(); guardar(); }} noValidate>
          <Seccion titulo="Recargo sobre el precio de lista" columnas={2}>
            {valores.recargos.map((r) => [
              <CampoTexto key={r.formaPago} etiqueta={`Recargo con ${r.nombre} (%)`} valor={b.recargos[r.formaPago]}
                inputMode="decimal" disabled={cerrado}
                onCambio={(v) => setB((x) => ({ ...x, recargos: { ...x.recargos, [r.formaPago]: v } }))}
                error={hayCambios ? errores[`recargo-${r.formaPago}`] : undefined} />,
              <div key={`${r.formaPago}-ejemplo`} className="campo">
                <span className="campo__etiqueta">Ejemplo</span>
                <p className="campo__calculado">{ejemplo(r.porcentaje)}</p>
              </div>,
            ])}
          </Seccion>
          <Seccion titulo="Retención" columnas={2}>
            <CampoTexto etiqueta="Retención sobre el subtotal (%)" valor={b.retencion} inputMode="decimal" disabled={cerrado}
              onCambio={(v) => setB((x) => ({ ...x, retencion: v }))} error={errores.retencion} mostrar={false} />
          </Seccion>
          {efecto && (
            <Efecto filas={[
              ['Comisiones del periodo', efecto.comisiones],
              [nombreTotal(periodo), efecto.total],
              ['Ventas por revisar', efecto.porRevisar, (n) => numero(n, 0)],
            ]} />
          )}
        </form>
      </Region>

      <Region titulo="Conceptos del total a pagar" data-recorrido="reglas-pasos">
        <ol className="pasos-liquidacion">
          {periodo.config.conceptos.map((c, i) => (
            <li key={c.codigo} className={`pasos-liquidacion__paso pasos-liquidacion__paso--${c.tipo}`}>
              <span className="pasos-liquidacion__numero">{i + 1}</span>
              <span className="pasos-liquidacion__texto">
                <strong>
                  {c.nombre}
                  {c.tipo === 'porcentaje' ? ` (${c.codigo === 'RETENCION' && Number.isFinite(valores.retencion) ? numero(valores.retencion, 0) : c.porcentaje} %)` : ''}
                  {c.maximo ? `, hasta ${soles(c.maximo)}` : ''}
                </strong>
                <span className="nota">{TIPO[c.tipo]}</span>
              </span>
              {c.signo === -1 && <Chip tono="peligro">Resta</Chip>}
              {c.signo === 1 && c.tipo === 'monto' && <Chip tono="exito">Suma</Chip>}
            </li>
          ))}
        </ol>
      </Region>

      <BarraCambios visible={hayCambios && !cerrado} puedeGuardar={!Object.keys(errores).length}
        onDescartar={() => setB(inicial)} onGuardar={guardar} />
    </div>
  );
}

import { useMemo, useState } from 'react';
import { leerMonto } from '../domain/dinero.js';
import { diferenciasDelCierre } from '../domain/diferenciaCerrado.js';
import { nombrePeriodo } from '../domain/periodo.js';
import { nombrePropio, numero, plural, soles } from '../lib/formato.js';
import { useDatos } from '../store/DatosContext.jsx';
import { decidirDiferencia, registrar, todos } from '../store/mutators.js';
import { CampoMonto } from '../ui/formulario.jsx';
import { Boton } from '../ui/ui.jsx';
import { ListaAvisos } from './porConfirmar.jsx';

const enFrase = (p) => nombrePeriodo(p).replace(/^Del/, 'del');

/** El monto propuesto, que se puede cambiar antes de pagarlo. */
function PagoDeDiferencia({ d, onPagar, onNoPagar }) {
  const [texto, setTexto] = useState(numero(d.diferencia / 100));
  const monto = leerMonto(texto);
  const valido = typeof monto === 'number' && monto > 0;
  return (
    <form className="avisos__formulario" noValidate onSubmit={(e) => { e.preventDefault(); if (valido) onPagar(monto); }}>
      <CampoMonto etiqueta={`Pago para ${nombrePropio(d.nombre)}`} valor={texto} onCambio={setTexto} error={valido ? undefined : 'Escribe un monto mayor que cero.'} />
      <span />
      <div className="avisos__acciones">
        <Boton variante="fantasma" onClick={onNoPagar}>No pagar</Boton>
        <Boton type="submit" disabled={!valido} motivo="Falta un monto válido">{valido ? `Pagar ${soles(monto)}` : 'Pagar'}</Boton>
      </div>
    </form>
  );
}

/**
 * Ventas que llegan con su periodo ya cerrado: cuánto le correspondía a cada vendedor con ellas y la propuesta de
 * pagarlo en el periodo abierto. El periodo cerrado no cambia.
 */
export function DiferenciasDelCierre({ cerrado, ventas }) {
  const { datos, mutate } = useDatos();
  const casos = useMemo(() => diferenciasDelCierre(datos, cerrado, ventas), [datos, cerrado, ventas]);
  const destino = datos.periodos.filter((p) => p.estado !== 'cerrado' && p.desde > cerrado.desde).sort((a, b) => a.desde.localeCompare(b.desde))[0];
  if (!casos.length) return null;
  const decidir = (d, monto) => {
    const nombre = nombrePropio(d.nombre);
    const nota = `${plural(d.ventas.length, 'venta', 'ventas')} del periodo ${enFrase(cerrado)}, posterior${d.ventas.length === 1 ? '' : 'es'} al cierre.`;
    mutate(todos(
      decidirDiferencia(destino.id, { de: cerrado.id, vendedor: d.codigo, ventas: d.ventas, monto, nota }),
      registrar({ accion: 'diferencia-de-cierre', periodo: destino.id, vendedor: d.codigo, detalle: `${monto ? `Pago de ${soles(monto)}` : 'Sin pago'}. ${nota.charAt(0).toUpperCase()}${nota.slice(1)}` }),
    ), { mensaje: monto ? `Sumaste ${soles(monto)} al pago de ${nombre} en el periodo ${enFrase(destino)}.` : `Las ventas de ${nombre} quedan sin pago.` });
  };
  return (
    <section className="diferencias" aria-label="Ventas posteriores al cierre" data-recorrido="diferencias-del-cierre">
      <h3 className="avisos__titulo">{plural(casos.length, 'vendedor tiene', 'vendedores tienen')} ventas que llegaron después del cierre</h3>
      <p className="nota">{destino
        ? `El periodo cerrado no cambia. La diferencia se puede pagar en el periodo ${enFrase(destino)}.`
        : 'El periodo cerrado no cambia. Para pagar la diferencia, abre antes el periodo siguiente en la barra lateral.'}</p>
      <ListaAvisos casos={casos.map((d) => ({
        id: d.codigo, nombre: nombrePropio(d.nombre),
        texto: <>{plural(d.ventas.length, 'venta', 'ventas')} por {soles(d.total)}. {d.diferencia > 0
          ? <strong>Le corresponden {soles(d.diferencia)} más, antes de la retención.</strong>
          : d.diferencia < 0 ? `Con ellas, su comisión sería ${soles(-d.diferencia)} menor. La app no lo descuenta.` : 'No cambian su comisión.'}</>,
        nota: [
          d.diferencia > 0 && d.nivel.despues > (d.nivel.antes ?? 0) && d.nivel.antes !== null && `Con ellas alcanza el nivel ${d.nivel.despues} de la cuota.`,
          d.porRevisar > 0 && `${plural(d.porRevisar, 'venta tiene', 'ventas tienen')} un dato por comprobar: precio, comisión o producto. El monto puede ser otro.`,
        ].filter(Boolean).join(' ') || null,
        ...(!destino ? {} : d.diferencia > 0
          ? { cuerpo: <PagoDeDiferencia d={d} onPagar={(monto) => decidir(d, monto)} onNoPagar={() => decidir(d, 0)} /> }
          : { acciones: <Boton variante="fantasma" aria-label={`Quitar el aviso de ${nombrePropio(d.nombre)}`} onClick={() => decidir(d, 0)}>Quitar aviso</Boton> }),
      }))} />
    </section>
  );
}

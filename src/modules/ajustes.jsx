// Ajustes con motivo: cuánto se descuenta por una compra, qué cambió en ella y por qué. Lo que se decide aquí queda en el
// historial con su autor, su fecha y los montos de antes y después.

import { useEffect, useMemo, useRef, useState } from 'react';
import { leerMonto } from '../domain/dinero.js';
import { leerHistorial } from '../domain/historial.js';
import { fecha, fechaHora, numero, plural, soles } from '../lib/formato.js';
import { IconAgregar, IconHistorial } from '../lib/icons.js';
import { ajustarDescuento, anotarMotivoDelCambio, registrar, todos } from '../store/mutators.js';
import { useDatos, useEfecto } from '../store/DatosContext.jsx';
import { usePerfil } from '../store/PerfilContext.jsx';
import { CampoMonto, CampoTexto, Efecto, PanelLateral } from '../ui/formulario.jsx';
import { Boton } from '../ui/ui.jsx';
import { textoCambio } from './textosCambio.js';

const MOTIVOS_DEL_DESCUENTO = ['Autorizado por gerencia', 'Promoción vigente', 'Movilidad', 'Precio acordado con el cliente', 'Error de precio en la lista'];
const detener = (e) => e.stopPropagation();

function FormularioDescuento({ compra, periodo, calculo, cliente, abierto, onCerrar }) {
  const { mutate } = useDatos();
  const { perfil } = usePerfil();
  const vigente = compra.descuento;
  const inicial = { modo: !compra.asumido ? 'completo' : compra.falta ? 'parte' : 'nada', monto: compra.asumido && compra.falta ? numero(compra.falta / 100) : '', motivo: vigente?.motivo ?? '' };
  const [b, setB] = useState(inicial);
  const [intentado, setIntentado] = useState(false);
  const formulario = useRef(null);
  useEffect(() => { if (abierto) { setB(inicial); setIntentado(false); } }, [abierto]);
  const cambiar = (campo) => (valor) => setB((x) => ({ ...x, [campo]: valor }));

  const total = compra.sinCubrir;
  const escrito = leerMonto(b.monto);
  const descontar = b.modo === 'completo' ? total : b.modo === 'nada' ? 0 : escrito;
  const errorMonto = b.modo !== 'parte' ? undefined
    : escrito === null || Number.isNaN(escrito) ? 'Escribe cuánto se descuenta, por ejemplo 5,00.'
      : escrito <= 0 || escrito >= total ? `Escribe un monto entre S/ 0,01 y ${soles(total - 1)}.` : undefined;
  const motivo = b.motivo.trim();
  // Volver al descuento completo es la regla de siempre: no necesita explicación.
  const errorMotivo = b.modo !== 'completo' && !motivo ? 'Escribe por qué no se descuenta todo.' : undefined;
  const igual = !errorMonto && descontar === compra.falta && (b.modo === 'completo' || (motivo === (vigente?.motivo ?? '') && vigente?.faltaba === total));

  const detalle = b.modo === 'completo' ? null : { descontar, faltaba: total, motivo };
  const efecto = useEfecto(calculo, periodo.id, errorMonto || igual ? null : ajustarDescuento(periodo.id, compra.clave, detalle), JSON.stringify([compra.clave, b.modo, b.monto]));
  const { codigoVendedor, nombreVendedor } = compra.primera;
  const liq = calculo.liquidaciones.find((l) => l.codigoVendedor === codigoVendedor);
  const vendedor = { codigo: codigoVendedor, nombre: liq?.vendedor.nombre ?? nombreVendedor };
  const descuento = errorMonto ? compra.falta : descontar;

  const guardar = () => {
    setIntentado(true);
    if (errorMonto || errorMotivo) { requestAnimationFrame(() => formulario.current?.querySelector('[aria-invalid="true"]')?.focus()); return; }
    mutate(todos(ajustarDescuento(periodo.id, compra.clave, detalle && { ...detalle, persona: perfil.nombre, fecha: new Date().toISOString() }),
      registrar({ accion: detalle ? 'ajustar-descuento' : 'quitar-ajuste-descuento', periodo: periodo.id, linea: compra.primera.id, ...(detalle ? { motivo } : {}),
        cambios: [{ dato: 'descuentoCompra', antes: compra.falta, ahora: descontar }] })), {
      mensaje: detalle ? `Ajustaste el descuento de la compra de ${cliente} a ${soles(descontar)}.` : `La compra de ${cliente} vuelve a descontar ${soles(total)}.`,
      pagos: { periodo, calculo, vendedor },
    });
    onCerrar();
  };

  const opcion = (modo, texto) => (
    <label className="casilla"><input type="radio" name="descuento" checked={b.modo === modo} onChange={() => cambiar('modo')(modo)} /><span>{texto}</span></label>
  );
  return (
    <PanelLateral abierto={abierto} antetitulo={`${cliente}, ${fecha(compra.fecha)}`} titulo="Ajustar el descuento" onCerrar={onCerrar} hayCambios={b.motivo !== inicial.motivo || (b.modo === 'parte' && b.monto !== inicial.monto)}
      pie={<><Boton variante="primario" onClick={guardar} disabled={igual} title={igual ? 'El descuento no cambió' : undefined}>Guardar ajuste</Boton><Boton onClick={onCerrar}>Cerrar</Boton></>}>
      <div className="formulario" ref={formulario}>
        <p>A la compra le faltan <strong>{soles(total)}</strong> por compensar. Lo que no se descuente al vendedor lo asume la empresa.</p>
        <fieldset className="alcance">
          <legend className="campo__etiqueta">Descuento al vendedor</legend>
          {opcion('completo', `Descontar todo, ${soles(total)}`)}
          {total > 1 && opcion('parte', 'Descontar una parte')}
          {opcion('nada', 'No descontar')}
        </fieldset>
        {b.modo === 'parte' && <CampoMonto etiqueta="Monto que se descuenta" valor={b.monto} onCambio={cambiar('monto')} error={errorMonto} mostrar={intentado} autoFocus />}
        {b.modo !== 'completo' && <CampoTexto etiqueta="Motivo" valor={b.motivo} onCambio={cambiar('motivo')} error={errorMotivo} mostrar={intentado} list="motivos-descuento" maxLength={120} />}
        <datalist id="motivos-descuento">{MOTIVOS_DEL_DESCUENTO.map((m) => <option key={m} value={m} />)}</datalist>
        <Efecto filas={[
          ['Descuento por la compra', { antes: compra.falta, despues: descuento }],
          ['La empresa asume', { antes: compra.asumido, despues: total - descuento }],
          [`Total de ${vendedor.nombre}`, efecto?.vendedores.get(vendedor.codigo) ?? { antes: liq?.totalAPagar ?? 0, despues: liq?.totalAPagar ?? 0 }],
        ]} />
      </div>
    </PanelLateral>
  );
}

/** Botón y panel para decidir cuánto se descuenta por lo que la compra no compensa. */
export function DescuentoDeLaCompra(props) {
  const [abierto, setAbierto] = useState(false);
  const { compra } = props;
  if (!compra.sinCubrir) return null;
  return (
    <>
      <Boton onClick={() => setAbierto(true)} data-recorrido="ajustar-descuento">{compra.asumido ? 'Cambiar el ajuste' : 'Ajustar el descuento'}</Boton>
      <span onPointerDown={detener} onWheel={detener}><FormularioDescuento {...props} abierto={abierto} onCerrar={() => setAbierto(false)} /></span>
    </>
  );
}

/** El motivo que se anotó después de un cambio, y el botón para anotarlo o cambiarlo. */
export function MotivoDelCambio({ cambio }) {
  const { mutate } = useDatos();
  const { perfil } = usePerfil();
  const [escrito, setEscrito] = useState(null);
  const { motivo } = cambio;
  const texto = escrito?.trim() ?? '';
  const guardar = (e) => {
    e.preventDefault();
    if (!texto || texto === motivo?.texto) return;
    mutate(anotarMotivoDelCambio(cambio.orden, { texto, persona: perfil.nombre, fecha: new Date().toISOString() }), { mensaje: `Anotaste el motivo de "${cambio.titulo}".` });
    setEscrito(null);
  };
  if (escrito !== null) {
    return (
      <form className="motivo-cambio" noValidate onSubmit={guardar} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setEscrito(null); } }}>
        <CampoTexto etiqueta="Motivo" valor={escrito} onCambio={setEscrito} maxLength={200} autoFocus />
        <Boton type="submit" variante="primario" disabled={!texto || texto === motivo?.texto} title={texto ? 'El motivo no cambió' : 'Falta escribir el motivo'}>Guardar motivo</Boton>
        <Boton onClick={() => setEscrito(null)}>Cancelar</Boton>
      </form>
    );
  }
  if (!motivo && cambio.conMotivo) return null;
  return (
    <div className="motivo-cambio">
      {motivo && (
        <p>Motivo: {motivo.texto} <span className="nota">Anotado {[motivo.persona && `por ${motivo.persona}`, `el ${fechaHora(motivo.fecha)}`].filter(Boolean).join(' ')}</span>
          {motivo.anteriores?.map((a) => <span key={a.fecha} className="nota motivo-cambio__anterior">Antes decía: {a.texto}</span>)}
        </p>
      )}
      <Boton icono={motivo ? undefined : IconAgregar} onClick={() => setEscrito(motivo?.texto ?? '')} aria-label={`${motivo ? 'Cambiar' : 'Anotar'} motivo de ${cambio.titulo}`}>{motivo ? 'Cambiar motivo' : 'Anotar motivo'}</Boton>
    </div>
  );
}

/** Todo lo que se hizo sobre las ventas de una compra, del cambio más reciente al más antiguo. */
export function CambiosDeLaCompra({ compra, cliente }) {
  const { datos } = useDatos();
  const [abierto, setAbierto] = useState(false);
  const cambios = useMemo(() => {
    const suyas = new Set(compra.ventas.map((l) => l.id));
    return leerHistorial({ ...datos, historial: datos.historial ?? [] }).filter((f) => f.ventas.some((id) => suyas.has(id)));
  }, [datos, compra]);
  if (!cambios.length && !abierto) return null;
  return (
    <>
      <Boton icono={IconHistorial} onClick={() => setAbierto(true)} data-recorrido="cambios-compra">{plural(cambios.length, 'cambio', 'cambios')}</Boton>
      <span onPointerDown={detener} onWheel={detener}>
        <PanelLateral abierto={abierto} ancho="amplio" antetitulo={`${cliente}, ${fecha(compra.fecha)}`} titulo="Cambios de la compra" onCerrar={() => setAbierto(false)} pie={<Boton onClick={() => setAbierto(false)}>Cerrar</Boton>}>
          {!cambios.length ? <p>La compra no tiene cambios.</p> : (
              <ol className="cambios">
                {cambios.map((c) => (
                  <li key={c.id}>
                    <h3>{c.titulo}</h3>
                    <p className="nota">{[c.persona || 'Sin nombre', fechaHora(c.fecha)].join(', ')}</p>
                    {c.sobre && c.ventas.length === 1 && <p>{c.sobre.nombre}</p>}
                    {c.cambios.map((x) => <p key={x.dato}>{textoCambio(x)}</p>)}
                    {c.notas.map((n) => <p key={n}>{n}</p>)}
                    {c.efecto && c.efecto.antes !== c.efecto.despues && <p>Cambio en el pago: <strong>{c.efecto.despues > c.efecto.antes ? '+' : ''}{soles(c.efecto.despues - c.efecto.antes)}</strong></p>}
                    {(c.ajuste || c.motivo) && <MotivoDelCambio cambio={c} />}
                  </li>
                ))}
              </ol>
          )}
        </PanelLateral>
      </span>
    </>
  );
}

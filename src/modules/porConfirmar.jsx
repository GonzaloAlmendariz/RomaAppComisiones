import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { nombreTotal } from '../domain/calculo.js';
import { AVISO_PAGO, saldosPorDescontar } from '../domain/avisosPago.js';
import { cuotaDelVendedor } from '../domain/cuotas.js';
import { CASO_CUOTA, cuotasPorConfirmar } from '../domain/cuotasPorConfirmar.js';
import { nombrePeriodo, periodoPorId } from '../domain/periodo.js';
import { fecha, plural, soles } from '../lib/formato.js';
import { rutaDe } from '../navigation.js';
import { useDatos } from '../store/DatosContext.jsx';
import { confirmarAviso, fijarAjusteCuota, fijarMonto, guardarVendedor, registrar, todos } from '../store/mutators.js';
import { CampoFecha } from '../ui/formulario.jsx';
import { Boton, Region } from '../ui/ui.jsx';

// Avisos que se responden con un clic. Cada uno dice primero qué pasa, después hace una sola pregunta y, si hace
// falta, qué cambia con la respuesta. Ninguno cambia un monto sin que la persona lo elija.

const enFrase = (id) => nombrePeriodo(periodoPorId(id)).replace(/^Del/, 'del');

/** Casos a la vista. Los demás se abren con un clic, para que la lista no tape el resto de la pantalla. */
const A_LA_VISTA = 3;

/** @param casos [{ id, nombre?, texto, nota?, acciones?, cuerpo? }] */
export function ListaAvisos({ casos }) {
  // Un solo caso de más ocupa lo mismo que el botón que lo escondería.
  const visibles = casos.length > A_LA_VISTA + 1 ? casos.slice(0, A_LA_VISTA) : casos;
  const resto = casos.slice(visibles.length);
  return (
    <>
      <Casos casos={visibles} />
      {resto.length > 0 && (
        <details className="al-dia avisos__resto">
          <summary>{plural(resto.length, 'caso más', 'casos más')}</summary>
          <Casos casos={resto} />
        </details>
      )}
    </>
  );
}

function Casos({ casos }) {
  return (
    <ul className="avisos">
      {casos.map((c) => (
        <li key={c.id} className="avisos__caso">
          <div className="avisos__texto">
            <p>{c.nombre && <strong>{c.nombre}. </strong>}{c.texto}</p>
            {c.nota && <p className="nota">{c.nota}</p>}
          </div>
          {c.acciones && <div className="avisos__acciones" role="group" aria-label={c.nombre ? `Respuesta sobre ${c.nombre}` : 'Respuesta'}>{c.acciones}</div>}
          {c.cuerpo}
        </li>
      ))}
    </ul>
  );
}

/** La fecha de ingreso de un vendedor, con lo que le exige de cuota antes de guardarla. */
function FechaDeIngreso({ caso, periodo, vendedor, onGuardar, onCancelar }) {
  const [valor, setValor] = useState(caso.primeraVenta);
  const valida = Boolean(valor) && valor <= caso.primeraVenta;
  const cuota = valida ? cuotaDelVendedor(periodo, caso.codigo, { ...vendedor, fechaIngreso: valor }) : null;
  return (
    <form className="avisos__formulario" onSubmit={(e) => { e.preventDefault(); if (valida) onGuardar(valor); }} noValidate>
      <CampoFecha etiqueta={`Fecha de ingreso de ${caso.nombre}`} valor={valor} onCambio={setValor} max={caso.primeraVenta}
        error={valida ? undefined : `Elige una fecha hasta su primera venta, el ${fecha(caso.primeraVenta)}.`} />
      <p className="avisos__efecto" role="status">
        {cuota && (cuota.proporcional
          ? `Trabajó ${cuota.dias} de ${cuota.diasPeriodo} días. Su cuota de nivel 1 baja de ${soles(cuota.completas[0])} a ${soles(cuota.cuotas[0])}.`
          : 'Con esa fecha trabajó todo el periodo y su cuota no cambia.')}
      </p>
      <div className="avisos__acciones">
        <Boton variante="fantasma" onClick={onCancelar}>Cancelar</Boton>
        <Boton variante="primario" type="submit" disabled={!valida} motivo="Falta una fecha válida">Guardar fecha</Boton>
      </div>
    </form>
  );
}

/** Cuotas por confirmar, sobre la tabla de cuotas. No se muestra si no hay ninguna. */
export function CuotasPorConfirmar({ periodo, calculo, onIrACuota }) {
  const { datos, mutate } = useDatos();
  const [conFecha, setConFecha] = useState(null);
  const casos = cuotasPorConfirmar(datos, periodo);
  if (!casos.length) return null;
  const vendedorDe = (codigo) => datos.vendedores.find((v) => v.codigo === codigo);
  const pagosDe = (c) => ({ periodo, calculo, vendedor: { codigo: c.codigo, nombre: c.nombre } });

  const fila = (c) => {
    if (c.tipo === CASO_CUOTA.COPIADAS) {
      return {
        id: c.tipo,
        texto: <>{c.cantidad === 1 ? 'La cuota de 1 vendedor se copió' : `Las cuotas de ${c.cantidad} vendedores se copiaron`} del periodo {enFrase(c.de)}. <strong>¿Son las de este?</strong></>,
        nota: 'Si alguna cambió, corrígela en la tabla y después confirma.',
        acciones: <Boton onClick={() => mutate(todos(confirmarAviso(periodo.id, c.clave, c.valor), registrar({ accion: 'confirmar-cuotas', periodo: periodo.id })), { mensaje: 'Confirmaste las cuotas del periodo.' })}>Confirmar cuotas</Boton>,
      };
    }
    if (c.tipo === CASO_CUOTA.SIN_CUOTA) {
      return {
        id: `${c.tipo}|${c.codigo}`, nombre: c.nombre,
        texto: <>El periodo pasado vendió sin cuota. <strong>¿También en este?</strong></>,
        nota: 'Sin cuota, cada venta lleva la Comisión 1.',
        acciones: (
          <>
            <Boton onClick={() => mutate(todos(fijarAjusteCuota(periodo.id, c.codigo, { sinCuota: true }), registrar({ accion: 'sin-cuota', periodo: periodo.id, vendedor: c.codigo })),
              { mensaje: `${c.nombre} queda sin cuota en este periodo.`, pagos: pagosDe(c) })}>Sigue sin cuota</Boton>
            <Boton variante="fantasma" onClick={() => onIrACuota(c.codigo)}>Registrar cuota</Boton>
          </>
        ),
      };
    }
    const abierto = conFecha === c.codigo;
    return {
      id: `${c.tipo}|${c.codigo}`, nombre: c.nombre,
      texto: <>Su primera venta es del {fecha(c.primeraVenta)}. <strong>¿Ingresó a la empresa en este periodo?</strong></>,
      nota: abierto ? null : 'Si ingresó en este periodo, su cuota baja según los días que trabajó.',
      acciones: abierto ? null : (
        <>
          <Boton onClick={() => setConFecha(c.codigo)}>Sí, poner la fecha</Boton>
          <Boton variante="fantasma" onClick={() => mutate(todos(confirmarAviso(periodo.id, c.clave, c.valor), registrar({ accion: 'confirmar-dias', periodo: periodo.id, vendedor: c.codigo })), { mensaje: `${c.nombre} trabajó todo el periodo. Su cuota no cambia.` })}>No, trabajó todo el periodo</Boton>
        </>
      ),
      cuerpo: abierto && (
        <FechaDeIngreso caso={c} periodo={periodo} vendedor={vendedorDe(c.codigo)} onCancelar={() => setConFecha(null)}
          onGuardar={(fechaIngreso) => {
            mutate(todos(guardarVendedor({ ...vendedorDe(c.codigo), fechaIngreso }), confirmarAviso(periodo.id, c.clave, c.valor), registrar({ accion: 'editar-vendedor', periodo: periodo.id, vendedor: c.codigo })),
              { mensaje: `Guardaste la fecha de ingreso de ${c.nombre}.`, pagos: pagosDe(c) });
            setConFecha(null);
          }} />
      ),
    };
  };

  return (
    <Region titulo="Cuotas por confirmar" subtitulo="Ninguna cuota cambia hasta que respondas." className="region--avisos" data-recorrido="cuotas-por-confirmar">
      <ListaAvisos casos={casos.map(fila)} />
    </Region>
  );
}

const cuanto = (total, periodo) => (total === null ? 'En este periodo no tiene ventas.' : `Ahora su ${nombreTotal(periodo).toLowerCase()} es ${soles(total)}.`);

/** Las dos respuestas de un saldo en contra, en la tabla de descuentos y antes del cierre. */
function useCasoDeSaldo(periodo, calculo) {
  const { mutate } = useDatos();
  return (a) => ({
    id: a.clave, nombre: a.nombre,
    texto: <>En el periodo {enFrase(a.de)} su total quedó en {soles(-a.valor)}. <strong>¿Se le descuenta en este?</strong></>,
    nota: cuanto(a.total ?? calculo.liquidaciones.find((l) => l.codigoVendedor === a.codigo)?.totalAPagar ?? null, periodo),
    acciones: (
      <>
        <Boton onClick={() => mutate(todos(fijarMonto(periodo.id, a.codigo, 'SALDO_ANTERIOR', a.valor), registrar({ accion: 'editar-descuentos', periodo: periodo.id, vendedor: a.codigo, montos: { SALDO_ANTERIOR: a.valor } })),
          { mensaje: `Descontaste ${soles(a.valor)} a ${a.nombre}.`, pagos: { periodo, calculo, vendedor: { codigo: a.codigo, nombre: a.nombre } } })}>Descontar {soles(a.valor)}</Boton>
        <Boton variante="fantasma" onClick={() => mutate(todos(confirmarAviso(periodo.id, a.clave, a.valor), registrar({ accion: 'saldo-sin-descontar', periodo: periodo.id, vendedor: a.codigo, detalle: `Saldo del periodo anterior: ${soles(-a.valor)}.` })),
          { mensaje: `El saldo de ${a.nombre} no se descuenta en este periodo.` })}>No descontar</Boton>
      </>
    ),
  });
}

/** Totales en contra del periodo anterior, sobre la tabla de descuentos. */
export function SaldosPorDescontar({ periodo, calculo }) {
  const { datos } = useDatos();
  const caso = useCasoDeSaldo(periodo, calculo);
  const saldos = saldosPorDescontar(datos, periodo);
  if (!saldos.length) return null;
  return (
    <Region titulo="Saldos por descontar" subtitulo="Para descontar solo una parte, escribe el monto en la columna &quot;Saldo anterior&quot;." className="region--avisos" data-recorrido="saldos-por-descontar">
      <ListaAvisos casos={saldos.map(caso)} />
    </Region>
  );
}

/** Qué se vio en el pago, qué conviene comprobar y dónde se corrige. */
function textoDelPago(a) {
  const ventas = { vista: 'lineas' };
  switch (a.tipo) {
    case AVISO_PAGO.MONTO:
      return { texto: `Tiene ${soles(a.valor)} en "${a.nombreConcepto}". La última vez fueron ${soles(a.antes)}.`, destino: { editar: 'descuentos' } };
    case AVISO_PAGO.VENTAS_DE_MAS:
      return { texto: `Vendió ${soles(a.valor)}. La última vez fueron ${soles(a.antes)}.`, comprobar: 'Comprueba si la cantidad o el precio de una venta está mal escrito.', destino: ventas };
    case AVISO_PAGO.VENTAS_DE_MENOS:
      return { texto: `Vendió ${soles(a.valor)}. La última vez fueron ${soles(a.antes)}.`, comprobar: 'Comprueba en SIEERP si faltan ventas por cargar.', destino: ventas };
    case AVISO_PAGO.COMISION:
      return { texto: `Su comisión es de ${soles(a.valor)}. Por ventas similares, la última vez habría sido de unos ${soles(a.antes)}.`, comprobar: 'Comprueba si el precio o la comisión de un producto está mal.', destino: ventas };
    case AVISO_PAGO.NEGATIVO:
      return { texto: `Su total queda en contra. ${a.causa ? `Lo que más resta es "${a.causa.nombre}", con ${soles(a.causa.monto)}.` : ''}`, destino: { editar: 'descuentos' } };
    default:
      return { texto: 'No tiene ventas Provis en este periodo. En los tres anteriores sí tuvo.', comprobar: 'Si alguna de sus ventas es Provis, márcala antes de entregar su liquidación.', destino: ventas, bien: 'No tuvo Provis' };
  }
}

/** Pagos que se alejan de los periodos anteriores y saldos sin descontar. */
export function PagosPorConfirmar({ avisos, periodo, calculo }) {
  const { mutate } = useDatos();
  const navegar = useNavigate();
  const casoDeSaldo = useCasoDeSaldo(periodo, calculo);
  const fila = (a) => {
    if (a.tipo === AVISO_PAGO.SALDO) return casoDeSaldo(a);
    const t = textoDelPago(a);
    return {
      id: a.clave, nombre: a.nombre, texto: <>{t.texto} {!t.bien && <strong>¿Está bien?</strong>}</>, nota: [t.comprobar, cuanto(a.total, periodo)].filter(Boolean).join(' '),
      acciones: (
        <>
          <Boton aria-label={`${t.destino.vista ? 'Ver ventas' : 'Corregir'} de ${a.nombre}`} onClick={() => navegar(rutaDe('vendedores', { codigo: a.codigo, periodo: periodo.id, ...t.destino }))}>{t.destino.vista ? 'Ver ventas' : 'Corregir'}</Boton>
          <Boton variante="fantasma" onClick={() => mutate(todos(confirmarAviso(periodo.id, a.clave, a.valor), registrar({ accion: 'confirmar-pago', periodo: periodo.id, vendedor: a.codigo, detalle: t.texto })),
            { mensaje: `Confirmaste el pago de ${a.nombre}.` })}>{t.bien ?? 'Está bien'}</Boton>
        </>
      ),
    };
  };
  return <ListaAvisos casos={avisos.map(fila)} />;
}

/** «2 pagos por confirmar. Se pueden confirmar después», para la cabecera de la lista. */
export const resumenDeAvisos = (n) => `Hay ${plural(n, 'caso', 'casos')} por comprobar. Se puede cerrar el periodo aunque no los respondas.`;

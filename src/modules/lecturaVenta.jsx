// Lo que se necesita saber para decidir sobre una venta, en el orden en que se pregunta: a qué precio se vendió
// frente al que debía, si la compra lo compensa y cuánto recibe el vendedor.

import { useMemo } from 'react';
import { ESTADO_LINEA, rebajaDeEscalon } from '../domain/calculo.js';
import { compraCompleta } from '../domain/compras.js';
import { porCantidad } from '../domain/dinero.js';
import { resultadoDeVenta } from '../domain/resultadoVenta.js';
import { soles } from '../lib/formato.js';
import { porUnidad } from './textosCaso.js';
import { IconComision, IconDocumento, IconPrecio } from '../lib/icons.js';

const NOMBRE_PRECIO = { P3: 'precio público', P2: 'precio de tienda', P1: 'precio mínimo', BAJO_P1: 'precio mínimo' };
const nombreDelReal = (l) => ((l.correccion?.precioReal ?? null) !== null ? 'precio real corregido' : NOMBRE_PRECIO[l.escalon] ?? 'precio real');
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

export function lecturaDelPrecio(l) {
  if (l.tipoDoc === 'NC') return { tono: 'neutro', titulo: soles(l.precioVenta), texto: 'Precio con que se devuelve.' };
  const seVendio = `Se vendió a ${soles(l.precioVenta)}.`;
  if (l.precioReal === null) return { tono: l.precioVenta === 0 ? 'neutro' : 'atencion', titulo: l.precioVenta === 0 ? 'Sin cobro' : 'Falta el precio real', texto: l.precioVenta === 0 ? 'Se entregó a precio cero.' : seVendio };
  const d = l.precioVenta - l.precioReal;
  const texto = `${seVendio} ${mayuscula(nombreDelReal(l))}: ${soles(l.precioReal)}.`;
  if (d < 0) return { tono: 'contra', titulo: `${soles(-d)} menos ${porUnidad(l)}`, texto };
  if (d > 0) return { tono: 'favor', titulo: `${soles(d)} más ${porUnidad(l)}`, texto };
  return { tono: 'neutro', titulo: `Al ${nombreDelReal(l)}`, texto: l.rebajaEscalon > 0 ? `${seVendio} Precio público: ${soles(l.precioPublico)}.` : seVendio };
}

export function lecturaDeLaCompensacion(l, compra, r) {
  if (l.tipoDoc === 'NC') return { tono: 'neutro', titulo: 'Es una devolución', texto: 'Resta lo que pagó la venta original.' };
  if (!(l.sobreprecio < 0)) {
    if (compra.compensacion === 'nada') return { tono: 'neutro', titulo: 'Nada por compensar', texto: 'Ningún producto de la compra suma en contra.' };
    if (l.sobreprecio > 0) return { tono: 'favor', titulo: `Aporta ${soles(l.sobreprecio)}`, texto: 'Ayuda a cubrir otros productos de la compra.' };
    return { tono: 'neutro', titulo: 'Sin sobreprecio', texto: 'Otros productos de la compra suman en contra.' };
  }
  if (!r) return { tono: 'contra', titulo: `Resta ${soles(-l.sobreprecio)}`, texto: 'Cuenta en el resultado de la compra.' };
  const cubierto = r.enDocumento + r.enOtras;
  if (cubierto === r.diferencia) return { tono: 'favor', titulo: 'Compensado', texto: `Otros productos de la compra cubren los ${soles(r.diferencia)}.` };
  return { tono: 'contra', titulo: `Faltan ${soles(r.diferencia - cubierto)}`, texto: cubierto ? `La compra cubre ${soles(cubierto)} de ${soles(r.diferencia)}.` : 'Ningún producto de la compra lo cubre.' };
}

/** Comisión de la venta si el vendedor alcanzara la cuota 1, con la misma rebaja por precio. */
const conNivel1 = (l) => (l.comision1 ? porCantidad(l.comision1 - rebajaDeEscalon(l.comision1, l.escalon, { p2: l.precioTienda, p3: l.precioPublico }), l.cantidad) : 0);

export function lecturaDelPago(l, r) {
  if (l.estado === ESTADO_LINEA.EXCLUIDA) return { tono: 'neutro', titulo: 'No suma', texto: 'La venta está excluida.' };
  if (!r) return { tono: l.comision < 0 ? 'contra' : 'neutro', titulo: `${soles(l.comision)} de comisión`, texto: l.provis ? 'Comisión Provis, sin retención.' : l.comision < 0 ? 'Es la comisión que pagó la venta original.' : l.tipoDoc === 'NC' ? 'La devolución no resta comisión.' : 'Se eligió el descuento del Excel de comisiones.' };
  const texto = l.comisionNivel > 0 && !r.comision ? 'El precio de venta deja la comisión en cero.'
    : !l.nivelComision ? `El vendedor no alcanza la cuota.${conNivel1(l) > 0 ? ` Con el nivel 1, la comisión sería ${soles(conNivel1(l))}.` : ''}`
      : !r.comisionBruta ? 'El producto no tiene comisión registrada.'
        : r.diferencia > r.enDocumento + r.enOtras ? `${soles(r.comision)} de comisión, menos lo que falta compensar.`
          : `${soles(r.comision)} de comisión, menos la retención.`;
  return { tono: r.resultado > 0 ? 'favor' : r.resultado < 0 ? 'contra' : 'neutro', titulo: r.resultado < 0 ? `Le resta ${soles(-r.resultado)}` : `Recibe ${soles(r.resultado)}`, texto };
}

/** Las tres respuestas en una fila. Al hacer clic en una se llega a su detalle. */
export function LecturaVenta({ linea, calculo }) {
  const piezas = useMemo(() => {
    const compra = compraCompleta(calculo.lineas, linea);
    const r = resultadoDeVenta(linea, calculo.lineas, calculo.liquidaciones.find((l) => l.codigoVendedor === linea.codigoVendedor));
    return [
      ['caso-precios', 'Precio', IconPrecio, lecturaDelPrecio(linea)],
      ['caso-compra', 'Compensación', IconDocumento, lecturaDeLaCompensacion(linea, compra, r)],
      ['caso-pago', 'Pago al vendedor', IconComision, lecturaDelPago(linea, r)],
    ];
  }, [linea, calculo]);
  const ir = (id) => document.getElementById(id)?.closest('section, header')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  return (
    <ul className="lectura-venta" aria-label="Resumen del producto" data-recorrido="caso-lectura">
      {piezas.map(([id, nombre, Icono, { tono, titulo, texto }]) => (
        <li key={id}>
          <button type="button" className={`lectura-venta__pieza lectura-venta__pieza--${tono}`} onClick={() => ir(id)}>
            <span className="lectura-venta__nombre"><Icono className="icono" aria-hidden="true" />{nombre}</span>
            <strong>{titulo}</strong>
            <span className="lectura-venta__texto">{texto}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

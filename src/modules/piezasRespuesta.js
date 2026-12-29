// Piezas con que se arman las respuestas de una compra: filas por producto, dibujos y nombres.

import { comprasParaUnir } from '../domain/compras.js';
import { explicarVenta } from '../domain/explicacion.js';
import { TIPOS_DOC } from '../domain/sieerp.js';
import { nombrePropio, soles } from '../lib/formato.js';
import { coberturaDe, enRegla } from './dibujosCompra.js';

export const TOPE = 8;
export const cuenta = (l) => l.estado !== 'excluida';
export const vendida = (l) => cuenta(l) && l.tipoDoc !== 'NC';
export const documento = (l) => `${TIPOS_DOC[l.tipoDoc]} ${l.serie}-${l.numero}`;
export const oracion = (...partes) => partes.filter(Boolean).join(' ');
export const paso = (l, id) => explicarVenta(l).find((p) => p.id === id);
export const primerNombre = (l) => nombrePropio(l.nombreVendedor).split(' ').slice(0, 2).join(' ') || 'el vendedor';

/** Una fila por producto. «valor» null: no hay monto que mostrar. */
export const fila = (l, valor, texto) => ({ id: l.id, titulo: l.descripcion, valor: valor === null ? null : typeof valor === 'string' ? valor : soles(valor), negativo: valor < 0, texto });
export const porProducto = (ventas, valor, texto) => ventas.slice(0, TOPE).map((l) => fila(l, valor(l), texto(l)));
/** El mismo producto con su dibujo: { tipo, ... }, ver dibujosCompra.js. */
export const conDibujo = (filas, ventas, dibujo) => filas.map((f, i) => ({ ...f, dibujo: dibujo(ventas[i]) }));
export const comparable = (l) => vendida(l) && l.precioReal > 0;
export const enPrecioReal = (l) => (comparable(l) ? { tipo: 'regla', marcas: enRegla(l.precioReal, l.precioVenta), centro: { nombre: 'Precio real', valor: l.precioReal }, precio: { nombre: 'Se vendió a', valor: l.precioVenta } } : null);
export const cubierto = (l, compra) => { const datos = coberturaDe(l, compra); return datos && { tipo: 'cobertura', datos }; };
export const quedan = (ventas) => (ventas.length > TOPE ? `Y ${ventas.length - TOPE} más. Escribe el nombre del producto para verlo.` : undefined);

/** Cada fila con su monto como una barra desde el centro, todas en la misma escala. */
export const enBalance = (filas) => { const maximo = Math.max(...filas.map((f) => Math.abs(f.monto))); return filas.map((f) => ({ ...f, dibujo: filas.length > 1 && maximo ? { tipo: 'balance', monto: f.monto, maximo } : null })); };

export const delCliente = ({ calculo, compra }) => comprasParaUnir(calculo.lineas, compra).filter((c) => c.mismoCliente);

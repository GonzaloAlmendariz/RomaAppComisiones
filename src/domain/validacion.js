// Validaciones de los formularios de Configuración. Devuelven { campo: mensaje };
// un objeto vacío significa que se puede guardar.

import { clavePunto } from './locales.js';

const vacio = (v) => v === null || v === undefined || String(v).trim() === '';
const invalido = (c) => typeof c === 'number' && Number.isNaN(c);

/**
 * @param v          { codigo, nombre, fechaIngreso?, estado, fechaSalida?, cuota1?, cuota2? } (cuotas en céntimos)
 * @param existentes vendedores registrados
 * @param codigoOriginal código antes de editar (null si es nuevo)
 */
export function validarVendedor(v, existentes, codigoOriginal = null) {
  const e = {};
  const codigo = String(v.codigo ?? '').trim();
  if (!codigo) e.codigo = 'Escribe el código que usa SIEERP.';
  else if (!/^[0-9A-Za-z]{1,6}$/.test(codigo)) e.codigo = 'Usa solo letras y números, hasta 6.';
  else if (codigo !== codigoOriginal && existentes.some((x) => x.codigo === codigo)) e.codigo = `El código ${codigo} ya está asignado a otro vendedor.`;
  if (vacio(v.nombre)) e.nombre = 'Escribe el nombre del vendedor.';
  else if (String(v.nombre).trim().length > 80) e.nombre = 'El nombre es demasiado largo.';
  if (invalido(v.cuota1)) e.cuota1 = 'Escribe un monto, por ejemplo 85 000.';
  if (invalido(v.cuota2)) e.cuota2 = 'Escribe un monto, por ejemplo 110 000.';
  if (!e.cuota1 && !e.cuota2) {
    if (v.cuota1 !== null && v.cuota1 !== undefined && v.cuota1 <= 0) e.cuota1 = 'La cuota debe ser mayor que cero.';
    if (v.cuota2 !== null && v.cuota2 !== undefined && (v.cuota1 === null || v.cuota1 === undefined)) e.cuota1 = 'Completa también el nivel 1.';
    if (v.cuota1 && v.cuota2 && v.cuota2 <= v.cuota1) e.cuota2 = 'El nivel 2 debe ser mayor que el nivel 1.';
  }
  if (v.estado === 'retirado') {
    if (vacio(v.fechaSalida)) e.fechaSalida = 'Indica la fecha de salida.';
    else if (v.fechaIngreso && v.fechaSalida < v.fechaIngreso) e.fechaSalida = 'La salida no puede ser antes del ingreso.';
  }
  return e;
}

/** l: { nombre }. idOriginal: el local que se edita, o null si es nuevo. */
export function validarLocal(l, existentes, idOriginal = null) {
  const nombre = clavePunto(l.nombre);
  if (!nombre) return { nombre: 'Escribe el nombre del local.' };
  return existentes.some((x) => x.id !== idOriginal && clavePunto(x.nombre) === nombre) ? { nombre: 'Ya existe un local con ese nombre.' } : {};
}

/** p: { codigo, descripcion, linea, unidad, precioBase, precioTienda, precioMinimo, comision1, comision2, sinComision } */
export function validarProducto(p, existentes, codigoOriginal = null) {
  const e = {};
  const codigo = String(p.codigo ?? '').trim();
  if (!codigo) e.codigo = 'Escribe el código del producto.';
  else if (!/^[0-9A-Za-z-]{1,20}$/.test(codigo)) e.codigo = 'Usa solo letras, números o guiones.';
  else if (codigo !== codigoOriginal && existentes.some((x) => x.codigo === codigo)) e.codigo = `Ya existe un producto con el código ${codigo}.`;
  if (vacio(p.descripcion)) e.descripcion = 'Escribe la descripción.';
  for (const campo of ['precioBase', 'precioTienda', 'precioMinimo', 'comision1', 'comision2', 'comisionProvis']) {
    if (invalido(p[campo])) e[campo] = 'Escribe un monto, por ejemplo 40,95.';
    else if (p[campo] !== null && p[campo] !== undefined && p[campo] < 0) e[campo] = 'No puede ser negativo.';
  }
  return e;
}

/** r: { recargos: [{ formaPago, porcentaje }], retencion } */
export function validarReglas(r) {
  const e = {};
  (r.recargos ?? []).forEach((x) => {
    if (!Number.isFinite(x.porcentaje) || x.porcentaje < 0 || x.porcentaje > 50) e[`recargo-${x.formaPago}`] = 'Usa un porcentaje entre 0 y 50, por ejemplo 5.';
  });
  if (!Number.isFinite(r.retencion) || r.retencion < 0 || r.retencion > 100) e.retencion = 'Usa un porcentaje entre 0 y 100.';
  return e;
}

/** Lee un número decimal escrito con coma o punto («1,05»). */
export function leerDecimal(texto) {
  const t = String(texto ?? '').trim().replace(',', '.');
  if (t === '') return NaN;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

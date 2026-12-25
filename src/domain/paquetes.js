// Paquetes de una lista de precios: varios productos que se venden juntos con una sola comisión.
// Reconoce cuáles se vendieron completos en un mismo documento y en qué venta va esa comisión.

import { alcanzaPrecio, estaExcluida } from './calculo.js';
import { paquetesEnFecha, preciosEnFecha } from './listasPrecios.js';
import { recargoDe } from './reglas.js';

const tieneValor = (v) => v !== null && v !== undefined;

/** ¿Se vendió cada producto a su propio precio? Entonces no se usó el precio del paquete y cada uno paga lo suyo. */
function porSeparado(ventas, precioPropio, factorDe) {
  const masBaratos = ventas.filter(({ linea, producto }) => precioPropio(linea) > producto.precioBase);
  return masBaratos.length > 0 && masBaratos.every(({ linea }) => alcanzaPrecio(linea.precioVenta, precioPropio(linea), factorDe(linea)));
}

/**
 * Ventas del periodo que forman parte de un paquete.
 * La comisión se paga una vez por paquete completo. Si las cantidades no coinciden, cuentan los paquetes que se
 * completan, y sus ventas se señalan para revisarlas.
 * @param productos Map de código a producto del periodo
 * @returns {Map<string, { precioBase, comision1, comision2, lleva: boolean, cantidad: number, otras: string[], sobra: boolean } | { faltan: string[] }>}
 *   por identificador de venta. lleva: es la venta donde va la comisión. faltan: códigos que no están en el documento
 */
export function ventasEnPaquete(periodo, productos) {
  const asignadas = new Map();
  if (!periodo.paquetes?.length) return asignadas;
  const enPaquete = new Set(periodo.paquetes.flatMap((p) => p.productos.map((x) => x.codigo)));
  const propio = (l) => preciosEnFecha(productos.get(l.codigoProducto), l.fecha);
  const precioPropio = (l) => propio(l)?.precioBase ?? null;
  const factorDe = (l) => 1 + recargoDe(l.formaPago, periodo.config.recargos) / 100;

  const documentos = new Map();
  for (const l of periodo.lineas) {
    if (!enPaquete.has(l.codigoProducto) || l.tipoDoc === 'NC' || l.provis || !(l.cantidad > 0) || estaExcluida(l)) continue;
    const clave = `${l.tipoDoc}|${l.serie}|${l.numero}|${l.codigoVendedor}`;
    if (documentos.has(clave)) documentos.get(clave).push(l); else documentos.set(clave, [l]);
  }

  for (const lineas of documentos.values()) {
    // Primero los paquetes de más productos: uno pequeño puede ser parte de otro.
    const paquetes = paquetesEnFecha(periodo, lineas[0].fecha).sort((a, b) => b.productos.length - a.productos.length);
    const incompletos = [];
    for (const paquete of paquetes) {
      for (;;) {
        const ventas = [];
        for (const producto of paquete.productos) {
          const linea = lineas.find((l) => l.codigoProducto === producto.codigo && !asignadas.has(l.id) && !ventas.some((v) => v.linea === l));
          if (linea) ventas.push({ linea, producto });
        }
        if (ventas.length < paquete.productos.length) { if (ventas.length) incompletos.push({ paquete, ventas }); break; }
        if (porSeparado(ventas, precioPropio, factorDe)) break;
        const cantidad = Math.min(...ventas.map((v) => v.linea.cantidad));
        const lleva = ventas.find((v) => v.linea.cantidad === cantidad).linea;
        const sobra = ventas.some((v) => v.linea.cantidad !== cantidad);
        for (const { linea, producto } of ventas) {
          asignadas.set(linea.id, {
            precioBase: producto.precioBase, comision1: paquete.comision1 ?? null, comision2: paquete.comision2 ?? null,
            lleva: linea === lleva, cantidad, sobra, otras: ventas.filter((v) => v.linea !== linea).map((v) => v.linea.descripcion),
          });
        }
      }
    }
    for (const { paquete, ventas } of incompletos) {
      for (const { linea, producto } of ventas.filter((v) => !asignadas.has(v.linea.id))) {
        const p = propio(linea);
        const factor = factorDe(linea);
        const aPrecioDePaquete = tieneValor(p?.precioBase) && !alcanzaPrecio(linea.precioVenta, p.precioBase, factor) && alcanzaPrecio(linea.precioVenta, producto.precioBase, factor);
        const soloEnPaquete = p && !p.sinComision && !tieneValor(p.comision1) && !tieneValor(p.comision2);
        if (!aPrecioDePaquete && !soloEnPaquete) continue;
        const presentes = new Set(ventas.map((v) => v.producto));
        asignadas.set(linea.id, { faltan: paquete.productos.filter((x) => !presentes.has(x)).map((x) => productos.get(x.codigo)?.descripcion ?? x.codigo) });
      }
    }
  }
  return asignadas;
}

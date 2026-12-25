// Lo que quedó a medias: borradores y consultas sin respuesta, con la pantalla donde se retoma cada uno.

import { enConsulta } from './consultas.js';
import { nombrePropio } from '../lib/formato.js';

const DE_VENTA = {
  correccion: (que) => `Corrección de ${que}`,
  pregunta: (que) => `Consulta sobre ${que}`,
  respuesta: (que) => `Respuesta sobre ${que}`,
};

/** Un borrador en una frase y su pantalla, o null si aquello a lo que pertenece ya no existe o no se puede cambiar. */
function describir(datos, { tipo, periodo: idPeriodo, id }) {
  const periodo = datos.periodos.find((p) => p.id === idPeriodo);
  if (idPeriodo && (!periodo || periodo.estado === 'cerrado')) return null;
  const vendedor = (codigo) => {
    const nombre = datos.vendedores.find((v) => v.codigo === codigo)?.nombre ?? periodo?.lineas.find((l) => l.codigoVendedor === codigo)?.nombreVendedor;
    return nombre ? nombrePropio(nombre) : `el vendedor ${codigo}`;
  };
  if (DE_VENTA[tipo]) {
    const l = periodo?.lineas.find((x) => x.id === id);
    return l ? { texto: DE_VENTA[tipo](`la venta ${l.serie}-${l.numero}`), detalle: l.descripcion, modulo: 'vendedores', consulta: { codigo: l.codigoVendedor, vista: 'lineas', linea: id } } : null;
  }
  const nuevo = id.startsWith('nuevo|') ? id.slice('nuevo|'.length) : null;
  switch (tipo) {
    case 'montos': return { texto: 'Un monto sin guardar en la tabla de cuotas y descuentos', modulo: 'vendedores', consulta: { vista: 'montos' } };
    case 'descuentos': return { texto: `Descuentos de ${vendedor(id)}`, modulo: 'vendedores', consulta: { codigo: id, editar: 'descuentos' } };
    case 'cuota': return { texto: `Cuota de ${vendedor(id)}`, modulo: 'vendedores', consulta: { codigo: id, editar: 'cuota' } };
    case 'visto-bueno': return { texto: `Respuesta de ${vendedor(id)} sobre su liquidación`, modulo: 'reportes', consulta: {} };
    case 'reglas': return { texto: 'Reglas de cálculo', modulo: 'reglas', consulta: {} };
    case 'vendedor': return nuevo !== null
      ? { texto: 'Registro de un vendedor nuevo', modulo: 'equipo', consulta: { nuevo: '1', codigo: nuevo } }
      : { texto: `Datos de ${vendedor(id)}`, modulo: 'equipo', consulta: { editar: id } };
    case 'producto': return nuevo !== null
      ? { texto: 'Registro de un producto nuevo', modulo: 'productos', consulta: { nuevo: '1', codigo: nuevo } }
      : { texto: `Precio o comisión del producto ${id.split('|')[0]}`, modulo: 'productos', consulta: { editar: id.split('|')[0] } };
    case 'local': return { texto: id === 'nuevo' ? 'Registro de un local nuevo' : 'Datos de un local', modulo: 'locales', consulta: id === 'nuevo' ? { nuevo: '1' } : { editar: id } };
    case 'locales': return { texto: 'Locales propuestos según las ventas', modulo: 'locales', consulta: { propuesta: '1' } };
    default: return null;
  }
}

/**
 * @param borradores [{ tipo, periodo, id, fecha }] escritos y sin guardar
 * @returns [{ clave, texto, detalle?, fecha?, periodo, modulo, consulta, lugar? }] primero los borradores, del más
 *   reciente al más antiguo, y después las consultas sin respuesta de cada periodo. lugar solo viene en un borrador
 */
export function trabajoSinTerminar(datos, borradores) {
  const escritos = borradores.map(({ fecha, ...lugar }) => {
    const d = describir(datos, lugar);
    return d && { ...d, clave: `${lugar.tipo}|${lugar.periodo}|${lugar.id}`, periodo: lugar.periodo || undefined, fecha, lugar };
  }).filter(Boolean).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const consultas = datos.periodos.filter((p) => p.estado !== 'cerrado').flatMap((p) => {
    const lineas = p.lineas.filter((l) => enConsulta(l) && !l.consulta.respuesta && !l.excluida);
    if (!lineas.length) return [];
    const [una] = lineas;
    return [{
      clave: `consultas|${p.id}`, periodo: p.id, modulo: 'revisar',
      texto: lineas.length === 1 ? 'Una consulta espera respuesta' : `${lineas.length} consultas esperan respuesta`,
      detalle: lineas.length === 1 ? una.consulta.pregunta : 'Cuando te contesten, anota la respuesta en cada venta.',
      consulta: lineas.length === 1 ? { linea: una.id } : { obs: 'EN_CONSULTA' },
    }];
  });
  return [...escritos, ...consultas];
}

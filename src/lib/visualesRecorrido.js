// Ilustraciones de las burbujas de «Ver recorrido»: cada regla del cálculo con un
// ejemplo pequeño y visual. Devuelven HTML porque la burbuja del recorrido recibe HTML.
// Los montos son ejemplos ficticios.

const v = (clase, contenido = '', estilo = '') => `<div class="rv-${clase}"${estilo ? ` style="${estilo}"` : ''}>${contenido}</div>`;
const s = (clase, contenido = '', estilo = '') => `<span class="rv-${clase}"${estilo ? ` style="${estilo}"` : ''}>${contenido}</span>`;
const orden = (i) => `--i:${i}`;

/** Precio de venta y comisión: P3, P2, P1 y debajo del mínimo. */
function escalones() {
  const filas = [
    { tono: 'exito', etq: 'P3', nombre: 'Precio público', precio: 'S/ 22', com: 'S/ 2,00', nota: 'Comisión completa', alto: 100 },
    { tono: 'info', etq: 'P2', nombre: 'Precio de tienda', precio: 'S/ 21', com: 'S/ 1,00', nota: 'Menos la rebaja', alto: 76 },
    { tono: 'neutro', etq: 'P1', nombre: 'Precio mínimo', precio: 'S/ 20', com: 'S/ 0', nota: 'Suma a su cuota', alto: 52 },
    { tono: 'peligro', etq: '!', nombre: 'Bajo el mínimo', precio: '< S/ 20', com: 'S/ 0', nota: 'Pide aprobación', alto: 28 },
  ];
  return v('escalones', filas.map((f, i) => v(`escalon rv-escalon--${f.tono}`,
    s('escalon-precio', f.precio)
    + v('escalon-pista', v('escalon-barra', s('escalon-etq', f.etq), `height:${f.alto}%;${orden(i)}`))
    + s('escalon-nombre', f.nombre)
    + s('escalon-com', f.com)
    + s('escalon-nota', f.nota))).join(''))
    + v('pie', 'Comisión por unidad, en un producto que paga S/ 2,00 a precio público.');
}

/** Qué comisión lleva cada venta según la cuota alcanzada. */
function niveles() {
  const zonas = [
    { clase: 'base', ancho: 50, titulo: 'Bajo el nivel 1', detalle: 'Solo sueldo base' },
    { clase: 'n1', ancho: 22, titulo: 'Nivel 1', detalle: 'Comisión 1' },
    { clase: 'n2', ancho: 28, titulo: 'Nivel 2', detalle: 'Comisión 2, o la 1 si no tiene' },
  ];
  return v('niveles',
    v('niveles-pista', zonas.map((z, i) => v(`zona rv-zona--${z.clase}`, '', `flex-basis:${z.ancho}%;${orden(i)}`)).join('')
      + v('niveles-marca', s('marca-texto', 'S/ 100 000'), 'left:50%')
      + v('niveles-marca', s('marca-texto', 'S/ 130 000'), 'left:72%'))
    + v('niveles-leyenda', zonas.map((z) => v(`leyenda rv-leyenda--${z.clase}`, `<strong>${z.titulo}</strong>${s('leyenda-detalle', z.detalle)}`, `flex-basis:${z.ancho}%`)).join(''))
    + v('pie', 'Se paga solo la comisión del nivel alcanzado.'));
}

/** Recargo con tarjeta o crédito Cálidda. */
function recargo() {
  const formas = [['Tarjeta', true], ['Cálidda', true], ['Contado', false], ['Depósito', false]];
  return v('recargo',
    v('recargo-precios',
      v('precio', `${s('precio-etq', 'Precio de lista')}<strong>S/ 30,00</strong>`)
      + v('flecha', s('flecha-pct', '+ 5 %'))
      + v('precio rv-precio--destacado', `${s('precio-etq', 'Precio real')}<strong>S/ 31,50</strong>`))
    + v('chips', formas.map(([n, si], i) => s(`chip rv-chip--${si ? 'si' : 'no'}`, `${s('chip-n', n)}${si ? '+ 5 %' : 'Sin recargo'}`, orden(i))).join('')));
}

/** El sobreprecio se compensa entre los productos de una compra; si queda negativo, se descuenta. */
function sobreprecio() {
  const fila = (signo, monto, texto, ancho, i) => v(`sp-fila rv-sp--${signo}`,
    s('sp-texto', texto) + v('sp-pista', v('sp-barra', '', `width:${ancho}%;${orden(i)}`)) + s('sp-monto', monto));
  return v('sp',
    fila('mas', '+ S/ 300', 'Productos sobre el precio real', 100, 0)
    + fila('menos', '− S/ 150', 'Un producto más barato y un obsequio', 50, 1)
    + v('sp-total', `${s('sp-texto', '<strong>Saldo a favor</strong>')}${s('sp-ok', 'Sin descuento')}${s('sp-monto', '<strong>+ S/ 150</strong>')}`))
    + v('pie', 'Si la compra queda en contra, se descuenta al vendedor.');
}

/** Del total de comisiones al total a pagar, en cascada. */
function cascada() {
  // [concepto, desde %, hasta %, tipo, monto]
  const pasos = [
    ['Comisiones', 0, 100, 'suma', 'S/ 1 000'],
    ['Tarjeta Provis, hasta S/ 500', 70, 100, 'resta', '− S/ 300'],
    ['Subtotal', 0, 70, 'sub', 'S/ 700'],
    ['Retención del 50 %', 35, 70, 'retiene', '− S/ 350'],
    ['Sobreprecio sin compensar', 33, 35, 'resta', '− S/ 20'],
    ['Celular, anulados, préstamo', 28, 33, 'resta', '− S/ 50'],
    ['Total a pagar', 0, 28, 'total', 'S/ 280'],
  ];
  return v('cascada', pasos.map(([n, d, h, t, m], i) => v(`cas-fila rv-cas--${t}`,
    s('cas-nombre', n)
    + v('cas-pista', v('cas-barra', '', `left:${d}%;width:${h - d}%;${orden(i)}`))
    + s('cas-monto', m))).join(''));
}

/** Nota de crédito de una venta de otro periodo. */
function notaCredito() {
  return v('nc',
    v('nc-tarjeta', `${s('nc-mes', 'Agosto')}<strong>Venta de 10 pegamentos</strong>${s('nc-dato', 'Alcanzó el nivel 2 y cobró la Comisión 2')}${s('nc-monto rv-nc-monto--mas', '+ S/ 40')}`, orden(0))
    + v('nc-flecha', '')
    + v('nc-tarjeta rv-nc-tarjeta--resta', `${s('nc-mes', 'Setiembre')}<strong>Devolución de los 10</strong>${s('nc-dato', 'Se resta con la Comisión 2 de agosto')}${s('nc-monto rv-nc-monto--menos', '− S/ 40')}`, orden(1)));
}

/** Cuota proporcional a los días trabajados. */
function cuotaProporcional() {
  const dias = Array.from({ length: 31 }, (_, i) => s(`dia${i < 20 ? ' rv-dia--si' : ''}`, '', orden(i))).join('');
  return v('prop',
    v('dias', dias)
    + v('prop-leyenda', `${s('prop-si', '20 días trabajados')}${s('prop-no', '11 de vacaciones')}`)
    + v('prop-cuenta', `<span>S/ 100 000</span>${s('prop-op', '× 20 ÷ 31')}${s('prop-op', '=')}<strong>S/ 64 516</strong>`));
}

/** Provis: tope de la tarjeta y momento en que sale del total. */
function provis() {
  return v('provis',
    v('provis-pista', v('provis-barra', '', `width:64%;${orden(0)}`) + v('provis-tope', s('marca-texto', 'Máximo S/ 500')))
    + v('provis-leyenda', `${s('provis-uso', 'Comisión Provis de S/ 320')}${s('provis-dato', 'Se resta antes de la retención')}`)
    + v('pie', 'Celular, facturas anuladas y préstamo se restan después de la retención.'));
}

export const VISUALES = { escalones, niveles, recargo, sobreprecio, cascada, notaCredito, cuotaProporcional, provis };

/** HTML de la burbuja: el texto y, si el paso la tiene, su ilustración. */
export function contenidoPaso(paso) {
  const texto = `<p class="rv-texto">${paso.texto}</p>`;
  const visual = paso.visual && VISUALES[paso.visual] ? `<div class="rv">${VISUALES[paso.visual]()}</div>` : '';
  return texto + visual;
}

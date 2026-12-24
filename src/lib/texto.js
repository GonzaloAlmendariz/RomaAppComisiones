/** Ancho estimado de un texto: las mayúsculas y cifras son más anchas que las minúsculas. */
function anchoEstimado(texto, letraPx) {
  let ancho = 0;
  for (const ch of texto) ancho += letraPx * (ch === ' ' ? 0.3 : /[A-ZÁÉÍÓÚÑ0-9]/.test(ch) ? 0.68 : 0.52);
  return ancho;
}

/** Parte un texto en líneas que caben en un ancho, estimando el ancho de cada letra. */
export function partirEnLineas(texto, anchoPx, letraPx) {
  const lineas = [];
  for (const palabra of String(texto).split(/\s+/).filter(Boolean)) {
    const ultima = lineas.at(-1);
    if (ultima && anchoEstimado(`${ultima} ${palabra}`, letraPx) <= anchoPx) lineas[lineas.length - 1] = `${ultima} ${palabra}`;
    else lineas.push(palabra);
  }
  return lineas;
}

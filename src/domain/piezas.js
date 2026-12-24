// Conversión de cantidades a piezas: cuántas unidades vale cada pieza y cuántas
// piezas le tocan a cada grupo. Sin interfaz.

/** Menor valor «redondo» (1, 2 o 5 por potencia de 10) que deja el total en «tope» piezas o menos. */
export function valorDePieza(total, tope) {
  if (!(total > 0) || !(tope > 0)) return 1;
  const minimo = total / tope;
  if (minimo <= 1) return 1;
  const potencia = 10 ** Math.floor(Math.log10(minimo));
  return [1, 2, 5, 10].map((n) => n * potencia).find((v) => v >= minimo - 1e-9);
}

/** Marcas de un eje que empieza en cero, a pasos redondos. «cubrir» agrega la marca que deja dentro el valor mayor. */
export function marcasDeEje(max, { partes = 5, cubrir = false } = {}) {
  const paso = valorDePieza(max, partes);
  const n = Math.max(1, cubrir ? Math.ceil(max / paso - 1e-9) : Math.floor(max / paso + 1e-9));
  return Array.from({ length: n + 1 }, (_, i) => i * paso);
}

/** Reparte piezas por grupo: suma exacta, y todo grupo con valor tiene al menos una. */
export function repartirPiezas(valores, valor) {
  const total = valores.reduce((a, v) => a + v, 0);
  const objetivo = Math.max(Math.ceil(total / valor), valores.filter((v) => v > 0).length);
  const piezas = valores.map((v) => (v > 0 ? Math.max(1, Math.floor(v / valor)) : 0));
  const resto = valores.map((v, i) => [v / valor - piezas[i], i]).sort((a, b) => b[0] - a[0]);
  // Las piezas mínimas de los grupos chicos se descuentan del grupo más grande.
  let sobra = piezas.reduce((a, v) => a + v, 0) - objetivo;
  for (; sobra > 0; sobra -= 1) piezas[piezas.indexOf(Math.max(...piezas))] -= 1;
  let falta = objetivo - piezas.reduce((a, v) => a + v, 0);
  for (let k = 0; falta > 0; k = (k + 1) % resto.length) { if (valores[resto[k][1]] > 0) { piezas[resto[k][1]] += 1; falta -= 1; } }
  return piezas;
}

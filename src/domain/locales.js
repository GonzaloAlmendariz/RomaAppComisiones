// Locales (tiendas) y su relación con los vendedores. El local no interviene en el cálculo de la comisión.
// datos.locales: [{ id, nombre, puntos }]. «puntos» son los nombres con que SIEERP lo escribe en PUNTO_DE_VENTA.
// Cada vendedor guarda los suyos en vendedor.locales: [id]. Funciones puras.

export const localesDe = (datos) => datos.locales ?? [];

/** El mismo punto de venta puede llegar con otras mayúsculas, tildes o espacios. */
export const clavePunto = (texto) => String(texto ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ').trim().toUpperCase();

export const localesDelVendedor = (vendedor, locales) => locales.filter((l) => vendedor?.locales?.includes(l.id));

export const vendedoresDelLocal = (id, vendedores) => vendedores.filter((v) => v.locales?.includes(id));

/** Ids elegidos que existen, sin repetir y en el orden de la lista de locales. */
export const idsValidos = (ids, locales) => locales.filter((l) => ids.includes(l.id)).map((l) => l.id);

export function nuevoIdLocal(locales) {
  const ultimo = Math.max(0, ...locales.map((l) => Number(/^local-(\d+)$/.exec(l.id)?.[1] ?? 0)));
  return `local-${ultimo + 1}`;
}

/** Miles de ventas repiten unos pocos nombres: cada uno se normaliza una vez. */
function lectorDeClaves() {
  const leidas = new Map();
  return (texto) => {
    if (!leidas.has(texto)) leidas.set(texto, clavePunto(texto));
    return leidas.get(texto);
  };
}

/** Puntos de venta que figuran en las ventas cargadas: [{ clave, punto, ventas }], del que tiene más al que tiene menos. */
export function puntosDeVenta(periodos) {
  const claveDe = lectorDeClaves();
  const m = new Map();
  for (const p of periodos) {
    for (const l of p.lineas) {
      const clave = claveDe(l.puntoVenta);
      if (!clave) continue;
      const x = m.get(clave);
      if (x) x.ventas += 1; else m.set(clave, { clave, punto: l.puntoVenta, ventas: 1 });
    }
  }
  return [...m.values()].sort((a, b) => b.ventas - a.ventas || a.clave.localeCompare(b.clave));
}

/** Clave del punto de venta → local que lo tiene. */
export const localPorPunto = (locales) => new Map(locales.flatMap((l) => (l.puntos ?? []).map((p) => [clavePunto(p), l])));

/**
 * Dónde vendió cada vendedor, según el periodo más reciente en que tiene ventas con punto de venta.
 * @returns Map(código → { periodo, total, porPunto: Map(clave → ventas) })
 */
export function ventasPorPunto(periodos) {
  const claveDe = lectorDeClaves();
  const r = new Map();
  for (const p of [...periodos].sort((a, b) => b.id.localeCompare(a.id))) {
    for (const l of p.lineas) {
      const clave = claveDe(l.puntoVenta);
      if (!clave) continue;
      let x = r.get(l.codigoVendedor);
      if (!x) { x = { periodo: p.id, total: 0, porPunto: new Map() }; r.set(l.codigoVendedor, x); }
      if (x.periodo !== p.id) continue;
      x.total += 1;
      x.porPunto.set(clave, (x.porPunto.get(clave) ?? 0) + 1);
    }
  }
  return r;
}

/** Ventas de un vendedor en un local, sumando sus puntos de venta: { ventas, total } o null si no tiene ventas. */
export function ventasEnLocal(deVendedor, local) {
  if (!deVendedor) return null;
  const claves = new Set((local.puntos ?? []).map(clavePunto));
  return { ventas: [...claves].reduce((s, c) => s + (deVendedor.porPunto.get(c) ?? 0), 0), total: deVendedor.total };
}

/**
 * Además de su local principal, a un vendedor se le marca otro si reúne esta parte de sus ventas y esta cantidad.
 * Con menos pueden ser ventas aisladas: se muestran sin marcar, para que se decida.
 */
export const PARTE_HABITUAL = 0.25;
export const VENTAS_HABITUALES = 5;

/**
 * Locales que se pueden registrar y asignar con lo que dicen las ventas. Nada se aplica sin confirmarlo.
 * De un punto de venta sin local se proponen todos sus vendedores. De un local ya registrado, solo los
 * vendedores que todavía no tienen ninguno: lo que ya se eligió no se vuelve a preguntar.
 * @returns {{ clave, punto, ventas, local: object|null, vendedores: { codigo, nombre, ventas, total, sugerido }[] }[]}
 */
export function proponerLocales(datos) {
  const conocidos = localPorPunto(localesDe(datos));
  const porVendedor = ventasPorPunto(datos.periodos);
  const activos = datos.vendedores.filter((v) => v.estado !== 'retirado');
  const grupos = new Map();
  for (const { clave, punto, ventas } of puntosDeVenta(datos.periodos)) {
    const local = conocidos.get(clave) ?? null;
    const id = local?.id ?? clave;
    if (!grupos.has(id)) grupos.set(id, { clave: id, punto, ventas: 0, claves: [], local });
    const g = grupos.get(id);
    g.ventas += ventas;
    g.claves.push(clave);
  }
  const ventasEn = (codigo, claves) => claves.reduce((s, c) => s + (porVendedor.get(codigo)?.porPunto.get(c) ?? 0), 0);
  const principal = new Map(activos.map((v) => [v.codigo, Math.max(0, ...[...grupos.values()].map((g) => ventasEn(v.codigo, g.claves)))]));
  const habitual = (codigo, ventas, total) => ventas === principal.get(codigo) || (ventas >= VENTAS_HABITUALES && ventas / total >= PARTE_HABITUAL);
  return [...grupos.values()].map(({ claves, ...g }) => ({
    ...g,
    vendedores: activos.filter((v) => !g.local || !v.locales?.length).flatMap((v) => {
      const ventas = ventasEn(v.codigo, claves);
      const { total } = porVendedor.get(v.codigo) ?? {};
      return ventas ? [{ codigo: v.codigo, nombre: v.nombre, ventas, total, sugerido: habitual(v.codigo, ventas, total) }] : [];
    }).sort((a, b) => b.ventas - a.ventas || a.codigo.localeCompare(b.codigo)),
  })).filter((g) => !g.local || g.vendedores.some((v) => v.sugerido));
}

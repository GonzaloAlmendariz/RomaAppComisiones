import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

/**
 * Consulta de la dirección (?periodo, ?filtro, ?linea...) con un «Atrás» que cierra primero lo abierto.
 * Abrir un panel o un detalle agrega un paso al historial; cambiar un filtro o pasar a otra venta, no.
 * @param abren claves que abren algo, por ejemplo ['linea', 'editar']
 * @returns [params, cambiar({ clave: valor })]; un valor vacío quita la clave
 */
export function useConsulta(abren = []) {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const navegar = useNavigate();
  const abierto = (p) => abren.some((k) => p.get(k));

  const cambiar = (cambios) => {
    const n = new URLSearchParams(params);
    for (const [k, v] of Object.entries(cambios)) { if (v) n.set(k, v); else n.delete(k); }
    if (n.toString() === params.toString()) return;
    if (!abierto(params) && abierto(n)) { setParams(n, { state: { desde: params.toString() } }); return; }
    // Al cerrar se vuelve al paso anterior, salvo que mientras tanto haya cambiado un filtro.
    if (abierto(params) && !abierto(n) && state?.desde === n.toString()) { navegar(-1); return; }
    setParams(n, { replace: true, state: state?.desde === undefined ? null : { desde: state.desde } });
  };
  return [params, cambiar];
}

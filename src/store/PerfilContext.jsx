import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { memoriaPersonal } from './memoria.js';

// Perfil de quien usa la app en este navegador (nombre, cargo, preferencias).
// Es una comodidad por persona: vive en localStorage, o en la cuenta si es la versión web, y la app funciona sin él.
const CLAVE = 'romaapp:perfil';
const PREDETERMINADO = { nombre: '', cargo: 'responsable', presentacion: true };

export const CARGOS = {
  responsable: 'Responsable de comisiones',
  finanzas: 'Finanzas',
  jefatura: 'Jefatura comercial',
};

function leer() {
  try {
    const guardado = JSON.parse(memoriaPersonal().getItem(CLAVE) ?? 'null');
    return guardado && typeof guardado === 'object' ? { ...PREDETERMINADO, ...guardado } : PREDETERMINADO;
  } catch {
    return PREDETERMINADO;
  }
}

// La bienvenida aparece la primera vez que se abre la app en este navegador.
const CLAVE_BIENVENIDA = 'romaapp:bienvenida';
function bienvenidaPendiente() {
  try { return memoriaPersonal().getItem(CLAVE_BIENVENIDA) !== 'vista'; } catch { return false; }
}

const PerfilCtx = createContext(null);

export function PerfilProvider({ children }) {
  const [perfil, setPerfil] = useState(leer);
  const [bienvenidaAbierta, setBienvenidaAbierta] = useState(bienvenidaPendiente);
  const abrirBienvenida = useCallback(() => setBienvenidaAbierta(true), []);
  const cerrarBienvenida = useCallback(() => {
    setBienvenidaAbierta(false);
    try { memoriaPersonal().setItem(CLAVE_BIENVENIDA, 'vista'); } catch { /* sin almacenamiento */ }
  }, []);
  const guardar = useCallback((cambios) => {
    setPerfil((p) => {
      const nuevo = { ...p, ...cambios, nombre: String(cambios.nombre ?? p.nombre).trim().slice(0, 60) };
      try { memoriaPersonal().setItem(CLAVE, JSON.stringify(nuevo)); } catch { /* sin almacenamiento: queda en memoria */ }
      return nuevo;
    });
  }, []);
  /** El de una copia solo completa un perfil sin nombre: en otro equipo, o tras borrarse los datos de la app. */
  const reponer = useCallback((copiado) => {
    if (!perfil.nombre && copiado?.nombre) guardar({ nombre: copiado.nombre, cargo: CARGOS[copiado.cargo] ? copiado.cargo : perfil.cargo });
  }, [perfil, guardar]);
  const valor = useMemo(() => ({ perfil, guardar, reponer, bienvenidaAbierta, abrirBienvenida, cerrarBienvenida }), [perfil, guardar, reponer, bienvenidaAbierta, abrirBienvenida, cerrarBienvenida]);
  return <PerfilCtx.Provider value={valor}>{children}</PerfilCtx.Provider>;
}

export function usePerfil() {
  const v = useContext(PerfilCtx);
  if (!v) throw new Error('usePerfil fuera de PerfilProvider');
  return v;
}

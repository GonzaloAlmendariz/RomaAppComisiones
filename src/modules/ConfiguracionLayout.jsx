import { NavLink, Outlet, useSearchParams } from 'react-router-dom';
import { motion } from 'motion/react';
import { pestanasDe } from '../navigation.js';
import { useDatos } from '../store/DatosContext.jsx';
import { PageHeader } from '../ui/ui.jsx';

// Configuración: una sola entrada del menú con pestañas (vendedores, locales, reglas, datos, perfil).
// Cada pestaña es un enlace, así que cada una tiene su dirección y se puede compartir.
export default function ConfiguracionLayout() {
  const [params] = useSearchParams();
  const periodo = params.get('periodo');
  const { enLinea } = useDatos();
  return (
    <div className="pagina pagina--workbench">
      <PageHeader titulo="Configuración" antetitulo="Ajustes de la app y del cálculo" />
      <nav className="pestanas" aria-label="Secciones de configuración" data-recorrido="pestanas-config">
        {pestanasDe('configuracion', { web: Boolean(enLinea) }).filter((m) => m.id !== 'perfil' || !enLinea?.soporte).map((m) => (
            <NavLink key={m.id} to={periodo ? `${m.ruta}?periodo=${periodo}` : m.ruta} className="pestana pestana--enlace">
              {({ isActive }) => (
                <>
                  <span>{m.nombre}</span>
                  {isActive && <motion.span layoutId="pestana-configuracion" className="pestana__raya" aria-hidden="true" />}
                </>
              )}
            </NavLink>
        ))}
      </nav>
      <div className="config__contenido">
        <Outlet />
      </div>
    </div>
  );
}

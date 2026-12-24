import { useEffect, useState } from 'react';
import { bienvenida } from '../domain/saludo.js';
import { Marca } from './Marca.jsx';

// Presentación de entrada: una vez por sesión, breve y con salto por clic o tecla.
// Animaciones en CSS (fuera del hilo principal). Con «reducir movimiento» no se muestra.
const CLAVE_SESION = 'romaapp:presentacion-vista';

function yaVista() {
  try { return sessionStorage.getItem(CLAVE_SESION) === '1'; } catch { return false; }
}
function marcarVista() {
  try { sessionStorage.setItem(CLAVE_SESION, '1'); } catch { /* sin almacenamiento */ }
}
const sinMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function Presentacion({ nombre, activa }) {
  // Si la app se abre con la bienvenida, la presentación se da por vista en esta sesión.
  const [fase, setFase] = useState(() => (activa && !yaVista() && !sinMovimiento() ? 'entrando' : 'fin'));

  useEffect(() => {
    marcarVista();
    if (fase === 'fin') return undefined;
    const saltar = () => setFase('saliendo');
    window.addEventListener('keydown', saltar);
    const t = setTimeout(saltar, 1900);
    return () => { window.removeEventListener('keydown', saltar); clearTimeout(t); };
  }, [fase]);

  if (fase === 'fin') return null;
  return (
    <div className={`presentacion presentacion--${fase}`} role="presentation" onClick={() => setFase('saliendo')}
      onAnimationEnd={(e) => { if (e.target === e.currentTarget && fase === 'saliendo') setFase('fin'); }}>
      <div className="presentacion__contenido">
        <Marca className="presentacion__marca" animada />
        <p className="presentacion__nombre">RomaApp</p>
        <p className="presentacion__saludo">{bienvenida(nombre)}</p>
      </div>
      <p className="presentacion__pista">Presiona cualquier tecla para continuar</p>
    </div>
  );
}

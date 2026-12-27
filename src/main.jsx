import { createRoot } from 'react-dom/client';
import '@fontsource-variable/familjen-grotesk';
import './styles/tokens.css';
import './styles/base.css';
import './styles/identidad.css';
import './styles/orden.css';
import './styles/caso.css';
import './styles/hoja.css';
import './styles/ancho.css';
import './styles/movimiento.css';
import './styles/ingreso.css';

// La app instalada y la web son la misma. La web pide ingresar antes y guarda también en línea.
const raiz = createRoot(document.getElementById('root'));
if (import.meta.env.MODE === 'web') (await import('./nube/entrada.jsx')).entrar(raiz);
else (await import('./arranque.jsx')).montar(raiz);

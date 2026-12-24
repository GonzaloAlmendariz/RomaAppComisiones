import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import App from './App.jsx';
import { abrirDatos, DatosProvider } from './store/DatosContext.jsx';
import { PracticaProvider } from './store/PracticaContext.jsx';
import { PerfilProvider } from './store/PerfilContext.jsx';
import { ErrorDeDatos, LimiteDeError } from './ui/ErrorDeDatos.jsx';
import '@fontsource-variable/familjen-grotesk';
import './styles/tokens.css';
import './styles/base.css';
import './styles/identidad.css';
import './styles/orden.css';
import './styles/caso.css';
import './styles/ancho.css';
import './styles/movimiento.css';

const inicial = await abrirDatos().catch((error) => {
  console.error(error);
  return { falla: 'acceso' };
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MotionConfig reducedMotion="user" transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}>
      <BrowserRouter>
        <PerfilProvider>
          {inicial.falla ? <ErrorDeDatos motivo={inicial.falla} onRestaurar={inicial.restaurar} /> : (
            <LimiteDeError respaldo={<ErrorDeDatos motivo="danado" onRestaurar={inicial.restaurar} />}>
              <DatosProvider inicial={inicial}>
                <PracticaProvider>
                  <App />
                </PracticaProvider>
              </DatosProvider>
            </LimiteDeError>
          )}
        </PerfilProvider>
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);

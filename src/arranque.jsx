import { StrictMode } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import App from './App.jsx';
import { abrirDatos, DatosProvider } from './store/DatosContext.jsx';
import { PracticaProvider } from './store/PracticaContext.jsx';
import { PerfilProvider } from './store/PerfilContext.jsx';
import { ErrorDeDatos, LimiteDeError } from './ui/ErrorDeDatos.jsx';

/** Abre los datos y dibuja la app. opciones: { almacen, enLinea } en la versión web. */
export async function montar(raiz, opciones) {
  const inicial = await abrirDatos(opciones).catch((error) => {
    console.error(error);
    return { falla: 'acceso' };
  });
  raiz.render(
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
}

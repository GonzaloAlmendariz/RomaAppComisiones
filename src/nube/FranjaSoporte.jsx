import { useState } from 'react';
import { Link } from 'react-router-dom';
import { plural } from '../lib/formato.js';
import { IconClave } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useEnLinea, usePeriodo } from '../store/DatosContext.jsx';
import { Boton } from '../ui/ui.jsx';
import { textoDeError } from './errores.js';
import { useProblemas } from './useProblemas.js';

/** Acceso de soporte: dice en todas las pantallas si lo que se haga se guarda. */
export default function FranjaSoporte() {
  const { soloLectura, probando, permitirCambios } = useEnLinea();
  const { idPeriodo } = usePeriodo();
  const porResolver = (useProblemas().lista ?? []).filter((p) => p.estado === 'por-resolver').length;
  const [falla, setFalla] = useState('');
  const cambiar = () => {
    if (soloLectura && !window.confirm('Los cambios que hagas se guardarán en los datos reales y quedarán en el historial como "Soporte". ¿Permitir cambios?')) return;
    permitirCambios(soloLectura).catch((e) => setFalla(textoDeError(e)));
  };
  return (
    <aside className="franja-practica" aria-label="Acceso de soporte">
      <IconClave className="icono" aria-hidden="true" />
      <p className="franja-practica__texto">
        <strong>{soloLectura ? 'Acceso de soporte, solo para ver.' : 'Acceso de soporte con cambios permitidos.'}</strong>{' '}
        {falla || (!soloLectura ? 'Lo que hagas se guarda en los datos reales.' : probando ? 'Hay cambios de prueba en esta ventana. No se guardan.' : 'Puedes hacer pruebas, no se guardan.')}
        {porResolver > 0 && <>{' '}<Link className="franja-soporte__problemas" to={rutaDe('acceso', { periodo: idPeriodo })}>{plural(porResolver, 'problema por resolver', 'problemas por resolver')}</Link></>}
      </p>
      <div className="franja-practica__acciones">
        {probando && <Boton variante="fantasma" onClick={() => window.location.reload()}>Volver a los datos guardados</Boton>}
        <Boton onClick={cambiar}>{soloLectura ? 'Permitir cambios' : 'Volver a solo ver'}</Boton>
      </div>
    </aside>
  );
}

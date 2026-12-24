import { useId, useState } from 'react';
import { Envoltura, CampoTexto } from '../ui/formulario.jsx';
import { Marca } from '../ui/Marca.jsx';
import { Boton } from '../ui/ui.jsx';
import { errorDeDni } from './cripto.js';
import { textoDeError } from './errores.js';

function CampoClave({ etiqueta, valor, onCambio, error, ...props }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <Envoltura id={id} etiqueta={etiqueta} error={error}>
      <span className={error ? 'campo__control campo__control--error' : 'campo__control'}>
        <input id={id} className="campo__texto" type={visible ? 'text' : 'password'} value={valor} onChange={(e) => onCambio(e.target.value)}
          autoComplete="current-password" autoCapitalize="none" spellCheck={false} aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined} {...props} />
        <button type="button" className="ingreso__ver" aria-pressed={visible} aria-label={`Mostrar ${etiqueta.toLowerCase()}`} onClick={() => setVisible((v) => !v)}>{visible ? 'Ocultar' : 'Mostrar'}</button>
      </span>
    </Envoltura>
  );
}

const AVISOS = {
  falla: ['No se pudo abrir la app', 'Los datos no se modificaron. Cierra las otras ventanas de la app y vuelve a intentarlo.'],
  'sin-conexion': ['Sin conexión', 'La primera vez en esta laptop hace falta internet.'],
  'sin-accesos': ['Ingreso sin configurar', 'Falta definir los DNI permitidos y sus claves. Lo hace quien publicó la app.'],
};

function Marco({ children }) {
  return (
    <main className="ingreso">
      <div className="ingreso__marca">
        <Marca className="ingreso__logo" />
        <p><strong>RomaApp</strong><span>Comisiones de ventas</span></p>
      </div>
      <div className="ingreso__tarjeta">{children}</div>
    </main>
  );
}

/** Pantallas previas a la app. paso: 'ingreso' | 'sin-accesos' | 'sin-conexion' | 'abriendo' | 'falla'. */
export function Ingreso({ paso, sinConexion, cuenta, onEntrar }) {
  const [v, setV] = useState({ dni: '', clave: '' });
  const [mostrar, setMostrar] = useState(false);
  const [falla, setFalla] = useState('');
  const [enCurso, setEnCurso] = useState(false);

  if (paso === 'abriendo') return <Marco><p role="status" aria-busy="true">Abriendo los datos</p></Marco>;
  if (AVISOS[paso]) {
    return (
      <Marco>
        <h1>{AVISOS[paso][0]}</h1>
        <p>{AVISOS[paso][1]}</p>
        <Boton variante="primario" onClick={() => window.location.reload()}>Reintentar</Boton>
      </Marco>
    );
  }
  const errores = { dni: errorDeDni(v.dni) ?? undefined, clave: v.clave ? undefined : 'Falta la clave' };
  const poner = (campo) => (valor) => { setV((x) => ({ ...x, [campo]: valor })); setFalla(''); };
  const error = (campo) => (mostrar ? errores[campo] : undefined);

  const enviar = async (e) => {
    e.preventDefault();
    if (enCurso) return;
    const malo = ['dni', 'clave'].find((c) => errores[c]);
    if (malo) { setMostrar(true); e.currentTarget.querySelector(`[name="${malo}"]`)?.focus(); return; }
    setEnCurso(true);
    setFalla('');
    try { onEntrar(await cuenta.entrar(v)); return; } catch (e2) { setFalla(textoDeError(e2)); }
    setEnCurso(false);
  };

  return (
    <Marco>
      <h1>Ingreso</h1>
      {sinConexion && <p role="status">Sin conexión. Se puede ingresar y trabajar en esta laptop, y los cambios se envían después.</p>}
      <form className="ingreso__campos" onSubmit={enviar} noValidate>
        <CampoTexto name="dni" etiqueta="DNI" valor={v.dni} onCambio={poner('dni')} error={error('dni')} autoComplete="username" inputMode="numeric" maxLength={14} autoFocus />
        <CampoClave name="clave" etiqueta="Clave" valor={v.clave} onCambio={poner('clave')} error={error('clave')} />
        {falla && <p className="error" role="alert">{falla}</p>}
        <Boton type="submit" variante="primario" aria-busy={enCurso}>{enCurso ? 'Ingresando' : 'Ingresar'}</Boton>
      </form>
    </Marco>
  );
}

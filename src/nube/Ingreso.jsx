import { useId, useState } from 'react';
import { Envoltura, CampoTexto } from '../ui/formulario.jsx';
import { Marca } from '../ui/Marca.jsx';
import { Boton } from '../ui/ui.jsx';
import { errorDeClave, LARGO_CLAVE, normalizarCodigo, normalizarDni } from './cripto.js';
import { textoDeError } from './errores.js';

const errorDeDni = (dni) => (/^[0-9A-Z]{8,12}$/.test(normalizarDni(dni)) ? undefined : 'El DNI tiene 8 dígitos. Un carné de extranjería, 9');
const errorDeCodigo = (c) => (normalizarCodigo(c) ? undefined : 'El código tiene 25 letras y números, en cinco grupos');

export function CampoClave({ etiqueta, valor, onCambio, error, ayuda, nueva = false, mostrada = false, ...props }) {
  const id = useId();
  const [visible, setVisible] = useState(mostrada);
  return (
    <Envoltura id={id} etiqueta={etiqueta} error={error} ayuda={ayuda}>
      <span className={error ? 'campo__control campo__control--error' : 'campo__control'}>
        <input id={id} className="campo__texto" type={visible ? 'text' : 'password'} value={valor} onChange={(e) => onCambio(e.target.value)}
          autoComplete={nueva ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false} aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : ayuda ? `${id}-ayuda` : undefined} {...props} />
        <button type="button" className="ingreso__ver" aria-pressed={visible} aria-label={`Mostrar ${etiqueta.toLowerCase()}`} onClick={() => setVisible((v) => !v)}>{visible ? 'Ocultar' : 'Mostrar'}</button>
      </span>
    </Envoltura>
  );
}

const PASOS = {
  ingreso: { titulo: 'Ingreso', campos: ['dni', 'clave'], boton: 'Ingresar', enCurso: 'Ingresando' },
  olvido: {
    titulo: 'Cambio de clave', campos: ['dni', 'codigo', 'nueva'], boton: 'Cambiar clave', enCurso: 'Cambiando la clave',
    texto: 'Hace falta el código de recuperación. Lo tiene quien publicó la app.',
  },
  alta: {
    titulo: 'Creación de la cuenta', campos: ['dni', 'nueva'], boton: 'Crear cuenta', enCurso: 'Creando la cuenta',
    texto: 'Con el DNI y esta clave se ingresa desde cualquier laptop.',
  },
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

/** Pantallas previas a la app. paso: 'ingreso' | 'alta' | 'sin-conexion' | 'abriendo' | 'falla'. */
export function Ingreso({ paso: inicial, sinConexion, cuenta, codigoDeAlta = '', onEntrar }) {
  const [paso, setPaso] = useState(inicial);
  const [v, setV] = useState({ dni: '', clave: '', codigo: codigoDeAlta, nueva: '' });
  const [mostrar, setMostrar] = useState(false);
  const [falla, setFalla] = useState('');
  const [enCurso, setEnCurso] = useState(false);

  if (paso === 'abriendo') return <Marco><p role="status" aria-busy="true">Abriendo los datos</p></Marco>;
  if (paso === 'sin-conexion' || paso === 'falla') {
    return (
      <Marco>
        <h1>{paso === 'falla' ? 'No se pudo abrir la app' : 'Sin conexión'}</h1>
        <p>{paso === 'falla' ? 'Los datos no se modificaron. Cierra las otras ventanas de la app y vuelve a intentarlo.' : 'La primera vez en esta laptop hace falta internet.'}</p>
        <Boton variante="primario" onClick={() => window.location.reload()}>Reintentar</Boton>
      </Marco>
    );
  }
  const { titulo, texto, boton, enCurso: textoEnCurso } = PASOS[paso];
  // El enlace que entrega la publicación trae el código. Sin él, hay que escribirlo.
  const campos = paso === 'alta' && !codigoDeAlta ? ['codigo', ...PASOS.alta.campos] : PASOS[paso].campos;
  const errores = {
    dni: errorDeDni(v.dni),
    clave: v.clave ? undefined : 'Falta la clave',
    codigo: errorDeCodigo(v.codigo),
    nueva: errorDeClave(v.nueva, v.dni) ?? undefined,
  };
  const poner = (campo) => (valor) => { setV((x) => ({ ...x, [campo]: valor })); setFalla(''); };
  const ir = (a) => { setPaso(a); setMostrar(false); setFalla(''); };
  const error = (campo) => (mostrar ? errores[campo] : undefined);

  const enviar = async (e) => {
    e.preventDefault();
    if (enCurso) return;
    const malo = campos.find((c) => errores[c]);
    if (malo) { setMostrar(true); e.currentTarget.querySelector(`[name="${malo}"]`)?.focus(); return; }
    setEnCurso(true);
    setFalla('');
    try {
      if (paso === 'alta') onEntrar(await cuenta.crear({ codigo: v.codigo, dni: v.dni, clave: v.nueva }));
      else if (paso === 'olvido') onEntrar(await cuenta.reponerClave({ dni: v.dni, codigo: v.codigo, clave: v.nueva }));
      else onEntrar(await cuenta.entrar(v));
      return;
    } catch (e2) { setFalla(textoDeError(e2, paso)); }
    setEnCurso(false);
  };

  return (
    <Marco>
      <h1>{titulo}</h1>
      {texto && <p>{texto}</p>}
      {sinConexion && paso === 'ingreso' && <p role="status">Sin conexión. Se puede ingresar y trabajar en esta laptop, y los cambios se envían después.</p>}
      <form className="ingreso__campos" onSubmit={enviar} noValidate key={paso}>
        <CampoTexto name="dni" etiqueta="DNI" valor={v.dni} onCambio={poner('dni')} error={error('dni')} autoComplete="username" inputMode="numeric" maxLength={14} autoFocus={!v.dni} />
        {campos.includes('codigo') && <CampoTexto name="codigo" etiqueta="Código de recuperación" valor={v.codigo} onCambio={poner('codigo')} error={error('codigo')} autoComplete="off" spellCheck={false} autoFocus={Boolean(v.dni)} />}
        {campos.includes('clave') && <CampoClave name="clave" etiqueta="Clave" valor={v.clave} onCambio={poner('clave')} error={error('clave')} autoFocus={Boolean(v.dni)} />}
        {campos.includes('nueva') && <CampoClave name="nueva" nueva mostrada etiqueta="Clave nueva" ayuda={`Mínimo ${LARGO_CLAVE} caracteres, con letras`} valor={v.nueva} onCambio={poner('nueva')} error={error('nueva')} />}
        {falla && <p className="error" role="alert">{falla}</p>}
        <Boton type="submit" variante="primario" aria-busy={enCurso}>{enCurso ? textoEnCurso : boton}</Boton>
      </form>
      {paso === 'ingreso' && !sinConexion && <button type="button" className="ingreso__enlace" onClick={() => ir('olvido')}>Olvidé la clave</button>}
      {paso === 'olvido' && <button type="button" className="ingreso__enlace" onClick={() => ir('ingreso')}>Volver al ingreso</button>}
    </Marco>
  );
}

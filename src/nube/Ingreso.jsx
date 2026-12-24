import { useId, useState } from 'react';
import { Envoltura, CampoTexto } from '../ui/formulario.jsx';
import { Marca } from '../ui/Marca.jsx';
import { Boton } from '../ui/ui.jsx';
import { CodigoImpreso } from './CodigoImpreso.jsx';
import { errorDeClave, LARGO_CLAVE, normalizarCodigo, normalizarDni } from './cripto.js';
import { textoDeError } from './errores.js';

const errorDeDni = (dni) => (/^[0-9A-Z]{8,12}$/.test(normalizarDni(dni)) ? undefined : 'El DNI tiene 8 dígitos. Un carné de extranjería, 9');
const errorDeCodigo = (c) => (normalizarCodigo(c) ? undefined : 'El código tiene 25 letras y números, en cinco grupos');

export function CampoClave({ etiqueta, valor, onCambio, error, nueva = false, ...props }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <Envoltura id={id} etiqueta={etiqueta} error={error}>
      <span className={error ? 'campo__control campo__control--error' : 'campo__control'}>
        <input id={id} className="campo__texto" type={visible ? 'text' : 'password'} value={valor} onChange={(e) => onCambio(e.target.value)}
          autoComplete={nueva ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false} aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined} {...props} />
        <button type="button" className="ingreso__ver" aria-pressed={visible} aria-label={`Mostrar ${etiqueta.toLowerCase()}`} onClick={() => setVisible((v) => !v)}>{visible ? 'Ocultar' : 'Mostrar'}</button>
      </span>
    </Envoltura>
  );
}

const PASOS = {
  ingreso: { titulo: 'Ingreso', campos: ['dni', 'clave'], boton: 'Ingresar', enCurso: 'Ingresando' },
  laptop: {
    titulo: 'Autorización de esta laptop', campos: ['dni', 'codigo', 'equipo'], boton: 'Autorizar laptop', enCurso: 'Autorizando',
    texto: 'Se hace una sola vez en cada laptop, con el código de autorización impreso. Después basta con el DNI y la clave.',
  },
  olvido: {
    titulo: 'Cambio de clave', campos: ['dni', 'codigo', 'nueva', 'repetida'], boton: 'Cambiar clave', enCurso: 'Cambiando la clave',
    texto: 'Con el código de autorización impreso se crea una clave nueva. La anterior deja de servir en las dos laptops.',
  },
  alta: {
    titulo: 'Creación de la cuenta', campos: ['alta', 'dni', 'nueva', 'repetida', 'equipo'], boton: 'Crear cuenta', enCurso: 'Creando la cuenta',
    texto: 'Se hace una sola vez, con el código que se generó al publicar la app.',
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

/** Pantallas previas a la app. paso: 'ingreso' | 'laptop' | 'alta' | 'sin-conexion' | 'abriendo' | 'falla'. */
export function Ingreso({ paso: inicial, sinConexion, cuenta, onEntrar }) {
  const [paso, setPaso] = useState(inicial);
  const [v, setV] = useState({ dni: '', clave: '', codigo: '', alta: '', nueva: '', repetida: '', equipo: 'Laptop del trabajo' });
  const [mostrar, setMostrar] = useState(false);
  const [falla, setFalla] = useState('');
  const [enCurso, setEnCurso] = useState(false);
  const [creada, setCreada] = useState(null);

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
  if (creada) {
    return (
      <Marco>
        <h1>Código de autorización</h1>
        <CodigoImpreso codigo={creada.codigo} accion="Continuar" onListo={() => onEntrar(creada.llave)} />
      </Marco>
    );
  }

  const { titulo, texto, campos, boton, enCurso: textoEnCurso } = PASOS[paso];
  const errores = {
    dni: errorDeDni(v.dni),
    clave: v.clave ? undefined : 'Falta la clave',
    codigo: errorDeCodigo(v.codigo),
    alta: errorDeCodigo(v.alta),
    nueva: errorDeClave(v.nueva, v.dni) ?? undefined,
    repetida: v.repetida === v.nueva ? undefined : 'Las dos claves no son iguales',
    equipo: v.equipo.trim() ? undefined : 'Falta el nombre de la laptop',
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
      if (paso === 'laptop') {
        await cuenta.autorizar({ dni: v.dni, codigo: v.codigo, equipo: v.equipo.trim() });
        ir('ingreso');
      } else if (paso === 'alta') {
        setCreada(await cuenta.crear({ alta: v.alta, dni: v.dni, clave: v.nueva, equipo: v.equipo.trim() }));
      } else {
        onEntrar(paso === 'olvido' ? await cuenta.reponerClave({ dni: v.dni, codigo: v.codigo, clave: v.nueva }) : await cuenta.entrar(v));
        return;
      }
    } catch (e2) { setFalla(textoDeError(e2, paso)); }
    setEnCurso(false);
  };

  return (
    <Marco>
      <h1>{titulo}</h1>
      {texto && <p>{texto}</p>}
      {sinConexion && paso === 'ingreso' && <p role="status">Sin conexión. Se puede ingresar y trabajar en esta laptop, y los cambios se envían después.</p>}
      <form className="ingreso__campos" onSubmit={enviar} noValidate key={paso}>
        {campos.includes('alta') && <CampoTexto name="alta" etiqueta="Código de alta" valor={v.alta} onCambio={poner('alta')} error={error('alta')} autoComplete="off" spellCheck={false} autoFocus />}
        <CampoTexto name="dni" etiqueta="DNI" valor={v.dni} onCambio={poner('dni')} error={error('dni')} autoComplete="username" inputMode="numeric" maxLength={14} autoFocus={!campos.includes('alta') && !v.dni} />
        {campos.includes('codigo') && <CampoTexto name="codigo" etiqueta="Código de autorización" valor={v.codigo} onCambio={poner('codigo')} error={error('codigo')} autoComplete="off" spellCheck={false} autoFocus={Boolean(v.dni)} />}
        {campos.includes('clave') && <CampoClave name="clave" etiqueta="Clave" valor={v.clave} onCambio={poner('clave')} error={error('clave')} autoFocus={Boolean(v.dni)} />}
        {campos.includes('nueva') && (
          <>
            <CampoClave name="nueva" nueva etiqueta="Clave nueva" valor={v.nueva} onCambio={poner('nueva')} error={error('nueva')} />
            <p className="nota">{`Mínimo ${LARGO_CLAVE} caracteres. Cuatro palabras sin relación entre sí son fáciles de recordar.`}</p>
            <CampoClave name="repetida" nueva etiqueta="Clave nueva, otra vez" valor={v.repetida} onCambio={poner('repetida')} error={error('repetida')} />
          </>
        )}
        {campos.includes('equipo') && <CampoTexto name="equipo" etiqueta="Nombre de la laptop" valor={v.equipo} onCambio={poner('equipo')} error={error('equipo')} maxLength={60} autoComplete="off" />}
        {falla && <p className="error" role="alert">{falla}</p>}
        <Boton type="submit" variante="primario" aria-busy={enCurso}>{enCurso ? textoEnCurso : boton}</Boton>
      </form>
      {paso === 'ingreso' && !sinConexion && <button type="button" className="ingreso__enlace" onClick={() => ir('olvido')}>Olvidé la clave</button>}
      {paso === 'olvido' && <button type="button" className="ingreso__enlace" onClick={() => ir('ingreso')}>Volver al ingreso</button>}
    </Marco>
  );
}

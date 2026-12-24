import { useCallback, useEffect, useState } from 'react';
import { fechaHora } from '../lib/formato.js';
import { IconSalir } from '../lib/icons.js';
import { useEnLinea } from '../store/DatosContext.jsx';
import { PanelLateral } from '../ui/formulario.jsx';
import { Boton, DataTable, Region } from '../ui/ui.jsx';
import { CodigoImpreso } from './CodigoImpreso.jsx';
import { errorDeClave, LARGO_CLAVE } from './cripto.js';
import { textoDeError } from './errores.js';
import { CampoClave } from './Ingreso.jsx';

const EVENTOS = {
  'cuenta-creada': 'Cuenta creada', 'laptop-nueva': 'Primer ingreso en una laptop', 'laptop-retirada': 'Laptop retirada', ingreso: 'Ingreso', 'ingreso-fallido': 'Clave equivocada',
  'codigo-equivocado': 'Código equivocado', 'clave-cambiada': 'Clave cambiada', 'codigo-cambiado': 'Código de recuperación cambiado', salida: 'Cierre de sesión',
};
const iso = (ms) => new Date(ms).toISOString();

function PanelClave({ abierto, onCerrar, onHecho }) {
  const { cuenta } = useEnLinea();
  const [v, setV] = useState({ actual: '', nueva: '' });
  const [falla, setFalla] = useState('');
  const [enCurso, setEnCurso] = useState(false);
  const cerrar = () => { setV({ actual: '', nueva: '' }); setFalla(''); onCerrar(); };
  const guardar = async (e) => {
    e.preventDefault();
    const mal = (v.actual ? null : 'Falta la clave actual.') ?? errorDeClave(v.nueva, '');
    if (mal || enCurso) { setFalla(mal ?? ''); return; }
    setEnCurso(true);
    await cuenta.cambiarClave(v).then(() => { cerrar(); onHecho('La clave cambió. En la otra laptop se pedirá la nueva.'); }, (e2) => setFalla(textoDeError(e2)));
    setEnCurso(false);
  };
  const campo = (k) => ({ valor: v[k], onCambio: (x) => { setV((y) => ({ ...y, [k]: x })); setFalla(''); } });
  return (
    <PanelLateral abierto={abierto} onCerrar={cerrar} titulo="Cambiar clave"
      pie={<><Boton onClick={cerrar}>Cancelar</Boton><Boton variante="primario" type="submit" form="cambio-clave">{enCurso ? 'Cambiando la clave' : 'Cambiar clave'}</Boton></>}>
      <form id="cambio-clave" className="formulario-panel" onSubmit={guardar}>
        <CampoClave etiqueta="Clave actual" {...campo('actual')} />
        <CampoClave nueva mostrada etiqueta="Clave nueva" ayuda={`Mínimo ${LARGO_CLAVE} caracteres, con letras`} {...campo('nueva')} />
        {falla && <p className="error" role="alert">{falla}</p>}
      </form>
    </PanelLateral>
  );
}

function PanelCodigo({ abierto, onCerrar, onHecho }) {
  const { cuenta } = useEnLinea();
  const [actual, setActual] = useState('');
  const [codigo, setCodigo] = useState('');
  const [falla, setFalla] = useState('');
  const [enCurso, setEnCurso] = useState(false);
  const cerrar = () => { setActual(''); setCodigo(''); setFalla(''); onCerrar(); };
  const crear = async (e) => {
    e.preventDefault();
    if (!actual) { setFalla('Falta la clave.'); return; }
    if (enCurso) return;
    setEnCurso(true);
    await cuenta.cambiarCodigo({ actual }).then(setCodigo, (e2) => setFalla(textoDeError(e2)));
    setEnCurso(false);
  };
  return (
    <PanelLateral abierto={abierto} onCerrar={cerrar} titulo="Código de recuperación nuevo" hayCambios={Boolean(codigo)}
      pie={codigo ? null : <><Boton onClick={cerrar}>Cancelar</Boton><Boton variante="primario" type="submit" form="cambio-codigo">{enCurso ? 'Creando el código' : 'Crear código'}</Boton></>}>
      {codigo ? <CodigoImpreso codigo={codigo} accion="Terminar" onListo={() => { cerrar(); onHecho('El código de recuperación cambió.'); }} /> : (
        <form id="cambio-codigo" className="formulario-panel" onSubmit={crear}>
          <p>Repone la clave si se olvida. El código anterior deja de servir.</p>
          <CampoClave etiqueta="Clave" valor={actual} onCambio={(x) => { setActual(x); setFalla(''); }} />
          {falla && <p className="error" role="alert">{falla}</p>}
        </form>
      )}
    </PanelLateral>
  );
}

/** Laptops con acceso, clave, código y registro de accesos. */
export default function Acceso() {
  const enLinea = useEnLinea();
  if (!enLinea) return <Region titulo="Acceso"><p>En el mes de práctica no se muestra. Al salir se vuelve a ver.</p></Region>;
  return <AccesoDeLaCuenta enLinea={enLinea} />;
}

function AccesoDeLaCuenta({ enLinea }) {
  const { accesos, retirar, salir } = enLinea;
  const [datos, setDatos] = useState(null);
  const [falla, setFalla] = useState('');
  const [hecho, setHecho] = useState('');
  const [panel, setPanel] = useState('');
  const [saliendo, setSaliendo] = useState(false);
  const traer = useCallback(() => accesos().then((d) => { setDatos(d); setFalla(''); }, (e) => setFalla(textoDeError(e))), [accesos]);
  useEffect(() => { traer(); }, [traer]);

  const quitar = async (e) => {
    if (!window.confirm(`¿Retirar "${e.nombre}"? Se cierra su sesión. Para que no vuelva a ingresar, cambia también la clave.`)) return;
    await retirar(e.id).then(() => setHecho(`Retiraste "${e.nombre}".`), (x) => setFalla(textoDeError(x)));
    traer();
  };
  const listo = (texto) => { setHecho(texto); traer(); };
  const cerrarSesion = async () => { setSaliendo(true); await salir(); setSaliendo(false); };

  return (
    <div className="config__documento">
      <Region titulo="Sesión">
        <p>Se cierra sola después de 30 minutos sin uso. Los cambios quedan guardados.</p>
        {hecho && <p role="status">{hecho}</p>}
        {falla && <p className="error" role="alert">{falla}</p>}
        <div className="formulario__acciones datos__acciones">
          <Boton icono={IconSalir} onClick={cerrarSesion} disabled={saliendo} motivo="Enviando los últimos cambios">Cerrar sesión</Boton>
          <Boton onClick={() => setPanel('clave')}>Cambiar clave</Boton>
          <Boton onClick={() => setPanel('codigo')}>Crear código de recuperación</Boton>
        </div>
      </Region>
      <Region titulo="Laptops con acceso" subtitulo="Si una se pierde, retírala y cambia la clave desde la otra">
        <DataTable etiqueta="Laptops con acceso" filas={datos?.equipos ?? []} vacio={<p role="status">{falla ? 'Se muestran con conexión.' : 'Cargando'}</p>}
          columnas={[
            { id: 'nombre', titulo: 'Laptop', valor: (e) => e.nombre, celda: (e) => (e.actual ? `${e.nombre} (esta)` : e.nombre) },
            { id: 'usado', titulo: 'Último ingreso', valor: (e) => e.usado, celda: (e) => fechaHora(iso(e.usado)) },
            { id: 'accion', titulo: 'Acción', celda: (e) => (e.actual ? null : <Boton onClick={() => quitar(e)}>Retirar</Boton>) },
          ]} />
      </Region>
      <Region titulo="Registro de accesos" subtitulo="Los 200 más recientes. Se conservan más de 2 años">
        <DataTable etiqueta="Registro de accesos" filas={(datos?.registro ?? []).map((r, i) => ({ ...r, id: i }))} vacio={<p role="status">{falla ? 'Se muestra con conexión.' : 'Cargando'}</p>}
          columnas={[
            { id: 'fecha', titulo: 'Fecha', valor: (r) => r.fecha, celda: (r) => fechaHora(iso(r.fecha)) },
            { id: 'evento', titulo: 'Acceso', valor: (r) => EVENTOS[r.evento] ?? r.evento },
            { id: 'equipo', titulo: 'Laptop', valor: (r) => r.equipo || 'Laptop desconocida' },
          ]} />
      </Region>
      <PanelClave abierto={panel === 'clave'} onCerrar={() => setPanel('')} onHecho={listo} />
      <PanelCodigo abierto={panel === 'codigo'} onCerrar={() => setPanel('')} onHecho={listo} />
    </div>
  );
}

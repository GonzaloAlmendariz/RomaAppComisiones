import { useCallback, useEffect, useState } from 'react';
import { fechaHora } from '../lib/formato.js';
import { IconSalir } from '../lib/icons.js';
import { useEnLinea } from '../store/DatosContext.jsx';
import { PanelLateral } from '../ui/formulario.jsx';
import { Boton, DataTable, Region } from '../ui/ui.jsx';
import { CodigoImpreso } from './CodigoImpreso.jsx';
import { errorDeClave } from './cripto.js';
import { textoDeError } from './errores.js';
import { CampoClave } from './Ingreso.jsx';

const EVENTOS = {
  'cuenta-creada': 'Cuenta creada', 'laptop-autorizada': 'Laptop autorizada', 'laptop-retirada': 'Laptop retirada', ingreso: 'Ingreso', 'ingreso-fallido': 'Clave equivocada',
  'codigo-equivocado': 'Código equivocado', 'clave-cambiada': 'Clave cambiada', 'codigo-cambiado': 'Código de autorización cambiado', salida: 'Cierre de sesión',
};
const iso = (ms) => new Date(ms).toISOString();

function PanelClave({ abierto, onCerrar, onHecho }) {
  const { cuenta } = useEnLinea();
  const [v, setV] = useState({ actual: '', nueva: '', repetida: '' });
  const [falla, setFalla] = useState('');
  const [enCurso, setEnCurso] = useState(false);
  const cerrar = () => { setV({ actual: '', nueva: '', repetida: '' }); setFalla(''); onCerrar(); };
  const guardar = async (e) => {
    e.preventDefault();
    const mal = (v.actual ? null : 'Falta la clave actual.') ?? errorDeClave(v.nueva, '') ?? (v.nueva === v.repetida ? null : 'Las dos claves nuevas no son iguales.');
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
        <CampoClave nueva etiqueta="Clave nueva" {...campo('nueva')} />
        <CampoClave nueva etiqueta="Clave nueva, otra vez" {...campo('repetida')} />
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
    <PanelLateral abierto={abierto} onCerrar={cerrar} titulo="Código de autorización nuevo" hayCambios={Boolean(codigo)}
      pie={codigo ? null : <><Boton onClick={cerrar}>Cancelar</Boton><Boton variante="primario" type="submit" form="cambio-codigo">{enCurso ? 'Creando el código' : 'Crear código'}</Boton></>}>
      {codigo ? <CodigoImpreso codigo={codigo} accion="Terminar" onListo={() => { cerrar(); onHecho('El código de autorización cambió.'); }} /> : (
        <form id="cambio-codigo" className="formulario-panel" onSubmit={crear}>
          <p>El código anterior deja de servir. Las laptops ya autorizadas siguen funcionando.</p>
          <CampoClave etiqueta="Clave" valor={actual} onCambio={(x) => { setActual(x); setFalla(''); }} />
          {falla && <p className="error" role="alert">{falla}</p>}
        </form>
      )}
    </PanelLateral>
  );
}

/** Laptops autorizadas, clave, código y registro de accesos. */
export default function Acceso() {
  const enLinea = useEnLinea();
  const { accesos, retirar, salir } = enLinea;
  const [datos, setDatos] = useState(null);
  const [falla, setFalla] = useState('');
  const [hecho, setHecho] = useState('');
  const [panel, setPanel] = useState('');
  const [saliendo, setSaliendo] = useState(false);
  const traer = useCallback(() => accesos().then((d) => { setDatos(d); setFalla(''); }, (e) => setFalla(textoDeError(e))), [accesos]);
  useEffect(() => { traer(); }, [traer]);

  const quitar = async (e) => {
    if (!window.confirm(`¿Retirar "${e.nombre}"? Para volver a usar la app en ella hará falta el código de autorización.`)) return;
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
          <Boton onClick={() => setPanel('codigo')}>Crear otro código de autorización</Boton>
        </div>
      </Region>
      <Region titulo="Laptops autorizadas" subtitulo="Si una se pierde, retírala y cambia la clave desde la otra">
        <DataTable etiqueta="Laptops autorizadas" filas={datos?.equipos ?? []} vacio={<p role="status">{falla ? 'Se muestran con conexión.' : 'Cargando'}</p>}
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
            { id: 'equipo', titulo: 'Laptop', valor: (r) => r.equipo || 'Sin autorizar' },
          ]} />
      </Region>
      <PanelClave abierto={panel === 'clave'} onCerrar={() => setPanel('')} onHecho={listo} />
      <PanelCodigo abierto={panel === 'codigo'} onCerrar={() => setPanel('')} onHecho={listo} />
    </div>
  );
}

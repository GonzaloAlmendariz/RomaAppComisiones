import { useCallback, useEffect, useState } from 'react';
import { fechaHora } from '../lib/formato.js';
import { IconSalir } from '../lib/icons.js';
import { useEnLinea } from '../store/DatosContext.jsx';
import { Boton, DataTable, Region } from '../ui/ui.jsx';
import { Errores } from './Errores.jsx';
import { Problemas } from './Problemas.jsx';
import { textoDeError } from './errores.js';

const EVENTOS = {
  'dni-agregado': 'DNI agregado', 'dni-retirado': 'DNI retirado', 'soporte-modifica': 'Soporte con cambios permitidos', 'soporte-solo-ve': 'Soporte solo para ver', 'laptop-nueva': 'Primer ingreso en una laptop', 'laptop-retirada': 'Laptop retirada', ingreso: 'Ingreso', 'ingreso-fallido': 'Clave equivocada',
  'clave-cambiada': 'Clave cambiada', 'codigo-cambiado': 'Código de administrador cambiado', salida: 'Cierre de sesión',
};
const iso = (ms) => new Date(ms).toISOString();

/** Sesión, laptops con acceso y registro de accesos. */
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
  const [saliendo, setSaliendo] = useState(false);
  const traer = useCallback(() => accesos().then((d) => { setDatos(d); setFalla(''); }, (e) => setFalla(textoDeError(e))), [accesos]);
  useEffect(() => { traer(); }, [traer]);

  const quitar = async (e) => {
    if (!window.confirm(`¿Retirar "${e.nombre}"? Se cierra su sesión. Para que no vuelva a ingresar, hace falta además una clave nueva.`)) return;
    await retirar(e.id).then(() => setHecho(`Retiraste "${e.nombre}".`), (x) => setFalla(textoDeError(x)));
    traer();
  };
  const cerrarSesion = async () => { setSaliendo(true); await salir(); setSaliendo(false); };

  return (
    <div className="config__documento">
      {enLinea.soporte && <Problemas enLinea={enLinea} />}
      <Region titulo="Sesión">
        <p>Se cierra sola después de 30 minutos sin uso. Los cambios quedan guardados.</p>
        {hecho && <p role="status">{hecho}</p>}
        {falla && <p className="error" role="alert">{falla}</p>}
        <div className="formulario__acciones datos__acciones">
          <Boton icono={IconSalir} onClick={cerrarSesion} disabled={saliendo} motivo="Enviando los últimos cambios">Cerrar sesión</Boton>
        </div>
      </Region>
      <Region titulo="DNI permitidos" subtitulo="Los define quien administra la app">
        <DataTable etiqueta="DNI permitidos" filas={(datos?.personas ?? []).map((p) => ({ ...p, id: p.dni }))} vacio={<p role="status">{falla ? 'Se muestran con conexión.' : 'Cargando'}</p>}
          columnas={[
            { id: 'dni', titulo: 'DNI', valor: (p) => p.dni },
            { id: 'acceso', titulo: 'Acceso', valor: (p) => (p.soporte ? 'Soporte: ve los datos y los Excel cargados para corregir fallas. No modifica, salvo que lo permita y quede registrado' : 'Trabajo: ve y modifica') },
          ]} />
      </Region>
      {enLinea.soporte && <Errores enLinea={enLinea} />}
      <Region titulo="Laptops con acceso" subtitulo="Si una se pierde, retírala desde la otra y pide una clave nueva a quien administra la app">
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
            { id: 'dni', titulo: 'DNI', valor: (r) => r.dni ?? '' },
            { id: 'equipo', titulo: 'Laptop', valor: (r) => r.equipo },
          ]} />
      </Region>
    </div>
  );
}

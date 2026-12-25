import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CARPETA_CARGADOS, CARPETA_COPIAS, CARPETA_REPORTES } from '../../domain/archivos.js';
import { abrirCopia, bytesDeCopia, COMPRIME, COPIAS_CONSERVADAS, nombreAutomatica, resumenDatos } from '../../domain/copia.js';
import { hoyIso, periodoDeFecha } from '../../domain/periodo.js';
import { descargar } from '../../lib/descarga.js';
import { fechaCorta, fechaHora, numero, plural } from '../../lib/formato.js';
import { IconCargar, IconExportar } from '../../lib/icons.js';
import { borradores } from '../../store/borradoresEquipo.js';
import { useCopias, useDatos, useGuardado } from '../../store/DatosContext.jsx';
import { empezarConDatosPropios, restaurarCopia } from '../../store/mutators.js';
import { usePerfil } from '../../store/PerfilContext.jsx';
import { ACEPTA_COPIA, CampoSelect, PanelLateral, ZonaArchivo } from '../../ui/formulario.jsx';
import { Boton, Ficha, Region } from '../../ui/ui.jsx';

const ESTADO = {
  guardado: 'Guardado', guardando: 'Guardando', error: 'No se pudo guardar', conflicto: 'Otra ventana guardó cambios después', 'sin-guardado': 'No se guarda en esta ventana',
};

const FILAS = [['periodos', 'Periodos'], ['ventas', 'Ventas'], ['corregidas', 'Ventas corregidas a mano'], ['vendedores', 'Vendedores']];

const ESTADO_COPIA = {
  'al-dia': 'Al día',
  pendiente: 'Hay cambios por copiar. Se copian solos en menos de un minuto',
  copiando: 'Copiando',
  'sin-permiso': 'En pausa: falta el permiso para usar la carpeta',
  error: 'No se pudo escribir en la carpeta. Comprueba que exista y que tenga espacio',
};

const SIN_COPIAS = 'En la práctica no se guardan copias';

const rotuloCopia = ({ dia, hora, tipo }) => (hora ? `${fechaCorta(dia)}, ${tipo} a las ${hora.slice(0, 5).replace('-', ':')}` : [fechaCorta(dia), tipo].filter(Boolean).join(', '));

function RestaurarCopia({ abierto, onCerrar, actuales, onDescargar }) {
  const { mutate } = useDatos();
  const { perfil, reponer } = usePerfil();
  const { copias, carpeta } = useCopias();
  const [, setParams] = useSearchParams();
  const [enCarpeta, setEnCarpeta] = useState([]);
  const [elegida, setElegida] = useState('');
  const [archivo, setArchivo] = useState('');
  const [copia, setCopia] = useState(null);
  const [sinConservar, setSinConservar] = useState(false);
  const [conservando, setConservando] = useState(false);

  useEffect(() => {
    if (!abierto || !carpeta) return undefined;
    let vigente = true;
    copias.listar().catch(() => []).then((l) => { if (vigente) setEnCarpeta(l); });
    return () => { vigente = false; };
  }, [abierto, carpeta, copias]);

  const cerrar = () => { setElegida(''); setArchivo(''); setCopia(null); setSinConservar(false); onCerrar(); };
  const leer = async (file) => {
    if (!file) return;
    setElegida('');
    setArchivo(file.name);
    setCopia(await abrirCopia(file));
  };
  const elegir = async (nombre) => {
    setElegida(nombre);
    setArchivo('');
    setCopia(nombre ? await copias.abrir(nombre).then(abrirCopia, () => ({ error: 'No se pudo leer la copia. Comprueba que la carpeta esté disponible.' })) : null);
  };
  const nueva = copia?.datos ? resumenDatos(copia.datos) : null;
  const restaurar = async () => {
    // Lo actual se conserva primero. Si no se puede, se dice y la persona decide.
    if (!sinConservar) {
      setConservando(true);
      const bien = await (carpeta || actuales.demo ? copias.conservarActuales() : onDescargar()).then(() => true, () => false);
      setConservando(false);
      if (!bien) { setSinConservar(true); return; }
    }
    borradores.reponer(copia.borradores);
    reponer(copia.perfil);
    mutate(restaurarCopia(copia, perfil.nombre || copia.perfil?.nombre), { completar: false, mensaje: `Restauraste la copia del ${fechaHora(copia.creada)}.` });
    setParams({});
    cerrar();
  };

  return (
    <PanelLateral abierto={abierto} onCerrar={cerrar} titulo="Restaurar una copia"
      pie={(
        <>
          <Boton onClick={cerrar}>Cancelar</Boton>
          <Boton variante="primario" onClick={restaurar} disabled={!nueva || conservando}
            motivo={conservando ? 'Guardando antes los datos actuales' : 'Falta elegir la copia'}>Restaurar copia</Boton>
        </>
      )}>
      <div className="formulario-panel">
        {enCarpeta.length > 0 && (
          <CampoSelect etiqueta={`Copias en la carpeta ${carpeta}`} valor={elegida} onCambio={elegir}
            opciones={[['', 'Elige una fecha'], ...enCarpeta.map((c) => [c.nombre, rotuloCopia(c)])]} />
        )}
        <ZonaArchivo accept={ACEPTA_COPIA} lista={Boolean(nueva && archivo)} onArchivo={leer} titulo={archivo || 'Elige o arrastra el archivo de la copia'}
          detalle={nueva && archivo ? `Copia del ${fechaHora(copia.creada)}` : 'Su nombre empieza con "Copia de comisiones"'} />
        {copia?.error && <p className="error" role="alert">{copia.error}</p>}
        {nueva && (
          <>
            <table className="tabla-cambios">
              <thead><tr><th scope="col">Dato</th><th scope="col" className="fin">Ahora</th><th scope="col" className="fin">En la copia</th></tr></thead>
              <tbody>
                {FILAS.map(([k, nombre]) => (
                  <tr key={k}><td>{nombre}</td><td className="fin">{numero(actuales[k], 0)}</td><td className="fin"><strong>{numero(nueva[k], 0)}</strong></td></tr>
                ))}
              </tbody>
            </table>
            <p>
              La copia reemplaza todos los datos actuales, con sus correcciones. Los borradores de los dos se conservan.
              {!actuales.demo && (carpeta ? ' Antes se guarda en la carpeta una copia de los actuales.' : ' Antes se descarga una copia de los actuales.')}
            </p>
          </>
        )}
        {sinConservar && <p className="error" role="alert">No se pudo guardar una copia de los datos actuales. Descárgala antes, o presiona otra vez "Restaurar copia" para continuar sin ella.</p>}
      </div>
    </PanelLateral>
  );
}

function CopiaAutomatica() {
  const { estado, carpeta, ultima, disponible, copias } = useCopias();
  const [falla, setFalla] = useState(false);
  const { datos } = useDatos();
  const elegir = () => copias.elegir().then(() => setFalla(false), () => setFalla(true));

  if (!disponible && !datos.practica) {
    return (
      <Region titulo="Carpeta de copias y archivos" data-recorrido="copia-automatica">
        <p>Este navegador no permite la copia automática. Funciona en Chrome y en Edge.</p>
      </Region>
    );
  }
  return (
    <Region titulo="Carpeta de copias y archivos" data-recorrido="copia-automatica">
      <Ficha filas={[
        carpeta && ['Carpeta', carpeta],
        carpeta && ['Estado de la copia', ESTADO_COPIA[estado]],
        ultima?.medio === 'carpeta' && ['Última copia', fechaHora(ultima.fecha)],
        [`"${CARPETA_COPIAS}"`, `Una por cada día con cambios. Quedan las ${COPIAS_CONSERVADAS} más recientes y la última de cada mes`],
        ['Carpeta de cada periodo', `"${CARPETA_CARGADOS}" con los Excel originales y "${CARPETA_REPORTES}" con lo que exportas`],
      ]} />
      <p className="nota datos__nota">
        {carpeta ? 'La carpeta debe' : 'La carpeta se elige una sola vez y la app la ordena. Debe'} estar en un disco externo o en la nube de la empresa, para que sirva si el equipo se daña.
      </p>
      {falla && <p className="error" role="alert">No se pudo usar esa carpeta. Elige otra.</p>}
      <div className="formulario__acciones datos__acciones">
        {estado === 'sin-permiso' && <Boton variante="primario" onClick={copias.permitir}>Permitir</Boton>}
        {estado === 'error' && <Boton variante="primario" onClick={copias.copiarAhora}>Reintentar</Boton>}
        <Boton variante={carpeta ? undefined : 'primario'} onClick={elegir} disabled={datos.practica} motivo={SIN_COPIAS}>{carpeta ? 'Cambiar carpeta' : 'Elegir carpeta'}</Boton>
      </div>
    </Region>
  );
}

export default function Datos() {
  const { datos, mutate } = useDatos();
  const { perfil } = usePerfil();
  const { estado, guardado } = useGuardado();
  const { copias, ultima } = useCopias();
  const [params, setParams] = useSearchParams();
  const actuales = useMemo(() => resumenDatos(datos), [datos]);
  const restaurando = !datos.practica && params.get('restaurar') === '1';
  const poner = (abierto) => setParams((p) => { const n = new URLSearchParams(p); if (abierto) n.set('restaurar', '1'); else n.delete('restaurar'); return n; });

  const descargarCopia = async () => {
    const trozos = [];
    for await (const t of bytesDeCopia(datos, undefined, { borradores: borradores.propios(), perfil: { nombre: perfil.nombre, cargo: perfil.cargo } })) trozos.push(t);
    descargar(new Blob(trozos, { type: COMPRIME ? 'application/gzip' : 'application/json' }), nombreAutomatica(hoyIso()));
    copias.anotarDescarga();
  };

  const empezar = () => {
    mutate(empezarConDatosPropios(periodoDeFecha(hoyIso()).id), { mensaje: 'Quitaste los datos de demostración.' });
    setParams({});
  };

  return (
    <div className="config__documento">
      <Region titulo="Guardado">
        <Ficha filas={[
          ['Estado', datos.practica ? 'Mes de práctica, no se guarda' : datos.demo && !guardado && estado === 'guardado' ? 'Datos de demostración, sin cambios' : ESTADO[estado]],
          guardado && ['Último guardado', fechaHora(guardado)],
          !datos.practica && ['Lugar', 'Este equipo'],
          ['Contenido', `${plural(actuales.periodos, 'periodo', 'periodos')}, ${plural(actuales.ventas, 'venta', 'ventas')} y ${plural(actuales.vendedores, 'vendedor', 'vendedores')}`],
        ]} />
        {!datos.practica && <p className="nota datos__nota">Los datos no se ven desde otro equipo. Se pierden si el equipo se daña o se borran los datos de la app, salvo que exista una copia.</p>}
      </Region>

      {(!datos.demo || datos.practica) && <CopiaAutomatica />}

      <Region titulo="Archivo de copia" data-recorrido="copia-archivo" subtitulo={ultima?.medio === 'descarga' ? `Última descarga: ${fechaHora(ultima.fecha)}` : undefined}>
        <p>La copia incluye todo lo guardado: ventas, precios, correcciones, consultas, cierres, historial, borradores y nombres de clientes. Guárdala en un lugar privado.</p>
        <div className="formulario__acciones datos__acciones">
          {datos.practica && <span id="sin-copias" className="boton__motivo">{SIN_COPIAS}</span>}
          <Boton icono={IconExportar} onClick={descargarCopia} disabled={datos.practica} aria-describedby={datos.practica ? 'sin-copias' : undefined}>Descargar copia</Boton>
          <Boton icono={IconCargar} onClick={() => poner(true)} disabled={datos.practica} aria-describedby={datos.practica ? 'sin-copias' : undefined}>Restaurar una copia</Boton>
        </div>
      </Region>

      {datos.demo && !datos.practica && (
        <Region titulo="Datos de demostración">
          <p>Al empezar con datos propios se quitan los vendedores, precios y ventas de ejemplo, y queda abierto el periodo actual.</p>
          <div className="formulario__acciones datos__acciones">
            <Boton onClick={empezar}>Empezar con datos propios</Boton>
          </div>
        </Region>
      )}

      <RestaurarCopia abierto={restaurando} onCerrar={() => poner(false)} actuales={actuales} onDescargar={descargarCopia} />
    </div>
  );
}

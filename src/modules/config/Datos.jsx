import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CARPETA_CARGADOS, CARPETA_COPIAS, CARPETA_REPORTES } from '../../domain/archivos.js';
import { abrirCopia, bytesDeCopia, COMPRIME, crearCopia, COPIAS_CONSERVADAS, nombreAutomatica, resumenDatos } from '../../domain/copia.js';
import { hoyIso, periodoDeFecha } from '../../domain/periodo.js';
import { descargar } from '../../lib/descarga.js';
import { fechaCorta, fechaHora, numero, plural } from '../../lib/formato.js';
import { IconCargar, IconExportar } from '../../lib/icons.js';
import { borradores } from '../../store/borradoresEquipo.js';
import { useCopias, useDatos, useEnLinea, useGuardado } from '../../store/DatosContext.jsx';
import { empezarConDatosPropios, restaurarCopia } from '../../store/mutators.js';
import { usePerfil } from '../../store/PerfilContext.jsx';
import { ACEPTA_COPIA, CampoSelect, PanelLateral, ZonaArchivo } from '../../ui/formulario.jsx';
import { Boton, DataTable, Ficha, Region } from '../../ui/ui.jsx';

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

const WEB = import.meta.env.MODE === 'web';
const SIN_COPIAS = 'En la práctica no se guardan copias';

const rotuloCopia = ({ dia, hora, tipo }) => (hora ? `${fechaCorta(dia)}, ${tipo} a las ${hora.slice(0, 5).replace('-', ':')}` : [fechaCorta(dia), tipo].filter(Boolean).join(', '));

function RestaurarCopia({ abierto, onCerrar, actuales, onDescargar }) {
  const { mutate } = useDatos();
  const { perfil, reponer } = usePerfil();
  const { copias, carpeta } = useCopias();
  const { enLinea } = useDatos();
  const [, setParams] = useSearchParams();
  const [anteriores, setAnteriores] = useState([]); // [valor, rótulo]
  const [elegida, setElegida] = useState('');
  const [archivo, setArchivo] = useState('');
  const [copia, setCopia] = useState(null);
  const [sinConservar, setSinConservar] = useState(false);
  const [conservando, setConservando] = useState(false);

  useEffect(() => {
    if (!abierto || !(carpeta || enLinea)) return undefined;
    let vigente = true;
    const lista = enLinea ? enLinea.copias().then((l) => l.map((c) => [c.id, [fechaHora(c.fecha), c.tipo === 'diaria' ? '' : c.tipo].filter(Boolean).join(', ')]))
      : copias.listar().then((l) => l.map((c) => [c.nombre, rotuloCopia(c)]));
    lista.catch(() => []).then((l) => { if (vigente) setAnteriores(l); });
    return () => { vigente = false; };
  }, [abierto, carpeta, copias, enLinea]);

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
    const abrir = async () => {
      if (!enLinea) return abrirCopia(await copias.abrir(nombre));
      // Pasa por las mismas comprobaciones que un archivo.
      const { fecha } = (await enLinea.copias()).find((c) => c.id === nombre);
      return abrirCopia(new Blob([crearCopia(await enLinea.abrirCopia(nombre), new Date(fecha))]));
    };
    setCopia(nombre ? await abrir().catch(() => ({ error: enLinea ? 'No se pudo leer la copia. Comprueba el internet y vuelve a elegirla.' : 'No se pudo leer la copia. Comprueba que la carpeta esté disponible.' })) : null);
  };
  const nueva = copia?.datos ? resumenDatos(copia.datos) : null;
  const restaurar = async () => {
    // Lo actual se conserva primero. Si no se puede, se dice y la persona decide.
    if (!sinConservar) {
      setConservando(true);
      const bien = await (enLinea && !actuales.demo ? enLinea.conservarActuales() : carpeta || actuales.demo ? copias.conservarActuales() : onDescargar()).then(() => true, () => false);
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
        {anteriores.length > 0 && (
          <CampoSelect etiqueta={enLinea ? 'Copias en línea' : `Copias en la carpeta ${carpeta}`} valor={elegida} onCambio={elegir}
            opciones={[['', 'Elige una fecha'], ...anteriores]} />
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
              {!actuales.demo && (enLinea ? ' Antes se guarda en línea una copia de los actuales.' : carpeta ? ' Antes se guarda en la carpeta una copia de los actuales.' : ' Antes se descarga una copia de los actuales.')}
            </p>
          </>
        )}
        {sinConservar && <p className="error" role="alert">No se pudo guardar una copia de los datos actuales. Descárgala antes, o presiona otra vez "Restaurar copia" para continuar sin ella.</p>}
      </div>
    </PanelLateral>
  );
}

function CopiasEnLinea({ practica, onRestaurar, onDescargar }) {
  const enLinea = useEnLinea();
  const [ultima, setUltima] = useState(null);
  const enviado = enLinea?.enviado;
  useEffect(() => { enLinea?.copias().then((l) => setUltima(l[0]?.fecha ?? null), () => {}); }, [enviado]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Region titulo="Copias de seguridad" data-recorrido="copia-archivo" subtitulo={ultima ? `Última copia: ${fechaHora(ultima)}` : undefined}>
      <p>{`Se guardan en línea, sin hacer nada: una por cada día con cambios. Quedan las ${COPIAS_CONSERVADAS} más recientes y la última de cada mes.`}</p>
      <p className="nota datos__nota">El archivo que se descarga incluye nombres de clientes. Guárdalo en un lugar privado.</p>
      <div className="formulario__acciones datos__acciones">
        {practica && <span id="sin-copias" className="boton__motivo">{SIN_COPIAS}</span>}
        <Boton icono={IconCargar} onClick={onRestaurar} disabled={practica} aria-describedby={practica ? 'sin-copias' : undefined}>Restaurar una copia</Boton>
        <Boton icono={IconExportar} onClick={onDescargar} disabled={practica} aria-describedby={practica ? 'sin-copias' : undefined}>Descargar copia</Boton>
      </div>
    </Region>
  );
}

function ExcelElegidos({ enLinea }) {
  const { archivos, abrirArchivo, enviado } = enLinea;
  const [lista, setLista] = useState(null);
  const [falla, setFalla] = useState('');
  useEffect(() => { archivos().then(setLista, () => {}); }, [archivos, enviado]);
  const bajar = (a) => abrirArchivo(a.id).then((bytes) => { setFalla(''); descargar(new Blob([bytes]), a.nombre); }, () => setFalla(`No se pudo descargar "${a.nombre}". Comprueba la conexión.`));
  return (
    <Region titulo="Excel elegidos" subtitulo="Los 60 más recientes, como se eligieron, también los que no se pudieron leer">
      {falla && <p className="error" role="alert">{falla}</p>}
      <DataTable etiqueta="Excel elegidos" filas={lista ?? []} vacio={<p role="status">{lista ? 'Todavía no hay archivos.' : 'Se muestran con conexión.'}</p>}
        columnas={[
          { id: 'nombre', titulo: 'Archivo', valor: (a) => a.nombre },
          { id: 'fecha', titulo: 'Fecha', valor: (a) => a.fecha, celda: (a) => fechaHora(new Date(a.fecha).toISOString()) },
          { id: 'accion', titulo: 'Acción', celda: (a) => <Boton onClick={() => bajar(a)}>Descargar</Boton> },
        ]} />
    </Region>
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

const EN_LINEA = {
  enviado: 'Todo está en línea', enviando: 'Enviando los últimos cambios', pendiente: 'Hay cambios por enviar. Están guardados en esta laptop',
  conflicto: 'Hay cambios distintos en las dos laptops', 'sin-sesion': 'La sesión venció. Los cambios están guardados en esta laptop',
};

export default function Datos() {
  const { datos, mutate } = useDatos();
  const { perfil } = usePerfil();
  const { estado, guardado } = useGuardado();
  const { copias, ultima } = useCopias();
  const enLinea = useEnLinea();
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
          !datos.practica && ['Lugar', enLinea ? 'En línea, con una copia de trabajo en esta laptop' : 'Este equipo'],
          enLinea && !datos.practica && ['Envío', EN_LINEA[enLinea.estado]],
          ['Contenido', `${plural(actuales.periodos, 'periodo', 'periodos')}, ${plural(actuales.ventas, 'venta', 'ventas')} y ${plural(actuales.vendedores, 'vendedor', 'vendedores')}`],
        ]} />
        {!datos.practica && <p className="nota datos__nota">
          {enLinea ? 'Los datos se cifran en la laptop antes de enviarse. La clave se puede cambiar sin perderlos.'
            : 'Los datos no se ven desde otro equipo. Se pierden si el equipo se daña o se borran los datos de la app, salvo que exista una copia.'}
        </p>}
      </Region>

      {WEB && (!datos.demo || datos.practica) && <CopiasEnLinea practica={datos.practica} onRestaurar={() => poner(true)} onDescargar={descargarCopia} />}
      {WEB && enLinea && <ExcelElegidos enLinea={enLinea} />}
      {!WEB && (!datos.demo || datos.practica) && <CopiaAutomatica />}

      {(!WEB || (datos.demo && !datos.practica)) && (
        <Region titulo="Archivo de copia" data-recorrido="copia-archivo" subtitulo={ultima?.medio === 'descarga' ? `Última descarga: ${fechaHora(ultima.fecha)}` : undefined}>
          <p>La copia incluye todo lo guardado: ventas, precios, correcciones, consultas, cierres, historial, borradores y nombres de clientes. Guárdala en un lugar privado.</p>
          <div className="formulario__acciones datos__acciones">
            {datos.practica && <span id="sin-copias" className="boton__motivo">{SIN_COPIAS}</span>}
            <Boton icono={IconExportar} onClick={descargarCopia} disabled={datos.practica} aria-describedby={datos.practica ? 'sin-copias' : undefined}>Descargar copia</Boton>
            <Boton icono={IconCargar} onClick={() => poner(true)} disabled={datos.practica} aria-describedby={datos.practica ? 'sin-copias' : undefined}>Restaurar una copia</Boton>
          </div>
        </Region>
      )}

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

import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AUSENTES, ausentesDe, buscarRepetidas, cargasPorDia, cargasRecientes, conPrecioDeExcel, conVersiones, diaDeCarga, esDeCarga, ES_LISTA_DE_PRECIOS, esExcelDeComisiones, leerHojasSieerp, periodosDeVentas, provisDeCarga, reconocerCodigos, totalesPorVendedor, TOPE_DIAS_DE_CARGA, tratoSugerido, ultimaDescarga, ventasQueCambian } from '../domain/carga.js';
import { avancePorVendedor } from '../domain/avanceVentas.js';
import { ARCHIVOS_EJEMPLO, hojasDeEjemplo } from '../domain/ejemplo.js';
import { sumar } from '../domain/dinero.js';
import { columnasVisibles } from '../domain/formatos.js';
import { cambiosDentroDelPeriodo, productosDelPeriodo } from '../domain/listasPrecios.js';
import { calcularPeriodo, nombreTotal } from '../domain/calculo.js';
import { columnasRecordadas, recordarColumnas } from '../domain/columnasPropias.js';
import { filasDanadas, repartirFilas } from '../domain/filasPendientes.js';
import { simple } from '../domain/formatos.js';
import { recordarOcultas, separarOcultas } from '../domain/decisionesDeCarga.js';
import { DATO_DE_COLUMNA } from '../domain/sieerp.js';
import { aplicarReparto, repartirCarga } from '../domain/repartirCarga.js';
import { hoyIso, nombrePeriodo, periodoDeFecha, periodoPorId } from '../domain/periodo.js';
import { enLista, fecha, fechaCorta, fechaHora, nombrePropio, numero, plural, soles } from '../lib/formato.js';
import { IconCargar, IconCuota, IconDesplegar, IconDeshacer, IconInfo, IconRevisar } from '../lib/icons.js';
import { useConsulta } from '../lib/consulta.js';
import { rutaDe } from '../navigation.js';
import { useAnotarFalla, useConservarExcel, useDatos, useEfecto, usePeriodo } from '../store/DatosContext.jsx';
import { abrirPeriodo, cambiarEstadoPeriodo, empezarConDatosPropios, registrar, todos } from '../store/mutators.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { llevarArchivo } from '../lib/archivoEnCamino.js';
import { ACEPTA_EXCEL, Banner, Efecto, Interruptor, Segmentado, ZonaArchivo } from '../ui/formulario.jsx';
import { Boton, DataTable, Monto, PageHeader, Region, SinDato } from '../ui/ui.jsx';
import { CargaCompleta } from './CargaCompleta.jsx';
import { DiferenciasDelCierre } from './DiferenciasDelCierre.jsx';
import { Cambios, ListaVentas } from './apoyoCarga.jsx';
import { camposDistintos } from './apoyoRevision.jsx';
import { ColumnasPropias, FilasDanadas, FilasPendientes, ListaArchivos, TablaErrores } from './ArchivosDeCarga.jsx';
import { AvanceVendedores } from './AvanceVendedores.jsx';
import { BotonFormato, PanelFormato } from './FormatoArchivo.jsx';
import { DeshacerCarga } from './DeshacerCarga.jsx';

const TOPE_COLUMNAS = 20;

const enFrase = (p) => nombrePeriodo(p).replace(/^Del/, 'del');

function resumenCarga({ nuevas, cambiadas, provis, excluidas, senaladas }) {
  return [
    nuevas && plural(nuevas, 'venta nueva', 'ventas nuevas'),
    cambiadas && plural(cambiadas, 'venta con cambios', 'ventas con cambios'),
    provis && plural(provis, 'marcada como Provis', 'marcadas como Provis'),
    excluidas && plural(excluidas, 'venta excluida', 'ventas excluidas'),
    senaladas && plural(senaladas, 'venta ausente por revisar', 'ventas ausentes por revisar'),
  ].filter(Boolean).join(', ');
}

/** Unas filas dañadas no detienen la carga. Si son más que las ventas leídas, el archivo entero está mal. */
const seCarga = ({ lineas, errores }) => lineas.length > 0 && errores.every((e) => e.fila > 0) && filasDanadas(errores).length <= lineas.length;

/** La falla para el registro de errores, sin datos de las ventas. */
function fallaDeLectura(leido) {
  // Con varios archivos, el que no se pudo leer va en las fallas aunque los demás se carguen.
  if (leido?.fallas?.length) return 'Excel de ventas: no se pudo leer';
  if (!leido?.errores.length) return null;
  const filas = leido.errores.filter((e) => e.fila > 0);
  return filas.length ? `Excel de ventas: ${plural(filas.length, 'fila', 'filas')} sin leer, desde la fila ${filas[0].fila}` : 'Excel de ventas: no se pudo leer';
}

/** Por qué no se puede cargar nada de lo elegido. */
function Errores({ errores }) {
  const deFila = errores.filter((e) => e.fila > 0);
  const filas = new Set(deFila.map((e) => `${e.lugar}|${e.fila}`)).size;
  return (
    <section className="formulario-panel" aria-label="Datos por corregir en el archivo">
      {errores.filter((e) => !(e.fila > 0)).map((e) => <p key={e.mensaje} className="error" role="alert">{e.mensaje}</p>)}
      {deFila.length > 0 && (
        <>
          <p className="error" role="alert">{plural(filas, 'fila tiene un dato', 'filas tienen datos')} que no se {filas === 1 ? 'entiende' : 'entienden'}. Corrige cada celda en el Excel, guárdalo y vuelve a elegirlo.</p>
          <TablaErrores errores={deFila} />
        </>
      )}
    </section>
  );
}

const COLUMNAS_VENDEDOR = [
  { id: 'nombre', titulo: 'Vendedor', valor: (f) => f.nombre, celda: (f) => <>{nombrePropio(f.nombre) || 'Sin nombre'} <span className="nota">Código {f.codigo}</span></> },
  { id: 'ventas', titulo: 'Ventas', valor: (f) => f.ventas, celda: (f) => numero(f.ventas, 0), alinear: 'fin' },
  { id: 'total', titulo: 'Total', valor: (f) => f.total, celda: (f) => <Monto centimos={f.total} />, alinear: 'fin' },
];

// Sin orden por columna: los archivos de un día van debajo de su fila.
const COLUMNAS_CARGAS = [
  { id: 'fecha', titulo: 'Fecha de carga', celda: (c) => (c.cargas ? fechaCorta(c.dia) : fechaHora(c.fecha)) },
  {
    id: 'rango', titulo: 'Fechas de las ventas',
    celda: (c) => {
      const p = periodoPorId(c.periodo);
      return (
        <span className="celda-doble">
          <span>{c.desde === c.hasta ? fechaCorta(c.desde) : `Del ${fechaCorta(c.desde)} al ${fechaCorta(c.hasta)}`}</span>
          <span className="nota">Periodo del {fechaCorta(p.desde)} al {fechaCorta(p.hasta)}</span>
        </span>
      );
    },
  },
  { id: 'nuevas', titulo: 'Nuevas', celda: (c) => numero(c.nuevas, 0), alinear: 'fin', prioridad: 2 },
  { id: 'cambiadas', titulo: 'Con cambios', celda: (c) => numero(c.cambiadas, 0), alinear: 'fin', prioridad: 2 },
  { id: 'pendientes', titulo: 'Por revisar', celda: (c) => numero(c.pendientes, 0), alinear: 'fin' },
];

/** Un control dentro de una fila que ya se abre con el teclado: Enter y Espacio no llegan a la fila. */
const EnFila = ({ children }) => <span onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') e.stopPropagation(); }}>{children}</span>;


const LEYENDO = { leyendo: 'Leyendo el archivo', comparando: 'Comparando las ventas con las cargadas' };
const PAUSA_PARA_PINTAR = 50;
const ESTADO_PARTE = { abierto: '', nuevo: 'Se abre al cargar', cerrado: 'Cerrado, conserva sus montos' };

/** Los periodos de los que trae ventas el archivo. La fila elegida es la que se compara debajo. */
function Reparto({ reparto, vista, incluido, onVer, onCargar, onTodos }) {
  const editables = reparto.filter((x) => x.estado !== 'cerrado');
  const elegidos = editables.filter(incluido).length;
  const columnas = [
    { id: 'periodo', titulo: 'Periodo', valor: (x) => x.id, celda: (x) => {
      const p = periodoPorId(x.id);
      return <span className="celda-doble"><strong>{nombrePeriodo(p)}</strong>{ESTADO_PARTE[x.estado] && <span className="nota">{ESTADO_PARTE[x.estado]}</span>}</span>;
    } },
    { id: 'nuevas', titulo: 'Nuevas', valor: (x) => x.comparacion.nuevas.length, celda: (x) => numero(x.comparacion.nuevas.length, 0), alinear: 'fin' },
    { id: 'cambiadas', titulo: 'Con cambios', valor: (x) => x.comparacion.cambiadas.length, celda: (x) => numero(x.comparacion.cambiadas.length, 0), alinear: 'fin' },
    { id: 'iguales', titulo: 'Ya cargadas', valor: (x) => x.comparacion.iguales, celda: (x) => numero(x.comparacion.iguales, 0), alinear: 'fin', prioridad: 2 },
    { id: 'ausentes', titulo: 'Ausentes', valor: (x) => x.comparacion.ausentes.length, celda: (x) => numero(x.comparacion.ausentes.length, 0), alinear: 'fin' },
    { id: 'cargar', titulo: 'Cargar', alinear: 'fin', celda: (x) => (x.estado === 'cerrado' ? <SinDato texto="No se carga" /> : (
      <EnFila>
        <button type="button" role="switch" aria-checked={incluido(x)} aria-label={`Cargar las ventas del periodo ${enFrase(periodoPorId(x.id))}`} className="interruptor__boton"
          onClick={(e) => { e.stopPropagation(); onCargar(x.id, !incluido(x)); }}>
          <span className="interruptor__perilla" />
        </button>
      </EnFila>
    )) },
  ];
  return (
    <Region titulo="Periodos del archivo" subtitulo="Cada venta se carga en el periodo de su fecha. Elige una fila para ver su comparación." data-recorrido="carga-periodos"
      acciones={editables.length > 1 && <div className="informacion__acciones">
        <span className="nota">{numero(elegidos, 0)} de {numero(editables.length, 0)} elegidos</span>
        {elegidos === editables.length ? <Boton onClick={() => onTodos(false)}>Quitar todos</Boton> : <Boton onClick={() => onTodos(true)}>Elegir todos</Boton>}
      </div>}>
      <DataTable etiqueta="Periodos del archivo" columnas={columnas} filas={reparto} virtual={false} seleccion={vista} onSeleccionar={onVer} />
    </Region>
  );
}

/** Una decisión de una carga anterior que se repite, con la salida para tomarla otra vez. */
const Decidido = ({ onOtraVez, children }) => <Banner tono="info" icono={IconInfo} accion={<Boton onClick={onOtraVez}>Decidir otra vez</Boton>}>{children}</Banner>;

const TRATO_AUSENTES = {
  [AUSENTES.CONSERVAR]: 'Siguen contando y no se señalan. Corresponde cuando el archivo está incompleto.',
  [AUSENTES.REVISAR]: 'Siguen contando y quedan en Por revisar, para decidir una por una si se anularon.',
  [AUSENTES.EXCLUIR]: 'Dejan de sumar comisión. Si aparecen en otra carga, se incluyen otra vez.',
};

function Ausentes({ comparacion, ventas, opciones, onCambio }) {
  const { sinVendedor, deSinVendedor, ausentesDecididas, decididas } = comparacion;
  const parcial = tratoSugerido(comparacion) === AUSENTES.CONSERVAR;
  return (
    <>
      {ventas.length > 0 && (
        <div className="formulario-panel" data-recorrido="carga-ausentes">
          {parcial && comparacion.ausentes.length > 0 && (
            <Banner><strong>No {comparacion.ausentes.length === 1 ? 'figura' : 'figuran'} {numero(comparacion.ausentes.length, 0)} de {plural(comparacion.comparables, 'venta cargada', 'ventas cargadas')} de esas fechas y vendedores.</strong> Es posible que el archivo esté incompleto. Compruébalo en SIEERP antes de señalarlas o excluirlas.</Banner>
          )}
          <ListaVentas titulo={`${plural(ventas.length, 'venta cargada antes ya no figura', 'ventas cargadas antes ya no figuran')} en el archivo`} ventas={ventas} />
          <Segmentado etiqueta="Ventas ausentes" valor={opciones.ausentes} onCambio={(v) => onCambio({ ausentes: v })}
            opciones={[[AUSENTES.CONSERVAR, 'Dejar como están'], [AUSENTES.REVISAR, 'Pasar a Por revisar'], [AUSENTES.EXCLUIR, 'Excluir']]} />
          <p className="nota">{TRATO_AUSENTES[opciones.ausentes]}{opciones.ausentes === AUSENTES.CONSERVAR && opciones.recordarAusentes && ' No se vuelve a preguntar mientras sigan sin figurar.'}</p>
        </div>
      )}
      {ausentesDecididas.length > 0 && !opciones.decidirOtraVez && (
        <Decidido onOtraVez={() => onCambio({ decidirOtraVez: true })}>
          {plural(ausentesDecididas.length, 'venta ausente sigue como estaba', 'ventas ausentes siguen como estaban')}, como decidiste el {fecha(diaDeCarga(ausentesDecididas.map((l) => decididas[l.id]).sort().at(-1)))}.
        </Decidido>
      )}
      {deSinVendedor.length > 0 && (
        <div className="formulario-panel" data-recorrido="carga-sin-vendedor">
          <Banner tono="info" icono={IconInfo}>
            <strong>El archivo no trae ventas de {enLista(sinVendedor.map((v) => nombrePropio(v.nombre) || `el código ${v.codigo}`))}.</strong> {sinVendedor.length === 1 ? 'Tiene' : 'Tienen'} {plural(deSinVendedor.length, 'venta cargada', 'ventas cargadas')} en esas fechas, que se {deSinVendedor.length === 1 ? 'conserva' : 'conservan'}. Si falta su archivo, súmalo arriba.
          </Banner>
          <Interruptor etiqueta="El archivo es de todos los vendedores" activo={Boolean(opciones.todosLosVendedores)} onCambio={(v) => onCambio({ todosLosVendedores: v })}
            detalle="Si lo activas, esas ventas se cuentan como ausentes." />
        </div>
      )}
    </>
  );
}

/** Las ventas con la marca "PR" en el Excel: se marcan como Provis si no se decidió antes sobre ellas. */
function MarcaPR({ comparacion, ventas, varios, activo, onCambio }) {
  const { marcaDecidida } = comparacion;
  return (
    <>
      {ventas.length > 0 && (
        <div className="formulario-panel" data-recorrido="carga-provis">
          <ListaVentas titulo={`${plural(ventas.length, 'venta tiene', 'ventas tienen')} la marca "PR" en el Excel`} ventas={ventas} />
          <Interruptor etiqueta="Marcar como Provis" activo={activo} onCambio={onCambio}
            detalle={`Su comisión va aparte de la cuota y sin retención. Si lo desactivas, se cargan como las demás ventas.${varios ? ' Vale para todos los periodos elegidos.' : ''}`} />
        </div>
      )}
      {marcaDecidida.length > 0 && (
        <ListaVentas titulo={`${plural(marcaDecidida.length, 'venta con la marca "PR" queda como está', 'ventas con la marca "PR" quedan como están')}`} ventas={marcaDecidida}
          detalle="Ya decidiste sobre ellas en la app sin marcarlas como Provis. Si alguna lo es, márcala en su detalle." />
      )}
    </>
  );
}

/** Los tres datos que necesita el cálculo, hasta dónde llegan y el formato del archivo de cada uno. */
function Informacion({ periodo, productos, vendedores, ultima, onRevisar, onLista, onCuotas, onFormato }) {
  const hasta = periodo.lineas.reduce((m, l) => (l.fecha > m ? l.fecha : m), '');
  const listas = cambiosDentroDelPeriodo(productos);
  const reciente = listas.at(-1);
  const cerrado = periodo.estado === 'cerrado';
  const conVentas = new Set(periodo.lineas.map((l) => l.codigoVendedor));
  const delPeriodo = [...new Set([...vendedores.filter((v) => v.estado !== 'retirado').map((v) => v.codigo), ...conVentas])];
  const conCuota = delPeriodo.filter((c) => periodo.config.cuotas?.[c]?.length).length;
  return (
    <section aria-label="Información para el cálculo">
      <h2 className="informacion__titulo">Información para el cálculo</h2>
      <div className="informacion" data-recorrido="carga-informacion">
        <section className="tarjeta" aria-label="Ventas de SIEERP">
          <p className="heroe__etiqueta">Ventas de SIEERP</p>
          <p className="informacion__dato">{hasta ? `Hasta el ${fecha(hasta)}` : 'Sin ventas cargadas'}</p>
          <p className="nota">{hasta ? `${plural(periodo.lineas.length, 'venta cargada', 'ventas cargadas')}.` : 'Elige el archivo aquí abajo.'}
            {ultima && ` Última carga: ${ultima.cargas ? `${fechaCorta(ultima.dia)}, ${ultima.cargas.length} archivos` : fechaHora(ultima.fecha)}, ${plural(ultima.nuevas, 'venta nueva', 'ventas nuevas')} y ${numero(ultima.cambiadas, 0)} con cambios.`}</p>
          <div className="informacion__acciones">
            {!cerrado && ultima?.pendientes > 0 && <Boton icono={IconRevisar} onClick={() => onRevisar(ultima.filtro)}>Revisar {plural(ultima.pendientes, 'venta', 'ventas')} de esta carga</Boton>}
            <BotonFormato de="ventas de SIEERP" onClick={() => onFormato('ventas')} />
          </div>
        </section>
        <section className="tarjeta" aria-label="Lista de precios">
          <p className="heroe__etiqueta">Lista de precios</p>
          <p className="informacion__dato">{reciente ? `${reciente.lista}, desde el ${fecha(reciente.desde)}` : productos.length ? 'La del inicio del periodo' : 'Sin productos'}</p>
          <p className="nota">{listas.length > 1
            ? `${listas.length} listas entraron en este periodo. Cada venta usa la que regía en su fecha.`
            : 'Cuando llegue una lista nueva, las ventas anteriores a su fecha conservan su precio.'}</p>
          <div className="informacion__acciones">
            {!cerrado && <Boton icono={IconCargar} onClick={onLista}>Cargar lista de precios</Boton>}
            <BotonFormato de="lista de precios" onClick={() => onFormato('precios')} />
          </div>
        </section>
        <section className="tarjeta" aria-label="Cuotas por vendedor">
          <p className="heroe__etiqueta">Cuotas por vendedor</p>
          <p className="informacion__dato">{!delPeriodo.length ? 'Sin vendedores' : conCuota === delPeriodo.length ? 'Cuotas completas' : conCuota ? `${delPeriodo.length - conCuota === 1 ? 'Falta' : 'Faltan'} ${numero(delPeriodo.length - conCuota, 0)} de ${numero(delPeriodo.length, 0)}` : 'Sin cuotas'}</p>
          <p className="nota">{!delPeriodo.length ? 'Los vendedores se agregan al cargar las ventas.' : conCuota === delPeriodo.length
            ? `${plural(conCuota, 'vendedor tiene', 'vendedores tienen')} su cuota registrada.`
            : 'Sin cuota registrada, sus ventas se pagan con la Comisión 1.'}</p>
          <div className="informacion__acciones">
            {!cerrado && delPeriodo.length > 0 && <Boton icono={IconCuota} onClick={onCuotas}>{conCuota === delPeriodo.length ? 'Ver cuotas' : 'Registrar cuotas'}</Boton>}
            <BotonFormato de="cuotas por vendedor" onClick={() => onFormato('cuotas')} />
          </div>
        </section>
      </div>
    </section>
  );
}

export default function Carga() {
  const { datos, mutate } = useDatos();
  const { perfil } = usePerfil();
  const { periodo, calculo } = usePeriodo();
  const navegar = useNavigate();
  const [, setParams] = useSearchParams();
  const [params, cambiar] = useConsulta(['deshacer', 'formato']);
  const pagina = useRef(null);
  const original = useRef(null); // los Excel elegidos, para conservarlos al cargarlos
  const conservarExcel = useConservarExcel();
  const [elegidos, setElegidos] = useState([]); // los archivos que se leen juntos
  const [columnasDe, setColumnasDe] = useState(null); // nombres de columna elegidos ahora; null: los recordados
  const [archivo, setArchivo] = useState('');
  const [modificado, setModificado] = useState(null);
  const [leido, setLeido] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
  useAnotarFalla(fallaDeLectura(leido));
  // Lo elegido en cada periodo del archivo: { [id]: { cargar, ausentes, todosLosVendedores, incluirOtrasFechas } }.
  const [elegido, setElegido] = useState({});
  const [idVista, setIdVista] = useState(null);
  const [unaVez, setUnaVez] = useState(true);
  const [conOcultas, setConOcultas] = useState(true);
  const [ocultasOtraVez, setOcultasOtraVez] = useState(false); // decidir de nuevo sobre las que se dejaron fuera antes
  const [marcarProvis, setMarcarProvis] = useState(true); // las ventas con la marca "PR" en el Excel
  const lector = useRef(null); // si se elige otro archivo mientras se lee uno, la lectura anterior se detiene
  useEffect(() => () => lector.current?.terminate(), []);
  const [registrarVendedores, setRegistrarVendedores] = useState(true);
  const cerrado = periodo.estado === 'cerrado';

  const ejemplo = datos.practica && !cerrado ? params.get('ejemplo') : null;
  const verEjemplo = (tipo) => setParams((p) => { const n = new URLSearchParams(p); if (tipo) n.set('ejemplo', tipo); else n.delete('ejemplo'); return n; });

  const vaciar = () => { lector.current?.terminate(); lector.current = null; setLeyendo(false); setUnaVez(true); setConOcultas(true); setOcultasOtraVez(false); setMarcarProvis(true); setElegidos([]); setColumnasDe(null); setModificado(null); setArchivo(''); setLeido(null); setElegido({}); setIdVista(null); setRegistrarVendedores(true); };
  const limpiar = () => { vaciar(); if (ejemplo) verEjemplo(null); };

  // Los archivos de ejemplo solo existen en la práctica.
  useEffect(() => {
    const hojas = ejemplo && ARCHIVOS_EJEMPLO[ejemplo] ? hojasDeEjemplo(periodo, ejemplo) : null;
    if (!hojas) return;
    vaciar();
    setArchivo(ARCHIVOS_EJEMPLO[ejemplo]);
    setLeido(leerHojasSieerp(hojas));
  }, [ejemplo, periodo.id]);

  const leer = (files, { columnas = columnasDe, agregar = true } = {}) => {
    // Cada archivo se suma a los elegidos. Con el mismo nombre reemplaza al anterior: es la versión corregida.
    // Si el único elegido no se pudo leer, el nuevo ocupa su lugar.
    const previos = agregar && !(elegidos.length === 1 && leido && !leido.lineas.length) ? elegidos : [];
    const todosLosArchivos = [...previos.filter((a) => !files.some((f) => f.name === a.name)), ...files];
    limpiar();
    if (!todosLosArchivos.length) return;
    const orden = todosLosArchivos.sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
    setElegidos(orden);
    setColumnasDe(columnas);
    const otros = orden.filter((f) => !/\.xlsx$/i.test(f.name)).map((f) => ({ archivo: f.name, mensaje: 'El archivo debe ser un Excel con extensión .xlsx. Si es .xls, ábrelo en Excel y guárdalo como .xlsx.' }));
    const legibles = orden.filter((f) => !otros.some((o) => o.archivo === f.name));
    const terminar = (resultado) => {
      const fallas = [...otros, ...resultado.fallas];
      const buenos = orden.filter((f) => !fallas.some((x) => x.archivo === f.name));
      const fechas = buenos.map((f) => f.lastModified).filter(Boolean).sort((a, b) => a - b);
      if (fechas.length) setModificado(new Date(fechas[0]).toISOString());
      original.current = buenos;
      const nombres = buenos.length ? buenos : orden;
      setArchivo(nombres.length > 1 ? `${nombres[0].name} y ${plural(nombres.length - 1, 'archivo más', 'archivos más')}` : nombres[0].name);
      // Con varios archivos, la lista dice qué pasó con cada uno.
      setLeido({ ...resultado, fallas, errores: buenos.length ? resultado.errores : orden.length > 1 ? [] : fallas.map((f) => ({ fila: 0, mensaje: f.mensaje })) });
      setLeyendo(false);
    };
    if (!legibles.length) { terminar({ lineas: [], errores: [], fallas: [] }); return; }
    const w = new Worker(new URL('../lib/ventas.worker.js', import.meta.url), { type: 'module' });
    lector.current = w;
    setLeyendo('leyendo');
    const cerrar = (resultado) => {
      if (lector.current !== w) return;
      w.terminate();
      lector.current = null;
      terminar(resultado);
    };
    w.onerror = () => cerrar({ lineas: [], errores: [], fallas: legibles.map((f) => ({ archivo: f.name, mensaje: 'No se pudo leer. Ábrelo en Excel, guárdalo otra vez y vuelve a elegirlo.' })) });
    w.onmessage = ({ data }) => {
      // La comparación ocupa la pantalla: primero se muestra en qué va.
      setLeyendo('comparando');
      setTimeout(() => cerrar(data), PAUSA_PARA_PINTAR);
    };
    w.postMessage({ archivos: legibles, opciones: { columnas: columnas ?? columnasRecordadas(datos), conocidos: { vendedores: datos.vendedores.map((v) => v.codigo), productos: productosDelPeriodo(datos, periodo).map((x) => x.codigo) } } });
  };

  // Una fila oculta que se dejó fuera en una carga anterior sigue fuera, sin preguntar otra vez.
  const ocultas = useMemo(() => {
    const r = separarOcultas(datos, leido?.ocultas ?? []);
    return ocultasOtraVez ? { ...r, fuera: [], porDecidir: [...r.fuera, ...r.porDecidir] } : r;
  }, [datos, leido, ocultasOtraVez]);
  const sinContar = useMemo(() => [...ocultas.fuera, ...(conOcultas ? [] : ocultas.porDecidir)], [ocultas, conOcultas]);
  const { lineas, distintas } = useMemo(() => {
    if (!leido || !leido.lineas.length || cerrado || !seCarga(leido)) return { lineas: null, distintas: [] };
    const fuera = new Set(sinContar);
    const visibles = fuera.size ? leido.lineas.filter((l) => !fuera.has(l)) : leido.lineas;
    // Sin las ocultas, la copia que queda a la vista es la que cuenta.
    const revision = fuera.size ? buscarRepetidas(visibles, leido.inicios) : leido;
    const copias = new Set(unaVez ? revision.repetidas : []);
    return { lineas: conVersiones(copias.size ? visibles.filter((l) => !copias.has(l)) : visibles, revision.distintas, leido.lugares), distintas: revision.distintas };
  }, [leido, unaVez, sinContar, cerrado]);
  const totales = useMemo(() => (lineas ? totalesPorVendedor(reconocerCodigos(datos, periodo, lineas)) : []), [lineas, datos, periodo]);

  // El archivo se compara con cada periodo del que trae ventas. Los que faltan se abren aparte para verlos, y se guardan al cargar.
  const { abiertos, reparto } = useMemo(() => {
    if (!lineas) return { abiertos: datos, reparto: [] };
    const nuevos = periodosDeVentas(lineas).map((p) => p.id).filter((id) => !datos.periodos.some((p) => p.id === id)).sort();
    const conNuevos = todos(...nuevos.map((id) => abrirPeriodo(id)))(datos);
    return { abiertos: conNuevos, reparto: repartirCarga(conNuevos, lineas, { nuevos: new Set(nuevos), hoy: hoyIso(), sinCargar: [...leido.errores.map((e) => e.venta), ...sinContar] }) };
  }, [datos, lineas, leido, sinContar]);
  const sobran = leido?.sobran?.filter((c) => c.toUpperCase() !== 'OBS' || !esExcelDeComisiones(leido)) ?? [];
  const archivosLeidos = new Set(leido?.tablas?.map((t) => t.archivo)).size;
  const varios = reparto.length > 1;
  const incluido = (x) => x.estado !== 'cerrado' && (elegido[x.id]?.cargar ?? (x.propuesto || !varios));
  const incluidos = reparto.filter(incluido);
  const vista = reparto.find((x) => x.id === idVista) ?? reparto.find((x) => x.id === periodo.id) ?? [...reparto].sort((a, b) => b.ventas - a.ventas)[0] ?? null;
  // Al elegir un periodo no se vuelve a buscar de cuál es cada venta.
  const porPeriodo = useMemo(() => new Map(reparto.map((x) => {
    const m = new Map();
    const deFecha = new Map();
    for (const l of x.comparacion.otrasFechas) {
      if (!deFecha.has(l.fecha)) deFecha.set(l.fecha, periodoDeFecha(l.fecha).id);
      const id = deFecha.get(l.fecha);
      if (m.has(id)) m.get(id).push(l); else m.set(id, [l]);
    }
    return [x.id, m];
  })), [reparto]);
  const elegir = (id, cambios) => setElegido((e) => ({ ...e, [id]: { ...e[id], ...cambios } }));

  /** La comparación de un periodo, sin las ventas de otras fechas que este mismo archivo lleva a su periodo. */
  const idsIncluidos = new Set(incluidos.map((x) => x.id));
  const deParte = (x) => {
    const comparada = elegido[x.id]?.conservarPrecio ? conPrecioDeExcel(x.comparacion) : x.comparacion;
    const comparacion = { ...comparada, otrasFechas: [...porPeriodo.get(x.id)].flatMap(([id, ventas]) => (id !== x.id && idsIncluidos.has(id) ? [] : ventas)) };
    const opciones = { ausentes: tratoSugerido(comparacion), recordarAusentes: Boolean(elegido[x.id]?.ausentes), marcarProvis, ...elegido[x.id] };
    return { ...x, comparacion, opciones, cambian: x.estado === 'cerrado' ? 0 : ventasQueCambian(comparacion, opciones) };
  };
  const conMas = [...incluidos].sort((a, b) => b.ventas - a.ventas)[0]?.id;
  const filas = useMemo(() => repartirFilas(abiertos, lineas ? filasDanadas(leido.errores) : [], abiertos.periodos.filter((p) => idsIncluidos.has(p.id)), conMas), [abiertos, lineas, leido, conMas, [...idsIncluidos].join()]);
  const partes = incluidos.map(deParte).map((p) => {
    const estan = new Set(abiertos.periodos.find((x) => x.id === p.id).filasPendientes?.map((f) => f.id));
    return { ...p, opciones: { ...p.opciones, filas: filas.quedan.get(p.id)?.filter((f) => !estan.has(f.id)) ?? [], leidas: lineas } };
  });
  const porCorregir = partes.reduce((n, p) => n + p.opciones.filas.length, 0);
  const parte = vista && deParte(vista);
  const comparacion = parte?.comparacion ?? null;
  const suPeriodo = parte && abiertos.periodos.find((p) => p.id === parte.id);
  const suCalculo = useMemo(() => (suPeriodo ? calcularPeriodo(abiertos, suPeriodo) : null), [abiertos, suPeriodo]);
  const listaDePrecios = leido && elegidos.find((a) => leido.fallas?.some((f) => f.archivo === a.name && f.mensaje === ES_LISTA_DE_PRECIOS));
  const deComisiones = Boolean(leido) && esExcelDeComisiones(leido);
  const comunes = { registrarVendedores, nombreVendedor: nombrePropio, deComisiones };
  const porAbrir = (lista) => lista.filter((x) => x.estado === 'nuevo').map((x) => x.id);
  const cambio = parte && incluido(parte) ? todos(...porAbrir([parte]).map((id) => abrirPeriodo(id)), aplicarReparto([parte], comunes)) : null;
  const efecto = useEfecto(suCalculo, parte?.id, cambio, JSON.stringify([archivo, unaVez, sinContar.length, leido?.lineas.length, parte?.id, parte && incluido(parte), parte?.opciones, comparacion?.otrasFechas.length, registrarVendedores]));
  const cambian = partes.reduce((n, p) => n + p.cambian, 0);
  // Con un archivo ya cargado, puede que lo único por aplicar sea la marca de Provis.
  const soloProvis = marcarProvis && cambian > 0 && cambian === partes.reduce((n, p) => n + p.comparacion.soloMarca.length, 0);
  const informativas = partes.reduce((n, p) => n + p.comparacion.informativas.length, 0);
  const ausentes = parte ? ausentesDe(comparacion, parte.opciones) : [];
  const futuras = lineas?.filter((l) => l.fecha > hoyIso()) ?? [];
  // Un archivo descargado antes que el último cargado trae datos viejos: sus cambios desharían los recientes.
  // Si el archivo se volvió a guardar, su fecha no lo dice: entonces lo muestran las ventas que vuelven a un dato ya reemplazado.
  const masReciente = comparacion && ultimaDescarga(suPeriodo, comparacion.vendedores);
  const anterior = Boolean(comparacion && modificado && masReciente && modificado < masReciente.modificado && comparacion.cambiadas.length);
  const vuelven = comparacion?.cambiadas.filter((c) => c.vuelve).length ?? 0;
  // Los otros periodos del archivo se comparan sin estar a la vista.
  const otrosAnteriores = partes.filter((p) => p.id !== parte?.id && p.comparacion.cambiadas.some((c) => c.vuelve));
  const grupos = new Set([...(comparacion?.versiones.values() ?? [])].map((v) => v.grupo));
  const porDecidir = distintas.filter((d) => grupos.has(d.grupo));
  const porRevisar = calculo.lineas.filter((l) => l.estado === 'por-revisar').length;

  const irAPeriodo = (id) => setParams((p) => { const n = new URLSearchParams(p); n.set('periodo', id); return n; });

  const nombreDe = (id) => enFrase(periodoPorId(id));

  // El periodo sale del archivo: por eso el botón espera a que termine la lectura.
  const empezar = () => {
    const id = (lineas && periodosDeVentas(lineas)[0]?.id) ?? periodoDeFecha(hoyIso()).id;
    mutate(empezarConDatosPropios(id), { mensaje: 'Quitaste los datos de demostración.' });
    irAPeriodo(id);
  };

  const pagosDe = (id) => {
    const p = datos.periodos.find((x) => x.id === id);
    return { periodo: p, calculo: calcularPeriodo(datos, p) };
  };

  const aplicar = () => {
    const conCambios = partes.filter((p) => p.cambian || p.comparacion.informativas.length || p.opciones.filas.length);
    const suma = (f) => conCambios.reduce((n, p) => n + f(p), 0);
    const nuevos = porAbrir(conCambios);
    const texto = resumenCarga({
      nuevas: suma((p) => p.comparacion.nuevas.length + (p.opciones.incluirOtrasFechas ? p.comparacion.otrasFechas.length : 0)),
      cambiadas: suma((p) => p.comparacion.cambiadas.length),
      provis: suma((p) => provisDeCarga(p.comparacion, p.opciones).length),
      excluidas: suma((p) => (p.opciones.ausentes === AUSENTES.EXCLUIR ? ausentesDe(p.comparacion, p.opciones).length : 0)),
      senaladas: suma((p) => (p.opciones.ausentes === AUSENTES.REVISAR ? ausentesDe(p.comparacion, p.opciones).filter((l) => !l.falta).length : 0)),
    });
    const donde = conCambios.length > 1 ? ` en ${conCambios.length} periodos` : conCambios[0].id !== periodo.id ? ` en el periodo ${nombreDe(conCambios[0].id)}` : '';
    const ahora = new Date().toISOString();
    mutate(todos(
      ...nuevos.flatMap((id) => [abrirPeriodo(id), registrar({ accion: 'abrir-periodo', periodo: id })]),
      aplicarReparto(conCambios, { ...comunes, archivo, modificado, persona: perfil.nombre }, ahora),
      recordarOcultas(conCambios[0].id, conOcultas ? { fuera: [], contadas: ocultas.porDecidir } : { fuera: ocultas.porDecidir, contadas: [] }, ahora),
      recordarColumnas(Object.fromEntries((leido.recordadas ?? []).map((c) => [c.nombre, c.campo]))),
    ), {
      mensaje: `Cargaste ${archivo}${donde}: ${[texto || (suma((p) => p.comparacion.informativas.length) && plural(suma((p) => p.comparacion.informativas.length), 'venta actualizada', 'ventas actualizadas')), porCorregir && plural(porCorregir, 'fila pendiente', 'filas pendientes')].filter(Boolean).join(', ')}.`,
      // El efecto en el pago se registra cuando hay un solo periodo: con varios, no sería el de ninguno.
      ...(conCambios.length === 1 && !nuevos.length ? { pagos: pagosDe(conCambios[0].id) } : {}),
    });
    conservarExcel(conCambios.map((p) => periodoPorId(p.id)), original.current);
    if (!conCambios.some((p) => p.id === periodo.id)) irAPeriodo(conCambios.at(-1).id);
    limpiar();
    // El botón está al final de la comparación y lo que llegó se resume al inicio.
    if (pagina.current) pagina.current.scrollTop = 0;
  };

  const pasarARevision = () => {
    mutate(todos(cambiarEstadoPeriodo(periodo.id, 'en-revision'), registrar({ accion: 'pasar-a-revision', periodo: periodo.id })), { mensaje: 'El periodo pasó a revisión.' });
    navegar(rutaDe('revisar', { periodo: periodo.id }));
  };

  const avance = useMemo(() => avancePorVendedor(datos, periodo), [datos, periodo]);
  const [elegidas, setElegidas] = useState({}); // días del historial abiertos o plegados a mano: { [id]: abierto }
  const calculoDe = (id) => (id === periodo.id ? calculo : calcularPeriodo(datos, datos.periodos.find((p) => p.id === id)));
  const historial = useMemo(() => {
    return cargasRecientes(datos.periodos)
      .map((c) => ({ ...c, pendientes: calculoDe(c.periodo).lineas.filter((l) => l.estado === 'por-revisar' && esDeCarga(l, c.id)).length }));
  }, [datos, periodo, calculo]);
  // Los archivos de un mismo día son una sola carga, que se deshace completa o por archivo.
  const dias = cargasPorDia(historial).map(({ cargas, ...g }) => {
    if (cargas.length === 1) return { ...cargas[0], filtro: cargas[0].id };
    const suma = (campo) => cargas.reduce((n, c) => n + c[campo], 0);
    const extremo = (campo, mayor) => cargas.map((c) => c[campo]).reduce((m, x) => ((x > m) === mayor ? x : m));
    return {
      ...g, cargas, filtro: g.dia, ids: cargas.map((c) => c.id), archivo: `${cargas.length} archivos`, vendedores: new Set(cargas.flatMap((c) => c.vendedores ?? [])).size,
      desde: extremo('desde', false), hasta: extremo('hasta', true), nuevas: suma('nuevas'), cambiadas: suma('cambiadas'),
      pendientes: calculoDe(g.periodo).lineas.filter((l) => l.estado === 'por-revisar' && cargas.some((c) => esDeCarga(l, c.id))).length,
    };
  });
  const delDia = dias.filter((c) => c.periodo === periodo.id);
  // El último día se ve con sus archivos: ahí está lo que se acaba de cargar.
  const abierto = (g) => elegidas[g.id] ?? g.id === dias[0].id;
  const filasHistorial = dias.flatMap((g) => (g.cargas && abierto(g) ? [g, ...g.cargas.map((c) => ({ ...c, filtro: c.id, hija: true }))] : [g]));
  const columnasCargas = [{
    id: 'archivo', titulo: 'Archivo',
    celda: (c) => (c.cargas ? (
      <EnFila>
        <button type="button" className="dia-de-carga" aria-expanded={abierto(c)} onClick={(e) => { e.stopPropagation(); setElegidas((x) => ({ ...x, [c.id]: !abierto(c) })); }}>
          <IconDesplegar className="icono" aria-hidden="true" />
          <span className="celda-doble"><strong>{c.archivo}</strong>{c.vendedores > 0 && <span className="nota">{plural(c.vendedores, 'vendedor', 'vendedores')}</span>}</span>
        </button>
      </EnFila>
    ) : <span className={`celda-doble${c.hija ? ' celda-doble--hija' : ''}`}><strong className="celda-archivo">{c.archivo}</strong>{c.persona && <span className="nota">{c.persona}</span>}</span>),
  }, ...COLUMNAS_CARGAS, {
    id: 'deshacer', titulo: <span className="solo-lectores">Deshacer carga</span>, alinear: 'fin',
    celda: (c) => <EnFila><Boton icono={IconDeshacer} aria-label={`Deshacer la carga de ${c.archivo}${c.cargas ? ` del ${fechaCorta(c.dia)}` : ''}${c.grupo ? ` en el periodo ${enFrase(periodoPorId(c.periodo))}` : ''}`} onClick={(e) => { e.stopPropagation(); cambiar({ deshacer: c.id }); }}>Deshacer</Boton></EnFila>,
  }];

  return (
    <div className="pagina pagina--documento" ref={pagina}>
      <PageHeader antetitulo={nombrePeriodo(periodo)} titulo="Carga de ventas"
        acciones={periodo.estado === 'en-carga' && periodo.lineas.length > 0 && !lineas && (
          <Boton variante="primario" onClick={pasarARevision}>Pasar a revisión</Boton>
        )} />

      {datos.demo && !datos.practica && (
        <Banner tono="info" icono={IconInfo} accion={<Boton onClick={empezar} disabled={leyendo} motivo="Leyendo el archivo">Empezar con datos propios</Boton>}>
          Los datos actuales son de demostración. Al empezar con datos propios se quitan los vendedores, precios y ventas de ejemplo.
        </Banner>
      )}

      {!comparacion && <FilasPendientes periodo={periodo} />}
      {!comparacion && <CargaCompleta periodo={periodo} />}
      {!comparacion && (
        <Informacion periodo={periodo} productos={productosDelPeriodo(datos, periodo)} vendedores={datos.vendedores} ultima={delDia[0]}
          onRevisar={(carga) => navegar(rutaDe('revisar', { periodo: periodo.id, carga }))}
          onLista={() => navegar(rutaDe('productos', { periodo: periodo.id, actualizar: '1' }))}
          onCuotas={() => navegar(rutaDe('vendedores', { periodo: periodo.id, vista: 'montos' }))} onFormato={(formato) => cambiar({ formato })} />
      )}

      {!comparacion && <AvanceVendedores periodo={periodo} avance={avance} onCargar={() => pagina.current?.querySelector('.zona-archivo input')?.click()} />}

      <Region titulo="Archivo de SIEERP" data-recorrido="carga-archivo">
        {cerrado ? (
          <p>El periodo está cerrado y no admite más ventas. Elige otro periodo en la barra lateral.</p>
        ) : (
          <div className="formulario-panel" aria-busy={leyendo}>
            <ZonaArchivo varios accept={ACEPTA_EXCEL} lista={Boolean(lineas)} onArchivo={leer} titulo={leyendo ? LEYENDO[leyendo] : archivo || 'Elige o arrastra uno o varios Excel de ventas'}
              detalle={lineas
                ? `${elegidos.length ? 'Haz clic para sumar otro archivo. ' : ''}${plural(lineas.length, 'venta', 'ventas')} del ${comparacion.desde === comparacion.hasta ? '' : `${fecha(comparacion.desde)} al `}${fecha(comparacion.hasta)}, ${soles(sumar(lineas.map((l) => l.total)))}`
                : leido?.errores.length ? 'Elige otro archivo o suéltalo aquí' : 'El Excel de SIEERP: de todos los vendedores, uno por vendedor o un libro con una hoja por vendedor'} />
            {datos.practica && !lineas && <div className="formulario__acciones">
              <Boton onClick={() => verEjemplo('1')}>Usar un archivo de ejemplo</Boton>
              <Boton onClick={() => verEjemplo('2')}>Usar un ejemplo con dos periodos</Boton>
              <Boton onClick={() => verEjemplo('3')}>Usar un Excel de comisiones de ejemplo</Boton>
            </div>}
            {leido && elegidos.length > 1 && <ListaArchivos archivos={elegidos} leido={leido} onQuitar={(nombre) => leer(elegidos.filter((a) => a.name !== nombre), { agregar: false })} />}
            {leido?.porReconocer && <ColumnasPropias key={elegidos.map((a) => a.name).join()} porReconocer={leido.porReconocer} onUsar={(c) => leer(elegidos, { columnas: { ...(columnasDe ?? columnasRecordadas(datos)), ...Object.fromEntries(Object.entries(c).map(([nombre, campo]) => [simple(nombre), campo])) } })} />}
            {leido && !lineas && !leido.porReconocer && leido.errores.length > 0 && !listaDePrecios && <Errores errores={leido.errores} />}
            {listaDePrecios && (
              <Banner accion={<Boton variante="primario" onClick={() => { llevarArchivo(listaDePrecios); navegar(rutaDe('productos', { periodo: periodo.id, actualizar: '1' })); }}>Abrirla en el catálogo</Boton>}>
                <strong>{listaDePrecios.name} es una lista de precios.</strong> Aquí van las ventas de SIEERP. La lista se carga en Catálogo de productos y no cambia nada hasta que la apliques.
              </Banner>
            )}
            {!lineas && <p className="nota">Columnas obligatorias: {columnasVisibles('ventas').filter((c) => c.obligatoria).map((c) => c.columna).join(', ')}.</p>}
            {!lineas && (
              <details className="detalle-plegable" open={!delDia.length}>
                <summary>Pasos para actualizar las ventas</summary>
                <ol>
                  <li>En SIEERP, descarga las ventas desde el {fecha(periodo.desde)} hasta {periodo.hasta < hoyIso() ? `el ${fecha(periodo.hasta)}` : 'hoy'}. Así también se detecta lo que cambió o se anuló. Si descargas solo las nuevas, se suman a las que ya están.</li>
                  <li>Elige aquí el archivo. Si descargas vendedor por vendedor, elige todos los archivos a la vez o cárgalos uno por uno: cada archivo se compara solo con las ventas de sus vendedores. Verás qué es nuevo, qué cambió y cómo queda el total, antes de guardar.</li>
                  <li>Revisa lo que llegó. Tus correcciones, exclusiones y consultas se conservan. Si una venta que ya revisaste cambió en SIEERP, vuelve a Por revisar con el dato de antes y el de ahora.</li>
                </ol>
              </details>
            )}
          </div>
        )}
      </Region>

      {comparacion && !varios && parte.id !== periodo.id && (
        <Banner tono="info" icono={IconInfo}>
          <strong>Las ventas del archivo son del periodo {nombreDe(parte.id)}.</strong> {parte.estado === 'cerrado'
            ? 'Está cerrado y no admite más ventas.'
            : `Se cargan en ese periodo${parte.estado === 'nuevo' ? ', que se abre al cargarlas' : ''}, aunque ahora esté elegido el periodo ${enFrase(periodo)}.`}
        </Banner>
      )}

      {varios && (
        <Reparto reparto={reparto} vista={parte.id} incluido={incluido} onVer={setIdVista} onCargar={(id, cargar) => elegir(id, { cargar })}
          onTodos={(cargar) => setElegido((e) => Object.fromEntries(reparto.map((x) => [x.id, { ...e[x.id], cargar }])))} />
      )}

      {comparacion && (
        <Region titulo="Comparación con el periodo" subtitulo={nombrePeriodo(suPeriodo)} data-recorrido="carga-comparacion">
          <div className="formulario-panel">
            <div className="resumen-cambios" data-recorrido="carga-resumen">
              <div><strong>{numero(comparacion.nuevas.length, 0)}</strong><span>Nuevas</span></div>
              <div><strong>{numero(comparacion.cambiadas.length, 0)}</strong><span>Con cambios</span></div>
              <div><strong>{numero(comparacion.iguales, 0)}</strong><span>Ya cargadas</span></div>
              <div className={ausentes.length && parte.estado !== 'cerrado' ? 'resumen-cambios--alerta' : ''}><strong>{numero(ausentes.length, 0)}</strong><span>Ausentes</span></div>
            </div>

            {parte.estado === 'cerrado' && comparacion.nuevas.length > 0 && <DiferenciasDelCierre cerrado={suPeriodo} ventas={comparacion.nuevas} />}
            {anterior && (
              <Banner><strong>Este archivo es anterior al último que cargaste ({masReciente.archivo}).</strong> Si lo cargas, {comparacion.cambiadas.length === 1 ? '1 venta vuelve a sus datos anteriores' : `${numero(comparacion.cambiadas.length, 0)} ventas vuelven a sus datos anteriores`}. Revisa los cambios o elige la descarga más reciente.</Banner>
            )}
            {!anterior && vuelven > 0 && (
              <Banner><strong>{plural(vuelven, 'venta vuelve', 'ventas vuelven')} a un dato que una carga anterior ya había cambiado.</strong> Ocurre con una descarga antigua que se volvió a guardar. Revisa los cambios o elige la descarga más reciente.</Banner>
            )}
            {otrosAnteriores.length > 0 && (
              <Banner><strong>También hay ventas que vuelven a un dato anterior en {otrosAnteriores.length === 1 ? 'el periodo' : 'los periodos'} {otrosAnteriores.map((p) => nombreDe(p.id)).join(', ')}.</strong> Elige su fila en "Periodos del archivo" para verlas.</Banner>
            )}
            {porDecidir.length > 0 && (
              <>
                <Banner><strong>{plural(porDecidir.length, 'venta figura', 'ventas figuran')} más de una vez con datos distintos.</strong> Suele ser una versión antigua que quedó en el Excel, a veces en una hoja oculta. Al cargar pasa{porDecidir.length === 1 ? '' : 'n'} a Por revisar, donde eliges cuál vale. Mientras tanto se cuentan todas.</Banner>
                <Cambios titulo="Versiones por decidir" rotulos={['Una versión', 'Otra versión']} notaDe={() => ''}
                  cambiadas={porDecidir.map(({ versiones: [[una], [otra]] }) => ({ antes: una, despues: otra, campos: camposDistintos([una, otra]) }))} />
              </>
            )}
            {distintas.length > porDecidir.length && (
              <p className="nota">{distintas.length - porDecidir.length === 1 ? '1 venta con varias versiones no se señala: ya decidiste sobre ella o es de otro periodo.' : `${distintas.length - porDecidir.length} ventas con varias versiones no se señalan: ya decidiste sobre ellas o son de otro periodo.`}</p>
            )}
            {comparacion.salto && (
              <Banner><strong>No hay ventas {comparacion.salto.desde === comparacion.salto.hasta ? `del ${fecha(comparacion.salto.desde)}` : `del ${fecha(comparacion.salto.desde)} al ${fecha(comparacion.salto.hasta)}`}.</strong> Ni en la app ni en este archivo. Si las hubo, descarga también esos días.</Banner>
            )}
            {esExcelDeComisiones(leido) && (
              <Banner tono="info" icono={IconInfo}><strong>Parece el Excel de comisiones, y no la descarga de SIEERP.</strong> Se leen sus ventas y la marca "PR" de sus observaciones. Los cálculos y descuentos que tiene escritos no se usan, porque la app los calcula. Una venta corregida a mano en ese Excel se carga con la corrección.</Banner>
            )}
            {leido.sinLeer.length > 0 && (
              <Banner><strong>{leido.sinLeer.length === 1 ? 'No se leyó una hoja' : `No se leyeron ${leido.sinLeer.length} hojas`}.</strong> {leido.sinLeer.map((h) => `${h.hoja}: ${h.motivo}`).join(' ')}</Banner>
            )}
            <FilasDanadas filas={filas} />
            {!deComisiones && comparacion.precioDeExcel.length > 0 && parte.estado !== 'cerrado' && (
              <div className="formulario-panel" data-recorrido="carga-precio-excel">
                <Banner><strong>{plural(comparacion.precioDeExcel.length, 'venta tiene', 'ventas tienen')} en SIEERP un precio distinto del que vino de tu Excel de comisiones.</strong> Al cargar vale el de SIEERP. Si lo corregiste a mano, puedes conservar el tuyo.</Banner>
                <Interruptor etiqueta="Conservar el precio de mi Excel" activo={Boolean(parte.opciones.conservarPrecio)} onCambio={(v) => elegir(parte.id, { conservarPrecio: v })}
                  detalle={comparacion.precioDeExcel.slice(0, 5).map((c) => `${c.despues.descripcion || c.despues.codigoProducto}: ${soles(c.antes.precioVenta)} en tu Excel y ${soles(c.despues.precioVenta)} en SIEERP`).join('. ')} />
              </div>
            )}
            {ocultas.fuera.length > 0 && (
              <Decidido onOtraVez={() => setOcultasOtraVez(true)}>
                {plural(ocultas.fuera.length, 'venta oculta sigue', 'ventas ocultas siguen')} fuera, como decidiste el {fecha(diaDeCarga(ocultas.cuando))}.
              </Decidido>
            )}
            {ocultas.porDecidir.length > 0 && (
              <>
                <ListaVentas titulo={`${plural(ocultas.porDecidir.length, 'venta está en una fila u hoja oculta', 'ventas están en filas u hojas ocultas')} del Excel`} ventas={ocultas.porDecidir}
                  detalle="Una fila queda oculta al filtrar la hoja o al ocultarla a mano, y sigue en el archivo." />
                <Interruptor etiqueta="Contar las ventas ocultas" detalle="Si lo desactivas, no se cargan y no se vuelve a preguntar mientras sigan iguales." activo={conOcultas} onCambio={setConOcultas} />
              </>
            )}
            {futuras.length > 0 && (
              <Banner><strong>{plural(futuras.length, 'venta tiene', 'ventas tienen')} fecha posterior a hoy.</strong> La primera es del {fecha(futuras.map((l) => l.fecha).sort()[0])}. Revisa en SIEERP si el día y el mes están cambiados.</Banner>
            )}
            {leido.repetidas.length > 0 && (
              <>
                <ListaVentas titulo={`${plural(leido.repetidas.length, 'fila repite', 'filas repiten')} una venta que ya está en el archivo`} ventas={leido.repetidas}
                  detalle="Tienen los mismos datos y aparecen otra vez después de otros documentos. Ocurre al unir dos descargas con fechas en común." />
                <Interruptor etiqueta="Contar una sola vez las filas repetidas" detalle="Si lo desactivas, cada repetición suma como otra venta." activo={unaVez} onCambio={setUnaVez} />
              </>
            )}

            {leido.tablas.length > (elegidos.length > 1 ? archivosLeidos : 1) && (
              <p className="nota">Ventas leídas: {leido.tablas.map((t) => `${archivosLeidos > 1 ? t.archivo : ''}${archivosLeidos > 1 && leido.tablas.some((x) => x !== t && x.archivo === t.archivo) ? ', ' : ''}${archivosLeidos === 1 || leido.tablas.some((x) => x !== t && x.archivo === t.archivo) ? `hoja ${t.hoja}` : ''} (${numero(t.ventas, 0)})`).join(', ')}.</p>
            )}
            {sobran.length > 0 && (
              <p className="nota">Columnas del archivo que no se usan: {sobran.slice(0, TOPE_COLUMNAS).join(', ')}{sobran.length > TOPE_COLUMNAS ? ` y ${sobran.length - TOPE_COLUMNAS} más` : ''}.</p>
            )}
            {leido.recordadas?.length > 0 && (
              <Banner tono="info" icono={IconInfo} accion={elegidos.length > 0 && <Boton onClick={() => leer(elegidos, { columnas: {} })}>Cambiar columnas</Boton>}>
                {leido.recordadas.map((c) => `La columna "${c.nombre}" se lee como ${DATO_DE_COLUMNA[c.campo] ?? c.campo}`).join('. ')}, como indicaste.
              </Banner>
            )}
            {leido.equivalentes?.length > 0 && (
              <p className="nota">Columnas reconocidas con otro nombre: {leido.equivalentes.map((c) => `"${c.nombre}" es ${c.campo}`).join(', ')}.</p>
            )}
            {leido.seguidas > 0 && (
              <p className="nota">{plural(leido.seguidas, 'fila es idéntica', 'filas son idénticas')} a otra seguida del mismo documento. Se cuentan todas, porque un producto puede anotarse dos veces en una venta.</p>
            )}

            {comparacion.cambiadas.length > 0 && <Cambios cambiadas={comparacion.cambiadas} notaDe={(c) => [c.vuelve && 'Vuelve a un dato anterior', c.antes.correccion && 'Conserva su corrección'].filter(Boolean).join('. ')} />}
            {comparacion.corregidas > 0 && (
              <p className="nota">{comparacion.corregidas === 1 ? '1 venta con cambios tiene una corrección manual, que se conserva.' : `${numero(comparacion.corregidas, 0)} ventas con cambios tienen correcciones manuales, que se conservan.`}</p>
            )}

            {parte.estado !== 'cerrado' && <MarcaPR comparacion={comparacion} ventas={provisDeCarga(comparacion, { ...parte.opciones, marcarProvis: true })} varios={varios} activo={marcarProvis} onCambio={setMarcarProvis} />}
            {parte.estado !== 'cerrado' && <Ausentes comparacion={comparacion} ventas={ausentes} opciones={parte.opciones} onCambio={(c) => elegir(parte.id, c)} />}
            {comparacion.reaparecen.length > 0 && (
              <p className="nota">{plural(comparacion.reaparecen.length, 'venta señalada como ausente vuelve', 'ventas señaladas como ausentes vuelven')} a figurar en el archivo. Se quita la señal.</p>
            )}

            {comparacion.otrasFechas.length > 0 && parte.estado !== 'cerrado' && (
              <>
                <ListaVentas titulo={`${plural(comparacion.otrasFechas.length, 'venta tiene', 'ventas tienen')} fecha de otro periodo`} ventas={comparacion.otrasFechas}
                  detalle={`No se cargan. ${periodosDeVentas(comparacion.otrasFechas).map((p) => `${plural(p.ventas, 'venta es', 'ventas son')} del periodo ${nombreDe(p.id)}`).join('. ')}.`} />
                <Interruptor etiqueta="Cargar en este periodo las ventas de otras fechas" detalle={'Quedan por revisar con la observación "Fuera del periodo".'}
                  activo={Boolean(parte.opciones.incluirOtrasFechas)} onCambio={(v) => elegir(parte.id, { incluirOtrasFechas: v })} />
              </>
            )}

            {comparacion.vendedoresNuevos.length > 0 && (
              <Interruptor etiqueta={`Agregar ${plural(comparacion.vendedoresNuevos.length, 'vendedor nuevo', 'vendedores nuevos')}`}
                detalle={`${comparacion.vendedoresNuevos.slice(0, 8).map((v) => `${nombrePropio(v.nombre) || 'Sin nombre'} (${v.codigo})`).join(', ')}${comparacion.vendedoresNuevos.length > 8 ? ` y ${comparacion.vendedoresNuevos.length - 8} más` : ''}. La cuota se registra después en Vendedores, Cuotas y descuentos.`}
                activo={registrarVendedores} onCambio={setRegistrarVendedores} />
            )}
            {comparacion.productosNuevos.length > 0 && (
              <p className="nota">{plural(comparacion.productosNuevos.length, 'producto no está', 'productos no están')} en la lista de precios. Sus ventas quedan por revisar hasta que tengan precio y comisión.</p>
            )}

            {comparacion.informativas.length > 0 && (
              <p className="nota">{plural(comparacion.informativas.length, 'venta cambió', 'ventas cambiaron')} en datos que no afectan el pago, como el punto de venta. Se actualizan sin volver a revisión.</p>
            )}

            {parte.cambian > 0 && efecto && (
              <Efecto titulo={varios ? 'Resultado al cargar en este periodo' : 'Resultado al cargar'} filas={[
                ['Ventas por revisar', efecto.porRevisar, (n) => numero(n, 0)],
                [nombreTotal(suPeriodo), efecto.total],
              ]} />
            )}

            <div className="formulario__acciones carga__acciones" data-recorrido="carga-guardar">
              <Boton onClick={limpiar}>Cancelar</Boton>
              <Boton variante="primario" onClick={aplicar} disabled={!cambian && !informativas && !porCorregir} motivo={!partes.length ? (varios ? 'No hay ningún periodo elegido' : 'El periodo está cerrado') : varios ? 'Los periodos elegidos ya tienen sus ventas del archivo' : 'El periodo ya tiene todas las ventas del archivo'}>
                {soloProvis ? `Marcar ${plural(cambian, 'venta', 'ventas')} como Provis` : cambian ? `Cargar ${plural(cambian, 'venta', 'ventas')}${partes.filter((p) => p.cambian).length > 1 ? ` en ${partes.filter((p) => p.cambian).length} periodos` : ''}` : informativas ? `Actualizar ${plural(informativas, 'venta', 'ventas')}` : porCorregir ? `Dejar ${plural(porCorregir, 'fila pendiente', 'filas pendientes')}` : 'Cargar ventas'}
              </Boton>
            </div>
          </div>
        </Region>
      )}

      {comparacion && (
        <Region titulo="Ventas del archivo por vendedor">
          <DataTable etiqueta="Ventas del archivo por vendedor" columnas={COLUMNAS_VENDEDOR} filas={totales} idFila={(f) => f.codigo} virtual={false}
            pie={{ nombre: 'Total', ventas: numero(lineas.length, 0), total: <Monto centimos={sumar(totales.map((t) => t.total))} fuerte /> }} />
        </Region>
      )}

      {!comparacion && (
        <Region titulo="Historial de cargas" subtitulo={`Los archivos de un mismo día van juntos y se deshacen completos o uno por uno. Quedan los ${TOPE_DIAS_DE_CARGA} días más recientes. Al salir uno, sus ventas y correcciones se conservan.`} data-recorrido="carga-anteriores"
          acciones={periodo.estado === 'en-revision' && porRevisar > 0 && (
            <Boton icono={IconRevisar} onClick={() => navegar(rutaDe('revisar', { periodo: periodo.id }))}>Revisar {plural(porRevisar, 'venta', 'ventas')}</Boton>
          )}>
          {historial.length
            ? <DataTable etiqueta="Historial de cargas" columnas={columnasCargas} filas={filasHistorial} virtual={false} accion="Revisar"
                onSeleccionar={(_, c) => navegar(rutaDe('revisar', { periodo: c.periodo, carga: c.filtro }))} />
            : <p className="nota">{datos.demo && periodo.lineas.length ? `Las ventas ${datos.practica ? 'de la práctica' : 'de demostración'} no vienen de un archivo.` : 'No hay archivos cargados.'}</p>}
        </Region>
      )}

      <PanelFormato id={params.get('formato')} onCerrar={() => cambiar({ formato: '' })} />
      <DeshacerCarga carga={[...dias, ...historial].find((c) => c.id === params.get('deshacer'))} onElegir={(id) => cambiar({ deshacer: id })} />
    </div>
  );
}

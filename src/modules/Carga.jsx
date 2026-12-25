import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AUSENTES, ausentesDe, buscarRepetidas, cargasRecientes, conVersiones, esDeCarga, esExcelDeComisiones, leerHojasSieerp, periodosDeVentas, reconocerCodigos, totalesPorVendedor, TOPE_CARGAS, tratoSugerido, ultimaDescarga, ventasQueCambian } from '../domain/carga.js';
import { ARCHIVOS_EJEMPLO, hojasDeEjemplo } from '../domain/ejemplo.js';
import { sumar } from '../domain/dinero.js';
import { columnasVisibles } from '../domain/formatos.js';
import { cambiosDentroDelPeriodo, productosDelPeriodo } from '../domain/listasPrecios.js';
import { calcularPeriodo, nombreTotal } from '../domain/calculo.js';
import { aplicarReparto, repartirCarga } from '../domain/repartirCarga.js';
import { hoyIso, nombrePeriodo, periodoDeFecha, periodoPorId } from '../domain/periodo.js';
import { fecha, fechaCorta, fechaHora, nombrePropio, numero, plural, soles } from '../lib/formato.js';
import { IconCargar, IconCuota, IconDeshacer, IconInfo, IconRevisar } from '../lib/icons.js';
import { useConsulta } from '../lib/consulta.js';
import { rutaDe } from '../navigation.js';
import { useAnotarFalla, useConservarExcel, useDatos, useEfecto, usePeriodo } from '../store/DatosContext.jsx';
import { abrirPeriodo, cambiarEstadoPeriodo, empezarConDatosPropios, registrar, todos } from '../store/mutators.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { ACEPTA_EXCEL, Banner, Efecto, Interruptor, Segmentado, ZonaArchivo } from '../ui/formulario.jsx';
import { Boton, DataTable, Monto, PageHeader, Region, SinDato } from '../ui/ui.jsx';
import { CargaCompleta } from './CargaCompleta.jsx';
import { DiferenciasDelCierre } from './DiferenciasDelCierre.jsx';
import { Cambios, ListaVentas } from './apoyoCarga.jsx';
import { camposDistintos } from './apoyoRevision.jsx';
import { BotonFormato, PanelFormato } from './FormatoArchivo.jsx';
import { DeshacerCarga } from './DeshacerCarga.jsx';

const TOPE_ERRORES = 40;
const TOPE_COLUMNAS = 20;

const enFrase = (p) => nombrePeriodo(p).replace(/^Del/, 'del');

function resumenCarga({ nuevas, cambiadas, excluidas, senaladas }) {
  return [
    nuevas && plural(nuevas, 'venta nueva', 'ventas nuevas'),
    cambiadas && plural(cambiadas, 'venta con cambios', 'ventas con cambios'),
    excluidas && plural(excluidas, 'venta excluida', 'ventas excluidas'),
    senaladas && plural(senaladas, 'venta ausente por revisar', 'ventas ausentes por revisar'),
  ].filter(Boolean).join(', ');
}

/** La falla para el registro de errores, sin datos de las ventas. */
function fallaDeLectura(leido) {
  if (!leido?.errores.length) return null;
  const filas = leido.errores.filter((e) => e.fila > 0);
  return filas.length ? `Excel de ventas: ${plural(filas.length, 'fila', 'filas')} sin leer, desde la fila ${filas[0].fila}` : 'Excel de ventas: no se pudo leer';
}

/** Lo que no se pudo leer. Si son datos de algunas filas, las demás ventas se pueden cargar. */
function Errores({ errores, leidas, omitir, onOmitir }) {
  const deFila = errores.filter((e) => e.fila > 0);
  const generales = errores.filter((e) => !(e.fila > 0)).map((e) => <p key={e.mensaje} className="error" role="alert">{e.mensaje}</p>);
  if (!deFila.length) return generales;
  const filas = new Set(deFila.map((e) => `${e.lugar}|${e.fila}`)).size;
  return (
    <section className="formulario-panel" aria-label="Datos por corregir en el archivo">
      {generales}
      <p className="error" role="alert">
        {plural(filas, 'fila tiene un dato', 'filas tienen datos')} que no se {filas === 1 ? 'entiende' : 'entienden'}. Corrige cada celda en el Excel, guárdalo y vuelve a elegirlo{leidas > 0 && !generales.length ? ', o carga solo las demás ventas' : ''}.
      </p>
      {leidas > 0 && !generales.length && (
        <Interruptor etiqueta={leidas === 1 ? 'Cargar la otra venta' : `Cargar las otras ${numero(leidas, 0)} ventas`} activo={omitir} onCambio={onOmitir}
          detalle={`${filas === 1 ? 'La fila de abajo queda' : `Las ${filas} filas de abajo quedan`} sin cargar hasta que ${filas === 1 ? 'la corrijas' : 'las corrijas'} y vuelvas a elegir el archivo.`} />
      )}
      <table className="tabla-cambios">
        <thead><tr><th scope="col">Celda</th><th scope="col">Columna</th><th scope="col">Motivo y corrección</th></tr></thead>
        <tbody>
          {deFila.slice(0, TOPE_ERRORES).map((e) => (
            <tr key={`${e.lugar}-${e.fila}-${e.columna}`}><td><span className="celda-doble"><span>{e.celda ?? `Fila ${e.fila}`}</span>{e.lugar && <span className="nota">{e.lugar}</span>}</span></td><td>{e.columna}</td><td>{e.mensaje}</td></tr>
          ))}
        </tbody>
      </table>
      {deFila.length > TOPE_ERRORES && <p className="nota">Y {plural(deFila.length - TOPE_ERRORES, 'dato más', 'datos más')}.</p>}
    </section>
  );
}

const COLUMNAS_VENDEDOR = [
  { id: 'nombre', titulo: 'Vendedor', valor: (f) => f.nombre, celda: (f) => <>{nombrePropio(f.nombre) || 'Sin nombre'} <span className="nota">Código {f.codigo}</span></> },
  { id: 'ventas', titulo: 'Ventas', valor: (f) => f.ventas, celda: (f) => numero(f.ventas, 0), alinear: 'fin' },
  { id: 'total', titulo: 'Total', valor: (f) => f.total, celda: (f) => <Monto centimos={f.total} />, alinear: 'fin' },
];

const COLUMNAS_CARGAS = [
  { id: 'archivo', titulo: 'Archivo', valor: (c) => c.archivo, celda: (c) => <span className="celda-doble"><strong className="celda-archivo">{c.archivo}</strong>{c.persona && <span className="nota">{c.persona}</span>}</span> },
  { id: 'fecha', titulo: 'Fecha de carga', valor: (c) => c.fecha, celda: (c) => fechaHora(c.fecha) },
  {
    id: 'rango', titulo: 'Fechas de las ventas', valor: (c) => c.desde,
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
  { id: 'nuevas', titulo: 'Nuevas', valor: (c) => c.nuevas, celda: (c) => numero(c.nuevas, 0), alinear: 'fin', prioridad: 2 },
  { id: 'cambiadas', titulo: 'Con cambios', valor: (c) => c.cambiadas, celda: (c) => numero(c.cambiadas, 0), alinear: 'fin', prioridad: 2 },
  { id: 'pendientes', titulo: 'Por revisar', valor: (c) => c.pendientes, celda: (c) => numero(c.pendientes, 0), alinear: 'fin' },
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

const TRATO_AUSENTES = {
  [AUSENTES.CONSERVAR]: 'Siguen contando y no se señalan. Corresponde cuando el archivo está incompleto.',
  [AUSENTES.REVISAR]: 'Siguen contando y quedan en Por revisar, para decidir una por una si se anularon.',
  [AUSENTES.EXCLUIR]: 'Dejan de sumar comisión. Si aparecen en otra carga, se incluyen otra vez.',
};

function Ausentes({ comparacion, ventas, opciones, onCambio }) {
  const { sinVendedor, deSinVendedor } = comparacion;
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
          <p className="nota">{TRATO_AUSENTES[opciones.ausentes]}</p>
        </div>
      )}
      {deSinVendedor.length > 0 && (
        <Interruptor etiqueta="El archivo es de todos los vendedores" activo={Boolean(opciones.todosLosVendedores)} onCambio={(v) => onCambio({ todosLosVendedores: v })}
          detalle={`No trae ventas de ${sinVendedor.map((v) => `${nombrePropio(v.nombre) || `código ${v.codigo}`} (${plural(v.ventas, 'cargada', 'cargadas')} en esas fechas)`).join(', ')}. Si lo activas, esas ventas se cuentan como ausentes.`} />
      )}
    </>
  );
}

/** Los tres datos que necesita el cálculo, hasta dónde llegan y el formato del archivo de cada uno. */
function Informacion({ periodo, productos, vendedores, cargas, onRevisar, onLista, onCuotas, onFormato }) {
  const ultima = cargas[0];
  const hasta = periodo.lineas.reduce((m, l) => (l.fecha > m ? l.fecha : m), '');
  const listas = cambiosDentroDelPeriodo(productos);
  const reciente = listas.at(-1);
  const cerrado = periodo.estado === 'cerrado';
  const conVentas = new Set(periodo.lineas.map((l) => l.codigoVendedor));
  const delPeriodo = [...new Set([...vendedores.filter((v) => v.estado !== 'retirado').map((v) => v.codigo), ...conVentas])];
  const sinVentas = conVentas.size ? vendedores.filter((v) => v.estado !== 'retirado' && !conVentas.has(v.codigo)) : [];
  const conCuota = delPeriodo.filter((c) => periodo.config.cuotas?.[c]?.length).length;
  return (
    <section aria-label="Información para el cálculo">
      <h2 className="informacion__titulo">Información para el cálculo</h2>
      <div className="informacion" data-recorrido="carga-informacion">
        <section className="tarjeta" aria-label="Ventas de SIEERP">
          <p className="heroe__etiqueta">Ventas de SIEERP</p>
          <p className="informacion__dato">{hasta ? `Hasta el ${fecha(hasta)}` : 'Sin ventas cargadas'}</p>
          <p className="nota">{hasta ? `${plural(periodo.lineas.length, 'venta cargada', 'ventas cargadas')}.` : 'Elige el archivo aquí abajo.'}
            {ultima && ` Última carga: ${fechaHora(ultima.fecha)}, ${plural(ultima.nuevas, 'venta nueva', 'ventas nuevas')} y ${numero(ultima.cambiadas, 0)} con cambios.`}
            {sinVentas.length > 0 && ` Sin ventas en el periodo: ${sinVentas.slice(0, 4).map((v) => v.nombre).join(', ')}${sinVentas.length > 4 ? ` y ${sinVentas.length - 4} más` : ''}.`}</p>
          <div className="informacion__acciones">
            {!cerrado && ultima?.pendientes > 0 && <Boton icono={IconRevisar} onClick={() => onRevisar(ultima.id)}>Revisar {plural(ultima.pendientes, 'venta', 'ventas')} de esta carga</Boton>}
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
            {!cerrado && <Boton icono={IconCargar} onClick={onLista}>Actualizar lista</Boton>}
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
  const [omitir, setOmitir] = useState(false); // cargar sin las filas que no se entienden
  const lector = useRef(null); // si se elige otro archivo mientras se lee uno, la lectura anterior se detiene
  useEffect(() => () => lector.current?.terminate(), []);
  const [registrarVendedores, setRegistrarVendedores] = useState(true);
  const cerrado = periodo.estado === 'cerrado';

  const ejemplo = datos.practica && !cerrado ? params.get('ejemplo') : null;
  const verEjemplo = (tipo) => setParams((p) => { const n = new URLSearchParams(p); if (tipo) n.set('ejemplo', tipo); else n.delete('ejemplo'); return n; });

  const vaciar = () => { lector.current?.terminate(); lector.current = null; setLeyendo(false); setUnaVez(true); setConOcultas(true); setOmitir(false); setModificado(null); setArchivo(''); setLeido(null); setElegido({}); setIdVista(null); setRegistrarVendedores(true); };
  const limpiar = () => { vaciar(); if (ejemplo) verEjemplo(null); };

  // Los archivos de ejemplo solo existen en la práctica.
  useEffect(() => {
    const hojas = ejemplo && ARCHIVOS_EJEMPLO[ejemplo] ? hojasDeEjemplo(periodo, ejemplo) : null;
    if (!hojas) return;
    vaciar();
    setArchivo(ARCHIVOS_EJEMPLO[ejemplo]);
    setLeido(leerHojasSieerp(hojas));
  }, [ejemplo, periodo.id]);

  const leer = (files) => {
    limpiar();
    const orden = [...files].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }));
    original.current = orden;
    setArchivo(orden.length > 1 ? `${orden[0].name} y ${plural(orden.length - 1, 'archivo más', 'archivos más')}` : orden[0].name);
    const otros = orden.filter((f) => !/\.xlsx$/i.test(f.name));
    if (otros.length) {
      setLeido({ lineas: [], errores: otros.map((f) => ({ fila: 0, mensaje: `${orden.length > 1 ? `${f.name}: el` : 'El'} archivo debe ser un Excel con extensión .xlsx. Si es .xls, ábrelo en Excel y guárdalo como .xlsx.` })) });
      return;
    }
    const fechas = orden.map((f) => f.lastModified).filter(Boolean).sort((a, b) => a - b);
    if (fechas.length) setModificado(new Date(fechas[0]).toISOString());
    const w = new Worker(new URL('../lib/ventas.worker.js', import.meta.url), { type: 'module' });
    lector.current = w;
    setLeyendo('leyendo');
    const terminar = (resultado) => {
      if (lector.current !== w) return;
      w.terminate();
      lector.current = null;
      setLeido(resultado);
      setLeyendo(false);
    };
    const ilegible = (nombre) => terminar({ lineas: [], errores: [{ fila: 0, mensaje: `No se pudo leer ${orden.length > 1 && nombre ? nombre : 'el archivo'}. Ábrelo en Excel, guárdalo otra vez y vuelve a elegirlo.` }] });
    w.onerror = () => ilegible();
    w.onmessage = ({ data }) => {
      if (data.ilegible) { ilegible(data.ilegible); return; }
      // La comparación ocupa la pantalla: primero se muestra en qué va.
      setLeyendo('comparando');
      setTimeout(() => terminar(data.leido), PAUSA_PARA_PINTAR);
    };
    w.postMessage(orden);
  };

  const { lineas, distintas } = useMemo(() => {
    if (!leido || !leido.lineas.length || cerrado || leido.errores.some((e) => !omitir || !(e.fila > 0))) return { lineas: null, distintas: [] };
    const ocultas = new Set(conOcultas ? [] : leido.ocultas);
    const visibles = ocultas.size ? leido.lineas.filter((l) => !ocultas.has(l)) : leido.lineas;
    // Sin las ocultas, la copia que queda a la vista es la que cuenta.
    const revision = ocultas.size ? buscarRepetidas(visibles, leido.inicios) : leido;
    const copias = new Set(unaVez ? revision.repetidas : []);
    return { lineas: conVersiones(copias.size ? visibles.filter((l) => !copias.has(l)) : visibles, revision.distintas, leido.lugares), distintas: revision.distintas };
  }, [leido, unaVez, conOcultas, omitir, cerrado]);
  const totales = useMemo(() => (lineas ? totalesPorVendedor(reconocerCodigos(datos, periodo, lineas)) : []), [lineas, datos, periodo]);

  // El archivo se compara con cada periodo del que trae ventas. Los que faltan se abren aparte para verlos, y se guardan al cargar.
  const { abiertos, reparto } = useMemo(() => {
    if (!lineas) return { abiertos: datos, reparto: [] };
    const nuevos = periodosDeVentas(lineas).map((p) => p.id).filter((id) => !datos.periodos.some((p) => p.id === id)).sort();
    const conNuevos = todos(...nuevos.map((id) => abrirPeriodo(id)))(datos);
    return { abiertos: conNuevos, reparto: repartirCarga(conNuevos, lineas, { nuevos: new Set(nuevos), hoy: hoyIso(), sinCargar: [...leido.errores.map((e) => e.venta), ...(conOcultas ? [] : leido.ocultas)] }) };
  }, [datos, lineas, leido, conOcultas]);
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
    const comparacion = { ...x.comparacion, otrasFechas: [...porPeriodo.get(x.id)].flatMap(([id, ventas]) => (id !== x.id && idsIncluidos.has(id) ? [] : ventas)) };
    const opciones = { ausentes: tratoSugerido(comparacion), ...elegido[x.id] };
    return { ...x, comparacion, opciones, cambian: x.estado === 'cerrado' ? 0 : ventasQueCambian(comparacion, opciones) };
  };
  const partes = incluidos.map(deParte);
  const parte = vista && deParte(vista);
  const comparacion = parte?.comparacion ?? null;
  const suPeriodo = parte && abiertos.periodos.find((p) => p.id === parte.id);
  const suCalculo = useMemo(() => (suPeriodo ? calcularPeriodo(abiertos, suPeriodo) : null), [abiertos, suPeriodo]);
  const comunes = { registrarVendedores, nombreVendedor: nombrePropio };
  const porAbrir = (lista) => lista.filter((x) => x.estado === 'nuevo').map((x) => x.id);
  const cambio = parte && incluido(parte) ? todos(...porAbrir([parte]).map((id) => abrirPeriodo(id)), aplicarReparto([parte], comunes)) : null;
  const efecto = useEfecto(suCalculo, parte?.id, cambio, JSON.stringify([archivo, unaVez, conOcultas, omitir, leido?.lineas.length, parte?.id, parte && incluido(parte), parte?.opciones, comparacion?.otrasFechas.length, registrarVendedores]));
  const cambian = partes.reduce((n, p) => n + p.cambian, 0);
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
    const conCambios = partes.filter((p) => p.cambian || p.comparacion.informativas.length);
    const suma = (f) => conCambios.reduce((n, p) => n + f(p), 0);
    const nuevos = porAbrir(conCambios);
    const texto = resumenCarga({
      nuevas: suma((p) => p.comparacion.nuevas.length + (p.opciones.incluirOtrasFechas ? p.comparacion.otrasFechas.length : 0)),
      cambiadas: suma((p) => p.comparacion.cambiadas.length),
      excluidas: suma((p) => (p.opciones.ausentes === AUSENTES.EXCLUIR ? ausentesDe(p.comparacion, p.opciones).length : 0)),
      senaladas: suma((p) => (p.opciones.ausentes === AUSENTES.REVISAR ? ausentesDe(p.comparacion, p.opciones).filter((l) => !l.falta).length : 0)),
    });
    const donde = conCambios.length > 1 ? ` en ${conCambios.length} periodos` : conCambios[0].id !== periodo.id ? ` en el periodo ${nombreDe(conCambios[0].id)}` : '';
    mutate(todos(
      ...nuevos.flatMap((id) => [abrirPeriodo(id), registrar({ accion: 'abrir-periodo', periodo: id })]),
      aplicarReparto(conCambios, { ...comunes, archivo, modificado, persona: perfil.nombre }),
    ), {
      mensaje: `Cargaste ${archivo}${donde}: ${texto || plural(suma((p) => p.comparacion.informativas.length), 'venta actualizada', 'ventas actualizadas')}.`,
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

  const historial = useMemo(() => {
    const calculos = new Map([[periodo.id, calculo]]);
    const lineasDe = (id) => {
      if (!calculos.has(id)) calculos.set(id, calcularPeriodo(datos, datos.periodos.find((p) => p.id === id)));
      return calculos.get(id).lineas;
    };
    return cargasRecientes(datos.periodos)
      .map((c) => ({ ...c, pendientes: lineasDe(c.periodo).filter((l) => l.estado === 'por-revisar' && esDeCarga(l, c.id)).length }));
  }, [datos, periodo, calculo]);
  const cargas = historial.filter((c) => c.periodo === periodo.id);
  const columnasCargas = [...COLUMNAS_CARGAS, {
    id: 'deshacer', titulo: <span className="solo-lectores">Deshacer carga</span>, alinear: 'fin',
    celda: (c) => <EnFila><Boton icono={IconDeshacer} aria-label={`Deshacer la carga de ${c.archivo}${c.grupo ? ` en el periodo ${enFrase(periodoPorId(c.periodo))}` : ''}`} onClick={(e) => { e.stopPropagation(); cambiar({ deshacer: c.id }); }}>Deshacer</Boton></EnFila>,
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

      {!comparacion && <CargaCompleta periodo={periodo} />}
      {!comparacion && (
        <Informacion periodo={periodo} productos={productosDelPeriodo(datos, periodo)} vendedores={datos.vendedores} cargas={cargas}
          onRevisar={(carga) => navegar(rutaDe('revisar', { periodo: periodo.id, carga }))}
          onLista={() => navegar(rutaDe('productos', { periodo: periodo.id, actualizar: '1' }))}
          onCuotas={() => navegar(rutaDe('vendedores', { periodo: periodo.id, vista: 'montos' }))} onFormato={(formato) => cambiar({ formato })} />
      )}

      <Region titulo="Archivo de SIEERP" data-recorrido="carga-archivo">
        {cerrado ? (
          <p>El periodo está cerrado y no admite más ventas. Elige otro periodo en la barra lateral.</p>
        ) : (
          <div className="formulario-panel" aria-busy={leyendo}>
            <ZonaArchivo varios accept={ACEPTA_EXCEL} lista={Boolean(lineas)} onArchivo={leer} titulo={leyendo ? LEYENDO[leyendo] : archivo || 'Elige o arrastra uno o varios Excel de ventas'}
              detalle={lineas
                ? `${plural(lineas.length, 'venta', 'ventas')} del ${comparacion.desde === comparacion.hasta ? '' : `${fecha(comparacion.desde)} al `}${fecha(comparacion.hasta)}, ${soles(sumar(lineas.map((l) => l.total)))}`
                : leido?.errores.length ? 'Elige otro archivo o suéltalo aquí' : 'De todos los vendedores, uno por vendedor o un libro con una hoja por vendedor'} />
            {datos.practica && !lineas && <div className="formulario__acciones">
              <Boton onClick={() => verEjemplo('1')}>Usar un archivo de ejemplo</Boton>
              <Boton onClick={() => verEjemplo('2')}>Usar un ejemplo con dos periodos</Boton>
            </div>}
            {leido?.errores.length > 0 && <Errores errores={leido.errores} leidas={leido.lineas.length} omitir={omitir} onOmitir={setOmitir} />}
            {!lineas && <p className="nota">Columnas obligatorias: {columnasVisibles('ventas').filter((c) => c.obligatoria).map((c) => c.columna).join(', ')}.</p>}
            {!lineas && (
              <details className="detalle-plegable" open={!cargas.length}>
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
              <Banner tono="info" icono={IconInfo}><strong>Parece el Excel de comisiones, y no la descarga de SIEERP.</strong> Se leen sus ventas. Los cálculos y descuentos que tiene escritos no se usan, porque la app los calcula. Una venta corregida a mano en ese Excel se carga con la corrección.</Banner>
            )}
            {leido.sinLeer.length > 0 && (
              <Banner><strong>{leido.sinLeer.length === 1 ? 'No se leyó una hoja' : `No se leyeron ${leido.sinLeer.length} hojas`}.</strong> {leido.sinLeer.map((h) => `${h.hoja}: ${h.motivo}`).join(' ')}</Banner>
            )}
            {leido.ocultas.length > 0 && (
              <>
                <ListaVentas titulo={`${plural(leido.ocultas.length, 'venta está en una fila u hoja oculta', 'ventas están en filas u hojas ocultas')} del Excel`} ventas={leido.ocultas}
                  detalle="Una fila queda oculta al filtrar la hoja o al ocultarla a mano, y sigue en el archivo." />
                <Interruptor etiqueta="Contar las ventas ocultas" detalle="Si lo desactivas, no se cargan." activo={conOcultas} onCambio={setConOcultas} />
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

            {leido.tablas.length > 1 && (
              <p className="nota">Ventas leídas: {leido.tablas.map((t) => `${archivosLeidos > 1 ? t.archivo : ''}${archivosLeidos > 1 && leido.tablas.some((x) => x !== t && x.archivo === t.archivo) ? ', ' : ''}${archivosLeidos === 1 || leido.tablas.some((x) => x !== t && x.archivo === t.archivo) ? `hoja ${t.hoja}` : ''} (${numero(t.ventas, 0)})`).join(', ')}.</p>
            )}
            {leido.sobran.length > 0 && (
              <p className="nota">Columnas del archivo que no se usan: {leido.sobran.slice(0, TOPE_COLUMNAS).join(', ')}{leido.sobran.length > TOPE_COLUMNAS ? ` y ${leido.sobran.length - TOPE_COLUMNAS} más` : ''}.</p>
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
              <Boton variante="primario" onClick={aplicar} disabled={!cambian && !informativas} motivo={!partes.length ? (varios ? 'No hay ningún periodo elegido' : 'El periodo está cerrado') : varios ? 'Los periodos elegidos ya tienen sus ventas del archivo' : 'El periodo ya tiene todas las ventas del archivo'}>
                {cambian ? `Cargar ${plural(cambian, 'venta', 'ventas')}${partes.filter((p) => p.cambian).length > 1 ? ` en ${partes.filter((p) => p.cambian).length} periodos` : ''}` : informativas ? `Actualizar ${plural(informativas, 'venta', 'ventas')}` : 'Cargar ventas'}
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
        <Region titulo="Historial de cargas" subtitulo={`Quedan las ${TOPE_CARGAS} más recientes. Al salir una, sus ventas y correcciones se conservan. El Excel no se guarda en la app.`} data-recorrido="carga-anteriores"
          acciones={periodo.estado === 'en-revision' && porRevisar > 0 && (
            <Boton icono={IconRevisar} onClick={() => navegar(rutaDe('revisar', { periodo: periodo.id }))}>Revisar {plural(porRevisar, 'venta', 'ventas')}</Boton>
          )}>
          {historial.length
            ? <DataTable etiqueta="Historial de cargas" columnas={columnasCargas} filas={historial} virtual={false} accion="Revisar"
                onSeleccionar={(id) => navegar(rutaDe('revisar', { periodo: historial.find((c) => c.id === id).periodo, carga: id }))} />
            : <p className="nota">{datos.demo && periodo.lineas.length ? `Las ventas ${datos.practica ? 'de la práctica' : 'de demostración'} no vienen de un archivo.` : 'No hay archivos cargados.'}</p>}
        </Region>
      )}

      <PanelFormato id={params.get('formato')} onCerrar={() => cambiar({ formato: '' })} />
      <DeshacerCarga carga={historial.find((c) => c.id === params.get('deshacer'))} onElegir={(id) => cambiar({ deshacer: id })} />
    </div>
  );
}

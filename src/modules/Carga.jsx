import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AUSENTES, ausentesDe, cargasRecientes, esDeCarga, leerHojasSieerp, periodosDeVentas, reconocerCodigos, totalesPorVendedor, TOPE_CARGAS, tratoSugerido, ventasQueCambian } from '../domain/carga.js';
import { ARCHIVOS_EJEMPLO, hojasDeEjemplo } from '../domain/ejemplo.js';
import { sumar } from '../domain/dinero.js';
import { cambiosDentroDelPeriodo, productosDelPeriodo } from '../domain/listasPrecios.js';
import { calcularPeriodo, nombreTotal } from '../domain/calculo.js';
import { aplicarReparto, repartirCarga } from '../domain/repartirCarga.js';
import { hoyIso, nombrePeriodo, periodoDeFecha, periodoPorId } from '../domain/periodo.js';
import { fecha, fechaCorta, fechaHora, nombrePropio, numero, plural, soles } from '../lib/formato.js';
import { IconCargar, IconDeshacer, IconInfo, IconRevisar } from '../lib/icons.js';
import { useConsulta } from '../lib/consulta.js';
import { rutaDe } from '../navigation.js';
import { useConservarExcel, useDatos, useEfecto, usePeriodo } from '../store/DatosContext.jsx';
import { abrirPeriodo, cambiarEstadoPeriodo, empezarConDatosPropios, registrar, todos } from '../store/mutators.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { ACEPTA_EXCEL, Banner, Efecto, Interruptor, Segmentado, ZonaArchivo } from '../ui/formulario.jsx';
import { Boton, DataTable, Monto, PageHeader, Region, SinDato } from '../ui/ui.jsx';
import { Cambios, ListaVentas } from './apoyoCarga.jsx';
import { DeshacerCarga } from './DeshacerCarga.jsx';

const TOPE_ERRORES = 40;

const enFrase = (p) => nombrePeriodo(p).replace(/^Del/, 'del');

function resumenCarga({ nuevas, cambiadas, excluidas, senaladas }) {
  return [
    nuevas && plural(nuevas, 'venta nueva', 'ventas nuevas'),
    cambiadas && plural(cambiadas, 'venta con cambios', 'ventas con cambios'),
    excluidas && plural(excluidas, 'venta excluida', 'ventas excluidas'),
    senaladas && plural(senaladas, 'venta ausente por revisar', 'ventas ausentes por revisar'),
  ].filter(Boolean).join(', ');
}

function Errores({ errores }) {
  const deFila = errores.filter((e) => e.fila > 0);
  if (!deFila.length) return errores.map((e) => <p key={e.mensaje} className="error" role="alert">{e.mensaje}</p>);
  return (
    <section aria-label="Datos por corregir en el archivo">
      <p className="error" role="alert">
        No se cargó ninguna venta: {plural(deFila.length, 'dato impide', 'datos impiden')} leer el archivo completo. Corrígelo en SIEERP o en el Excel y vuelve a elegirlo.
      </p>
      <table className="tabla-cambios">
        <thead><tr><th scope="col">Fila del Excel</th><th scope="col">Columna</th><th scope="col">Motivo</th></tr></thead>
        <tbody>
          {deFila.slice(0, TOPE_ERRORES).map((e) => (
            <tr key={`${e.fila}-${e.columna}`}><td>{numero(e.fila, 0)}</td><td>{e.columna}</td><td>{e.mensaje}</td></tr>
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


const ESTADO_PARTE = { abierto: '', nuevo: 'Se abre al cargar', cerrado: 'Cerrado, conserva sus montos' };

/** Los periodos de los que trae ventas el archivo. La fila elegida es la que se compara debajo. */
function Reparto({ reparto, vista, incluido, onVer, onCargar }) {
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
    <Region titulo="Periodos del archivo" subtitulo="Cada venta se carga en el periodo de su fecha. Elige una fila para ver su comparación." data-recorrido="carga-periodos">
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

/** Hasta qué fecha llegan las ventas y qué lista de precios rige: lo que hay que actualizar cada cierto tiempo. */
function Informacion({ periodo, productos, cargas, onRevisar, onLista }) {
  const ultima = cargas[0];
  const hasta = periodo.lineas.reduce((m, l) => (l.fecha > m ? l.fecha : m), '');
  const listas = cambiosDentroDelPeriodo(productos);
  const reciente = listas.at(-1);
  const cerrado = periodo.estado === 'cerrado';
  return (
    <div className="informacion" data-recorrido="carga-informacion">
      <section className="tarjeta" aria-label="Ventas de SIEERP">
        <p className="heroe__etiqueta">Ventas de SIEERP</p>
        <p className="informacion__dato">{hasta ? `Hasta el ${fecha(hasta)}` : 'Sin ventas cargadas'}</p>
        <p className="nota">{hasta ? `${plural(periodo.lineas.length, 'venta cargada', 'ventas cargadas')}.` : 'Elige el archivo aquí abajo.'}
          {ultima && ` Última carga: ${fechaHora(ultima.fecha)}, ${plural(ultima.nuevas, 'venta nueva', 'ventas nuevas')} y ${numero(ultima.cambiadas, 0)} con cambios.`}</p>
        {!cerrado && ultima?.pendientes > 0 && <Boton icono={IconRevisar} onClick={() => onRevisar(ultima.id)}>Revisar {plural(ultima.pendientes, 'venta', 'ventas')} de esta carga</Boton>}
      </section>
      <section className="tarjeta" aria-label="Lista de precios">
        <p className="heroe__etiqueta">Lista de precios</p>
        <p className="informacion__dato">{reciente ? `${reciente.lista}, desde el ${fecha(reciente.desde)}` : productos.length ? 'La del inicio del periodo' : 'Sin productos'}</p>
        <p className="nota">{listas.length > 1
          ? `${listas.length} listas entraron en este periodo. Cada venta usa la que regía en su fecha.`
          : 'Cuando llegue una lista nueva, las ventas anteriores a su fecha conservan su precio.'}</p>
        {!cerrado && <Boton icono={IconCargar} onClick={onLista}>Actualizar lista de precios</Boton>}
      </section>
    </div>
  );
}

export default function Carga() {
  const { datos, mutate } = useDatos();
  const { perfil } = usePerfil();
  const { periodo, calculo } = usePeriodo();
  const navegar = useNavigate();
  const [, setParams] = useSearchParams();
  const [params, cambiar] = useConsulta(['deshacer']);
  const pagina = useRef(null);
  const original = useRef(null); // el Excel elegido, para conservarlo al cargarlo
  const conservarExcel = useConservarExcel();
  const [archivo, setArchivo] = useState('');
  const [modificado, setModificado] = useState(null);
  const [leido, setLeido] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
  // Lo elegido en cada periodo del archivo: { [id]: { cargar, ausentes, todosLosVendedores, incluirOtrasFechas } }.
  const [elegido, setElegido] = useState({});
  const [idVista, setIdVista] = useState(null);
  const [unaVez, setUnaVez] = useState(true);
  const lectura = useRef(0); // si se elige otro archivo mientras se lee uno, vale el último
  const [registrarVendedores, setRegistrarVendedores] = useState(true);
  const cerrado = periodo.estado === 'cerrado';

  const ejemplo = datos.practica && !cerrado ? params.get('ejemplo') : null;
  const verEjemplo = (tipo) => setParams((p) => { const n = new URLSearchParams(p); if (tipo) n.set('ejemplo', tipo); else n.delete('ejemplo'); return n; });

  const vaciar = () => { lectura.current += 1; setLeyendo(false); setUnaVez(true); setModificado(null); setArchivo(''); setLeido(null); setElegido({}); setIdVista(null); setRegistrarVendedores(true); };
  const limpiar = () => { vaciar(); if (ejemplo) verEjemplo(null); };

  // Los archivos de ejemplo solo existen en la práctica.
  useEffect(() => {
    const hojas = ejemplo && ARCHIVOS_EJEMPLO[ejemplo] ? hojasDeEjemplo(periodo, ejemplo) : null;
    if (!hojas) return;
    vaciar();
    setArchivo(ARCHIVOS_EJEMPLO[ejemplo]);
    setLeido(leerHojasSieerp(hojas));
  }, [ejemplo, periodo.id]);

  const leer = async (file) => {
    if (!file) return;
    limpiar();
    original.current = file;
    setArchivo(file.name);
    if (!/\.xlsx$/i.test(file.name)) {
      setLeido({ lineas: [], errores: [{ fila: 0, mensaje: 'El archivo debe ser un Excel con extensión .xlsx. Si es .xls, ábrelo en Excel y guárdalo como .xlsx.' }] });
      return;
    }
    if (file.lastModified) setModificado(new Date(file.lastModified).toISOString());
    const turno = lectura.current;
    setLeyendo(true);
    try {
      const { default: leerExcel } = await import('read-excel-file/browser');
      const hojas = await leerExcel(file);
      if (turno === lectura.current) setLeido(leerHojasSieerp(hojas));
    } catch {
      if (turno === lectura.current) setLeido({ lineas: [], errores: [{ fila: 0, mensaje: 'No se pudo leer el archivo. Ábrelo en Excel, guárdalo otra vez y vuelve a elegirlo.' }] });
    } finally {
      if (turno === lectura.current) setLeyendo(false);
    }
  };

  const lineas = useMemo(() => {
    if (!leido || leido.errores.length || cerrado) return null;
    const fuera = new Set(unaVez ? leido.repetidas : []);
    return fuera.size ? leido.lineas.filter((l) => !fuera.has(l)) : leido.lineas;
  }, [leido, unaVez, cerrado]);
  const totales = useMemo(() => (lineas ? totalesPorVendedor(reconocerCodigos(datos, periodo, lineas)) : []), [lineas, datos, periodo]);

  // El archivo se compara con cada periodo del que trae ventas. Los que faltan se abren aparte para verlos, y se guardan al cargar.
  const { abiertos, reparto } = useMemo(() => {
    if (!lineas) return { abiertos: datos, reparto: [] };
    const nuevos = periodosDeVentas(lineas).map((p) => p.id).filter((id) => !datos.periodos.some((p) => p.id === id)).sort();
    const conNuevos = todos(...nuevos.map((id) => abrirPeriodo(id)))(datos);
    return { abiertos: conNuevos, reparto: repartirCarga(conNuevos, lineas, { nuevos: new Set(nuevos), hoy: hoyIso() }) };
  }, [datos, lineas]);
  const varios = reparto.length > 1;
  const incluido = (x) => x.estado !== 'cerrado' && (elegido[x.id]?.cargar ?? (x.propuesto || !varios));
  const incluidos = reparto.filter(incluido);
  const vista = reparto.find((x) => x.id === idVista) ?? reparto.find((x) => x.id === periodo.id) ?? [...reparto].sort((a, b) => b.ventas - a.ventas)[0] ?? null;
  const elegir = (id, cambios) => setElegido((e) => ({ ...e, [id]: { ...e[id], ...cambios } }));

  /** La comparación de un periodo, sin las ventas de otras fechas que este mismo archivo lleva a su periodo. */
  const deParte = (x) => {
    const conPeriodo = new Set(incluidos.filter((y) => y.id !== x.id).map((y) => y.id));
    const comparacion = { ...x.comparacion, otrasFechas: x.comparacion.otrasFechas.filter((l) => !conPeriodo.has(periodoDeFecha(l.fecha).id)) };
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
  const efecto = useEfecto(suCalculo, parte?.id, cambio, JSON.stringify([archivo, unaVez, leido?.lineas.length, parte?.id, parte?.opciones, partes.map((p) => p.id), registrarVendedores]));
  const cambian = partes.reduce((n, p) => n + p.cambian, 0);
  const informativas = partes.reduce((n, p) => n + p.comparacion.informativas.length, 0);
  const ausentes = parte ? ausentesDe(comparacion, parte.opciones) : [];
  const futuras = lineas?.filter((l) => l.fecha > hoyIso()) ?? [];
  // Un archivo descargado antes que el último cargado trae datos viejos: sus cambios desharían los recientes.
  const masReciente = (suPeriodo?.cargas ?? []).filter((c) => c.modificado).sort((a, b) => a.modificado.localeCompare(b.modificado)).at(-1);
  const anterior = Boolean(comparacion && modificado && masReciente && modificado < masReciente.modificado && comparacion.cambiadas.length);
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

      {!comparacion && (
        <Informacion periodo={periodo} productos={productosDelPeriodo(datos, periodo)} cargas={cargas}
          onRevisar={(carga) => navegar(rutaDe('revisar', { periodo: periodo.id, carga }))}
          onLista={() => navegar(rutaDe('productos', { periodo: periodo.id, actualizar: '1' }))} />
      )}

      <Region titulo="Archivo de SIEERP" data-recorrido="carga-archivo">
        {cerrado ? (
          <p>El periodo está cerrado y no admite más ventas. Elige otro periodo en la barra lateral.</p>
        ) : (
          <div className="formulario-panel" aria-busy={leyendo}>
            <ZonaArchivo accept={ACEPTA_EXCEL} lista={Boolean(lineas)} onArchivo={leer} titulo={leyendo ? 'Leyendo el archivo' : archivo || 'Elige o arrastra el Excel de ventas'}
              detalle={lineas
                ? `${plural(lineas.length, 'venta', 'ventas')} del ${comparacion.desde === comparacion.hasta ? '' : `${fecha(comparacion.desde)} al `}${fecha(comparacion.hasta)}, ${soles(sumar(lineas.map((l) => l.total)))}`
                : leido?.errores.length ? 'Elige otro archivo o suéltalo aquí' : 'Las ventas que ya están cargadas no se repiten'} />
            {datos.practica && !lineas && <div className="formulario__acciones">
              <Boton onClick={() => verEjemplo('1')}>Usar un archivo de ejemplo</Boton>
              <Boton onClick={() => verEjemplo('2')}>Usar un ejemplo con dos periodos</Boton>
            </div>}
            {leido?.errores.length > 0 && <Errores errores={leido.errores} />}
            {!lineas && (
              <details className="detalle-plegable" open={!cargas.length}>
                <summary>Pasos para actualizar las ventas</summary>
                <ol>
                  <li>En SIEERP, descarga las ventas desde el {fecha(periodo.desde)} hasta {periodo.hasta < hoyIso() ? `el ${fecha(periodo.hasta)}` : 'hoy'}. Así también se detecta lo que cambió o se anuló. Si descargas solo las nuevas, se suman a las que ya están.</li>
                  <li>Elige el archivo aquí. Verás qué es nuevo, qué cambió y cómo queda el total, antes de guardar.</li>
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
        <Reparto reparto={reparto} vista={parte.id} incluido={incluido} onVer={setIdVista} onCargar={(id, cargar) => elegir(id, { cargar })} />
      )}

      {comparacion && (
        <Region titulo="Comparación con el periodo" subtitulo={nombrePeriodo(suPeriodo)} data-recorrido="carga-comparacion">
          <div className="formulario-panel">
            <div className="resumen-cambios" data-recorrido="carga-resumen">
              <div><strong>{numero(comparacion.nuevas.length, 0)}</strong><span>Nuevas</span></div>
              <div><strong>{numero(comparacion.cambiadas.length, 0)}</strong><span>Con cambios</span></div>
              <div><strong>{numero(comparacion.iguales, 0)}</strong><span>Ya cargadas</span></div>
              <div className={ausentes.length ? 'resumen-cambios--alerta' : ''}><strong>{numero(ausentes.length, 0)}</strong><span>Ausentes</span></div>
            </div>

            {anterior && (
              <Banner><strong>Este archivo es anterior al último que cargaste ({masReciente.archivo}).</strong> Si lo cargas, {comparacion.cambiadas.length === 1 ? '1 venta vuelve a sus datos anteriores' : `${numero(comparacion.cambiadas.length, 0)} ventas vuelven a sus datos anteriores`}. Revisa los cambios o elige la descarga más reciente.</Banner>
            )}
            {comparacion.salto && (
              <Banner><strong>No hay ventas {comparacion.salto.desde === comparacion.salto.hasta ? `del ${fecha(comparacion.salto.desde)}` : `del ${fecha(comparacion.salto.desde)} al ${fecha(comparacion.salto.hasta)}`}.</strong> Ni en la app ni en este archivo. Si las hubo, descarga también esos días.</Banner>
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
            {leido.distintas.length > 0 && (
              <ListaVentas titulo={`${plural(leido.distintas.length, 'venta figura', 'ventas figuran')} dos veces con datos distintos`} ventas={leido.distintas.map((d) => d.otra)}
                detalle="Se cuentan las dos. Si el archivo une una descarga antigua y una reciente, borra en Excel la fila antigua y vuelve a elegirlo." />
            )}

            {leido.seguidas > 0 && (
              <p className="nota">{plural(leido.seguidas, 'fila es idéntica', 'filas son idénticas')} a otra seguida del mismo documento. Se cuentan todas, porque un producto puede anotarse dos veces en una venta.</p>
            )}

            {comparacion.cambiadas.length > 0 && <Cambios cambiadas={comparacion.cambiadas} />}
            {comparacion.corregidas > 0 && (
              <p className="nota">{comparacion.corregidas === 1 ? '1 venta con cambios tiene una corrección manual, que se conserva.' : `${numero(comparacion.corregidas, 0)} ventas con cambios tienen correcciones manuales, que se conservan.`}</p>
            )}

            <Ausentes comparacion={comparacion} ventas={ausentes} opciones={parte.opciones} onCambio={(c) => elegir(parte.id, c)} />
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

      <DeshacerCarga carga={historial.find((c) => c.id === params.get('deshacer'))} onElegir={(id) => cambiar({ deshacer: id })} />
    </div>
  );
}

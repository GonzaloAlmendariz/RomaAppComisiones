import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { aplicarCarga, cargasRecientes, compararCarga, esDeCarga, leerHojasSieerp, periodosDeVentas, reconocerCodigos, totalesPorVendedor, TOPE_CARGAS, ventasQueCambian } from '../domain/carga.js';
import { ARCHIVO_EJEMPLO, hojasDeEjemplo } from '../domain/ejemplo.js';
import { sumar } from '../domain/dinero.js';
import { cambiosDentroDelPeriodo, productosDelPeriodo } from '../domain/listasPrecios.js';
import { calcularPeriodo, nombreTotal } from '../domain/calculo.js';
import { hoyIso, nombrePeriodo, periodoDeFecha, periodoPorId } from '../domain/periodo.js';
import { TIPOS_DOC } from '../domain/sieerp.js';
import { fecha, fechaCorta, fechaHora, nombrePropio, numero, plural, soles } from '../lib/formato.js';
import { IconCargar, IconInfo, IconRevisar } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos, useEfecto, usePeriodo } from '../store/DatosContext.jsx';
import { abrirPeriodo, cambiarEstadoPeriodo, empezarConDatosPropios, registrar, todos } from '../store/mutators.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { ACEPTA_EXCEL, Banner, Efecto, Interruptor, ZonaArchivo } from '../ui/formulario.jsx';
import { Boton, DataTable, Monto, PageHeader, Region } from '../ui/ui.jsx';
import { documento, nombreCampo, valorCampo } from './apoyoRevision.jsx';

const TOPE_CAMBIOS = 60;
const TOPE_ERRORES = 40;

const enFrase = (p) => nombrePeriodo(p).replace(/^Del/, 'del');

function resumenCarga({ nuevas, cambiadas, excluidas }) {
  return [
    nuevas && plural(nuevas, 'venta nueva', 'ventas nuevas'),
    cambiadas && plural(cambiadas, 'venta con cambios', 'ventas con cambios'),
    excluidas && plural(excluidas, 'venta excluida', 'ventas excluidas'),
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

function Cambios({ cambiadas }) {
  return (
    <section aria-label="Ventas con cambios">
      <h3 className="seccion-form__titulo">Ventas con cambios</h3>
      <table className="tabla-cambios">
        <thead>
          <tr><th scope="col">Venta</th><th scope="col">Dato</th><th scope="col" className="fin">Antes</th><th scope="col" className="fin">Ahora</th></tr>
        </thead>
        <tbody>
          {cambiadas.slice(0, TOPE_CAMBIOS).flatMap(({ antes, despues, campos, regresa }) => {
            const filas = [...campos.map((c) => [nombreCampo(c), valorCampo(c, antes[c]), valorCampo(c, despues[c])]), ...(regresa ? [['Estado', 'Excluida', 'Incluida otra vez']] : [])];
            return filas.map(([dato, a, b], i) => (
              <tr key={`${antes.id}-${dato}`}>
                {i === 0 && (
                  <td rowSpan={filas.length} className="tabla-cambios__producto">
                    <strong>{despues.descripcion || despues.codigoProducto}</strong>
                    <span className="nota">{TIPOS_DOC[despues.tipoDoc]} {documento(despues)}{antes.correccion ? '. Conserva su corrección' : ''}</span>
                  </td>
                )}
                <td>{dato}</td><td className="fin">{a}</td><td className="fin"><strong>{b}</strong></td>
              </tr>
            ));
          })}
        </tbody>
      </table>
      {cambiadas.length > TOPE_CAMBIOS && <p className="nota">Y {plural(cambiadas.length - TOPE_CAMBIOS, 'venta más', 'ventas más')}.</p>}
    </section>
  );
}

function ListaVentas({ titulo, ventas, detalle }) {
  return (
    <details className="detalle-plegable">
      <summary>{titulo}</summary>
      {detalle && <p className="nota">{detalle}</p>}
      <ul>
        {ventas.slice(0, TOPE_CAMBIOS).map((l) => (
          <li key={l.id}><strong>{l.descripcion || l.codigoProducto}</strong> <span className="nota">{TIPOS_DOC[l.tipoDoc]} {documento(l)}, {fechaCorta(l.fecha)}, {soles(l.total)}</span></li>
        ))}
        {ventas.length > TOPE_CAMBIOS && <li className="nota">Y {plural(ventas.length - TOPE_CAMBIOS, 'venta más', 'ventas más')}</li>}
      </ul>
    </details>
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
  { id: 'rango', titulo: 'Fechas de las ventas', valor: (c) => c.desde, celda: (c) => (c.desde === c.hasta ? fechaCorta(c.desde) : `Del ${fechaCorta(c.desde)} al ${fechaCorta(c.hasta)}`) },
  { id: 'periodo', titulo: 'Periodo', valor: (c) => c.periodo, celda: (c) => { const p = periodoPorId(c.periodo); return `Del ${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}`; } },
  { id: 'nuevas', titulo: 'Nuevas', valor: (c) => c.nuevas, celda: (c) => numero(c.nuevas, 0), alinear: 'fin', prioridad: 2 },
  { id: 'cambiadas', titulo: 'Con cambios', valor: (c) => c.cambiadas, celda: (c) => numero(c.cambiadas, 0), alinear: 'fin', prioridad: 2 },
  { id: 'pendientes', titulo: 'Por revisar', valor: (c) => c.pendientes, celda: (c) => numero(c.pendientes, 0), alinear: 'fin' },
];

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
  const [params, setParams] = useSearchParams();
  const pagina = useRef(null);
  const [archivo, setArchivo] = useState('');
  const [modificado, setModificado] = useState(null);
  const [leido, setLeido] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
  const [otrasFechas, setOtrasFechas] = useState(false);
  const [excluirAusentes, setExcluirAusentes] = useState(false);
  const [unaVez, setUnaVez] = useState(true);
  const lectura = useRef(0); // si se elige otro archivo mientras se lee uno, vale el último
  const [registrarVendedores, setRegistrarVendedores] = useState(true);
  const cerrado = periodo.estado === 'cerrado';

  const ejemplo = datos.practica && !cerrado && params.get('ejemplo') === '1';
  const verEjemplo = (si) => setParams((p) => { const n = new URLSearchParams(p); if (si) n.set('ejemplo', '1'); else n.delete('ejemplo'); return n; });

  const limpiar = () => { lectura.current += 1; setLeyendo(false); setUnaVez(true); setModificado(null); setArchivo(''); setLeido(null); setOtrasFechas(false); setExcluirAusentes(false); setRegistrarVendedores(true); if (ejemplo) verEjemplo(false); };

  // El archivo de ejemplo solo existe en la práctica del tutorial.
  useEffect(() => {
    const hojas = ejemplo ? hojasDeEjemplo(periodo) : null;
    if (!hojas) return;
    setArchivo(ARCHIVO_EJEMPLO);
    setLeido(leerHojasSieerp(hojas));
  }, [ejemplo, periodo.id]);

  const leer = async (file) => {
    if (!file) return;
    limpiar();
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
    if (!leido || leido.errores.length) return null;
    const fuera = new Set(unaVez ? leido.repetidas : []);
    return reconocerCodigos(datos, periodo, fuera.size ? leido.lineas.filter((l) => !fuera.has(l)) : leido.lineas);
  }, [leido, unaVez, datos, periodo]);
  const comparacion = useMemo(() => (lineas && !cerrado ? compararCarga(datos, periodo, lineas) : null), [datos, periodo, lineas, cerrado]);
  const totales = useMemo(() => (lineas ? totalesPorVendedor(lineas) : []), [lineas]);
  const principal = useMemo(() => (lineas ? periodosDeVentas(lineas)[0] : null), [lineas]);
  const otroPeriodo = principal && principal.id !== periodo.id ? periodoPorId(principal.id) : null;
  const otroAbierto = otroPeriodo && datos.periodos.some((p) => p.id === otroPeriodo.id);
  const opciones = { incluirOtrasFechas: otrasFechas, excluirAusentes };
  const cambio = comparacion ? aplicarCarga(periodo.id, comparacion, { ...opciones, registrarVendedores, nombreVendedor: nombrePropio }) : null;
  const efecto = useEfecto(calculo, periodo.id, cambio, JSON.stringify([archivo, unaVez, leido?.lineas.length, otrasFechas, excluirAusentes, registrarVendedores]));
  const cambian = comparacion ? ventasQueCambian(comparacion, opciones) : 0;
  const informativas = comparacion?.informativas.length ?? 0;
  const futuras = lineas?.filter((l) => l.fecha > hoyIso()) ?? [];
  // Un archivo descargado antes que el último cargado trae datos viejos: sus cambios desharían los recientes.
  const masReciente = (periodo.cargas ?? []).filter((c) => c.modificado).sort((a, b) => a.modificado.localeCompare(b.modificado)).at(-1);
  const anterior = Boolean(comparacion && modificado && masReciente && modificado < masReciente.modificado && comparacion.cambiadas.length);
  const porRevisar = calculo.lineas.filter((l) => l.estado === 'por-revisar').length;

  const irAPeriodo = (id) => setParams((p) => { const n = new URLSearchParams(p); n.set('periodo', id); return n; });

  const cambiarPeriodo = () => {
    if (!otroAbierto) {
      mutate(todos(abrirPeriodo(otroPeriodo.id), registrar({ accion: 'abrir-periodo', periodo: otroPeriodo.id })), { mensaje: `Abriste el periodo ${enFrase(otroPeriodo)}.` });
    }
    irAPeriodo(otroPeriodo.id);
  };

  const nombreDe = (id) => enFrase(periodoPorId(id));

  // El periodo sale del archivo: por eso el botón espera a que termine la lectura.
  const empezar = () => {
    const id = principal?.id ?? periodoDeFecha(hoyIso()).id;
    mutate(empezarConDatosPropios(id), { mensaje: 'Quitaste los datos de demostración.' });
    irAPeriodo(id);
  };

  const aplicar = () => {
    const nuevas = comparacion.nuevas.length + (otrasFechas ? comparacion.otrasFechas.length : 0);
    const texto = resumenCarga({ nuevas, cambiadas: comparacion.cambiadas.length, excluidas: excluirAusentes ? comparacion.ausentes.length : 0 });
    mutate(aplicarCarga(periodo.id, comparacion, { ...opciones, registrarVendedores, nombreVendedor: nombrePropio, archivo, modificado, persona: perfil.nombre }),
      { mensaje: `Cargaste ${archivo}: ${texto || plural(informativas, 'venta actualizada', 'ventas actualizadas')}.`, pagos: { periodo, calculo } });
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
            {datos.practica && !lineas && <div><Boton onClick={() => verEjemplo(true)}>Usar un archivo de ejemplo</Boton></div>}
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

      {comparacion && otroPeriodo && (
        <Banner accion={<Boton onClick={cambiarPeriodo}>{otroAbierto ? 'Cambiar de periodo' : 'Abrir periodo'}</Boton>}>
          <strong>{numero(principal.ventas, 0)} de {plural(lineas.length, 'venta es', 'ventas son')} del periodo {enFrase(otroPeriodo)}.</strong> Ahora está elegido el periodo {enFrase(periodo)}.
        </Banner>
      )}

      {comparacion && (
        <Region titulo="Comparación con el periodo" subtitulo={nombrePeriodo(periodo)} data-recorrido="carga-comparacion">
          <div className="formulario-panel">
            <div className="resumen-cambios" data-recorrido="carga-resumen">
              <div><strong>{numero(comparacion.nuevas.length, 0)}</strong><span>Nuevas</span></div>
              <div><strong>{numero(comparacion.cambiadas.length, 0)}</strong><span>Con cambios</span></div>
              <div><strong>{numero(comparacion.iguales, 0)}</strong><span>Ya cargadas</span></div>
              <div className={comparacion.ausentes.length ? 'resumen-cambios--alerta' : ''}><strong>{numero(comparacion.ausentes.length, 0)}</strong><span>Ausentes</span></div>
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

            {comparacion.ausentes.length > 0 && (
              <>
                <ListaVentas titulo={`${plural(comparacion.ausentes.length, 'venta cargada antes ya no figura', 'ventas cargadas antes ya no figuran')} en el archivo`} ventas={comparacion.ausentes} />
                <Interruptor etiqueta="Excluir las ventas ausentes" detalle="Actívalo solo si descargaste todas las ventas de esas fechas. Dejan de sumar comisión y, si aparecen en otra carga, se incluyen otra vez."
                  activo={excluirAusentes} onCambio={setExcluirAusentes} />
              </>
            )}

            {comparacion.otrasFechas.length > 0 && (
              <>
                <ListaVentas titulo={`${plural(comparacion.otrasFechas.length, 'venta tiene', 'ventas tienen')} fecha de otro periodo`} ventas={comparacion.otrasFechas}
                  detalle={`No se cargan en este periodo. ${periodosDeVentas(comparacion.otrasFechas).map((p) => `${plural(p.ventas, 'venta es', 'ventas son')} del periodo ${nombreDe(p.id)}`).join('. ')}. Para cargarlas, elige su periodo en la barra lateral y vuelve a elegir este archivo.`} />
                <Interruptor etiqueta="Cargar en este periodo las ventas de otras fechas" detalle={'Quedan por revisar con la observación "Fuera del periodo".'}
                  activo={otrasFechas} onCambio={setOtrasFechas} />
              </>
            )}

            {comparacion.enOtroPeriodo.length > 0 && (
              <p className="nota">{plural(comparacion.enOtroPeriodo.length, 'venta ya está cargada', 'ventas ya están cargadas')} en otro periodo. No se repiten.</p>
            )}

            {comparacion.cambiadasEnOtro.map(({ id, ventas }) => {
              const deCerrado = datos.periodos.find((p) => p.id === id).estado === 'cerrado';
              return (
                <Banner key={id} accion={!deCerrado && <Boton onClick={() => irAPeriodo(id)}>Cambiar de periodo</Boton>}>
                  <strong>{plural(ventas, 'venta cambió', 'ventas cambiaron')} en SIEERP después de cargarse en el periodo {nombreDe(id)}.</strong> {deCerrado
                    ? 'El periodo está cerrado y conserva sus montos.'
                    : 'Aquí no se actualizan. Cambia a ese periodo para ver y cargar los cambios.'}
                </Banner>
              );
            })}
            {comparacion.sinVendedor.length > 0 && (
              <p className="nota">El archivo no trae ventas de {comparacion.sinVendedor.map((v) => `${nombrePropio(v.nombre) || `código ${v.codigo}`} (${plural(v.ventas, 'cargada', 'cargadas')} en esas fechas)`).join(', ')}. Las que ya están cargadas se conservan.</p>
            )}

            {comparacion.vendedoresNuevos.length > 0 && (
              <Interruptor etiqueta={`Agregar ${plural(comparacion.vendedoresNuevos.length, 'vendedor nuevo', 'vendedores nuevos')}`}
                detalle={`${comparacion.vendedoresNuevos.slice(0, 8).map((v) => `${nombrePropio(v.nombre) || 'Sin nombre'} (${v.codigo})`).join(', ')}${comparacion.vendedoresNuevos.length > 8 ? ` y ${comparacion.vendedoresNuevos.length - 8} más` : ''}. La cuota se registra después en Vendedores, Cuotas y descuentos.`}
                activo={registrarVendedores} onCambio={setRegistrarVendedores} />
            )}
            {comparacion.productosNuevos.length > 0 && (
              <p className="nota">{plural(comparacion.productosNuevos.length, 'producto no está', 'productos no están')} en la lista de precios. Sus ventas quedan por revisar hasta que tengan precio y comisión.</p>
            )}

            {informativas > 0 && (
              <p className="nota">{plural(informativas, 'venta cambió', 'ventas cambiaron')} en datos que no afectan el pago, como el punto de venta. Se actualizan sin volver a revisión.</p>
            )}

            {cambian > 0 && efecto && (
              <Efecto titulo="Resultado al cargar" filas={[
                ['Ventas por revisar', efecto.porRevisar, (n) => numero(n, 0)],
                [nombreTotal(periodo), efecto.total],
              ]} />
            )}

            <div className="formulario__acciones carga__acciones" data-recorrido="carga-guardar">
              <Boton onClick={limpiar}>Cancelar</Boton>
              <Boton variante="primario" onClick={aplicar} disabled={!cambian && !informativas} motivo={comparacion.otrasFechas.length ? 'El archivo no trae ventas nuevas con fecha de este periodo' : 'El periodo ya tiene todas las ventas del archivo'}>
                {cambian ? `Cargar ${plural(cambian, 'venta', 'ventas')}` : informativas ? `Actualizar ${plural(informativas, 'venta', 'ventas')}` : 'Cargar ventas'}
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
            ? <DataTable etiqueta="Historial de cargas" columnas={COLUMNAS_CARGAS} filas={historial} virtual={false} accion="Revisar"
                onSeleccionar={(id) => navegar(rutaDe('revisar', { periodo: historial.find((c) => c.id === id).periodo, carga: id }))} />
            : <p className="nota">{datos.demo && periodo.lineas.length ? `Las ventas ${datos.practica ? 'de la práctica' : 'de demostración'} no vienen de un archivo.` : 'No hay archivos cargados.'}</p>}
        </Region>
      )}
    </div>
  );
}

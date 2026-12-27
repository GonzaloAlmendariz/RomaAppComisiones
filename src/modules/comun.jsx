import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ESTADO_LINEA, faltaRevisar } from '../domain/calculo.js';
import { leerMonto, sumar } from '../domain/dinero.js';
import { productosDelPeriodo } from '../domain/listasPrecios.js';
import { enConsulta } from '../domain/consultas.js';
import { accionRecomendada, TEXTO_OBS } from '../domain/observaciones.js';
import { compararEfecto, camposParaLista, ventasEquivalentes } from '../domain/registro.js';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useConsulta } from '../lib/consulta.js';
import { rutaDe } from '../navigation.js';
import { fecha, fechaHora, numero, plural, soles } from '../lib/formato.js';
import { IconComision, IconConsulta, IconCorregir, IconDeshacer, IconExcluir, IconMarcarRevisada, IconProducto, IconVendedor } from '../lib/icons.js';
import { anotarMotivo, completarProducto, confirmarCliente, consultarLinea, contarVersiones, corregirLinea, elegirVersion, excluirLinea, marcarProvis, marcarRevisada, quitarConsulta, quitarCorreccion, registrar, responderConsulta, todos } from '../store/mutators.js';
import { useDatos, useEfecto } from '../store/DatosContext.jsx';
import { useBorrador, useBorradoresDeVentas, useQuitarBorrador } from '../store/useBorrador.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { ConsultaVenta, documento, FormularioConsulta, versionesDe } from './apoyoRevision.jsx';
import { BorradoresDeVenta } from './borradoresVenta.jsx';
import { borradorDe, PanelProducto } from './PanelProducto.jsx';
import { useMotivo } from './motivoDecision.jsx';
import { BorradorRecuperado, EstadoBorrador } from '../ui/borrador.jsx';
import { avisoInusual, CampoMonto, CampoTexto, Efecto } from '../ui/formulario.jsx';
import { Boton, Chip } from '../ui/ui.jsx';

export const ESTADOS_PERIODO = {
  'en-carga': { nombre: 'En carga', tono: 'neutro' },
  'en-revision': { nombre: 'En revisión', tono: 'advertencia' },
  'en-visto-bueno': { nombre: 'En visto bueno', tono: 'info' },
  cerrado: { nombre: 'Cerrado', tono: 'exito' },
};

export const ESTADOS_LINEA = {
  [ESTADO_LINEA.CALCULADA]: { nombre: 'Calculada', tono: 'exito' },
  [ESTADO_LINEA.POR_REVISAR]: { nombre: 'Con observación', tono: 'advertencia' },
  [ESTADO_LINEA.CORREGIDA]: { nombre: 'Corregida', tono: 'corregido' },
  [ESTADO_LINEA.EXCLUIDA]: { nombre: 'Excluida', tono: 'neutro' },
};

export function EstadoPeriodo({ estado }) {
  const e = ESTADOS_PERIODO[estado] ?? ESTADOS_PERIODO['en-carga'];
  return <Chip tono={e.tono}>{e.nombre}</Chip>;
}

/** Aviso que acompaña a todo monto calculado con reglas que nadie confirmó todavía. */
export function ReglasPorConfirmar({ periodo }) {
  if (!periodo.config.porConfirmar) return null;
  return (
    <Link className="enlace-chip" to={rutaDe('reglas', { periodo: periodo.id })}>
      <Chip tono="advertencia">Reglas por confirmar</Chip>
    </Link>
  );
}

export function EstadoLinea({ estado }) {
  const e = ESTADOS_LINEA[estado];
  return <Chip tono={e.tono}>{e.nombre}</Chip>;
}

export function Observaciones({ codigos }) {
  if (!codigos.length) return null;
  return (
    <span className="lista-chips">
      {codigos.map((c) => <Chip key={c} tono="advertencia" title={TEXTO_OBS[c].ayuda}>{TEXTO_OBS[c].nombre}</Chip>)}
    </span>
  );
}

const aSoles = (c) => (c === null || c === undefined ? '' : numero(c / 100));

const CAMPOS_CORRECCION = [['precioReal', 'Precio real'], ['comision1', 'Comisión 1 por unidad'], ['comision2', 'Comisión 2 por unidad']];
const FALTANTE = { SIN_PRECIO_REAL: 'precioReal', SIN_COMISION_CONFIGURADA: 'comision1', SIN_COMISION_1: 'comision1' };
const PRECIOS_DE_LISTA = [['precioBase', 'Precio público (P3)'], ['precioTienda', 'Precio de tienda (P2)'], ['precioMinimo', 'Precio mínimo (P1)']];
const MOTIVOS = ['Precio autorizado', 'Error de digitación'];

/** Lo escrito que difiere de lo vigente: { valores en céntimos (null si se vació), errores }. */
function leerCorreccion(borrador, linea) {
  const valores = {};
  const errores = {};
  for (const [campo] of CAMPOS_CORRECCION) {
    const v = leerMonto(borrador[campo]);
    if (typeof v === 'number' && Number.isNaN(v)) errores[campo] = 'Escribe un monto, por ejemplo 40,95.';
    else if (v !== null && v < 0) errores[campo] = 'No puede ser negativo.';
    else if (v !== (linea[campo] ?? null)) valores[campo] = v;
  }
  return { valores, errores };
}

/** Montos vigentes de una venta, como se escriben en el formulario. */
const correccionVigente = (linea) => ({
  precioReal: aSoles(linea.precioReal), comision1: aSoles(linea.comision1), comision2: aSoles(linea.comision2),
  motivo: linea.detalleCorreccion?.motivo ?? '',
  // Si al producto le falta el dato, lo probable es completarlo en la lista; si ya lo tiene, es un caso de esta venta.
  alcance: linea.observaciones.some((o) => o in FALTANTE) ? 'lista' : 'venta',
});

/** Corrección de los montos de una venta, con su resultado a la vista mientras se escribe. */
function FormularioCorreccion({ linea, periodo, calculo, recuperado, onCerrar, onGuardada, urlVenta }) {
  const { datos, mutate } = useDatos();
  const { perfil } = usePerfil();
  const borrador = useBorrador({ tipo: 'correccion', periodo: periodo.id, id: linea.id }, correccionVigente(linea), { recuperado, secundarios: ['alcance'] });
  const { b, setB } = borrador;
  const [intentado, setIntentado] = useState(false);
  const formulario = useRef(null);
  const faltante = linea.observaciones.map((o) => FALTANTE[o]).find(Boolean) ?? 'precioReal';
  const producto = useMemo(() => productosDelPeriodo(datos, periodo).find((p) => p.codigo === linea.codigoProducto), [datos, periodo, linea.codigoProducto]);
  const listaDesde = linea.listaPrecio?.desde ?? null;
  const delProducto = calculo.lineas.filter((l) => l.codigoProducto === linea.codigoProducto && (l.listaPrecio?.desde ?? null) === listaDesde && l.estado !== ESTADO_LINEA.EXCLUIDA && (l.id === linea.id || !l.correccion)).length;
  const motivos = useMemo(() => [...new Set([...MOTIVOS, ...periodo.lineas.map((l) => l.detalleCorreccion?.motivo).filter(Boolean)])], [periodo]);
  const cambiar = (campo) => (valor) => setB((x) => ({ ...x, [campo]: valor }));

  // El foco va directo al dato que falta.
  useEffect(() => { formulario.current?.querySelector(`[data-campo="${faltante}"]`)?.focus(); }, [faltante]);

  const { valores, errores } = leerCorreccion(b, linea);
  const enLista = b.alcance === 'lista' && Boolean(producto);
  // En la lista de precios solo se escriben montos: dejar un campo vacío no borra el del producto.
  const paraLista = camposParaLista(Object.fromEntries(Object.entries(valores).filter(([, v]) => v !== null)), periodo.config, linea);
  const precioEnLista = PRECIOS_DE_LISTA.find(([c]) => c in paraLista);
  const hayCambios = Object.keys(enLista ? paraLista : valores).length > 0;
  const valido = !Object.keys(errores).length;
  const cambio = !hayCambios || !valido ? null : enLista
    ? todos(completarProducto(periodo.id, linea.codigoProducto, paraLista, listaDesde),
      ...(linea.correccion ? [corregirLinea(periodo.id, linea.id, Object.fromEntries(Object.keys(valores).map((k) => [k, null])))] : []))
    : corregirLinea(periodo.id, linea.id, valores);
  const efecto = useEfecto(calculo, periodo.id, cambio, JSON.stringify([b, linea.id]));
  const despues = efecto?.lineas.get(linea.id) ?? linea;
  // Antes de escribir se ven los montos vigentes: así el resultado ya tiene su lugar y no mueve los botones.
  const igual = (v) => ({ antes: v, despues: v });
  const liquidacion = calculo.liquidaciones.find((l) => l.codigoVendedor === linea.codigoVendedor);
  const vendedor = { codigo: linea.codigoVendedor, nombre: liquidacion?.vendedor.nombre ?? linea.nombreVendedor };

  const guardar = (e) => {
    e.preventDefault();
    setIntentado(true);
    if (!valido) return;
    const motivo = b.motivo.trim();
    const soloMotivo = !enLista && linea.correccion && motivo !== (linea.detalleCorreccion?.motivo ?? '');
    if (!hayCambios && !soloMotivo) { onCerrar(); return; }
    const quien = { persona: perfil.nombre, fecha: new Date().toISOString() };
    // Completar el dato en la lista también es una decisión sobre esta venta. Si le queda otra observación, sigue por revisar.
    const completa = enLista && compararEfecto(datos, periodo.id, calculo, cambio).lineas.get(linea.id)?.estado === ESTADO_LINEA.CALCULADA;
    const definitivo = enLista ? todos(cambio, ...(completa ? [marcarRevisada(periodo.id, linea.id)] : [])) : corregirLinea(periodo.id, linea.id, valores, { ...(motivo ? { motivo } : {}), ...quien });
    borrador.terminar();
    const resueltas = compararEfecto(datos, periodo.id, calculo, definitivo).lineas;
    mutate(todos(definitivo, registrar(enLista
      ? { accion: 'completar-producto', periodo: periodo.id, producto: linea.codigoProducto, campos: paraLista, persona: perfil.nombre }
      : { accion: 'corregir-linea', linea: linea.id, correccion: valores, motivo, persona: perfil.nombre })), {
      mensaje: enLista
        ? `Guardaste ${linea.descripcion} en la lista de precios. Vale para ${plural(delProducto, 'venta', 'ventas')}.`
        : `Corregiste ${linea.descripcion} (${documento(linea)}).`,
      volver: { url: urlVenta, borrador: { linea: linea.id, ...b } },
      pagos: { periodo, calculo, vendedor: enLista && delProducto > 1 ? undefined : vendedor },
    });
    onCerrar();
    onGuardada?.(new Set([...resueltas.values()].filter((l) => !faltaRevisar(l)).map((l) => l.id)));
  };

  const referencia = { precioReal: [linea.precioVenta, 'el precio de venta'], comision1: [linea.comision1 ?? linea.comision2, linea.comision1 === null ? 'la Comisión 2' : 'la actual'], comision2: [linea.comision2 ?? linea.comision1, linea.comision2 === null ? 'la Comisión 1' : 'la actual'] };

  const campo = (id, etiqueta) => (
    <CampoMonto etiqueta={etiqueta} valor={b[id]} onCambio={cambiar(id)} error={errores[id]} mostrar={intentado} data-campo={id}
      aviso={id in valores ? avisoInusual(valores[id], ...referencia[id]) : undefined} />
  );

  return (
    <motion.form ref={formulario} className="formulario" data-recorrido="correccion" onSubmit={guardar} noValidate initial={{ opacity: 0 }} animate={{ opacity: 1 }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); } }}>
      <h3 className="region__titulo">Corregir montos</h3>
      <BorradorRecuperado borrador={borrador} />
      {campo('precioReal', 'Precio real')}
      <div className="formulario__par">
        {campo('comision1', 'Comisión 1 por unidad')}
        {campo('comision2', 'Comisión 2 por unidad')}
      </div>
      <Efecto filas={[
        ['Comisión de la venta', { antes: linea.comision, despues: despues.comision }],
        enLista && delProducto > 1 && ['Comisiones del periodo', efecto?.comisiones ?? igual(sumar(calculo.liquidaciones.map((l) => l.comisiones)))],
        [`Total de ${vendedor.nombre}`, efecto?.vendedores.get(vendedor.codigo) ?? igual(liquidacion?.totalAPagar ?? 0)],
        enLista && ['Ventas con observación', efecto?.porRevisar ?? igual(calculo.lineas.filter((l) => l.estado === ESTADO_LINEA.POR_REVISAR).length), (n) => numero(n, 0)],
      ]}>
        {enLista && precioEnLista && <p className="nota">{precioEnLista[1]} en la lista: {soles(paraLista[precioEnLista[0]])}</p>}
        {despues.observaciones.some((o) => ['SIN_COMISION_CONFIGURADA', 'SIN_COMISION_1'].includes(o)) && <p className="nota">Falta la comisión. Hasta completarla, la venta suma S/ 0.</p>}
      </Efecto>
      {producto && (
        <fieldset className="alcance">
          <legend className="campo__etiqueta">Alcance de la corrección</legend>
          <label className="casilla">
            <input type="radio" name="alcance" checked={!enLista} onChange={() => cambiar('alcance')('venta')} />
            <span>Solo en esta venta</span>
          </label>
          <label className="casilla">
            <input type="radio" name="alcance" checked={enLista} onChange={() => cambiar('alcance')('lista')} />
            <span>En la lista de precios
              <span className="nota">{delProducto === 1 ? 'Es la única venta de este producto en el periodo' : `Cambia las ${delProducto} ventas de este producto en el periodo`}</span>
            </span>
          </label>
        </fieldset>
      )}
      {!enLista && (
        <CampoTexto etiqueta="Motivo (opcional)" valor={b.motivo} onCambio={cambiar('motivo')} list="motivos-correccion" maxLength={120} />
      )}
      <datalist id="motivos-correccion">{motivos.map((m) => <option key={m} value={m} />)}</datalist>
      {!enLista && linea.correccion && <p className="nota">Si dejas un campo vacío, se usa el valor de la lista de precios.</p>}
      <div className="formulario__acciones">
        <Boton variante="primario" type="submit">{enLista ? 'Guardar en la lista' : 'Guardar corrección'}</Boton>
        <Boton onClick={onCerrar}>Cerrar</Boton>
      </div>
      <EstadoBorrador borrador={borrador} onDescartado={onCerrar} />
    </motion.form>
  );
}

/** Una venta que alguien confirmó. Marcarla como Provis también la da por revisada, y eso se quita con la marca. */
export const seReviso = (linea) => linea.estado === ESTADO_LINEA.CALCULADA && linea.revisada === true && !linea.provis;

/** Dice que la venta ya se revisó. */
export function NotaRevisada({ linea }) {
  if (linea.clienteCuenta) return <p className="nota">Confirmaste que cuentan las ventas de este cliente.</p>;
  return seReviso(linea) ? <p className="nota">Se marcó como revisada{linea.observaciones.length > 0 && ' con esta observación'}.</p> : null;
}

/** Corrección guardada: qué se cambió, por qué, quién y cuándo. */
export function DetalleCorreccion({ linea }) {
  if (!linea.correccion) return null;
  const { motivo, persona, fecha: cuando } = linea.detalleCorreccion ?? {};
  return (
    <div className="guia__item">
      <p><strong>Corrección manual: </strong>{CAMPOS_CORRECCION.filter(([c]) => c in linea.correccion).map(([c, n]) => `${n.replace(' por unidad', '')} ${soles(linea.correccion[c])}`).join(', ')}</p>
      {motivo && <p>Motivo: {motivo}</p>}
      {cuando && <p className="nota">{[persona, fechaHora(cuando)].filter(Boolean).join(', ')}</p>}
    </div>
  );
}

/**
 * Paso de una venta a otra en el orden en que se ven. Al resolver una pendiente se abre la siguiente,
 * sin tener que buscarla.
 * @param filas    ventas a la vista, ya filtradas y ordenadas
 * @param continuar si la lista es de pendientes: solo entonces se pasa sola a la siguiente
 * @param ir       (idVenta | '') => void
 * @returns propiedades de navegación de InspectorCompra
 */
export function colaDeVentas({ filas, idLinea, continuar, ir }) {
  const indice = filas.findIndex((l) => l.id === idLinea);
  const siguiente = indice >= 0 ? filas[indice + 1] : null;
  return {
    posicion: indice >= 0 ? { actual: indice + 1, total: filas.length } : null,
    onAnterior: indice > 0 ? () => ir(filas[indice - 1].id) : undefined,
    onSiguiente: siguiente ? () => ir(siguiente.id) : undefined,
    quedan: filas.length,
    onContinuar: continuar && filas.length ? () => ir(filas[0].id) : undefined,
    onResuelta: continuar ? (resueltas) => {
      const falta = (l) => !resueltas.has(l.id);
      ir((filas.slice(indice + 1).find(falta) ?? filas.slice(0, Math.max(0, indice)).findLast(falta))?.id ?? '');
    } : undefined,
  };
}

const detener = (e) => e.stopPropagation();

/** El producto de una venta, para cambiar sus datos, precios y comisiones sin salir de la revisión. */
function ProductoDeLaVenta({ linea, periodo, calculo, abierto, urlPanel, recuperado, onCerrar }) {
  const { datos } = useDatos();
  const productos = useMemo(() => productosDelPeriodo(datos, periodo), [datos, periodo]);
  const lineas = useMemo(() => [...new Set(productos.map((p) => p.linea).filter(Boolean))].sort(), [productos]);
  const actual = productos.find((p) => p.codigo === linea.codigoProducto) ?? null;
  // Mientras el panel se cierra conserva lo que mostraba.
  const visto = useRef(actual);
  if (abierto) visto.current = actual;
  const producto = visto.current;
  const { codigoProducto: codigo, descripcion, unidad } = linea;
  return (
    // El panel se dibuja aparte, pero sus gestos llegan por React a la pantalla que está detrás.
    <span onPointerDown={detener} onWheel={detener}>
      <PanelProducto key={`${linea.id}|${recuperado?.id ?? ''}`} abierto={abierto} original={producto?.codigo ?? null} previo={producto} porConfirmar={producto?.porConfirmar ? producto : null}
        inicial={borradorDe(producto ?? { codigo, descripcion, unidad, linea: linea.linea })} tramo={producto ? linea.listaPrecio?.desde ?? '' : undefined}
        recuperado={recuperado?.borrador} urlPanel={urlPanel} calculo={calculo} productos={productos} lineas={lineas}
        recargo={periodo.config.recargos?.find((r) => r.formaPago === 'T')?.porcentaje ?? 0} periodo={periodo} onCerrar={onCerrar} onGuardado={onCerrar} />
    </span>
  );
}

/**
 * Lo que se puede decidir sobre una venta y lo que se está escribiendo. Lo usan el panel lateral y la
 * vista a pantalla completa, para que las dos ofrezcan las mismas acciones con el mismo efecto.
 */
export function useRevision({ linea, periodo, calculo, editable, onResuelta }) {
  const { datos, mutate } = useDatos();
  const { perfil } = usePerfil();
  const [consultando, setConsultando] = useState(false);
  const navegar = useNavigate();
  const lugar = useLocation();
  const idPeriodo = periodo.id;
  // Al deshacer una corrección se vuelve a la venta con lo que se había escrito.
  const recuperado = lugar.state?.borrador?.linea === linea.id ? lugar.state : null;
  const [corrigiendo, setCorrigiendo] = useState(null);
  useEffect(() => { setCorrigiendo(recuperado && editable ? { escrito: recuperado.borrador, id: recuperado.id } : null); }, [linea.id, recuperado?.id]);
  useEffect(() => { setConsultando(false); }, [linea.id]);
  const equivalentes = useMemo(() => ventasEquivalentes(calculo.lineas, linea), [calculo, linea]);

  const desc = `${linea.descripcion} (${documento(linea)})`;
  const params = new URLSearchParams(lugar.search);
  params.set('linea', linea.id);
  const urlVenta = `${lugar.pathname}?${new URLSearchParams([...params].filter(([k]) => k !== 'producto'))}`;
  const volver = { url: urlVenta };
  // El producto se edita encima de la revisión: al cerrar o guardar se sigue en la misma venta.
  const [, cambiarProducto] = useConsulta(['producto']);
  const editandoProducto = editable && params.get('producto') === linea.id;
  const abrirProducto = () => cambiarProducto({ linea: linea.id, producto: linea.id });
  const enLaLista = useMemo(() => productosDelPeriodo(datos, periodo).some((p) => p.codigo === linea.codigoProducto), [datos, periodo, linea.codigoProducto]);
  const pagos = { periodo, calculo, vendedor: { codigo: linea.codigoVendedor, nombre: calculo.liquidaciones.find((l) => l.codigoVendedor === linea.codigoVendedor)?.vendedor.nombre ?? linea.nombreVendedor } };

  const empezarCorreccion = () => setCorrigiendo({});
  const escritos = useBorradoresDeVentas(periodo).get(linea.id);
  const quitarBorrador = useQuitarBorrador();

  // La consulta tiene su propia sección, con la pregunta y la respuesta.
  const motivos = linea.observaciones.filter((o) => o !== 'EN_CONSULTA');
  const pendiente = faltaRevisar(linea);
  const recomendada = pendiente ? accionRecomendada(linea.observaciones) : null;
  // Una respuesta escrita y sin guardar se guarda con la decisión, que cierra la consulta.
  const conRespuesta = (fn) => {
    const escrita = enConsulta(linea) && escritos?.respuesta?.valor.respuesta.trim();
    if (escrita) quitarBorrador({ tipo: 'respuesta', periodo: idPeriodo, id: linea.id });
    return escrita ? todos(responderConsulta(idPeriodo, linea.id, escrita), fn) : fn;
  };
  const motivo = useMotivo({ linea, periodo, editable, onGuardar: (detalle) => mutate(
    todos(anotarMotivo(idPeriodo, linea.id, detalle), registrar({ accion: 'anotar-motivo', linea: linea.id, ...(detalle ? { motivo: detalle.motivo } : {}) })),
    { mensaje: detalle ? `Anotaste el motivo de ${desc}.` : `Quitaste el motivo de ${desc}.`, volver }) });
  /** Guarda una decisión con el motivo escrito, si lo hay. */
  const decidir = (accion, fn, mensaje) => {
    const detalle = motivo.tomar();
    mutate(conRespuesta(todos(fn, ...(detalle ? [anotarMotivo(idPeriodo, linea.id, detalle)] : []),
      registrar({ accion, linea: linea.id, ...(detalle ? { motivo: detalle.motivo } : {}) }))), { mensaje, volver, pagos });
    onResuelta?.(new Set([linea.id]));
  };

  const consultar = (consulta) => {
    mutate(todos(consultarLinea(idPeriodo, linea.id, { ...consulta, persona: perfil.nombre, fecha: new Date().toISOString() }), registrar({ accion: 'consultar-linea', linea: linea.id })),
      { mensaje: `Dejaste en consulta ${desc}.`, volver });
    setConsultando(false);
    onResuelta?.(new Set([linea.id]));
  };
  const responder = (respuesta) => mutate(todos(responderConsulta(idPeriodo, linea.id, respuesta), registrar({ accion: 'responder-consulta', linea: linea.id })));
  const retirarConsulta = () => mutate(todos(quitarConsulta(idPeriodo, linea.id), registrar({ accion: 'quitar-consulta', linea: linea.id })),
    { mensaje: `Quitaste la consulta de ${desc}.`, volver });

  /** @param aceptar texto del botón que da la venta por revisada */
  const accionesDisponibles = (aceptar = 'Marcar como revisada') => {
    const variante = (id) => (id === recomendada ? 'primario' : 'secundario');
    const lista = [];
    if (recomendada === 'vendedor') {
      lista.push({ id: 'vendedor', boton: <Boton variante="primario" icono={IconVendedor} onClick={() => navegar(rutaDe('equipo', { periodo: idPeriodo, nuevo: '1', codigo: linea.codigoVendedor, nombre: linea.nombreVendedor }), { state: { volver: urlVenta } })}>Registrar vendedor</Boton> });
    }
    if (recomendada === 'producto') {
      lista.push({ id: 'producto', boton: <Boton variante="primario" icono={IconProducto} onClick={abrirProducto}>Agregar a la lista de precios</Boton> });
    }
    // Primero se decide qué versión vale: revisar la venta sin decidirlo dejaría contando las dos.
    const enDuda = pendiente && linea.observaciones.includes('VERSIONES');
    if (enDuda) {
      const filas = versionesDe(datos.periodos, linea).flat();
      const cuentan = filas.filter((l) => !l.excluida);
      const resolver = (fn, accion, mensaje) => {
        mutate(conRespuesta(todos(fn, registrar({ accion, linea: linea.id }))), { mensaje, volver, pagos });
        onResuelta?.(new Set(filas.map((l) => l.id)));
      };
      lista.push({ id: 'version', boton: (
        <Boton variante={variante('version')} icono={IconMarcarRevisada} onClick={() => resolver(elegirVersion(idPeriodo, linea.id), 'elegir-version', `Elegiste la versión de ${desc} con total de ${soles(linea.total)}.`)}>Usar esta versión</Boton>
      ) });
      if (cuentan.length > 1) {
        lista.push({ id: 'contar', boton: (
          <Boton onClick={() => resolver(contarVersiones(idPeriodo, linea.id), 'contar-versiones', `${desc} cuenta como ${cuentan.length} ventas distintas.`)}>{cuentan.length === 2 ? 'Contar las dos' : `Contar las ${cuentan.length}`}</Boton>
        ) });
      }
    }
    if (pendiente && !enDuda) {
      lista.push({ id: 'revisada', boton: (
        linea.observaciones.includes('CLIENTE_EXCLUIDO') ? (
          <Boton icono={IconMarcarRevisada} onClick={() => decidir('cliente-cuenta', confirmarCliente(idPeriodo, linea.id), `${desc} cuenta. La app no vuelve a preguntar por este cliente.`)}>
            Sí cuenta
          </Boton>
        ) : (
          <Boton variante={variante('revisada')} icono={IconMarcarRevisada} aria-label={aceptar === 'Marcar como revisada' ? undefined : `${aceptar}, marcar como revisada ${linea.descripcion}`}
            onClick={() => decidir('marcar-revisada', marcarRevisada(idPeriodo, linea.id), `Marcaste como revisada ${desc}.`)}>
            {aceptar}
          </Boton>
        )
      ) });
      // Una nota de crédito se compara con su propia venta, así que no se marca en grupo.
      if (recomendada === 'revisada' && linea.observaciones.length && equivalentes.length && !linea.observaciones.includes('NOTA_DE_CREDITO')) {
        const ids = [linea.id, ...equivalentes.map((l) => l.id)];
        lista.push({ id: 'equivalentes', boton: (
          <Boton icono={IconMarcarRevisada} onClick={() => {
            mutate(conRespuesta(todos(marcarRevisada(idPeriodo, ids), registrar({ accion: 'marcar-revisadas', lineas: ids }))),
              { mensaje: `Marcaste como revisadas ${ids.length} ventas de ${linea.descripcion}.`, volver });
            onResuelta?.(new Set(ids));
          }}>
            Marcar las {ids.length} ventas iguales
          </Boton>
        ) });
      }
    }
    // En una devolución manda la venta original.
    if (linea.estado !== ESTADO_LINEA.EXCLUIDA && linea.tipoDoc !== 'NC' && !enDuda) {
      lista.push({ id: 'provis', boton: linea.provis
        ? (
          <Boton icono={IconDeshacer} onClick={() => mutate(
            todos(marcarProvis(idPeriodo, linea.id, false), registrar({ accion: 'quitar-provis', linea: linea.id })),
            { mensaje: `Quitaste la marca de venta Provis de ${desc}.`, volver, pagos })}>Quitar Provis</Boton>
        ) : (
          <Boton variante={variante('provis')} icono={IconComision} onClick={() => decidir('marcar-provis', marcarProvis(idPeriodo, linea.id), `Marcaste como venta Provis ${desc}.`)}>
            Marcar Provis
          </Boton>
        ) });
      if (recomendada === 'provis' && equivalentes.length) {
        const ids = [linea.id, ...equivalentes.map((l) => l.id)];
        lista.push({ id: 'equivalentes', boton: (
          <Boton icono={IconComision} onClick={() => {
            mutate(conRespuesta(todos(marcarProvis(idPeriodo, ids), registrar({ accion: 'marcar-provis', lineas: ids }))),
              { mensaje: `Marcaste como Provis ${ids.length} ventas de ${linea.descripcion}.`, volver, pagos });
            onResuelta?.(new Set(ids));
          }}>
            Marcar Provis las {ids.length} iguales
          </Boton>
        ) });
      }
    }
    if (linea.estado !== ESTADO_LINEA.EXCLUIDA) {
      lista.push({ id: 'corregir', boton: <Boton variante={variante('corregir')} icono={IconCorregir} onClick={empezarCorreccion}>Corregir montos</Boton> });
      if (enLaLista) lista.push({ id: 'editar-producto', boton: <Boton icono={IconProducto} onClick={abrirProducto}>Editar producto</Boton> });
    }
    if (linea.estado !== ESTADO_LINEA.EXCLUIDA && !enConsulta(linea)) {
      lista.push({ id: 'consultar', boton: <Boton icono={IconConsulta} onClick={() => setConsultando(true)}>Dejar en consulta</Boton> });
    }
    if (seReviso(linea) || linea.clienteCuenta) {
      lista.push({ id: 'pendiente', boton: (
        <Boton icono={IconDeshacer} onClick={() => mutate(
          todos(marcarRevisada(idPeriodo, linea.id, false), registrar({ accion: 'quitar-revision', linea: linea.id })),
          { mensaje: `Quitaste la revisión de ${desc}. Vuelve a Por revisar.`, volver, pagos })}>Quitar revisión</Boton>
      ) });
    }
    if (linea.estado === ESTADO_LINEA.CORREGIDA) {
      lista.push({ id: 'quitar', boton: (
        <Boton icono={IconDeshacer} onClick={() => mutate(
          todos(quitarCorreccion(idPeriodo, linea.id), registrar({ accion: 'quitar-correccion', linea: linea.id })),
          { mensaje: `Quitaste la corrección de ${desc}.`, volver, pagos })}>Quitar corrección</Boton>
      ) });
    }
    lista.push(linea.estado === ESTADO_LINEA.EXCLUIDA
      ? { id: 'incluir', boton: (
        <Boton icono={IconDeshacer} onClick={() => mutate(
          todos(excluirLinea(idPeriodo, linea.id, false), registrar({ accion: 'incluir-linea', linea: linea.id })),
          { mensaje: `Incluiste otra vez ${desc}.`, volver, pagos })}>Incluir venta</Boton>
      ) }
      : { id: 'excluir', boton: (
        <Boton variante={recomendada === 'excluir' ? 'peligro-lleno' : 'peligro'} icono={IconExcluir} onClick={() => decidir('excluir-linea', excluirLinea(idPeriodo, linea.id), `Excluiste ${desc}. Ya no suma comisión.`)}>Excluir venta</Boton>
      ) });
    // A precio cero se decide entre Provis y corregir el precio: dar por buena la venta queda al final.
    const aPrecioCero = ['provis', 'equivalentes', 'corregir', 'editar-producto', 'consultar', 'revisada', 'excluir'];
    const orden = (x) => (recomendada === 'provis' ? aPrecioCero.indexOf(x.id) : x.id === recomendada ? 0 : 1);
    return lista.sort((a, b) => orden(a) - orden(b));
  };

  return {
    consultando, corrigiendo, equivalentes, motivos, recomendada, accionesDisponibles,
    motivo: motivo.campo,
    borradores: editable && !consultando && !corrigiendo && (
      <BorradoresDeVenta entradas={escritos} linea={linea} periodo={periodo} onContinuar={(tipo) => (tipo === 'pregunta' ? setConsultando(true) : empezarCorreccion())} />
    ),
    formularioConsulta: consultando && <FormularioConsulta key={`consulta|${linea.id}`} linea={linea} periodo={periodo} onGuardar={consultar} onCerrar={() => setConsultando(false)} />,
    consulta: !consultando && !corrigiendo && linea.consulta && (
      <ConsultaVenta key={`${linea.id}|${linea.consulta.fecha}|${linea.consulta.respuesta ?? ''}`} linea={linea} periodo={periodo} editable={editable} onResponder={responder} onQuitar={retirarConsulta} />
    ),
    panelProducto: (
      <ProductoDeLaVenta linea={linea} periodo={periodo} calculo={calculo} abierto={editandoProducto} urlPanel={`${lugar.pathname}${lugar.search}`}
        recuperado={editandoProducto && lugar.state?.borrador ? lugar.state : null} onCerrar={() => cambiarProducto({ producto: '' })} />
    ),
    formularioCorreccion: corrigiendo && (
      <FormularioCorreccion key={`${linea.id}|${corrigiendo.id ?? ''}`} linea={linea} periodo={periodo} calculo={calculo} recuperado={corrigiendo.escrito} urlVenta={urlVenta}
        onCerrar={() => setCorrigiendo(null)} onGuardada={onResuelta} />
    ),
  };
}

export { documento, soles };

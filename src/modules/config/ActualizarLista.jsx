import { useEffect, useMemo, useRef, useState } from 'react';
import { corregidosQueCambian, llevarALosSiguientes, promocionesDeLista } from '../../domain/listasAplicadas.js';
import { enOtraLista, grupoDelTitulo, idNuevo, listaQueActualiza, listaQueRige, listasDePrecios, nombreNuevo, salenDeLista, usaEseNombre } from '../../domain/gruposDeListas.js';
import { leerListaInicial } from '../../domain/listaInicial.js';
import { aplicarListaPrecios, compararListas, datosDelComunicado, fechaDeVigencia, leerHojasDePrecios, paquetesConLista, preciosEnFecha, resumenCambios } from '../../domain/listasPrecios.js';
import { FORMATOS } from '../../domain/formatos.js';
import { AUSENTE, nombrePrecio, preciosPorComprobar, vendidosSinLista, ventasQueCambiaLaLista } from '../../domain/efectoLista.js';
import { nombreTotal } from '../../domain/calculo.js';
import { fechaEnPeriodo, nombrePeriodo, periodoDeFecha } from '../../domain/periodo.js';
import { fecha, nombrePropio, numero, plural, soles } from '../../lib/formato.js';
import { useAnotarFalla, useConservarExcel, useDatos, useEfecto, usePeriodo } from '../../store/DatosContext.jsx';
import { aplicarLista, guardarListaDePrecios, guardarListaParaDespues, quitarListaGuardada, registrar, todos } from '../../store/mutators.js';
import { IconInfo } from '../../lib/icons.js';
import { ACEPTA_EXCEL, Banner, CampoFecha, CampoTexto, Efecto, Interruptor, PanelLateral, Segmentado, ZonaArchivo } from '../../ui/formulario.jsx';
import { Boton } from '../../ui/ui.jsx';
import { ListaVentas } from '../apoyoCarga.jsx';
import { BotonPlantilla, FormatoArchivo } from '../FormatoArchivo.jsx';
import { ListaDelArchivo, NUEVA, OTRA, ProductosEnOtraLista, ProductosQueSalen } from './ListaDelArchivo.jsx';
import { PeriodosSiguientes } from './PeriodosSiguientes.jsx';

const nombreColumna = (campo) => FORMATOS.precios.columnas.find((c) => c.campo === campo)?.columna ?? campo;

const NOMBRE_CAMPO = {
  precioBase: 'Precio público (P3)',
  precioTienda: 'Precio de tienda (P2)',
  precioMinimo: 'Precio mínimo (P1)',
  comision1: 'Comisión 1',
  comision2: 'Comisión 2',
  sinComision: 'No paga comisión',
};

function valorCampo(campo, v) {
  if (campo === 'sinComision') return v ? 'Sí' : 'No';
  return v === null || v === undefined ? 'Sin dato' : soles(v);
}

function variacion(antes, despues) {
  if (!antes || despues === null || despues === undefined) return null;
  const pct = ((despues - antes) / antes) * 100;
  if (Math.abs(pct) < 0.05) return null;
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(1).replace('.', ',')} %`;
}

const enFrase = (p) => nombrePeriodo(p).replace(/^D/, 'd');
const APLICAR = 'aplicar';
const OMITIR = 'omitir';
const POR_VEZ = 5;

const veces = (n) => numero(n, n < 10 ? 1 : 0);
const conPorcentaje = (x) => `${x < 0 ? 'baja' : 'sube'} ${numero(Math.abs(x) * 100, 0)} %`;

/** Por qué conviene comprobar un precio, con el dato con que se comparó. */
function motivoDe(p) {
  const nombre = nombrePrecio(p.campo);
  const vendido = p.vendido && ` En este periodo se vendió ${p.vendido.minimo === p.vendido.maximo ? `a ${soles(p.vendido.minimo)}` : `entre ${soles(p.vendido.minimo)} y ${soles(p.vendido.maximo)}`}.`;
  const texto = {
    cero: () => `El ${nombre} es ${soles(p.precio)}.`,
    actual: () => `El ${nombre} es ${soles(p.precio)}, ${veces(p.veces)} veces ${p.mayor ? '' : 'menor que '}el actual, de ${soles(p.referencia)}.`,
    orden: () => `El ${nombre}, de ${soles(p.precio)}, es mayor que el ${nombrePrecio(p.contra)}, de ${soles(p.referencia)}.`,
    vendido: () => `El producto es nuevo en la lista y su ${nombre} es ${soles(p.precio)}.`,
    habitual: () => `El ${nombre} ${conPorcentaje(p.variacion)}, de ${soles(p.referencia)} a ${soles(p.precio)}. ${Math.abs(p.habitual) < 0.005 ? 'Lo habitual en esta lista es que no cambie' : `Lo habitual en esta lista es que ${p.habitual < 0 ? 'baje' : 'suba'} ${numero(Math.abs(p.habitual) * 100, 0)} %`}.`,
  }[p.motivo]();
  return `${texto}${vendido ?? ''}`;
}

/** Una pregunta por producto: si su precio es correcto o si queda fuera de esta lista. */
function PreciosPorComprobar({ precios, decisiones, onDecidir }) {
  const pregunta = (p) => (
    <div key={p.codigo} className="por-comprobar">
      <strong>{p.descripcion}</strong>
      <p>{motivoDe(p)}</p>
      <Segmentado etiqueta="¿El precio es correcto?" valor={decisiones[p.codigo] ?? ''} onCambio={(v) => onDecidir(p.codigo, v)}
        opciones={[[APLICAR, 'Sí, aplicarlo'], [OMITIR, 'No, dejarlo fuera']]} />
    </div>
  );
  return (
    <section className="formulario-panel" aria-label="Precios por comprobar" data-recorrido="lista-comprobar">
      <h3 className="seccion-form__titulo">{plural(precios.length, 'precio por comprobar', 'precios por comprobar')}</h3>
      <p className="nota">{precios.length === 1 ? 'Compáralo' : 'Compáralos'} con el comunicado. Un producto que se deja fuera conserva el precio que tenía. Si no eliges, se aplica el de la lista.</p>
      {precios.slice(0, POR_VEZ).map(pregunta)}
      {precios.length > POR_VEZ && (
        <details className="detalle-plegable">
          <summary>{plural(precios.length - POR_VEZ, 'precio más', 'precios más')}</summary>
          <div className="formulario-panel">{precios.slice(POR_VEZ).map(pregunta)}</div>
        </details>
      )}
    </section>
  );
}

/** Un precio que la persona corrigió y la lista cambiaría: se pregunta cuál vale y, mientras tanto, queda el suyo. */
function PreciosCorregidos({ precios, decisiones, onDecidir }) {
  return (
    <section className="formulario-panel" aria-label="Precios que corregiste" data-recorrido="lista-corregidos">
      <h3 className="seccion-form__titulo">{plural(precios.length, 'precio que corregiste', 'precios que corregiste')}</h3>
      <p className="nota">La lista trae otro valor. Si no eliges, se conserva el que corregiste.</p>
      {precios.map((p) => (
        <div key={p.codigo} className="por-comprobar">
          <strong>{p.descripcion}</strong>
          <p>{p.campos.map((c) => `${NOMBRE_CAMPO[c.campo]}: corregiste ${valorCampo(c.campo, c.corregido)} y la lista trae ${valorCampo(c.campo, c.lista)}.`).join(' ')}</p>
          <Segmentado etiqueta="¿Cuál vale?" valor={decisiones[p.codigo] ?? OMITIR} onCambio={(v) => onDecidir(p.codigo, v)} opciones={[[OMITIR, 'El que corregí'], [APLICAR, 'El de la lista']]} />
        </div>
      ))}
    </section>
  );
}

/** Qué pasa con las ventas ya cargadas si se aplica la lista: primero el resultado y el detalle solo si se abre. */
function EfectoEnVentas({ ventas, efecto, periodo, desde }) {
  const { productos, vendedores, vuelven, conservan } = ventas;
  const comisiones = (l) => `Comisión de ${soles(l.comision)} a ${soles(efecto.lineas.get(l.id).comision)}`;
  const [mayor] = productos;
  const bajoMinimo = productos.reduce((n, p) => n + p.bajoMinimo, 0);
  return (
    <section className="formulario-panel" aria-label="Efecto en las ventas ya cargadas" data-recorrido="lista-efecto">
      <h3 className="seccion-form__titulo">Efecto en las ventas ya cargadas</h3>
      {!ventas.ventas && !vendedores.length ? <p>Ninguna venta cargada cambia de comisión con esta lista.</p> : (
        <p>
          {ventas.ventas > 0 && <><strong>Cambia la comisión de {plural(ventas.ventas, 'venta', 'ventas')}.</strong> El mayor cambio es de {mayor.descripcion}: {mayor.ventas === 1 ? 'su venta pasa' : `sus ${mayor.ventas} ventas pasan`} de {soles(mayor.antes)} a {soles(mayor.despues)} de comisión. </>}
          {vendedores.length > 0 && `Cambia el total de ${plural(vendedores.length, 'vendedor', 'vendedores')}: ${vendedores.slice(0, 4).map((v) => nombrePropio(v.nombre)).join(', ')}${vendedores.length > 4 ? ` y ${vendedores.length - 4} más` : ''}.`}
        </p>
      )}
      {bajoMinimo > 0 && <Banner><strong>{plural(bajoMinimo, 'venta queda', 'ventas quedan')} por debajo del precio mínimo nuevo.</strong> Sin la aprobación de gerencia no {bajoMinimo === 1 ? 'lleva' : 'llevan'} comisión.</Banner>}
      {efecto.ventas > 0 && <Efecto titulo="Resultado al aplicar" filas={[['Ventas con observación', efecto.porRevisar, (n) => numero(n, 0)], [nombreTotal(periodo), efecto.total]]} />}
      {ventas.ventas > 0 && (
        <details className="detalle-plegable">
          <summary>Comisión por producto, antes y ahora</summary>
          <table className="tabla-cambios">
            <thead><tr><th scope="col">Producto</th><th scope="col" className="fin">Ventas desde el {fecha(desde)}</th><th scope="col" className="fin">Antes</th><th scope="col" className="fin">Ahora</th></tr></thead>
            <tbody>{productos.slice(0, 60).map((p) => (
              <tr key={p.codigo}><td><strong>{p.descripcion}</strong></td><td className="fin">{numero(p.ventas, 0)}</td><td className="fin">{soles(p.antes)}</td><td className="fin"><strong>{soles(p.despues)}</strong></td></tr>
            ))}</tbody>
          </table>
          {productos.length > 60 && <p className="nota">Y {plural(productos.length - 60, 'producto más', 'productos más')}.</p>}
        </details>
      )}
      {vuelven.length > 0 && (
        <>
          <p>{vuelven.length === 1 ? '1 venta ya revisada vuelve a Por revisar, porque cambió su precio o su comisión.' : `${numero(vuelven.length, 0)} ventas ya revisadas vuelven a Por revisar, porque cambió su precio o su comisión.`}</p>
          <ListaVentas titulo={plural(vuelven.length, 'venta que vuelve a Por revisar', 'ventas que vuelven a Por revisar')} ventas={vuelven} notaDe={comisiones} />
        </>
      )}
      {conservan.length > 0 && <ListaVentas titulo={plural(conservan.length, 'venta que cambia y sigue como revisada', 'ventas que cambian y siguen como revisadas')} ventas={conservan} notaDe={comisiones} />}
    </section>
  );
}

const MOTIVO_AUSENTE = {
  [AUSENTE.REPETIDO]: () => 'Está repetido en la lista con otro precio. Elige más abajo la fila que rige.',
  [AUSENTE.ERROR]: (p) => `Está en la fila ${p.fila}, que no se aplica: ${p.mensaje}`,
  [AUSENTE.SIN_CODIGO]: (p) => `Está en la fila ${p.fila} sin código interno. Escribe ahí el código ${p.codigo} y vuelve a elegir el archivo.`,
  [AUSENTE.PROMOCION]: (p) => `Solo figura en una promoción, en la fila ${p.fila}. Regístralo en el catálogo con su precio.`,
  [AUSENTE.FUERA]: () => 'Esta lista no trae su código. Carga la lista que lo incluya o regístralo en el catálogo.',
};

/** Los productos vendidos que seguirán sin precio, con el motivo de cada uno. */
function VendidosSinLista({ productos }) {
  return (
    <details className="detalle-plegable detalle-plegable--alerta" open={productos.length <= 12} data-recorrido="lista-faltan">
      <summary>{plural(productos.length, 'producto vendido seguirá sin precio', 'productos vendidos seguirán sin precio')}</summary>
      <p className="nota">Tienen ventas en el periodo. Sin precio ni comisión, esas ventas quedan en Por revisar.</p>
      <ul>{productos.map((p) => <li key={p.codigo}><strong>{p.descripcion}</strong> <span className="nota">Código {p.codigo}, {plural(p.ventas, 'venta', 'ventas')}</span><p className="nota">{MOTIVO_AUSENTE[p.motivo](p)}</p></li>)}</ul>
    </details>
  );
}

/**
 * Actualiza la lista de precios del periodo con el archivo que envía logística.
 * @param guardada   una lista que se guardó antes de abrir este periodo: se abre ya leída
 * @param onGuardada (guardada, periodo | null) se guardó para otro periodo, y ese periodo si ya está abierto
 * @param archivoElegido   una lista que se eligió en el panel del Excel de comisiones: se lee al abrir
 * @param cola       varias listas elegidas a la vez: se abre la primera y, al terminar con ella, las demás
 * @param onSiguiente (archivos) los que faltan de la cola
 * @param idLista    la lista que se quiere actualizar, si se eligió antes de abrir
 * @param onExcelDeComisiones (archivo) se eligió ese Excel: se sigue en el panel que completa la lista con él
 */
export function ActualizarLista({ abierto, onCerrar, periodo, productos, guardada = null, onGuardada, archivoElegido = null, cola = null, onSiguiente, idLista = null, onExcelDeComisiones }) {
  const { datos, mutate } = useDatos();
  const { calculo } = usePeriodo();
  const [archivo, setArchivo] = useState(guardada?.archivo ?? null);
  const [lista, setLista] = useState(guardada?.lista ?? null);
  const [error, setError] = useState('');
  useAnotarFalla(error ? 'Lista de precios: no se pudo leer' : null);
  const [vaciaNoPaga, setVaciaNoPaga] = useState(guardada?.vaciaNoPaga ?? true);
  const [siguientes, setSiguientes] = useState(true);
  const [filaElegida, setFilaElegida] = useState(guardada?.filaElegida ?? {}); // de un producto repetido: { [primera fila]: fila que rige }
  const [decisiones, setDecisiones] = useState({}); // sobre los precios por comprobar: { [código]: aplicar u omitir }
  const original = useRef(null);
  const conservarExcel = useConservarExcel();
  const lectura = useRef(0); // si se elige otro archivo mientras se lee uno, vale el último
  const [leyendo, setLeyendo] = useState(false);
  const [nombre, setNombre] = useState(guardada?.nombre ?? '');
  const [desde, setDesde] = useState(guardada?.desde ?? periodo.desde);
  // Lo que dice el comunicado: número, lista que reemplaza y fecha desde la que rige.
  const [comunicado, setComunicado] = useState(null);
  const listas = useMemo(() => listasDePrecios(datos), [datos]);
  const [destino, setDestino] = useState(guardada?.destino ?? NUEVA); // la lista que se actualiza
  const [propuesta, setPropuesta] = useState(undefined);
  const [datosLista, setDatosLista] = useState(guardada?.datosLista ?? { grupo: '', nombre: '' }); // de una lista nueva
  const [rigeOtra, setRigeOtra] = useState({}); // de un producto que está en dos listas: { [código]: esta u otra }
  const [resto, setResto] = useState([]);
  const fechaValida = Boolean(desde) && fechaEnPeriodo(desde, periodo);
  const vigente = fechaValida ? desde : periodo.desde;
  // Un comunicado del cierre puede regir en el periodo que sigue: se guarda para aplicarlo en ese.
  const suPeriodo = desde > periodo.hasta ? periodoDeFecha(desde) : null;
  const yaAbierto = suPeriodo && datos.periodos.find((p) => p.id === suPeriodo.id);
  const paraDespues = Boolean(suPeriodo) && yaAbierto?.estado !== 'cerrado';
  const conFecha = vigente > periodo.desde;
  const vendidos = useMemo(() => [...new Set(periodo.lineas.map((l) => l.codigoProducto))], [periodo.lineas]);

  /** Grupo y nombre para una lista que todavía no los tiene. */
  const proponerDatos = (id, grupo, version) => {
    const otras = listas.filter((l) => l.id !== id);
    const suelta = listas.find((l) => l.id === id);
    setDatosLista({ grupo: suelta?.grupo || grupo, nombre: suelta && !suelta.suelta ? suelta.nombre : nombreNuevo(otras, grupo) || (suelta?.nombre ?? version) });
  };
  const elegirArchivos = (archivos) => { setResto(archivos.slice(1)); leer(archivos[0]); };

  const leer = async (file) => {
    if (!file) return;
    setError('');
    setLista(null);
    setVaciaNoPaga(true);
    setFilaElegida({});
    setDecisiones({});
    original.current = file;
    setArchivo(file.name);
    if (!/\.xlsx$/i.test(file.name)) { setError('El archivo debe ser un Excel con extensión .xlsx. Si es .xls, ábrelo en Excel y guárdalo como .xlsx.'); return; }
    const turno = lectura.current += 1;
    setLeyendo(true);
    try {
      const { leerLibro } = await import('../../lib/libro.js');
      const hojas = await leerLibro(file, (await import('read-excel-file/browser')).default);
      const l = leerHojasDePrecios(hojas);
      if (turno !== lectura.current) return;
      if (!l.items.length && !l.repetidos?.length) {
        if (leerListaInicial(hojas).productos.length && !cola) onExcelDeComisiones(file);
        else if (leerListaInicial(hojas).productos.length) setError('El archivo es el Excel de comisiones. Elígelo solo, para completar con él la lista.');
        else setError(l.errores[0]?.mensaje ?? 'No se encontraron productos con precio en el archivo.');
      } else {
        const c = datosDelComunicado([l.titulo, ...l.detalle], file.name);
        const vigente = fechaDeVigencia(c.vigente, periodo);
        setLista(l);
        setComunicado({ ...c, fecha: vigente });
        const version = c.numero ? `Lista ${c.numero}` : l.titulo;
        setNombre(version);
        const r = aplicarListaPrecios(productos, l, { vendidos });
        const suya = idLista ? undefined : listaQueActualiza(listas, { codigos: [...r.actualizados, ...r.nuevos], nombre: version, reemplaza: c.reemplaza });
        const id = idLista ?? suya?.lista.id ?? NUEVA;
        setPropuesta(suya);
        setDestino(id);
        setRigeOtra({});
        proponerDatos(id, grupoDelTitulo([l.titulo, ...l.detalle, file.name].join(' ')), version);
        // Sin una fecha clara se pregunta: aplicarla a todo el periodo cambiaría ventas anteriores a la lista.
        setDesde(!vigente ? '' : vigente > periodo.desde ? vigente : periodo.desde);
      }
    } catch {
      if (turno === lectura.current) setError('No se pudo leer el archivo. Revisa que sea el Excel de la lista de precios.');
    } finally {
      if (turno === lectura.current) setLeyendo(false);
    }
  };
  useEffect(() => {
    if (abierto && cola) elegirArchivos(cola);
    else if (abierto && archivoElegido) leer(archivoElegido);
    else if (abierto && guardada && !guardada.destino) proponerDatos(NUEVA, grupoDelTitulo(guardada.lista.titulo), guardada.nombre); // se guardó antes de que hubiera grupos
  }, []);

  const origen = nombre.trim() || lista?.titulo || '';
  // La lista con las filas que se eligieron de los productos repetidos.
  const elegida = useMemo(() => lista && { ...lista, items: [...lista.items, ...lista.repetidos.flatMap((g) => g.filter((it) => String(it.fila) === filaElegida[g[0].fila]))] }, [lista, filaElegida]);
  const vacias = elegida?.items.filter((it) => it.comisionVacia).length ?? 0;
  const completa = useMemo(
    () => (elegida ? aplicarListaPrecios(productos, elegida, { origen, desde: vigente, inicioPeriodo: periodo.desde, vaciaNoPaga, vendidos }) : null),
    [elegida, productos, origen, vigente, periodo.desde, vaciaNoPaga, vendidos],
  );
  // Todos los productos que trae el archivo, también los que no cambian.
  const codigos = useMemo(() => (completa ? [...new Set([...completa.actualizados, ...completa.nuevos])] : []), [completa]);
  const rigen = useMemo(() => listaQueRige(datos, periodo, vigente, listas), [datos, periodo, vigente, listas]);
  const actualizada = listas.find((l) => l.id === destino) ?? null;
  const enOtra = useMemo(() => (lista ? enOtraLista(rigen, codigos, destino) : []), [lista, rigen, codigos, destino]);
  const salen = useMemo(() => (lista ? salenDeLista(actualizada, rigen, codigos, vigente) : []), [lista, actualizada, rigen, codigos, vigente]);
  const conservanOtra = enOtra.flatMap((g) => g.codigos).filter((c) => rigeOtra[c] === OTRA).join('|');
  const completar = !actualizada || actualizada.suelta || !actualizada.grupo; // falta su grupo o su nombre
  const nombreLista = (completar && datosLista.nombre.trim()) || (actualizada?.nombre ?? origen);
  const grupoLista = completar ? datosLista.grupo.trim() : actualizada.grupo;
  const nombreRepetido = completar && listas.some((l) => l.id !== destino && l.nombre.toLowerCase() === nombreLista.toLowerCase());
  const deOtra = lista ? usaEseNombre(listas, origen, destino) : null;
  const versionNueva = codigos.length > 0 && !actualizada?.versiones.some((v) => v.nombre === origen && (v.desde === vigente || v.desde === comunicado?.fecha));
  const cambiaGrupo = completar && Boolean(grupoLista);
  const descripciones = useMemo(() => new Map([...productos, ...(completa?.productos ?? [])].map((p) => [p.codigo, p.descripcion])), [productos, completa]);
  const descripcionDe = (c) => descripciones.get(c) ?? c;

  const corregidos = useMemo(() => (completa ? corregidosQueCambian(datos.historial, periodo, productos, completa.productos, vigente) : []), [completa, datos.historial, periodo, productos, vigente]);
  const porComprobar = useMemo(() => {
    const preguntados = new Set([...corregidos.map((p) => p.codigo), ...conservanOtra.split('|')]);
    return completa ? preciosPorComprobar(productos, completa, periodo.lineas, vigente).filter((p) => !preguntados.has(p.codigo)) : [];
  }, [completa, corregidos, conservanOtra, productos, periodo.lineas, vigente]);
  const omitidos = [...porComprobar.filter((p) => decisiones[p.codigo] === OMITIR), ...corregidos.filter((p) => decisiones[p.codigo] !== APLICAR)].map((p) => p.codigo).concat(conservanOtra ? conservanOtra.split('|') : []).join('|');
  const resultado = useMemo(
    () => (omitidos ? aplicarListaPrecios(productos, elegida, { origen, desde: vigente, inicioPeriodo: periodo.desde, vaciaNoPaga, vendidos, sinAplicar: new Set(omitidos.split('|')) }) : completa),
    [completa, omitidos],
  );
  // Se compara lo que regía en la fecha de vigencia con lo que regirá desde ella.
  const diferencias = useMemo(() => {
    if (!resultado) return null;
    const en = (lista) => lista.map((p) => preciosEnFecha(p, vigente));
    return compararListas(en(productos), en(resultado.productos));
  }, [resultado, productos, vigente]);
  const faltan = useMemo(() => (resultado ? vendidosSinLista(periodo.lineas, elegida, resultado) : []), [resultado, elegida, periodo.lineas]);
  const paquetes = resultado && paquetesConLista(periodo.paquetes, resultado, { origen, desde: vigente });
  const cambianPaquetes = Boolean(paquetes) && JSON.stringify(paquetes) !== JSON.stringify(periodo.paquetes ?? []);
  const promociones = lista ? promocionesDeLista(lista, { lista: origen, desde: vigente }) : [];
  const promocionesNuevas = promociones.length > 0 && JSON.stringify(promociones) !== JSON.stringify((periodo.promociones ?? []).filter((p) => p.lista === origen && p.desde === vigente));
  const hayCambios = fechaValida && !deOtra && !nombreRepetido && Boolean(diferencias && (versionNueva || cambiaGrupo || diferencias.cambios.length || diferencias.nuevos.length || cambianPaquetes || promocionesNuevas));

  const cambio = resultado && { productos: resultado.productos, paquetes, promociones };
  const aplicada = { lista: origen, desde: vigente, archivo, codigos, ...(comunicado?.fecha && comunicado.fecha < periodo.desde && !conFecha ? { rige: comunicado.fecha } : {}) };
  const enSiguientes = useMemo(() => (hayCambios ? llevarALosSiguientes(datos, periodo, { ...periodo, productos: resultado.productos, ...(paquetes ? { paquetes } : {}) }).filter((x) => x.cambian.length) : []),
    [hayCambios, resultado, datos, periodo]);
  const conSiguientes = siguientes && enSiguientes.length > 0;

  const efecto = useEfecto(calculo, periodo.id, hayCambios ? aplicarLista(periodo.id, cambio, aplicada) : null,
    JSON.stringify([archivo, lectura.current, vigente, vaciaNoPaga, filaElegida, omitidos]));
  const ventas = useMemo(
    () => (efecto && diferencias ? ventasQueCambiaLaLista(calculo, efecto, { desde: vigente, codigos: new Set([...diferencias.cambios, ...diferencias.nuevos].map((p) => p.codigo)) }) : null),
    [efecto, calculo, diferencias, vigente],
  );

  const aplicar = () => {
    if (!hayCambios) return;
    mutate(todos(
      aplicarLista(periodo.id, cambio, aplicada, { siguientes: conSiguientes }),
      guardarListaDePrecios({ id: actualizada && !actualizada.suelta ? actualizada.id : idNuevo(datos), nombre: nombreLista, grupo: grupoLista, versiones: [...(actualizada?.suelta ? actualizada.versiones.map((v) => v.nombre) : []), origen] }),
      ...(guardada ? [quitarListaGuardada(guardada.id)] : []),
      registrar({ accion: 'aplicar-lista-precios', periodo: periodo.id, lista: origen, desde: vigente, archivo, ...(conSiguientes ? { siguientes: true } : {}) }),
    ), {
      mensaje: `Aplicaste ${origen}${conFecha ? ` desde el ${fecha(vigente)}` : ''}: ${resumenCambios({ cambios: diferencias.cambios.length, nuevos: diferencias.nuevos.length })}.`,
      pagos: { periodo, calculo },
    });
    conservarExcel([periodo, ...(conSiguientes ? enSiguientes.map((x) => x.periodo) : [])], original.current);
    terminar();
  };
  const terminar = () => (resto.length ? onSiguiente(resto) : onCerrar());

  const guardar = () => {
    const paraGuardar = { id: guardada?.id ?? `${desde}|${origen}`, nombre: origen, desde, archivo, lista, vaciaNoPaga, filaElegida, decisiones, destino, datosLista };
    mutate(todos(guardarListaParaDespues(paraGuardar), registrar({ accion: 'guardar-lista-precios', periodo: periodo.id, lista: origen, desde, archivo })),
      { mensaje: `Guardaste ${origen} para el periodo ${enFrase(suPeriodo)}.` });
    conservarExcel([suPeriodo], original.current);
    if (resto.length) onSiguiente(resto);
    else onGuardada(paraGuardar, yaAbierto ?? null);
  };

  const cambiosVisibles = diferencias ? diferencias.cambios.slice(0, 60) : [];

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar} hayCambios={Boolean(lista)} ancho="amplio"
      antetitulo={`Periodo del ${nombrePeriodo(periodo).replace(/^Del /, '')}`} titulo="Cargar lista de precios"
      pie={(
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          {lista && paraDespues ? <Boton variante="primario" onClick={guardar} disabled={!origen} motivo="Falta el nombre de la lista">{yaAbierto ? 'Continuar en ese periodo' : 'Guardar para ese periodo'}</Boton> : <Boton variante="primario" onClick={aplicar} disabled={!hayCambios}
            motivo={!lista ? 'Primero elige el archivo' : !desde ? 'Falta la fecha desde la que rige' : !fechaValida ? 'La fecha debe estar dentro del periodo' : deOtra ? 'El nombre de la versión ya es de otra lista' : nombreRepetido ? 'Ya hay una lista con ese nombre' : 'El archivo no tiene cambios'}>
            {conFecha ? `Aplicar desde el ${fecha(vigente)}` : 'Aplicar a este periodo'}
          </Boton>}
        </>
      )}>
      <div className="formulario-panel" data-recorrido="lista-archivo">
        {archivoElegido?.name === archivo && <Banner tono="info" icono={IconInfo}><strong>El archivo es una lista de precios.</strong> Se abrió aquí, donde corresponde, para que compruebes sus cambios. Al aplicarla, sus precios reemplazan a los actuales desde la fecha que indiques.</Banner>}
        <ZonaArchivo accept={ACEPTA_EXCEL} lista={Boolean(lista)} varios onArchivo={elegirArchivos}
          titulo={leyendo ? 'Leyendo el archivo' : archivo ? archivo : 'Elige o arrastra el Excel de la lista de precios'}
          detalle={archivo ? 'Haz clic para elegir otro archivo' : 'Es el que envía logística, por ejemplo el comunicado con la lista de un proveedor. Si llegaron varias listas, puedes elegirlas juntas'} />
        {resto.length > 0 && (
          <Banner tono="info" icono={IconInfo} accion={<Boton onClick={() => onSiguiente(resto)}>Pasar al siguiente</Boton>}><strong>{plural(resto.length, 'archivo espera', 'archivos esperan')} su turno.</strong> Cada lista se comprueba y se aplica por separado. Sigue {resto[0].name}.</Banner>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {!lista && (
          <details className="detalle-plegable detalle-plegable--formato">
            <summary>Formato del archivo</summary>
            <FormatoArchivo id="precios" />
            <BotonPlantilla id="precios" />
          </details>
        )}

        {lista && diferencias && (
          <>
            <div className="lista-origen">
              <strong>{lista.titulo}</strong>
              {lista.detalle.map((d) => <span key={d} className="nota">{d}</span>)}
              {lista.equivalentes.length > 0 && <span className="nota">Columnas reconocidas con otro nombre: {lista.equivalentes.map((c) => `"${c.nombre}" es ${nombreColumna(c.campo)}`).join(', ')}.</span>}
            </div>

            <div className="seccion-form__campos seccion-form__campos--dos">
              <CampoTexto etiqueta="Versión" valor={nombre} onCambio={setNombre} placeholder="Lista 53" maxLength={60} error={deOtra ? `Ese nombre ya es de una versión de ${deOtra.nombre}. Escribe otro o elige esa lista.` : undefined} />
              <CampoFecha etiqueta="Rige desde" valor={desde} onCambio={setDesde} min={periodo.desde}
                error={fechaValida || !desde || paraDespues ? undefined : desde > periodo.hasta
                  ? `Esa fecha es de un periodo cerrado. Elige una hasta el ${fecha(periodo.hasta)}.`
                  : `Elige una fecha del ${fecha(periodo.desde)} al ${fecha(periodo.hasta)}.`} />
            </div>
            <ListaDelArchivo listas={listas} propuesta={propuesta} destino={destino} fechaVigente={vigente} grupo={datosLista.grupo} nombre={datosLista.nombre} onDatos={setDatosLista}
              onDestino={(id) => { setDestino(id); setPropuesta(undefined); proponerDatos(id, datosLista.grupo, origen); }} error={nombreRepetido ? 'Ya hay una lista con ese nombre' : undefined} />
            {!desde && (
              <Banner accion={<Boton onClick={() => setDesde(periodo.desde)}>Usar el inicio del periodo</Boton>}><strong>Falta la fecha desde la que rige.</strong> El archivo no la dice con claridad. Las ventas anteriores a esa fecha conservan sus precios.</Banner>
            )}
            {fechaValida && <p className="nota">
              {comunicado?.fecha && comunicado.fecha < periodo.desde && !conFecha
                ? `El archivo dice que rige desde el ${fecha(comunicado.fecha)}, antes de este periodo. Se aplica a todo el periodo.`
                : conFecha
                ? `Las ventas desde el ${fecha(vigente)} usarán estos precios. Las anteriores conservan los que tenían.`
                : 'Rige para todo el periodo.'}
            </p>}
            {paraDespues && (
              <Banner tono="info" icono={IconInfo}><strong>Rige en el periodo {enFrase(suPeriodo)}.</strong> {yaAbierto ? 'Ya está abierto. La lista se abre ahí para que compruebes sus cambios antes de aplicarla.' : 'Todavía no está abierto. La lista se guarda y, cuando lo abras, la app te propone aplicarla.'} Los precios de este periodo no cambian.</Banner>
            )}
          </>
        )}
        {lista && diferencias && !paraDespues && (
          <>

            <div className="resumen-cambios">
              <div><strong>{diferencias.cambios.length}</strong><span>Con cambios</span></div>
              <div><strong>{diferencias.nuevos.length}</strong><span>Nuevos</span></div>
              <div><strong>{diferencias.sinCambio}</strong><span>Sin cambios</span></div>
              <div className={resultado.sinEmparejar.length ? 'resumen-cambios--alerta' : ''}>
                <strong>{resultado.sinEmparejar.length}</strong><span>Sin identificar</span>
              </div>
            </div>

            {enOtra.length > 0 && <ProductosEnOtraLista grupos={enOtra} nombre={nombreLista} elegidas={rigeOtra} descripcionDe={descripcionDe} onElegir={(cs, v) => setRigeOtra((d) => ({ ...d, ...Object.fromEntries(cs.map((c) => [c, v])) }))} />}
            {salen.length > 0 && <ProductosQueSalen codigos={salen} nombre={nombreLista} descripcionDe={descripcionDe} />}
            {porComprobar.length > 0 && <PreciosPorComprobar precios={porComprobar} decisiones={decisiones} onDecidir={(codigo, v) => setDecisiones((d) => ({ ...d, [codigo]: v }))} />}
            {corregidos.length > 0 && <PreciosCorregidos precios={corregidos} decisiones={decisiones} onDecidir={(codigo, v) => setDecisiones((d) => ({ ...d, [codigo]: v }))} />}
            {ventas && <EfectoEnVentas ventas={ventas} efecto={efecto} periodo={periodo} desde={vigente} />}
            {faltan.length > 0 && <VendidosSinLista productos={faltan} />}
            <PeriodosSiguientes cambios={enSiguientes} activo={siguientes} onCambio={setSiguientes} />

            {vacias > 0 && (
              <section className="formulario-panel" aria-label="Productos con la comisión vacía">
                <Interruptor etiqueta={vacias === 1 ? 'No pagar comisión por el producto con la celda vacía' : `No pagar comisión por los ${vacias} productos con la celda vacía`} activo={vaciaNoPaga} onCambio={setVaciaNoPaga}
                  detalle={vaciaNoPaga ? 'Si lo desactivas, conservan la comisión registrada.' : 'Conservan la comisión registrada.'} />
                {resultado.sinComisionNueva.length > 0 && (
                  <details className="detalle-plegable detalle-plegable--alerta" open>
                    <summary>{plural(resultado.sinComisionNueva.length, 'producto deja de pagar comisión', 'productos dejan de pagar comisión')}</summary>
                    <ul>{resultado.sinComisionNueva.map((p) => <li key={p.codigo}><strong>{p.descripcion}</strong> <span className="nota">Código {p.codigo}, {[['Comisión 1', p.comision1], ['Comisión 2', p.comision2]].filter(([, m]) => m).map(([n, m]) => `${n} de ${soles(m)}`).join(' y ')}</span></li>)}</ul>
                  </details>
                )}
              </section>
            )}
            {lista.sinUsar.length > 0 && <Banner><strong>{plural(lista.sinUsar.length, 'columna no se usa', 'columnas no se usan')}:</strong> {lista.sinUsar.map((n) => `"${n}"`).join(', ')}. Si trae los montos que rigen, cámbiale el nombre en Excel por P1, P2, P3, C1 o C2 y vuelve a elegir el archivo.</Banner>}
            {resultado.tiendaConservada.length > 0 && <p className="nota">El archivo no trae el precio de tienda (P2) de {plural(resultado.tiendaConservada.length, 'producto, que conserva', 'productos, que conservan')} el registrado.</p>}
            {resultado.tiendaRetirada.length > 0 && (
              <details className="detalle-plegable detalle-plegable--alerta" open>
                <summary>{plural(resultado.tiendaRetirada.length, 'producto queda sin precio de tienda (P2)', 'productos quedan sin precio de tienda (P2)')}</summary>
                <p className="nota">El archivo no lo trae y el registrado no está entre los nuevos P1 y P3. Sin P2, una venta por debajo del precio público no paga comisión. Complétalo en la ficha del producto.</p>
                <ul>{resultado.tiendaRetirada.map((p) => <li key={p.codigo}><strong>{p.descripcion}</strong> <span className="nota">Código {p.codigo}, P2 registrado de {soles(p.monto)}</span></li>)}</ul>
              </details>
            )}
            {!lista.conComision && resultado.comisionConservada.length > 0 && <p className="nota">El archivo no trae comisiones. Los productos conservan la registrada.</p>}
            {resultado.comisionParcial.length > 0 && (
              <p className="nota">El archivo cambia una sola comisión en {plural(resultado.comisionParcial.length, 'producto que tiene', 'productos que tienen')} dos. La otra se conserva: {resultado.comisionParcial.slice(0, 6).map((c) => `${c.descripcion}, ${NOMBRE_CAMPO[c.conservada]} de ${soles(c.monto)}`).join('. ')}{resultado.comisionParcial.length > 6 ? `. Y ${resultado.comisionParcial.length - 6} más` : ''}.</p>
            )}
            {lista.paquetes.length > 0 && (
              <details className="detalle-plegable" open>
                <summary>{plural(lista.paquetes.length, 'paquete con una sola comisión', 'paquetes con una sola comisión')}</summary>
                <p className="nota">Sus filas comparten la celda de comisión. La comisión corresponde al paquete completo, y no a cada producto. Un producto que solo figura en un paquete toma ese precio y conserva su comisión. Cuando un documento trae el paquete completo, la app paga esa comisión una sola vez.</p>
                <ul>{lista.paquetes.map((p) => (
                  <li key={p.filas[0].fila}><strong>Comisión de {soles(p.comision1)}</strong>{resultado.paquetesSinCodigo.some((x) => x.filas === p.filas) && <span className="nota"> No se aplica: un producto no tiene código interno y su código SAP no está registrado.</span>}
                    <ul>{p.filas.map((f) => <li key={f.fila}>{f.descripcion} <span className="nota">Precio público {soles(f.p3)}, fila {f.fila}</span></li>)}</ul>
                  </li>
                ))}</ul>
              </details>
            )}
            {lista.repetidos.length > 0 && (
              <Banner><strong>{plural(lista.repetidos.length, 'producto está repetido', 'productos están repetidos')} con otro precio.</strong> Lo habitual es que la primera fila sea el precio del producto solo y las siguientes, el de un paquete. {lista.repetidos.length === 1 ? 'No se aplica' : 'Ninguno se aplica'} hasta que elijas la fila.</Banner>
            )}
            {lista.repetidos.map((grupo) => (
              <Segmentado key={grupo[0].fila} etiqueta={`${grupo[0].descripcion}, precio que rige`} valor={filaElegida[grupo[0].fila] ?? ''} onCambio={(v) => setFilaElegida((e) => ({ ...e, [grupo[0].fila]: v }))}
                opciones={[['', 'No aplicar'], ...grupo.map((it) => [String(it.fila), `Fila ${it.fila}, ${soles(it.p3)}${grupo.some((x) => x.comision1 !== it.comision1) ? `, ${it.comision1 === null ? 'sin comisión' : `comisión ${soles(it.comision1)}`}` : ''}`])]} />
            ))}
            {lista.ocultas?.length > 0 && (
              <Banner><strong>{plural(lista.ocultas.length, 'producto está en una fila oculta', 'productos están en filas ocultas')} del Excel y también se aplica{lista.ocultas.length === 1 ? '' : 'n'}.</strong> {lista.ocultas.slice(0, 6).map((i) => `${i.descripcion} (fila ${i.fila})`).join(', ')}{lista.ocultas.length > 6 ? ` y ${lista.ocultas.length - 6} más` : ''}. Para dejarlos fuera, borra esas filas y vuelve a elegir el archivo.</Banner>
            )}
            {lista.promociones.length > 0 && (
              <details className="detalle-plegable detalle-plegable--alerta">
                <summary>{plural(lista.promociones.length, 'promoción no se aplica', 'promociones no se aplican')}</summary>
                <p className="nota">Sus precios valen dentro del paquete, y no como precio de cada producto. Si una venta por revisar coincide con una, la app te lo dice.</p>
                <ul>{lista.promociones.map((p) => (
                  <li key={`${p.titulo}-${p.filas[0].fila}`}><strong>{p.titulo}</strong>{p.motivo && <span className="nota"> {p.motivo}</span>}
                    <ul>{p.filas.map((f) => <li key={f.fila}>{f.descripcion} <span className="nota">{f.codigo ? `Código ${f.codigo}, ` : ''}precio público {soles(f.p3)}, fila {f.fila}</span></li>)}</ul>
                  </li>
                ))}</ul>
              </details>
            )}

            {cambiosVisibles.length > 0 && (
              <details className="detalle-plegable">
                <summary>{plural(diferencias.cambios.length, 'producto con cambios', 'productos con cambios')}, dato por dato</summary>
                <table className="tabla-cambios">
                  <thead>
                    <tr><th scope="col">Producto</th><th scope="col">Dato</th><th scope="col" className="fin">Antes</th><th scope="col" className="fin">Ahora</th><th scope="col" className="fin">Variación</th></tr>
                  </thead>
                  <tbody>
                    {cambiosVisibles.flatMap((c) => c.campos.map((campo, i) => (
                      <tr key={`${c.codigo}-${campo.campo}`}>
                        {i === 0 && <td rowSpan={c.campos.length} className="tabla-cambios__producto"><strong>{c.descripcion}</strong><span className="nota">Código {c.codigo}</span></td>}
                        <td>{NOMBRE_CAMPO[campo.campo]}</td>
                        <td className="fin">{valorCampo(campo.campo, campo.antes)}</td>
                        <td className="fin"><strong>{valorCampo(campo.campo, campo.despues)}</strong></td>
                        <td className="fin">{campo.campo === 'sinComision' ? '' : variacion(campo.antes, campo.despues)}</td>
                      </tr>
                    )))}
                  </tbody>
                </table>
                {diferencias.cambios.length > cambiosVisibles.length && (
                  <p className="nota">Y {plural(diferencias.cambios.length - cambiosVisibles.length, 'producto más', 'productos más')}.</p>
                )}
              </details>
            )}

            {diferencias.nuevos.length > 0 && (
              <details className="detalle-plegable">
                <summary>{plural(diferencias.nuevos.length, 'producto nuevo', 'productos nuevos')} en la lista</summary>
                <ul>{diferencias.nuevos.map((p) => <li key={p.codigo}><strong>{p.descripcion}</strong> <span className="nota">Código {p.codigo}, precio público {valorCampo('precioBase', p.precioBase)}</span></li>)}</ul>
              </details>
            )}

            {lista.errores.length > 0 && (
              <details className="detalle-plegable detalle-plegable--alerta" open>
                <summary>{plural(lista.errores.length, 'producto no se aplica', 'productos no se aplican')}</summary>
                <p className="nota">Conservan el precio que tenían. Corrige esas filas en el Excel y vuelve a elegirlo, o completa el precio en la ficha del producto.</p>
                <ul>{lista.errores.slice(0, 80).map((e) => <li key={e.fila}>{e.mensaje} <span className="nota">{e.celda ? `Celda ${e.celda}` : `Fila ${e.fila}`}</span></li>)}</ul>
              </details>
            )}

            {resultado.sinEmparejar.length > 0 && (
              <details className="detalle-plegable detalle-plegable--alerta">
                <summary>{plural(resultado.sinEmparejar.length, 'fila sin producto identificado', 'filas sin producto identificado')}</summary>
                <p className="nota">No tienen código interno y su código SAP no está registrado en ningún producto. Registra el código SAP en el producto que corresponda y vuelve a cargar el archivo.</p>
                <ul>{resultado.sinEmparejar.slice(0, 80).map((i) => <li key={i.fila}><strong>{i.descripcion}</strong> <span className="nota">SAP {i.sap ?? 'sin dato'}, fila {i.fila}</span></li>)}</ul>
              </details>
            )}

            {fechaValida && !hayCambios && !resultado.sinEmparejar.length && <p className="estado-ok">La lista del periodo ya tiene los precios de este archivo.</p>}
          </>
        )}
      </div>
    </PanelLateral>
  );
}

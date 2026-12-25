import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { compararPagos, resumenComparacion, textoDelGrupo } from '../domain/comparacionExcel.js';
import { casosElegidos } from '../domain/eleccionExcel.js';
import { ARCHIVO_EXCEL_ANTERIOR, hojasDeExcelAnterior } from '../domain/ejemplo.js';
import { leerPagosDeExcel, periodosDelExcel } from '../domain/excelAnterior.js';
import { nombrePeriodo, periodoPorId } from '../domain/periodo.js';
import { enLista, nombrePropio, plural } from '../lib/formato.js';
import { IconCargar, IconDeshacer } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos } from '../store/DatosContext.jsx';
import { elegirDelExcel, registrar, todos } from '../store/mutators.js';
import { ACEPTA_EXCEL, Banner, Segmentado, ZonaArchivo } from '../ui/formulario.jsx';
import { BarraLista } from '../ui/lista.jsx';
import { Boton, Chip, DataTable, Monto, Region, SinDato } from '../ui/ui.jsx';
import { PanelMotivo, PanelVendedor } from './EleccionExcel.jsx';
import { motivosDe, nombreDelMotivo, valorDelLado } from './eleccionExcelTextos.js';

const PERIODOS_A_LA_VISTA = 4;

// El último Excel leído, para que siga ahí al volver de la ficha de un vendedor. Solo está en la memoria.
let ultimo = null;

function leerEnSegundoPlano(file, alTerminar) {
  const w = new Worker(new URL('../lib/pagos-excel.worker.js', import.meta.url), { type: 'module' });
  const terminar = (r) => { w.terminate(); alTerminar(r); };
  w.onmessage = (e) => terminar(e.data);
  w.onerror = () => terminar({ pagos: [], error: 'No se pudo leer el archivo. Vuelve a elegirlo.' });
  w.postMessage(file);
  return () => w.terminate();
}

const enPeriodo = (id) => nombrePeriodo(periodoPorId(id)).replace(/^D/, 'd');
const celdaMonto = (c, texto) => (c === null ? <SinDato texto={texto} /> : <Monto centimos={c} />);

const ESTADOS = {
  iguales: (f) => <Chip tono="exito">{f.diferencia ? 'Iguales, salvo céntimos' : 'Iguales'}</Chip>,
  elegido: () => <Chip tono="info">Ya elegiste</Chip>,
  'por-elegir': (f) => <Chip tono="advertencia">{plural(f.pendientes, 'diferencia por elegir', 'diferencias por elegir')}</Chip>,
  'solo-app': () => <Chip>No está en el Excel</Chip>,
  'solo-excel': () => <Chip>No tiene ventas en la app</Chip>,
};
const ORDEN_DE_ESTADO = Object.keys(ESTADOS);

const columnasDeVendedor = (conceptos) => [
  { id: 'vendedor', titulo: 'Vendedor', valor: (f) => nombrePropio(f.nombre),
    celda: (f) => <><strong>{nombrePropio(f.nombre)}</strong><span className="nota comparar-excel__codigo">Código {f.codigo}</span></> },
  { id: 'app', titulo: 'Total en la app', alinear: 'fin', valor: (f) => f.app, celda: (f) => celdaMonto(f.app, 'No está en la app') },
  { id: 'excel', titulo: 'Total en el Excel', alinear: 'fin', valor: (f) => f.excel, celda: (f) => celdaMonto(f.excel, 'No está en el Excel') },
  { id: 'diferencia', titulo: 'Diferencia', alinear: 'fin', valor: (f) => (f.diferencia === null ? null : Math.abs(f.diferencia)),
    celda: (f) => (f.diferencia === null ? <SinDato texto="No se puede comparar" /> : <Monto centimos={f.diferencia} fuerte={f.estado !== 'iguales'} />) },
  { id: 'estado', titulo: 'Estado', valor: (f) => ORDEN_DE_ESTADO.indexOf(f.estado),
    celda: (f) => (
      <span className="celda-doble">
        <span>{ESTADOS[f.estado](f)}</span>
        {f.estado === 'por-elegir' && <span className="nota comparar-excel__motivo">{textoDelGrupo(f.grupos[0], conceptos)}{f.pendientes > 1 && ` y ${plural(f.pendientes - 1, 'motivo más', 'motivos más')}`}</span>}
      </span>
    ) },
];

const columnasDeMotivo = (conceptos) => [
  { id: 'motivo', titulo: 'Motivo', valor: (g) => nombreDelMotivo(g.tipo, conceptos), celda: (g) => <strong>{nombreDelMotivo(g.tipo, conceptos)}</strong> },
  { id: 'vendedores', titulo: 'Vendedores', alinear: 'fin', valor: (g) => g.vendedores, celda: (g) => g.vendedores },
  { id: 'app', titulo: 'En la app', alinear: 'fin', valor: (g) => g.app, celda: (g) => valorDelLado(g, 'app') },
  { id: 'excel', titulo: 'En el Excel', alinear: 'fin', valor: (g) => g.excel, celda: (g) => valorDelLado(g, 'excel') },
  { id: 'estado', titulo: 'Estado', valor: (g) => -g.sinElegir,
    celda: (g) => (g.sinElegir ? <Chip tono="advertencia">{plural(g.sinElegir, 'vendedor por elegir', 'vendedores por elegir')}</Chip> : <Chip tono="info">Ya elegiste</Chip>) },
];

/** Quita de una vez lo elegido, también sin el Excel a la vista. */
function EleccionesHechas({ periodo, calculo }) {
  const { mutate } = useDatos();
  const hechas = casosElegidos(periodo);
  const delExcel = hechas.filter((c) => c.vale === 'excel');
  if (!delExcel.length || periodo.estado === 'cerrado') return null;
  const quitar = () => mutate(todos(elegirDelExcel(periodo.id, hechas, null), registrar({ accion: 'quitar-elecciones-excel', periodo: periodo.id, cantidad: hechas.length })),
    { mensaje: 'Quitaste todo lo elegido con el Excel.', pagos: { periodo, calculo } });
  return (
    <Banner tono="info" accion={<Boton icono={IconDeshacer} onClick={quitar}>Quitar lo elegido</Boton>}>
      <strong>{plural(delExcel.length, 'dato del periodo viene', 'datos del periodo vienen')} del Excel de comisiones.</strong> Al quitar lo elegido, los pagos vuelven a los datos de la app.
    </Banner>
  );
}

/** Compara el total de cada vendedor con el de un Excel de comisiones ya hecho. Ante cada diferencia se elige qué dato vale. */
export function CompararExcel({ periodo, calculo }) {
  const { datos } = useDatos();
  const [params, setParams] = useSearchParams();
  const practica = Boolean(datos.practica);
  const [excel, setExcel] = useState(() => (ultimo?.practica === practica ? ultimo : null));
  const [leyendo, setLeyendo] = useState('');
  const cancelar = useRef(null);
  useEffect(() => () => cancelar.current?.(), []);

  const cambiar = (cambios) => setParams((p) => {
    const n = new URLSearchParams(p);
    for (const [k, v] of Object.entries(cambios)) if (v) n.set(k, v); else n.delete(k);
    return n;
  });
  const recordar = (leido) => { ultimo = leido; setExcel(leido); };
  const leer = (file) => {
    cancelar.current?.();
    setLeyendo(file.name);
    cancelar.current = leerEnSegundoPlano(file, (r) => { setLeyendo(''); recordar({ ...r, archivo: file.name, practica }); });
  };
  // El Excel de ejemplo solo existe en la práctica.
  const ejemplo = practica && params.get('ejemplo') === '1';
  useEffect(() => {
    // Se arma una sola vez: si se rehiciera con lo elegido, el Excel cambiaría con cada elección.
    if (ejemplo && ultimo?.ejemplo !== periodo.id) recordar({ ...leerPagosDeExcel(hojasDeExcelAnterior(calculo)), archivo: ARCHIVO_EXCEL_ANTERIOR, practica, ejemplo: periodo.id });
  }, [ejemplo, periodo.id]);

  const leidos = excel && !excel.error ? excel.pagos : null;
  const enEste = Boolean(leidos?.some((p) => p.periodo === periodo.id));
  const [hojas, setHojas] = useState({});
  const filas = useMemo(() => (enEste ? compararPagos(datos, periodo, calculo, leidos, hojas) : []), [enEste, datos, periodo, calculo, leidos, hojas]);
  const motivos = useMemo(() => motivosDe(filas), [filas]);
  const { conceptos } = periodo.config;
  const porMotivo = params.get('por') === 'motivo';
  // Solo importan las hojas a las que les falta el total de este periodo.
  const sinTotal = enEste ? excel.sinLeer.filter((h) => h.periodo === periodo.id).map((h) => `"${h.hoja}"`) : [];
  const abierta = filas.find((f) => f.codigo === params.get('comparado')) ?? null;
  const motivo = motivos.find((g) => g.tipo === params.get('motivo')) ?? null;

  if (!enEste) {
    const otros = leidos ? periodosDelExcel(leidos) : [];
    return (
      <>
      <EleccionesHechas periodo={periodo} calculo={calculo} />
      <Region titulo="Excel de comisiones" data-recorrido="comparar-archivo">
        <div className="formulario-panel comparar-excel__elegir" aria-busy={Boolean(leyendo)}>
          <p>Elige un Excel de comisiones ya hecho. Verás qué vendedores tienen el mismo total que en la app. En los demás, eliges si vale el dato de la app o el del Excel.</p>
          <ZonaArchivo accept={ACEPTA_EXCEL} onArchivo={leer} titulo={leyendo ? 'Leyendo el archivo' : excel?.archivo ?? 'Elige o arrastra el Excel de comisiones'}
            detalle={leyendo || (excel ? 'Elige otro archivo o suéltalo aquí' : 'Es el que tiene una hoja por vendedor, con sus ventas y "TOTAL A PAGAR" al pie')} />
          {practica && <div className="formulario__acciones"><Boton onClick={() => cambiar({ ejemplo: '1' })}>Usar un Excel de ejemplo</Boton></div>}
          {excel?.error && <p className="error" role="alert">{excel.error}</p>}
          {leidos && (
            <p className="error" role="alert">
              El Excel no tiene pagos del periodo {enPeriodo(periodo.id)}. Tiene {otros.length > PERIODOS_A_LA_VISTA ? `${otros.length} periodos, y los últimos son ` : ''}{enLista(otros.slice(0, PERIODOS_A_LA_VISTA).map(enPeriodo))}. Elige uno de esos periodos en la barra lateral, con sus ventas cargadas.
            </p>
          )}
        </div>
      </Region>
      </>
    );
  }

  return (
    <>
      <BarraLista etiqueta="Comparación con el Excel" data-recorrido="comparar-resumen"
        accion={(
          <Boton icono={IconCargar} disabled={Boolean(leyendo)} motivo="Leyendo el archivo" onClick={() => { recordar(null); cambiar({ ejemplo: '', comparado: '', motivo: '' }); }}>Elegir otro Excel</Boton>
        )}>
        <p className="comparar-excel__resumen" role="status"><strong>{resumenComparacion(filas)}</strong> <span className="nota">{excel.archivo}</span></p>
        <Segmentado etiqueta="Diferencias" valor={porMotivo ? 'motivo' : 'vendedor'} onCambio={(v) => cambiar({ por: v === 'motivo' ? v : '' })} opciones={[['vendedor', 'Por vendedor'], ['motivo', 'Por motivo']]} />
      </BarraLista>
      {sinTotal.length > 0 && (
        <Banner><strong>Falta el "TOTAL A PAGAR" de este periodo en {sinTotal.length === 1 ? 'la hoja' : 'las hojas'} {enLista(sinTotal)}.</strong> Esas ventas no se compararon.</Banner>
      )}
      {periodo.estado === 'cerrado' && <Banner tono="info">El periodo está cerrado. Para elegir qué dato vale, reábrelo en Cierre.</Banner>}
      <Region desplazable className="comparar-excel__region" data-recorrido="comparar-tabla">
        {porMotivo ? (
          <DataTable key="motivo" etiqueta="Diferencias con el Excel por motivo" columnas={columnasDeMotivo(conceptos)} filas={motivos} idFila={(g) => g.tipo}
            onSeleccionar={(tipo) => cambiar({ motivo: tipo })} accion="Ver y elegir" vacio="No hay diferencias." />
        ) : (
          <DataTable key="vendedor" etiqueta="Total de cada vendedor en la app y en el Excel" columnas={columnasDeVendedor(conceptos)} filas={filas} idFila={(f) => f.codigo}
            onSeleccionar={(codigo) => cambiar({ comparado: codigo })} accion="Ver detalle" />
        )}
      </Region>
      <PanelVendedor fila={abierta} filas={filas} periodo={periodo} calculo={calculo} onCerrar={() => cambiar({ comparado: '' })} onIr={(codigo) => cambiar({ comparado: codigo })}
        onMotivo={(tipo) => cambiar({ comparado: '', por: 'motivo', motivo: tipo })} onHoja={(codigo, hoja) => setHojas((h) => ({ ...h, [codigo]: hoja }))} />
      <PanelMotivo grupo={motivo} filas={filas} periodo={periodo} calculo={calculo} onCerrar={() => cambiar({ motivo: '' })} />
    </>
  );
}

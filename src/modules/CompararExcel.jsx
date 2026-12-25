import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ARCHIVO_EXCEL_ANTERIOR, hojasDeExcelAnterior } from '../domain/ejemplo.js';
import { compararPagos, leerPagosDeExcel, periodosDelExcel, resumenComparacion } from '../domain/excelAnterior.js';
import { nombrePeriodo, periodoPorId } from '../domain/periodo.js';
import { enLista, nombrePropio, plural } from '../lib/formato.js';
import { IconCargar } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos } from '../store/DatosContext.jsx';
import { ACEPTA_EXCEL, Banner, PanelLateral, ZonaArchivo } from '../ui/formulario.jsx';
import { BarraLista } from '../ui/lista.jsx';
import { Boton, Chip, DataTable, Monto, Region, SinDato } from '../ui/ui.jsx';

const VENTAS_A_LA_VISTA = 20;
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

const COLUMNAS = [
  { id: 'vendedor', titulo: 'Vendedor', valor: (f) => nombrePropio(f.nombre),
    celda: (f) => <><strong>{nombrePropio(f.nombre)}</strong><span className="nota comparar-excel__codigo">Código {f.codigo}</span></> },
  { id: 'app', titulo: 'Total en la app', alinear: 'fin', valor: (f) => f.app, celda: (f) => celdaMonto(f.app, 'No está en la app') },
  { id: 'excel', titulo: 'Total en el Excel', alinear: 'fin', valor: (f) => f.excel, celda: (f) => celdaMonto(f.excel, 'No está en el Excel') },
  { id: 'diferencia', titulo: 'Diferencia', alinear: 'fin', valor: (f) => (f.diferencia === null ? null : Math.abs(f.diferencia)),
    celda: (f) => (f.diferencia === null ? <SinDato texto="No se puede comparar" /> : <Monto centimos={f.diferencia} fuerte={!f.igual} />) },
  { id: 'motivo', titulo: 'Motivo', valor: (f) => (f.igual ? '' : f.causas[0].texto),
    celda: (f) => (f.igual ? <Chip tono="exito">{f.diferencia ? 'Iguales, salvo céntimos' : 'Iguales'}</Chip>
      : <span className="comparar-excel__motivo">{f.causas[0].texto}{f.causas.length > 1 && ` y ${plural(f.causas.length - 1, 'motivo más', 'motivos más')}`}</span>) },
];

/** Compara el total de cada vendedor con el de un Excel de comisiones ya hecho. No guarda ni cambia nada. */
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
    if (ejemplo) recordar({ ...leerPagosDeExcel(hojasDeExcelAnterior(calculo)), archivo: ARCHIVO_EXCEL_ANTERIOR, practica });
  }, [ejemplo, periodo.id]);

  const leidos = excel && !excel.error ? excel.pagos : null;
  const enEste = Boolean(leidos?.some((p) => p.periodo === periodo.id));
  const filas = useMemo(() => (enEste ? compararPagos(periodo, calculo, leidos) : []), [enEste, periodo, calculo, leidos]);
  // Solo importan las hojas a las que les falta el total de este periodo.
  const sinTotal = enEste ? excel.sinLeer.filter((h) => h.periodo === periodo.id).map((h) => `"${h.hoja}"`) : [];
  const abierta = filas.find((f) => f.codigo === params.get('comparado')) ?? null;

  if (!enEste) {
    const otros = leidos ? periodosDelExcel(leidos) : [];
    return (
      <Region titulo="Excel de comisiones" data-recorrido="comparar-archivo">
        <div className="formulario-panel comparar-excel__elegir" aria-busy={Boolean(leyendo)}>
          <p>Elige un Excel de comisiones ya hecho. Verás qué vendedores tienen el mismo total que en la app y por qué difieren los demás. Comparar no cambia ningún monto.</p>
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
    );
  }

  return (
    <>
      <BarraLista etiqueta="Comparación con el Excel" data-recorrido="comparar-resumen"
        accion={(
          <Boton icono={IconCargar} disabled={Boolean(leyendo)} motivo="Leyendo el archivo" onClick={() => { recordar(null); cambiar({ ejemplo: '', comparado: '' }); }}>Elegir otro Excel</Boton>
        )}>
        <p className="comparar-excel__resumen" role="status"><strong>{resumenComparacion(filas)}</strong> <span className="nota">{excel.archivo}</span></p>
      </BarraLista>
      {sinTotal.length > 0 && (
        <Banner><strong>Falta el "TOTAL A PAGAR" de este periodo en {sinTotal.length === 1 ? 'la hoja' : 'las hojas'} {enLista(sinTotal)}.</strong> Esas ventas no se compararon.</Banner>
      )}
      <Region desplazable className="comparar-excel__region" data-recorrido="comparar-tabla">
        <DataTable etiqueta="Total de cada vendedor en la app y en el Excel" columnas={COLUMNAS} filas={filas} idFila={(f) => f.codigo}
          onSeleccionar={(codigo) => cambiar({ comparado: codigo })} accion="Ver detalle" />
      </Region>
      <DetalleComparacion fila={abierta} periodo={periodo} onCerrar={() => cambiar({ comparado: '' })} />
    </>
  );
}

const MOTIVO_VENTA = { precio: 'Otro precio real', comision: 'Otra comisión', excluida: 'Excluida en la app', 'solo-app': 'No está en el Excel', 'solo-excel': 'No está en la app' };

/** Un vendedor que no se puede comparar: su total, dónde está y cómo seguir. */
function SoloEnUnLado({ fila: { app, excel, causas } }) {
  return (
    <>
      <p><strong>{causas[0].texto}.</strong> {excel === null ? 'Total en la app: ' : 'Total en el Excel: '}<Monto centimos={app ?? excel} simbolo />.</p>
      <p>{excel === null ? 'Ninguna hoja del Excel tiene un pago suyo en este periodo.'
        : causas[0].texto.startsWith('No tiene ventas') ? 'Para compararlo, carga sus ventas de este periodo en Carga de ventas.'
          : 'Se comparó el primer pago que aparece en el libro. Comprueba en el Excel cuál es el correcto.'}</p>
    </>
  );
}

function DetalleComparacion({ fila, periodo, onCerrar }) {
  // Al cerrar, el panel conserva su contenido mientras se retira.
  const visible = useRef(null);
  if (fila) visible.current = fila;
  const f = visible.current;
  if (!f) return null;
  const distinto = (c) => Math.abs(c.app - c.excel) > 1;
  return (
    <PanelLateral abierto={Boolean(fila)} onCerrar={onCerrar} ancho="amplio" antetitulo={nombrePropio(f.nombre)} titulo="Comparación con el Excel"
      pie={<Boton onClick={onCerrar}>Cerrar</Boton>}>
      <div className="formulario-panel comparar-excel__detalle" data-recorrido="comparar-detalle">
        {f.diferencia === null && <SoloEnUnLado fila={f} />}
        {f.igual && <p>El total es el mismo en la app y en el Excel{f.diferencia ? ', salvo céntimos por el redondeo de cada venta' : ''}.</p>}
        {f.diferencia !== null && !f.igual && (
          <section aria-label="Motivos">
            <h3 className="seccion-form__titulo">{f.causas.length === 1 ? 'Motivo' : 'Motivos, del que más cambia el total al que menos'}</h3>
            <ul className="comparar-excel__motivos">{f.causas.map((c) => <li key={c.texto}>{c.texto}</li>)}</ul>
          </section>
        )}
        {f.conceptos.length > 0 && <section aria-label="Liquidación">
          <h3 className="seccion-form__titulo">Liquidación</h3>
          <table className="tabla-cambios comparar-excel__tabla">
            <thead><tr><th scope="col">Concepto</th><th scope="col" className="fin">App</th><th scope="col" className="fin">Excel</th><th scope="col" className="fin">Diferencia</th></tr></thead>
            <tbody>
              {f.conceptos.filter((c) => c.app || c.excel || c.tipo === 'total').map((c) => (
                <tr key={c.codigo} className={distinto(c) ? 'comparar-excel__distinto' : undefined}>
                  <td>{c.nombre}</td>
                  <td className="fin"><Monto centimos={c.app} /></td>
                  <td className="fin"><Monto centimos={c.excel} /></td>
                  <td className="fin">{distinto(c) ? <Monto centimos={c.app - c.excel} fuerte /> : <SinDato texto="Igual" />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>}
        {f.distintas.length > 0 && (
          <section aria-label="Ventas con otra comisión">
            <h3 className="seccion-form__titulo">{plural(f.distintas.length, 'venta', 'ventas')} con diferencias</h3>
            <table className="tabla-cambios comparar-excel__tabla">
              <thead><tr><th scope="col">Venta</th><th scope="col">Motivo</th><th scope="col" className="fin">Comisión en la app</th><th scope="col" className="fin">Comisión en el Excel</th></tr></thead>
              <tbody>
                {f.distintas.slice(0, VENTAS_A_LA_VISTA).map(({ tipo, venta, app, excel, precioExcel }, i) => {
                  const documento = `${venta.tipoDoc} ${venta.serie}-${venta.numero}`;
                  return (
                    <tr key={`${documento}|${venta.codigoProducto}|${i}`}>
                      <td className="tabla-cambios__producto">
                        <strong>{venta.id ? <Link to={rutaDe('vendedores', { codigo: f.codigo, periodo: periodo.id, vista: 'lineas', linea: venta.id })}>{documento}</Link> : documento}</strong>
                        <span className="nota">{venta.descripcion}</span>
                      </td>
                      <td>{MOTIVO_VENTA[tipo]}{tipo === 'precio' && <span className="nota comparar-excel__precios"><Monto centimos={venta.precioReal} /> en la app y <Monto centimos={precioExcel} /> en el Excel</span>}</td>
                      <td className="fin">{celdaMonto(app, 'No está en la app')}</td>
                      <td className="fin">{celdaMonto(excel, 'No está en el Excel')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {f.distintas.length > VENTAS_A_LA_VISTA && <p className="nota">Se muestran las {VENTAS_A_LA_VISTA} con mayor diferencia.</p>}
          </section>
        )}
      </div>
    </PanelLateral>
  );
}

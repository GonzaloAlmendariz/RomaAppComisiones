// Elección ante cada diferencia con el Excel de comisiones: los dos datos lado a lado, cuánto quedaría el pago con cada
// uno y un clic para elegir. Se elige por motivo, y venta por venta o vendedor por vendedor si hace falta.

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { calcularPeriodo } from '../domain/calculo.js';
import { infoDelTipo } from '../domain/comparacionExcel.js';
import { elegir, VALE } from '../domain/eleccionExcel.js';
import { sumar } from '../domain/dinero.js';
import { nombrePeriodo, periodoPorId } from '../domain/periodo.js';
import { fechaCorta, nombrePropio, plural, soles } from '../lib/formato.js';
import { IconDeshacer, IconIr } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos } from '../store/DatosContext.jsx';
import { usePerfil } from '../store/PerfilContext.jsx';
import { elegirDelExcel, registrar, todos } from '../store/mutators.js';
import { Banner, PanelLateral, Segmentado } from '../ui/formulario.jsx';
import { Boton, Chip, Monto, SinDato } from '../ui/ui.jsx';
import { nombreDelMotivo, valorDe, valorDelLado } from './eleccionExcelTextos.js';

const cx = (...c) => c.filter(Boolean).join(' ');
const FILAS_A_LA_VISTA = 20;
const LADOS = [[VALE.APP, 'App'], [VALE.EXCEL, 'Excel']];

/** Una barra por monto, todas con la misma escala. Un monto negativo parte del cero hacia la izquierda. */
function Barras({ valores, etiqueta }) {
  const [min, max] = [Math.min(0, ...valores.map((v) => v.monto)), Math.max(0, ...valores.map((v) => v.monto))];
  const ancho = (n) => `${max === min ? 0 : (n / (max - min)) * 100}%`;
  return (
    <dl className="barras-excel" aria-label={etiqueta}>
      {valores.map(({ nombre, monto, tono }) => (
        <div key={nombre} className="barras-excel__fila">
          <dt>{nombre}</dt>
          <dd>
            <span className="barras-excel__pista" aria-hidden="true">
              <span className={cx('barras-excel__barra', `barras-excel__barra--${monto < 0 ? 'negativo' : tono}`)} style={{ insetInlineStart: ancho(Math.min(0, monto) - min), inlineSize: ancho(Math.abs(monto)) }} />
            </span>
            <strong><Monto centimos={monto} simbolo /></strong>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Cuánto queda el pago de esos vendedores si en un grupo vale cada lado: { app, excel } en céntimos, o null mientras se calcula. */
function useResultados(grupo, periodo, vendedores) {
  const { datos } = useDatos();
  const [resultados, setResultados] = useState(null);
  useEffect(() => {
    if (periodo.estado === 'cerrado') return undefined;
    let vigente = true;
    // Cada resultado rehace el cálculo del periodo: se hace después de mostrar el panel, un grupo a la vez.
    const id = setTimeout(() => {
      const con = (vale) => {
        const p = elegir(periodo, grupo.casos, vale);
        const c = calcularPeriodo({ ...datos, periodos: datos.periodos.map((x) => (x.id === p.id ? p : x)) }, p);
        return sumar(c.liquidaciones.filter((l) => vendedores.has(l.codigoVendedor)).map((l) => l.totalAPagar));
      };
      if (vigente) setResultados({ app: con(VALE.APP), excel: grupo.casos.some((c) => c.cambio) ? con(VALE.EXCEL) : null });
    }, 0);
    return () => { vigente = false; clearTimeout(id); };
  }, [datos, periodo, grupo]);
  return resultados;
}

/** Guarda una elección, la anota en el historial y ofrece deshacerla. «que» nombra lo elegido. */
function useElegir(periodo, calculo) {
  const { mutate } = useDatos();
  const { perfil } = usePerfil();
  return (suyos, vale, que) => {
    const quienes = new Set(suyos.map((c) => c.vendedor));
    const uno = quienes.size === 1 ? calculo.liquidaciones.find((l) => quienes.has(l.codigoVendedor)) : null;
    const de = uno ? nombrePropio(uno.vendedor.nombre) : plural(quienes.size, 'vendedor', 'vendedores');
    const sello = { fecha: new Date().toISOString(), ...(perfil.nombre ? { persona: perfil.nombre } : {}) };
    mutate(todos(elegirDelExcel(periodo.id, suyos, vale, sello),
      registrar({ accion: vale ? 'elegir-con-excel' : 'quitar-eleccion-excel', periodo: periodo.id, ...(uno ? { vendedor: uno.codigoVendedor } : {}), motivo: que, ...(vale ? { vale } : {}), cantidad: suyos.length })), {
      mensaje: vale ? `${que}, ${de}: vale ${vale === VALE.EXCEL ? 'el Excel' : 'la app'}.` : `${que}, ${de}: quitaste lo elegido.`,
      pagos: { periodo, calculo, ...(uno ? { vendedor: { codigo: uno.codigoVendedor, nombre: uno.vendedor.nombre } } : {}) },
    });
  };
}

/** Dos botones pequeños para una venta o un vendedor. */
function EleccionBreve({ caso, vale, onElegir, nombre, cerrado }) {
  return (
    <span className="eleccion-breve" role="group" aria-label={`Dato que vale en ${nombre}`}>
      {LADOS.map(([lado, texto]) => (
        <button key={lado} type="button" className="eleccion-breve__lado" aria-pressed={vale === lado} disabled={cerrado || (lado === VALE.EXCEL && !caso.cambio)}
          title={cerrado ? 'El periodo está cerrado' : lado === VALE.EXCEL && !caso.cambio ? 'La app no puede usar este dato' : undefined} onClick={() => onElegir(lado)}>{texto}</button>
      ))}
    </span>
  );
}

const documentoDe = (v) => `${v.tipoDoc} ${v.serie}-${v.numero}`;

/** Las ventas de un grupo, cada una con sus dos comisiones. */
function VentasDelGrupo({ casos, periodo, onElegir, cerrado }) {
  const [todas, setTodas] = useState(false);
  const visibles = todas ? casos : casos.slice(0, FILAS_A_LA_VISTA);
  return (
    <>
      <table className="tabla-cambios comparar-excel__tabla">
        <thead><tr><th scope="col">Venta</th><th scope="col" className="fin">Comisión en la app</th><th scope="col" className="fin">Comisión en el Excel</th><th scope="col">Vale</th></tr></thead>
        <tbody>
          {visibles.map((c) => {
            const v = c.venta;
            const documento = v ? documentoDe(v) : 'Venta que ya no está';
            return (
              <tr key={`${c.vendedor}|${c.caso}`}>
                <td className="tabla-cambios__producto">
                  <strong>{v?.id ? <Link to={rutaDe('vendedores', { codigo: c.vendedor, periodo: periodo.id, vista: 'lineas', linea: v.id })}>{documento}</Link> : documento}</strong>
                  {v && <span className="nota">{v.descripcion}, {fechaCorta(v.fecha)}</span>}
                  {c.otro && <span className="nota">En la app es del vendedor {c.otro}</span>}
                  {v?.correccion && !v.correccion.fija && <span className="nota">Ya la corregiste en la app</span>}
                </td>
                <td className="fin">{c.app === null ? <SinDato texto="No está en la app" /> : <Monto centimos={c.app} />}</td>
                <td className="fin">{c.excel === null ? <SinDato texto="No está en el Excel" /> : <Monto centimos={c.excel} />}</td>
                <td><EleccionBreve caso={c} vale={c.vale} nombre={documento} cerrado={cerrado} onElegir={(vale) => onElegir([c], vale)} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!todas && casos.length > visibles.length && <Boton className="calculo__mas" onClick={() => setTodas(true)}>Mostrar {plural(casos.length - visibles.length, 'venta más', 'ventas más')}</Boton>}
    </>
  );
}

/** Los vendedores que tienen un mismo motivo. */
function VendedoresDelGrupo({ partes, tipo, onElegir, cerrado }) {
  return (
    <table className="tabla-cambios comparar-excel__tabla">
      <thead><tr><th scope="col">Vendedor</th><th scope="col" className="fin">En la app</th><th scope="col" className="fin">En el Excel</th><th scope="col">Vale</th></tr></thead>
      <tbody>
        {partes.map((p) => (
          <tr key={p.codigo}>
            <td><strong>{nombrePropio(p.nombre)}</strong>{infoDelTipo(tipo).deVentas && <span className="nota comparar-excel__codigo">{plural(p.casos.length, 'venta', 'ventas')}</span>}</td>
            <td className="fin">{valorDelLado(p, 'app')}</td>
            <td className="fin">{valorDelLado(p, 'excel')}</td>
            <td><EleccionBreve caso={{ cambio: p.casos.some((c) => c.cambio) }} vale={p.elegido} nombre={nombrePropio(p.nombre)} cerrado={cerrado} onElegir={(vale) => onElegir(p.casos, vale)} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const ESTADO_DEL_GRUPO = {
  app: <Chip tono="info">Vale la app</Chip>, excel: <Chip tono="info">Vale el Excel</Chip>, varios: <Chip tono="info">Elegido por partes</Chip>,
};

/**
 * Una diferencia: qué dice cada lado, cuánto quedaría el pago y cuál vale.
 * @param grupo      de comparacionExcel.js. Con «partes» si junta a varios vendedores
 * @param otros      cuántos vendedores más tienen este motivo por elegir
 * @param onMotivo   abre el motivo con todos sus vendedores
 */
function Diferencia({ grupo, periodo, calculo, otros = 0, onMotivo }) {
  const guardar = useElegir(periodo, calculo);
  const { tipo, casos, partes, elegido } = grupo;
  const info = infoDelTipo(tipo, periodo.config.conceptos);
  const cerrado = periodo.estado === 'cerrado';
  const vendedores = new Set(casos.map((c) => c.vendedor));
  const resultados = useResultados(grupo, periodo, vendedores);
  const sinExcel = !casos.some((c) => c.cambio);
  const unico = vendedores.size === 1;

  const elegirEn = (suyos, vale) => guardar(suyos, vale, info.nombre);
  const cuantos = info.deVentas ? plural(casos.length, 'venta', 'ventas') : null;
  const mostrarDetalle = info.deVentas || partes?.length > 1;
  return (
    <section className={cx('diferencia', elegido && 'diferencia--elegida')} aria-label={info.nombre} data-tipo={tipo}>
      <header className="diferencia__cabecera">
        <h3>{info.nombre}</h3>
        {cuantos && <span className="nota">{cuantos}</span>}
        {elegido ? ESTADO_DEL_GRUPO[elegido] : <Chip tono="advertencia">Por elegir</Chip>}
      </header>
      {sinExcel ? (
        <div className="diferencia__aparte">
          <p>{info.sinExcel ?? 'La app no puede usar este dato del Excel.'} {info.deVentas && `Suman ${soles(grupo.excel)} de comisión en el Excel.`}</p>
          <div className="diferencia__acciones">
            {info.carga && <Link className="boton boton--secundario" to={rutaDe('carga', { periodo: periodo.id })}>Ir a Carga de ventas</Link>}
            {elegido !== VALE.APP && <Boton disabled={cerrado} motivo="El periodo está cerrado" onClick={() => elegirEn(casos, VALE.APP)}>Dejar la app como está</Boton>}
          </div>
        </div>
      ) : (
        <div className="diferencia__lados" role="group" aria-label={`Dato que vale: ${info.nombre}`}>
          {LADOS.map(([lado, texto]) => (
            <button key={lado} type="button" className="lado" aria-pressed={elegido === lado} disabled={cerrado} title={cerrado ? 'El periodo está cerrado' : undefined}
              onClick={() => elegirEn(casos.filter((c) => lado === VALE.APP || c.cambio), lado)}>
              <span className="lado__nombre"><span className="lado__marca" aria-hidden="true" />{texto}</span>
              <strong className="lado__valor">{valorDelLado(grupo, lado)}</strong>
              <span className="lado__que">{info[lado] ?? (lado === VALE.APP ? 'Según sus ventas del periodo' : 'Según lo que pagó el Excel')}</span>
              {!cerrado && <span className="lado__resultado">{unico ? 'Total a pagar' : `Total de ${plural(vendedores.size, 'vendedor', 'vendedores')}`}: <strong>{resultados ? soles(resultados[lado]) : 'calculando'}</strong></span>}
            </button>
          ))}
        </div>
      )}
      {mostrarDetalle && (
        <details className="detalle-plegable" open={partes?.length > 1 || undefined}>
          <summary>{partes?.length > 1 ? 'Elegir por vendedor' : casos.length === 1 ? 'Ver la venta' : sinExcel ? 'Ver las ventas' : 'Ver las ventas y elegir una por una'}</summary>
          {partes?.length > 1 ? <VendedoresDelGrupo partes={partes} tipo={tipo} cerrado={cerrado} onElegir={elegirEn} />
            : <VentasDelGrupo casos={casos} periodo={periodo} cerrado={cerrado} onElegir={elegirEn} />}
        </details>
      )}
      {casos[0].ventas?.length > 0 && partes === undefined && (
        <details className="detalle-plegable">
          <summary>Ver las ventas</summary>
          <ul className="diferencia__ventas">
            {casos[0].ventas.map(({ venta, otro }, i) => <li key={`${documentoDe(venta)}|${i}`}><span>{documentoDe(venta)}, {venta.descripcion}<span className="nota">En la app está en el periodo {nombrePeriodo(periodoPorId(otro)).replace(/^D/, 'd')}</span></span><Monto centimos={venta.comision} /></li>)}
          </ul>
        </details>
      )}
      <footer className="diferencia__pie">
        {elegido && !cerrado && <Boton variante="fantasma" icono={IconDeshacer} onClick={() => elegirEn(casos, null)}>Quitar lo elegido</Boton>}
        {otros > 0 && !cerrado && <Boton variante="fantasma" icono={IconIr} onClick={() => onMotivo(tipo)}>Elegir también en {otros === 1 ? 'el otro vendedor con este motivo' : `los otros ${otros} vendedores con este motivo`}</Boton>}
      </footer>
    </section>
  );
}

/** Un solo clic para todas las diferencias de un vendedor. Lo que ya se eligió no cambia. */
function TodasSusDiferencias({ fila, periodo, calculo }) {
  const guardar = useElegir(periodo, calculo);
  if (periodo.estado === 'cerrado') return null;
  const casos = fila.grupos.flatMap((g) => g.casos).filter((c) => !c.vale);
  const delExcel = casos.filter((c) => c.cambio);
  return (
    <div className="diferencias-juntas" role="group" aria-label="Elegir en todas sus diferencias">
      <span>En todas sus diferencias por elegir</span>
      <Boton onClick={() => guardar(casos, VALE.APP, 'Todas las diferencias')}>Dejar la app</Boton>
      <Boton disabled={!delExcel.length} motivo="La app no puede usar estos datos" onClick={() => guardar(delExcel, VALE.EXCEL, 'Todas las diferencias')}>Usar el Excel</Boton>
    </div>
  );
}

/** Los conceptos de la liquidación en los dos lados, para quien quiera cuadrarlos uno por uno. */
function Conceptos({ conceptos }) {
  const distinto = (c) => Math.abs(c.app - c.excel) > 1;
  return (
    <details className="detalle-plegable">
      <summary>Ver la liquidación completa</summary>
      <table className="tabla-cambios comparar-excel__tabla">
        <thead><tr><th scope="col">Concepto</th><th scope="col" className="fin">App</th><th scope="col" className="fin">Excel</th><th scope="col" className="fin">Diferencia</th></tr></thead>
        <tbody>
          {conceptos.filter((c) => c.app || c.excel || c.tipo === 'total').map((c) => (
            <tr key={c.codigo} className={distinto(c) ? 'comparar-excel__distinto' : undefined}>
              <td>{c.nombre}</td>
              <td className="fin"><Monto centimos={c.app} /></td>
              <td className="fin"><Monto centimos={c.excel} /></td>
              <td className="fin">{distinto(c) ? <Monto centimos={c.app - c.excel} fuerte /> : <SinDato texto="Igual" />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

/** Al cerrar, el panel conserva su contenido mientras se retira. */
function useUltimo(valor) {
  const visible = useRef(null);
  if (valor) visible.current = valor;
  return visible.current;
}

const FRASE = {
  iguales: (f) => `El total es el mismo en la app y en el Excel${f.diferencia ? ', salvo céntimos por el redondeo de cada venta' : ''}.`,
  elegido: (f) => `Ya elegiste en todas sus diferencias. La app le paga ${soles(Math.abs(f.diferencia))} ${f.diferencia > 0 ? 'más' : 'menos'} que el Excel.`,
  'por-elegir': (f) => `La app le paga ${f.diferencia ? `${soles(Math.abs(f.diferencia))} ${f.diferencia > 0 ? 'más' : 'menos'} que` : 'lo mismo que'} el Excel. ${f.pendientes === 1 ? 'Elige qué dato vale.' : `Elige qué dato vale en ${f.pendientes} diferencias.`}`,
  'solo-app': () => 'Ninguna hoja del Excel tiene un pago suyo en este periodo.',
  'solo-excel': () => 'La app no tiene ventas suyas en este periodo. Para compararlo, cárgalas en Carga de ventas.',
};

/** Las diferencias de un vendedor. */
export function PanelVendedor({ fila, filas, periodo, calculo, onCerrar, onIr, onMotivo, onHoja }) {
  const f = useUltimo(fila);
  const contenido = useRef(null);
  // Al pasar al siguiente vendedor, su panel empieza arriba.
  useEffect(() => { contenido.current?.parentElement?.scrollTo(0, 0); }, [f?.codigo]);
  if (!f) return null;
  const siguiente = filas.find((x) => x.estado === 'por-elegir' && x.codigo !== f.codigo);
  const otrosCon = (tipo) => filas.filter((x) => x.codigo !== f.codigo && x.grupos.some((g) => g.tipo === tipo && g.pendientes)).length;
  const barras = [f.app !== null && { nombre: 'App', monto: f.app, tono: 'app' }, f.excel !== null && { nombre: 'Excel', monto: f.excel, tono: 'excel' }].filter(Boolean);
  return (
    <PanelLateral abierto={Boolean(fila)} onCerrar={onCerrar} ancho="amplio" antetitulo="Comparación con el Excel" titulo={nombrePropio(f.nombre)}
      pie={(
        <>
          <Boton onClick={onCerrar}>Cerrar</Boton>
          {siguiente && <Boton variante={f.pendientes ? undefined : 'primario'} icono={IconIr} onClick={() => onIr(siguiente.codigo)}>Siguiente: {nombrePropio(siguiente.nombre)}</Boton>}
        </>
      )}>
      <div className="formulario-panel comparar-excel__detalle" data-recorrido="comparar-detalle" key={f.codigo} ref={contenido}>
        <div className="comparar-excel__total">
          <p>{FRASE[f.estado](f)}</p>
          <Barras etiqueta="Total a pagar" valores={barras} />
        </div>
        {f.hojas.length > 1 && f.app !== null && (
          <Segmentado etiqueta="Está en más de una hoja. Compara con" valor={f.hoja} onCambio={(h) => onHoja(f.codigo, h)} opciones={[...new Set(f.hojas)].map((h) => [h, h])} />
        )}
        {f.sinCuota && f.pendientes > 0 && (
          <Banner accion={<Link className="boton boton--secundario" to={rutaDe('vendedores', { periodo: periodo.id, vista: 'montos' })}>Ir a Cuotas y descuentos</Link>}>
            <strong>No tiene cuota registrada.</strong> Regístrala antes de elegir: con ella pueden desaparecer varias diferencias.
          </Banner>
        )}
        {f.grupos.filter((g) => g.pendientes).length > 1 && <TodasSusDiferencias fila={f} periodo={periodo} calculo={calculo} />}
        {f.grupos.map((g) => <Diferencia key={g.tipo} grupo={g} periodo={periodo} calculo={calculo} otros={g.pendientes ? otrosCon(g.tipo) : 0} onMotivo={onMotivo} />)}
        {f.conceptos.length > 0 && <Conceptos conceptos={f.conceptos} />}
      </div>
    </PanelLateral>
  );
}

/** Un motivo con todos sus vendedores, para elegir en todos a la vez. */
export function PanelMotivo({ grupo, periodo, calculo, onCerrar }) {
  const g = useUltimo(grupo);
  if (!g) return null;
  return (
    <PanelLateral abierto={Boolean(grupo)} onCerrar={onCerrar} ancho="amplio" antetitulo="Diferencias con el Excel" titulo={nombreDelMotivo(g.tipo, periodo.config.conceptos)}
      pie={<Boton onClick={onCerrar}>Cerrar</Boton>}>
      <div className="formulario-panel comparar-excel__detalle" data-recorrido="comparar-motivo">
        <p>{g.vendedores === 1 ? 'La tiene 1 vendedor.' : `La tienen ${g.vendedores} vendedores. Puedes elegir lo mismo para todos o uno por uno.`}</p>
        <Diferencia grupo={g} periodo={periodo} calculo={calculo} />
      </div>
    </PanelLateral>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useConsulta } from '../lib/consulta.js';
import { esperaDelTotal } from '../lib/movimiento.js';
import { nombrePeriodo } from '../domain/periodo.js';
import { nombrePropio, cantidad, fechaCorta, numero, plural, porcentajeTexto, soles, textoCuota } from '../lib/formato.js';
import { IconAnterior, IconBuscar, IconComision, IconCorregir, IconCuota, IconExportar, IconHistorial, IconIr, IconPago, IconRevisar, IconSiguiente, IconVendedor, IconVolver } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos, useEfecto, usePeriodo } from '../store/DatosContext.jsx';
import { Boton, Chip, CifraAnimada, DataTable, EmptyState, IconButton, Monto, ordenarFilas, PageHeader, Region, SinDato } from '../ui/ui.jsx';
import { BarraLista, Busqueda, FiltroSegmentos } from '../ui/lista.jsx';
import { Avatar, BalaCuota, BarraSegmentada, EstadoLiquidacion, Heroe, Pano } from '../ui/viz.jsx';
import { useBorrador } from '../store/useBorrador.js';
import { POSIBLES_PROVIS } from './antecedentes.jsx';
import { GrupoProvis, motivoProvis, posiblesPorVendedor, useEleccionProvis } from './gruposRevision.jsx';
import { BorradorRecuperado, EstadoBorrador } from '../ui/borrador.jsx';
import { CampoMonto, CampoTexto, Efecto, PanelLateral, Seccion, Segmentado } from '../ui/formulario.jsx';
import { calcularLiquidacion, nivelDeCuota, nombreTotal, saldoAnterior } from '../domain/calculo.js';
import { cuotaProporcional, diasDelPeriodo, diasLaborables, diasSegunFechas, laborablesSegunFechas, textoSinCuota } from '../domain/cuotas.js';
import { CONCEPTO_PROVIS, esAjuste } from '../domain/reglas.js';
import { comisionPorNivel } from '../domain/comisionPorNivel.js';
import { explicarCalculo } from '../domain/explicacion.js';
import { seguimientoDelSobreprecio } from '../domain/sobreprecio.js';
import { buscarVentas } from '../domain/catalogo.js';
import { leerMonto } from '../domain/dinero.js';
import { TIPOS_DOC } from '../domain/sieerp.js';
import { fijarAjusteCuota, fijarMonto, fijarNota, registrar, todos } from '../store/mutators.js';
import { GraficoBarras } from '../ui/charts.jsx';
import { motion } from 'motion/react';
import { comisionPorLineaProducto, conteoPorEstado, principalesYResto, situacionCuota } from '../domain/analisis.js';
import { CalculoVendedor } from './CalculoVendedor.jsx';
import { CompararExcel } from './CompararExcel.jsx';
import { MontosVendedores } from './MontosVendedores.jsx';
import { colaDeVentas, documento, EstadoLinea, ESTADOS_LINEA, ReglasPorConfirmar } from './comun.jsx';
import { InspectorCompra } from './InspectorCompra.jsx';

export const SEGMENTOS_ESTADO = [
  ['calculada', 'listo'], ['corregida', 'corregido'], ['por-revisar', 'pendiente'], ['excluida', 'excluido'],
];

export function segmentosEstado(lineas) {
  const c = conteoPorEstado(lineas);
  return SEGMENTOS_ESTADO.map(([id, tono]) => ({ id, nombre: ESTADOS_LINEA[id].nombre, valor: c[id], tono }));
}

const VISTAS = [['', 'Liquidaciones'], ['montos', 'Cuotas y descuentos'], ['comparar', 'Comparar con un Excel']];

export function ListaVendedores() {
  const [params, setParams] = useSearchParams();
  const vista = VISTAS.some(([id]) => id === params.get('vista')) ? params.get('vista') : '';
  const elegir = (id) => setParams((p) => { const n = new URLSearchParams(p); if (id) n.set('vista', id); else n.delete('vista'); n.delete('comparado'); n.delete('ejemplo'); return n; });
  const { periodo, calculo } = usePeriodo();
  const navegar = useNavigate();
  const lineasDe = (codigo) => calculo.lineas.filter((l) => l.codigoVendedor === codigo);
  const columnas = [
    {
      id: 'vendedor', titulo: 'Vendedor', valor: (l) => nombrePropio(l.vendedor.nombre),
      celda: (l) => (
        <span className="celda-persona">
          <Avatar nombre={nombrePropio(l.vendedor.nombre)} />
          <span className="celda-persona__texto">
            <strong>{nombrePropio(l.vendedor.nombre)}</strong>
            <span className="nota">Código {l.codigoVendedor}{l.vendedor.estado === 'retirado' && ', retirado'}{l.vendedor.desconocido && ', sin registrar'}</span>
          </span>
        </span>
      ),
    },
    { id: 'cuota', titulo: 'Avance de cuota', valor: (l) => l.avanceCuota,
      celda: (l) => (
        <span className="celda-grafico">
          <BalaCuota ventas={l.ventas} cuotas={l.cuotas} compacta />
          {l.cuotas.length > 0 && (
            <span className="nota">
              <strong className="cifra-tabla">{porcentajeTexto(l.avanceCuota)}</strong>{' '}
              {textoCuota(situacionCuota(l.ventas, l.cuotas, l.cuota.nivelConcedido), { corto: true })}
            </span>
          )}
        </span>
      ) },
    { id: 'ventas', prioridad: 3, titulo: 'Ventas', alinear: 'fin', valor: (l) => l.ventas, celda: (l) => <Monto centimos={l.ventas} /> },
    { id: 'comisiones', prioridad: 3, titulo: 'Comisiones', alinear: 'fin', valor: (l) => l.comisiones, celda: (l) => <Monto centimos={l.comisiones} /> },
    { id: 'total', titulo: nombreTotal(periodo), alinear: 'fin', valor: (l) => l.totalAPagar, celda: (l) => <Monto centimos={l.totalAPagar} fuerte /> },
    { id: 'lineas', prioridad: 2, titulo: 'Estado de las ventas', valor: (l) => l.porRevisar,
      celda: (l) => (
        <span className="celda-grafico">
          <BarraSegmentada etiqueta={`Ventas de ${nombrePropio(l.vendedor.nombre)}`} segmentos={segmentosEstado(lineasDe(l.codigoVendedor))} compacta leyenda={false} />
          <span className="nota">{l.porRevisar ? `${l.porRevisar} con observación` : 'Sin observaciones por resolver'}</span>
        </span>
      ) },
  ];
  return (
    <div className="pagina pagina--workbench">
      <PageHeader antetitulo={nombrePeriodo(periodo)} titulo="Vendedores" estado={<ReglasPorConfirmar periodo={periodo} />} />
      <div className="pestanas" role="tablist" aria-label="Vista de los vendedores" data-recorrido="pestanas-lista">
        {VISTAS.map(([id, nombre]) => (
          <button key={id || 'liquidaciones'} type="button" role="tab" aria-selected={vista === id} className="pestana" onClick={() => elegir(id)}>
            {nombre}
            {vista === id && <motion.span layoutId="pestana-vendedores" className="pestana__raya" aria-hidden="true" />}
          </button>
        ))}
      </div>
      {vista === 'montos' ? <MontosVendedores key={periodo.id} periodo={periodo} calculo={calculo} /> : vista === 'comparar' ? <CompararExcel periodo={periodo} calculo={calculo} /> : !calculo.liquidaciones.length ? (
        <section className="tarjeta tarjeta--vacia">
          <EmptyState icono={IconVendedor} titulo="El periodo no tiene ventas"
            accion={<Boton variante="primario" onClick={() => navegar(rutaDe('carga', { periodo: periodo.id }))}>Ir a Carga de ventas</Boton>} />
        </section>
      ) : (<>
      <BarraLista etiqueta="Leyenda" visibles={calculo.liquidaciones.length} total={calculo.liquidaciones.length} unidad={['vendedor', 'vendedores']}>
        <BarraSegmentada etiqueta="Leyenda del estado de las ventas" segmentos={segmentosEstado(calculo.lineas)} leyenda compacta />
      </BarraLista>
      <Region desplazable data-recorrido="lista-vendedores">
        <DataTable etiqueta="Vendedores del periodo" columnas={columnas} filas={calculo.liquidaciones} idFila={(l) => l.codigoVendedor}
          onSeleccionar={(codigo) => navegar(rutaDe('vendedores', { codigo, periodo: periodo.id }))} accion="Ver detalle" />
      </Region>
      </>)}
    </div>
  );
}

/** Reparte las comisiones de una liquidación en lo que se paga, lo retenido y los descuentos. */
function reparto(liq) {
  const retenido = -liq.filas.filter((f) => f.tipo === 'porcentaje').reduce((x, f) => x + f.monto, 0);
  const descuentos = -liq.filas.filter((f) => (f.tipo === 'monto' || f.tipo === 'sobreprecio') && f.codigo !== CONCEPTO_PROVIS && f.monto < 0).reduce((x, f) => x + f.monto, 0);
  const provis = -(liq.filas.find((f) => f.codigo === CONCEPTO_PROVIS)?.monto ?? 0);
  return [
    { id: 'paga', nombre: 'Pago', valor: Math.max(0, liq.totalAPagar), tono: 'listo' },
    ...(provis > 0 ? [{ id: 'provis', nombre: 'Tarjeta Provis', valor: provis, tono: 'corregido' }] : []),
    { id: 'ret', nombre: 'Retención', valor: Math.max(0, retenido), tono: 'excluido' },
    { id: 'desc', nombre: 'Descuentos', valor: Math.max(0, descuentos), tono: 'negativo' },
  ];
}

/** De dónde sale cada monto de la liquidación, en una línea bajo su nombre. */
function detallesLiquidacion(liq, notas = {}) {
  const { provis } = liq;
  const deProvis = provis?.manual ? 'Monto escrito a mano' : provis?.cantidad ? `Comisión de ${plural(provis.cantidad, 'venta Provis', 'ventas Provis')}` : null;
  const deLaFila = (f) => (f.codigo === CONCEPTO_PROVIS ? deProvis
      : f.tipo === 'comisiones' ? `Suma de ${plural(liq.vigentes, 'venta', 'ventas')}`
      : f.tipo === 'porcentaje' ? `${soles(f.base)} × ${numero(f.porcentaje, Number.isInteger(f.porcentaje) ? 0 : 2)} %`
        : f.tipo === 'sobreprecio' ? `Saldo del periodo: ${soles(liq.sobreprecio)}${f.elegido ? '. Se eligió el monto del Excel' : ''}` : null);
  return Object.fromEntries(liq.filas.map((f) => [f.codigo, [deLaFila(f), notas[f.codigo]].filter(Boolean).join('. ') || null]));
}

/** La nota de un monto se escribe junto a él y va en el mismo borrador. */
const claveNota = (concepto) => `nota:${concepto}`;
const aTexto = (c) => (c === null || c === undefined ? '' : numero(c / 100));

/** Panel para indicar los descuentos y montos del vendedor en el periodo, con el total que resulta. */
function PanelDescuentos({ abierto, onCerrar, liq, lineas, periodo, calculo, recuperado, urlPanel }) {
  const { datos, mutate } = useDatos();
  const conceptos = periodo.config.conceptos.filter((c) => c.tipo === 'monto');
  const enContra = saldoAnterior(datos, periodo, liq.codigoVendedor);
  const actuales = periodo.montos?.[liq.codigoVendedor] ?? {};
  const notas = periodo.notas?.[liq.codigoVendedor] ?? {};
  const inicial = Object.fromEntries(conceptos.flatMap((c) => [
    [c.codigo, aTexto(actuales[c.codigo] ?? (c.codigo === CONCEPTO_PROVIS ? null : 0))], [claveNota(c.codigo), notas[c.codigo] ?? ''],
  ]));
  const borrador = useBorrador({ tipo: 'descuentos', periodo: periodo.id, id: liq.codigoVendedor }, inicial, { recuperado, activo: abierto });
  const { b, setB } = borrador;
  // Sin un monto escrito, la tarjeta Provis se llena con la comisión de sus ventas Provis.
  const valores = Object.fromEntries(conceptos.map(({ codigo: k }) => [k, leerMonto(b[k]) ?? (k === CONCEPTO_PROVIS ? null : 0)]));
  const tope = Object.fromEntries(conceptos.filter((c) => c.maximo).map((c) => [c.codigo, c.maximo]));
  const errores = Object.fromEntries(Object.entries(valores)
    .filter(([k, v]) => Number.isNaN(v) || (v < 0 && !esAjuste(k)) || (tope[k] && v > tope[k]))
    .map(([k, v]) => [k, Number.isNaN(v) ? 'Escribe un monto, por ejemplo 42,00.'
      : v < 0 ? 'Escribe el monto sin signo.' : `El máximo es ${soles(tope[k])}.`]));
  const hayCambios = JSON.stringify(b) !== JSON.stringify(inicial);
  const valido = !Object.keys(errores).length;
  const nueva = valido ? calcularLiquidacion({ lineas, conceptos: periodo.config.conceptos, cuotas: liq.cuotas, cuota: liq.cuota, montos: { ...actuales, ...valores }, retencion: periodo.retenciones?.[liq.codigoVendedor] ?? null }) : null;

  const guardar = (e) => {
    e.preventDefault();
    if (!valido) return;
    const cambios = conceptos.filter((c) => valores[c.codigo] !== (actuales[c.codigo] ?? (c.codigo === CONCEPTO_PROVIS ? null : 0)));
    // Sin monto no hay nada que anotar.
    const notaDe = (c) => (valores[c.codigo] ? b[claveNota(c.codigo)].trim() : '');
    const anotados = conceptos.filter((c) => notaDe(c) !== (notas[c.codigo] ?? ''));
    borrador.terminar();
    mutate(todos(...cambios.map((c) => fijarMonto(periodo.id, liq.codigoVendedor, c.codigo, valores[c.codigo])),
      ...anotados.map((c) => fijarNota(periodo.id, liq.codigoVendedor, c.codigo, notaDe(c))),
      registrar({ accion: 'editar-descuentos', periodo: periodo.id, vendedor: liq.codigoVendedor, montos: valores,
        ...(anotados.length ? { detalle: anotados.map((c) => (notaDe(c) ? `Nota de "${c.nombre}": ${notaDe(c)}` : `Sin nota en "${c.nombre}"`)).join(' ') } : {}) })),
    { mensaje: `Guardaste los descuentos de ${nombrePropio(liq.vendedor.nombre)}.`, volver: { url: urlPanel, borrador: b }, pagos: { periodo, calculo, vendedor: { codigo: liq.codigoVendedor, nombre: liq.vendedor.nombre } } });
    onCerrar();
  };

  const grupo = (signo, titulo) => {
    const lista = conceptos.filter((c) => (c.signo ?? 1) === signo);
    if (!lista.length) return null;
    return (
      <Seccion titulo={titulo} columnas={2}>
        {lista.map((c) => (
          <CampoMonto key={c.codigo} etiqueta={c.maximo ? `${c.nombre}, hasta ${soles(c.maximo)}` : c.nombre} valor={b[c.codigo]} error={errores[c.codigo]} mostrar={false}
            {...(c.codigo === CONCEPTO_PROVIS ? { placeholder: aTexto(Math.min(liq.provis?.ventas ?? 0, c.maximo ?? Infinity)) } : {})}
            onCambio={(v) => setB((x) => ({ ...x, [c.codigo]: v }))} />
        ))}
        {lista.filter((c) => valores[c.codigo] > 0 || (esAjuste(c.codigo) && valores[c.codigo])).map((c) => (
          <CampoTexto key={claveNota(c.codigo)} ancho etiqueta={`Nota de "${c.nombre}" (opcional)`} valor={b[claveNota(c.codigo)]} maxLength={120}
            onCambio={(v) => setB((x) => ({ ...x, [claveNota(c.codigo)]: v }))} />
        ))}
        {signo === -1 && lista.some((c) => c.codigo === CONCEPTO_PROVIS) && (
          <p className="nota campo--completo">La tarjeta Provis se llena con la comisión de sus ventas Provis. Escribe un monto solo si es otro.</p>
        )}
      </Seccion>
    );
  };

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar} antetitulo={nombrePropio(liq.vendedor.nombre)} titulo="Descuentos del periodo"
      pie={(
        <>
          <EstadoBorrador borrador={borrador} onDescartado={onCerrar} />
          <Boton onClick={onCerrar}>Cerrar</Boton>
          <Boton variante="primario" type="submit" form="form-descuentos" disabled={!hayCambios || !valido}
            motivo={!valido ? 'Revisa los montos marcados' : 'No hay cambios por guardar'}>Guardar cambios</Boton>
        </>
      )}>
      <form id="form-descuentos" data-recorrido="form-descuentos" className="formulario-panel" onSubmit={guardar} noValidate>
        <BorradorRecuperado borrador={borrador} />
        {enContra < 0 && (
          <p className="nota">En el periodo anterior su total quedó en {soles(enContra)}. Para descontarlo, escribe {soles(-enContra)} en &quot;Saldo en contra del periodo anterior&quot;.</p>
        )}
        {grupo(-1, 'Descuentos')}
        {grupo(1, 'Montos a favor')}
        <div className="panel-resultado">
          <span>{nombreTotal(periodo)}</span>
          <strong>{nueva ? soles(nueva.totalAPagar) : 'Revisa los montos'}</strong>
          {nueva && nueva.totalAPagar !== liq.totalAPagar && <span className="nota">Antes: {soles(liq.totalAPagar)}</span>}
        </div>
      </form>
    </PanelLateral>
  );
}

/**
 * Cuota del vendedor en el periodo: proporcional a los días que trabajó (vacaciones, ingreso o
 * salida a mitad del periodo) y, si se acercó a un nivel, la opción de concedérselo.
 */
function PanelCuota({ abierto, onCerrar, liq, periodo, calculo, recuperado, urlPanel }) {
  const { mutate } = useDatos();
  const { completas, nivelConcedido } = liq.cuota;
  const ajustes = periodo.ajustesCuota?.[liq.codigoVendedor] ?? {};
  const calendario = diasDelPeriodo(periodo);
  const segunFechas = (conteo) => {
    if (conteo === 'laborables') return liq.vendedor.desconocido ? diasLaborables(periodo) : laborablesSegunFechas(liq.vendedor, periodo);
    return liq.vendedor.desconocido ? calendario : diasSegunFechas(liq.vendedor, periodo);
  };
  const inicial = {
    conteo: ajustes.diasBase ? 'laborables' : 'calendario',
    base: String(ajustes.diasBase ?? diasLaborables(periodo)),
    dias: String(liq.cuota.dias),
    motivoDias: ajustes.motivoDias ?? '',
    nivel: String(nivelConcedido ?? 0),
    motivoNivel: ajustes.motivoNivel ?? '',
    autorizadoPor: ajustes.autorizadoPor ?? '',
  };
  const borrador = useBorrador({ tipo: 'cuota', periodo: periodo.id, id: liq.codigoVendedor }, inicial, { recuperado, activo: abierto });
  const { b, setB } = borrador;
  const [intentado, setIntentado] = useState(false);
  const cambiar = (campo) => (valor) => setB((x) => ({ ...x, [campo]: valor }));

  const laborables = b.conteo === 'laborables';
  const base = /^\d+$/.test(b.base.trim()) ? Number(b.base) : NaN;
  const baseValida = !laborables || (base > 0 && base <= calendario);
  const diasPeriodo = laborables && baseValida ? base : calendario;
  const porFechas = segunFechas(b.conteo);
  // Al cambiar la forma de contar, los días empiezan en los que salen de sus fechas.
  const cambiarConteo = (conteo) => setB((x) => ({ ...x, conteo, base: String(diasLaborables(periodo)), dias: String(segunFechas(conteo)) }));
  const dias = /^\d+$/.test(b.dias.trim()) ? Number(b.dias) : NaN;
  const diasValidos = Number.isInteger(dias) && dias >= 0 && dias <= diasPeriodo;
  const cuotas = completas.map((c) => cuotaProporcional(c, diasValidos ? dias : diasPeriodo, diasPeriodo));
  const alcanzado = nivelDeCuota(liq.ventas, cuotas);
  const nivel = Number(b.nivel) > alcanzado ? Number(b.nivel) : 0;
  const errores = {
    ...(baseValida ? {} : { base: `Escribe un número de días entre 1 y ${calendario}.` }),
    ...(diasValidos ? {} : { dias: `Escribe un número de días entre 0 y ${diasPeriodo}.` }),
    ...(nivel && !b.motivoNivel.trim() ? { motivoNivel: 'Escribe el motivo del nivel concedido.' } : {}),
    ...(nivel && !b.autorizadoPor.trim() ? { autorizadoPor: 'Escribe quién confirmó el nivel.' } : {}),
  };
  const valido = !Object.keys(errores).length;
  const hayCambios = JSON.stringify(b) !== JSON.stringify(inicial);
  const err = (c) => (intentado ? errores[c] : undefined);
  const concedeNuevo = nivel > 0 && nivel !== (nivelConcedido ?? 0);

  const opciones = [['0', 'Según las ventas'], ...completas.map((_, i) => i + 1).filter((n) => n > alcanzado).map((n) => [String(n), `Conceder nivel ${n}`])];

  const manual = diasValidos && dias !== porFechas;
  const cambios = {
    // Con días laborables se guardan siempre: el total del periodo ya no es el del calendario.
    dias: manual || laborables ? dias : null,
    diasBase: laborables ? base : null,
    motivoDias: manual ? b.motivoDias.trim() : null,
    nivel: nivel || null,
    motivoNivel: nivel ? b.motivoNivel.trim() : null,
    autorizadoPor: nivel ? b.autorizadoPor.trim() : null,
  };
  const efecto = useEfecto(calculo, periodo.id, abierto && hayCambios && diasValidos && baseValida ? fijarAjusteCuota(periodo.id, liq.codigoVendedor, cambios) : null, `${dias}|${b.conteo}|${b.base}|${nivel}`);
  const nombreNivel = (n) => (n ? `Nivel ${n}` : 'Bajo el nivel 1');

  const guardar = (e) => {
    e.preventDefault();
    setIntentado(true);
    if (!valido) return;
    borrador.terminar();
    mutate(todos(fijarAjusteCuota(periodo.id, liq.codigoVendedor, cambios),
      registrar({ accion: 'ajustar-cuota', periodo: periodo.id, vendedor: liq.codigoVendedor, ...cambios })),
    { mensaje: concedeNuevo ? `Concediste el nivel ${nivel} a ${nombrePropio(liq.vendedor.nombre)}.` : `Guardaste la cuota de ${nombrePropio(liq.vendedor.nombre)}.`,
      volver: { url: urlPanel, borrador: b }, pagos: { periodo, calculo, vendedor: { codigo: liq.codigoVendedor, nombre: liq.vendedor.nombre } } });
    onCerrar();
  };

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar} antetitulo={nombrePropio(liq.vendedor.nombre)} titulo="Cuota del periodo"
      pie={(
        <>
          <EstadoBorrador borrador={borrador} onDescartado={onCerrar} />
          <Boton onClick={onCerrar}>Cerrar</Boton>
          <Boton variante="primario" type="submit" form="form-cuota" disabled={!hayCambios}
            motivo="No hay cambios por guardar">{concedeNuevo ? `Conceder nivel ${nivel}` : 'Guardar cambios'}</Boton>
        </>
      )}>
      <form id="form-cuota" data-recorrido="form-cuota" className="formulario-panel" onSubmit={guardar} noValidate>
        <BorradorRecuperado borrador={borrador} />
        <Seccion titulo="Días trabajados" columnas={2}>
          <div className="campo--completo">
            <Segmentado etiqueta="Días que se cuentan" valor={b.conteo} onCambio={cambiarConteo} opciones={[['calendario', 'De calendario'], ['laborables', 'Laborables']]} />
          </div>
          {laborables && <CampoTexto etiqueta="Días laborables del periodo" valor={b.base} onCambio={cambiar('base')} error={err('base')} inputMode="numeric" maxLength={2} />}
          <CampoTexto etiqueta={`Días trabajados de ${diasPeriodo}`} valor={b.dias} onCambio={cambiar('dias')} error={err('dias')}
            inputMode="numeric" maxLength={2} />
          {/* El motivo solo hace falta si los días no son los de sus fechas. Su lugar queda reservado. */}
          {manual ? <CampoTexto etiqueta="Motivo" valor={b.motivoDias} onCambio={cambiar('motivoDias')} placeholder="Vacaciones del 1 al 11" maxLength={80} /> : !laborables && <span aria-hidden="true" />}
          <p className="nota campo--completo">
            {laborables && 'Se cuentan de lunes a sábado. Si hubo feriados, resta esos días del total. '}
            {porFechas < diasPeriodo
              ? `Según sus fechas de ingreso y salida trabajó ${plural(porFechas, 'día', 'días')}.`
              : 'Si tuvo vacaciones o permisos, escribe los días que trabajó. La cuota baja en la misma proporción.'}
          </p>
          {completas.length > 0 && (
            <ul className="historial-precio campo--completo" aria-label="Cuota según los días trabajados">
              {completas.map((c, i) => (
                <li key={c}>
                  <span>Nivel {i + 1}</span>
                  <span className="valor-ajustado">
                    {cuotas[i] !== c && <s className="valor-ajustado__antes">{soles(c)}</s>}
                    <strong>{soles(cuotas[i])}</strong>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Seccion>

        {completas.length > 0 && (
          <Seccion titulo="Nivel por consideración">
            <p className="nota">
              Vendió {soles(liq.ventas)}.{' '}
              {alcanzado >= completas.length
                ? `Alcanzó el nivel ${alcanzado}, el más alto de su cuota.`
                : `${alcanzado ? `Alcanzó el nivel ${alcanzado}.` : 'No alcanzó el nivel 1.'} Para el nivel ${alcanzado + 1} le ${cuotas[alcanzado] - liq.ventas === 1 ? 'falta' : 'faltan'} ${soles(cuotas[alcanzado] - liq.ventas)}, con un avance de ${porcentajeTexto(liq.ventas / cuotas[alcanzado])}.`}
            </p>
            {alcanzado < completas.length && (
              <>
                <Segmentado etiqueta="Nivel reconocido" valor={nivel ? String(nivel) : '0'} onCambio={cambiar('nivel')} opciones={opciones} />
                {nivel > 0 && (
                  <>
                    <CampoTexto etiqueta="Motivo" valor={b.motivoNivel} onCambio={cambiar('motivoNivel')} error={err('motivoNivel')}
                      placeholder="Se quedó muy cerca de la cuota" maxLength={120} />
                    <CampoTexto etiqueta="Confirmado por" valor={b.autorizadoPor} onCambio={cambiar('autorizadoPor')} error={err('autorizadoPor')}
                      placeholder="Nombre de quien autoriza" maxLength={60} />
                  </>
                )}
              </>
            )}
          </Seccion>
        )}
        {completas.length > 0 && (
          <Efecto filas={[
            ['Nivel para la comisión', { antes: liq.nivelCuota, despues: nivel || alcanzado }, nombreNivel],
            [nombreTotal(periodo), efecto?.vendedores.get(liq.codigoVendedor) ?? { antes: liq.totalAPagar, despues: liq.totalAPagar }],
          ]} />
        )}
      </form>
    </PanelLateral>
  );
}

/** Pasa de un vendedor a otro sin volver a la lista, como entre las hojas del Excel. */
function PasoVendedor({ liquidaciones, codigo, rutaA }) {
  const navegar = useNavigate();
  const anterior = useRef(null);
  const siguiente = useRef(null);
  const i = liquidaciones.findIndex((l) => l.codigoVendedor === codigo);
  const nombreDe = (l) => nombrePropio(l.vendedor.nombre);
  const previo = liquidaciones[i - 1];
  const proximo = liquidaciones[i + 1];

  // Al llegar a un extremo, el botón usado se deshabilita y el foco pasa al otro.
  const usado = useRef(null);
  useEffect(() => {
    const boton = usado.current;
    usado.current = null;
    if (boton?.disabled) (boton === anterior.current ? siguiente : anterior).current?.focus();
  }, [codigo]);
  const ir = (l, boton) => { usado.current = boton.current; navegar(rutaA(l.codigoVendedor)); };

  return (
    <div className="paso-vendedor" role="group" aria-label="Paso entre vendedores" data-recorrido="paso-vendedor">
      <IconButton ref={anterior} etiqueta={previo ? `Vendedor anterior: ${nombreDe(previo)}` : 'Vendedor anterior'} icono={IconAnterior}
        disabled={!previo} motivo="Es el primer vendedor de la lista" onClick={() => ir(previo, anterior)} />
      <span aria-live="polite"><span className="solo-lectores">{nombreDe(liquidaciones[i])}. </span>Vendedor <strong>{i + 1}</strong> de {liquidaciones.length}</span>
      <IconButton ref={siguiente} etiqueta={proximo ? `Vendedor siguiente: ${nombreDe(proximo)}` : 'Vendedor siguiente'} icono={IconSiguiente}
        disabled={!proximo} motivo="Es el último vendedor de la lista" onClick={() => ir(proximo, siguiente)} />
    </div>
  );
}

export function DetalleVendedor() {
  const { codigo } = useParams();
  const navegar = useNavigate();
  const lugar = useLocation();
  const { datos, mutate } = useDatos();
  const { periodo, calculo } = usePeriodo();
  const [params, cambiar] = useConsulta(['linea', 'editar']);
  const [orden, setOrden] = useState(null);
  const vista = ['lineas', 'calculo'].includes(params.get('vista')) ? params.get('vista') : 'liquidacion';
  const estado = params.get('estado') ?? '';
  const q = params.get('q') ?? '';
  const idLinea = params.get('linea');
  const editando = params.get('editar') === 'descuentos';
  const editandoCuota = params.get('editar') === 'cuota';

  const liq = calculo.liquidaciones.find((l) => l.codigoVendedor === codigo);
  const lineas = useMemo(() => calculo.lineas.filter((l) => l.codigoVendedor === codigo), [calculo, codigo]);
  const provis = useMemo(() => posiblesPorVendedor(datos, periodo, calculo), [datos, periodo, calculo]);
  const posibles = provis.get(codigo) ?? [];
  const eleccion = useEleccionProvis(posibles);
  const seguimiento = useMemo(() => seguimientoDelSobreprecio(lineas), [lineas]);
  const { monto: seDescuenta = 0, elegido: sobreprecioElegido } = liq.filas.find((f) => f.tipo === 'sobreprecio') ?? {};
  const porNivel = useMemo(() => (liq && vista === 'lineas' ? comisionPorNivel(datos, periodo, liq) : null), [datos, periodo, liq, vista]);

  const volver = (
    <Link className="enlace-volver" to={rutaDe('vendedores', { periodo: periodo.id })}>
      <IconVolver className="icono" aria-hidden="true" /><span>Vendedores</span>
    </Link>
  );

  if (!liq) {
    return (
      <div className="pagina">
        <EmptyState icono={IconVendedor} titulo="Vendedor sin ventas en el periodo" accion={volver}>
          Elige otro periodo en la barra lateral o vuelve a la lista de vendedores.
        </EmptyState>
      </div>
    );
  }

  const cerrado = periodo.estado === 'cerrado';
  const cambiarSinCuota = (sinCuota) => mutate(todos(fijarAjusteCuota(periodo.id, codigo, { sinCuota: sinCuota || null }),
    registrar({ accion: sinCuota ? 'sin-cuota' : 'cuota-pendiente', periodo: periodo.id, vendedor: codigo })),
  { mensaje: sinCuota ? `${nombrePropio(liq.vendedor.nombre)} queda sin cuota en este periodo.` : `${nombrePropio(liq.vendedor.nombre)} vuelve a tener la cuota por registrar.` });
  const elegida = lineas.find((l) => l.id === idLinea) ?? null;
  const conteo = Object.fromEntries(Object.keys(ESTADOS_LINEA).map((e) => [e, lineas.filter((l) => l.estado === e).length]));

  const columnas = [
    {
      id: 'producto', titulo: 'Producto', valor: (l) => l.descripcion,
      celda: (l) => (
        <span className="celda-doble">
          <strong className="celda-producto">{l.descripcion}</strong>
          <span className="nota">{TIPOS_DOC[l.tipoDoc]} {documento(l)}</span>
        </span>
      ),
    },
    { id: 'fecha', prioridad: 3, titulo: 'Fecha', valor: (l) => l.fecha, celda: (l) => fechaCorta(l.fecha) },
    { id: 'cantidad', prioridad: porNivel ? 3 : 2, titulo: 'Cantidad', alinear: 'fin', valor: (l) => l.cantidad, celda: (l) => cantidad(l.cantidad, l.unidad) },
    { id: 'pr', prioridad: 2, titulo: 'Precio real', alinear: 'fin', valor: (l) => l.precioReal, celda: (l) => (l.precioReal === null ? <SinDato texto="Sin precio real" /> : <Monto centimos={l.precioReal} />) },
    { id: 'pv', titulo: 'Precio de venta', alinear: 'fin', valor: (l) => l.precioVenta, celda: (l) => <Monto centimos={l.precioVenta} /> },
    { id: 'total', prioridad: porNivel ? 3 : 2, titulo: 'Total', alinear: 'fin', valor: (l) => l.total, celda: (l) => <Monto centimos={l.total} /> },
    { id: 'com', titulo: 'Comisión', alinear: 'fin', valor: (l) => l.comision, celda: (l) => <Monto centimos={l.comision} fuerte /> },
    ...(porNivel ? [1, 2].map((n) => ({
      id: `com${n}`, prioridad: 2, titulo: `Con nivel ${n}`, alinear: 'fin', valor: (l) => porNivel[n].porVenta.get(l.id), celda: (l) => <Monto centimos={porNivel[n].porVenta.get(l.id)} />,
    })) : []),
    { id: 'sp', prioridad: 3, titulo: 'Sobreprecio', alinear: 'fin', valor: (l) => l.sobreprecio, celda: (l) => <Monto centimos={l.sobreprecio} /> },
    { id: 'estado', titulo: 'Estado', valor: (l) => l.estado, celda: (l) => <span className="celda-estado"><EstadoLinea estado={l.estado} /></span> },
  ];

  // Las posibles Provis van en su orden, de la más probable a la menos, con su casilla y su motivo.
  const eligiendoProvis = estado === POSIBLES_PROVIS;
  const posible = new Map(posibles.map((p) => [p.linea.id, p]));
  if (eligiendoProvis) {
    const [producto, ...demas] = columnas;
    columnas.splice(0, columnas.length,
      { id: 'elegir', titulo: <span className="solo-lectores">Es Provis</span>, celda: (l) => eleccion.casilla(posible.get(l.id)) },
      { ...producto, celda: (l) => <span className="celda-doble">{producto.celda(l)}<span className="celda-motivo">{motivoProvis(posible.get(l.id))}</span></span> }, ...demas);
  }
  const visibles = eligiendoProvis ? buscarVentas(posibles.map((p) => p.linea), q) : buscarVentas(lineas, q).filter((l) => !estado || l.estado === estado);
  const filas = ordenarFilas(visibles, columnas, orden);
  const vigentes = filas.filter((l) => l.estado !== 'excluida');
  const suma = (campo) => vigentes.reduce((x, l) => x + (l[campo] ?? 0), 0);
  const cola = colaDeVentas({ filas, idLinea, continuar: estado === 'por-revisar', ir: (id) => cambiar({ linea: id }) });

  const FILTROS = [['', 'Todas', lineas.length], ...Object.entries(ESTADOS_LINEA).map(([e, v]) => [e, v.nombre, conteo[e]]), [POSIBLES_PROVIS, 'Posibles Provis', posibles.length]];
  const siguienteProvis = [...provis.keys()].find((c) => c > codigo) ?? [...provis.keys()].find((c) => c !== codigo);

  return (
    <div className="pagina pagina--workbench">
      <PageHeader volver={volver} medio={<Avatar nombre={liq.vendedor.nombre} grande />} antetitulo={`${nombrePeriodo(periodo)}, código ${codigo}`} titulo={nombrePropio(liq.vendedor.nombre)}
        estado={<>{liq.porRevisar ? <Chip tono="advertencia">{plural(liq.porRevisar, 'venta con observación', 'ventas con observación')}</Chip> : <Chip tono="exito">Sin observaciones por resolver</Chip>}<ReglasPorConfirmar periodo={periodo} /></>}
        acciones={(
          <>
            <Link className="boton boton--secundario" to={rutaDe('historial', { periodo: periodo.id, vendedor: codigo })}>
              <IconHistorial className="icono" aria-hidden="true" /><span>Ver cambios</span>
            </Link>
            <Link className="boton boton--secundario" to={rutaDe('reportes', { periodo: periodo.id, vendedor: codigo })}>
              <IconExportar className="icono" aria-hidden="true" /><span>Exportar</span>
            </Link>
          </>
        )} />

      <div className="pestanas-fila">
        <div className="pestanas" role="tablist" aria-label="Vista del vendedor" data-recorrido="pestanas-vendedor">
          {[['liquidacion', 'Liquidación'], ['lineas', `Ventas (${lineas.length})`], ['calculo', 'Cálculo paso a paso']].map(([id, nombre]) => (
            <button key={id} type="button" role="tab" aria-selected={vista === id} className="pestana"
              onClick={() => cambiar({ vista: id === 'liquidacion' ? '' : id, linea: '', estado: '', paso: '', q: '' })}>
              {nombre}
              {vista === id && <motion.span layoutId="pestana-activa" className="pestana__raya" aria-hidden="true" />}
            </button>
          ))}
        </div>
        <PasoVendedor liquidaciones={calculo.liquidaciones} codigo={codigo}
          rutaA={(otro) => rutaDe('vendedores', { codigo: otro, periodo: periodo.id, vista: vista === 'liquidacion' ? '' : vista, estado: vista === 'lineas' ? estado : '' })} />
      </div>

      {vista === 'liquidacion' ? (
        <div className="pagina__desplazable" key={periodo.id}>
          <section key={`resumen-${codigo}`} className="franja" aria-label="Resumen del vendedor" data-recorrido="franja-vendedor">
            <div className="franja__bloque">
              <Heroe etiqueta={nombreTotal(periodo)} icono={IconPago} valor={<CifraAnimada valor={liq.totalAPagar} formato={soles} retraso={esperaDelTotal(liq.filas.length)} />}>
                Comisiones: {soles(liq.comisiones)}
              </Heroe>
              <BarraSegmentada etiqueta="Reparto de las comisiones" segmentos={reparto(liq)} formato={soles} retraso={esperaDelTotal(liq.filas.length)} />
            </div>
            <div className="franja__bloque">
              <Heroe etiqueta="Avance de cuota" icono={IconCuota} valor={liq.avanceCuota === null ? (liq.cuota.sinCuota ? 'Sin cuota' : 'Cuota pendiente') : porcentajeTexto(liq.avanceCuota)}>
                Ventas: {soles(liq.ventas)}{liq.cuota.proporcional && `. Cuota por ${liq.cuota.dias} de ${liq.cuota.diasPeriodo} días${liq.cuota.laborables ? ' laborables' : ''}`}
              </Heroe>
              <div>
              {liq.cuotas.length > 0
                ? <BalaCuota ventas={liq.ventas} cuotas={liq.cuotas} nivelConcedido={liq.cuota.nivelConcedido} />
                : <p className="franja__detalle">{textoSinCuota(liq.cuota)}</p>}
              {liq.nivelCuota > liq.nivelAlcanzado && liq.cuota.motivoNivel && (
                <p className="franja__detalle">
                  {liq.cuota.motivoNivel}{liq.cuota.autorizadoPor ? `. Confirmado por ${liq.cuota.autorizadoPor}` : ''}
                </p>
              )}
              </div>
              {!cerrado && !liq.vendedor.desconocido && (
                <div className="franja__acciones">
                  <Boton variante="secundario" icono={IconCuota} data-recorrido="ajustar-cuota"
                    onClick={() => (liq.cuotas.length ? cambiar({ editar: 'cuota' }) : navegar(rutaDe('vendedores', { periodo: periodo.id, vista: 'montos' })))}>
                    {liq.cuotas.length ? 'Ajustar cuota' : 'Registrar cuota'}
                  </Boton>
                  {!liq.cuotas.length && (
                    <Boton onClick={() => cambiarSinCuota(!liq.cuota.sinCuota)}>{liq.cuota.sinCuota ? 'Cuota por registrar' : 'Vende sin cuota'}</Boton>
                  )}
                </div>
              )}
            </div>
            <div className="franja__bloque">
              <Heroe etiqueta="Estado de las ventas" icono={IconRevisar} valor={plural(lineas.length, 'venta', 'ventas')}>
                {liq.porRevisar ? `${liq.porRevisar} con observación` : 'Sin observaciones por resolver'}
              </Heroe>
              <Pano etiqueta="Estado de las ventas" segmentos={segmentosEstado(lineas)} />
              {liq.porRevisar > 0 && (
                <Boton variante="secundario" icono={IconRevisar} onClick={() => cambiar({ vista: 'lineas', estado: 'por-revisar' })}>
                  Revisar {plural(liq.porRevisar, 'venta', 'ventas')}
                </Boton>
              )}
            </div>
          </section>

          <div key={`detalle-${codigo}`} className="tablero tablero--siete-cinco">
            <Region data-recorrido="liquidacion" titulo="Liquidación del periodo"
              acciones={!cerrado && <Boton icono={IconCorregir} data-recorrido="descuentos" onClick={() => cambiar({ editar: 'descuentos' })}>Editar descuentos</Boton>}>
              <EstadoLiquidacion filas={liq.filas} detalles={detallesLiquidacion(liq, periodo.notas?.[codigo])} />
              {liq.provis?.deposito > 0 && (
                <div className="dato-aparte" data-recorrido="deposito-provis">
                  <span>Depósito en su tarjeta Provis</span>
                  <strong><Monto centimos={liq.provis.deposito} simbolo /></strong>
                  <Chip>Aparte del total, sin retención</Chip>
                </div>
              )}
              <Boton className="region__pie-accion" icono={IconIr} data-recorrido="explicacion" onClick={() => cambiar({ vista: 'calculo' })}>Ver el cálculo paso a paso</Boton>
            </Region>
            <Region titulo="Comisión por línea de producto">
              <GraficoBarras etiqueta="Comisión por línea de producto"
                vacio={<p className="nota">{liq.cuotas.length && !liq.nivelCuota && !liq.provis?.cantidad ? 'No alcanzó el nivel 1 de la cuota, así que sus ventas no llevan comisión.' : 'Sus ventas no suman comisión.'}</p>}
                items={principalesYResto(comisionPorLineaProducto(lineas), 8).map((g) => ({
                  id: g.nombre, nombre: g.nombre, valor: g.comision, texto: soles(g.comision), tono: g.comision < 0 ? 'negativo' : 'magnitud',
                  detalle: g.agrupa ? `Suma de ${g.agrupa} líneas de producto` : undefined,
                }))} />
              <div className="dato-aparte" data-recorrido="sobreprecio">
                <span>Sobreprecio del periodo</span>
                <strong><Monto centimos={liq.sobreprecio} simbolo /></strong>
                <Chip tono={seDescuenta < 0 ? 'peligro' : undefined}>{seDescuenta < 0 ? 'Se descuenta del total' : 'Sin descuento'}</Chip>
              </div>
              {seguimiento.ventas.length > 0 && (
                <>
                  <p className="nota">
                    Vendió {soles(seguimiento.enContra)} por debajo del precio real en {plural(seguimiento.ventas.length, 'venta', 'ventas')}. Recuperó {soles(seguimiento.compensado)} con otros productos de las mismas compras y {seDescuenta < 0 ? `se le descuentan ${soles(-seDescuenta)}` : 'no se le descuenta nada'}{sobreprecioElegido ? ', como en el Excel de comisiones' : ''}.
                  </p>
                  <Boton className="region__pie-accion" icono={IconIr} onClick={() => cambiar({ vista: 'calculo', paso: String(explicarCalculo(liq, lineas).find((p) => p.id === 'sobreprecio')?.numero ?? 1) })}>Ver con qué ventas se compensó</Boton>
                </>
              )}
            </Region>
          </div>
          <PanelDescuentos key={editando ? `abierto|${codigo}|${lugar.state?.id ?? ''}` : `cerrado|${codigo}`} abierto={editando} recuperado={editando ? lugar.state?.borrador : undefined} urlPanel={`${lugar.pathname}${lugar.search}`} liq={liq} lineas={lineas} periodo={periodo} calculo={calculo}
            onCerrar={() => cambiar({ editar: '' })} />
          <PanelCuota key={editandoCuota ? `cuota-abierto|${codigo}|${lugar.state?.id ?? ''}` : `cuota-cerrado|${codigo}`} abierto={editandoCuota} recuperado={editandoCuota ? lugar.state?.borrador : undefined} urlPanel={`${lugar.pathname}${lugar.search}`}
            liq={liq} periodo={periodo} calculo={calculo}
            onCerrar={() => cambiar({ editar: '' })} />
        </div>
      ) : vista === 'calculo' ? (
        <div className={`area ${elegida ? 'area--con-inspector area--ficha' : ''}`}>
          <CalculoVendedor key={codigo} liq={liq} lineas={lineas} periodo={periodo} numero={Number(params.get('paso')) || null} linea={idLinea}
            onNumero={(n) => cambiar({ paso: n ? String(n) : '', linea: '' })} onElegirVenta={(id) => cambiar({ linea: id })} />
          {elegida && <InspectorCompra linea={elegida} periodo={periodo} calculo={calculo} editable={!cerrado} onCerrar={() => cambiar({ linea: '' })} />}
        </div>
      ) : (
        <>
          <BarraLista data-recorrido="filtros-ventas" etiqueta="Filtros de las ventas" visibles={filas.length} total={lineas.length} unidad={['venta', 'ventas']}
            filtrada={Boolean(q)} onQuitar={() => cambiar({ q: '', estado: '' })}>
            <Busqueda etiqueta="Buscar una venta" ejemplo="Documento, producto o cliente" valor={q} onCambio={(texto) => cambiar({ q: texto, linea: '' })} />
            <FiltroSegmentos etiqueta="Filtrar por estado" valor={estado} onCambio={(id) => cambiar({ estado: id, linea: '' })}
              opciones={FILTROS.filter(([id, , n]) => !id || n > 0 || id === estado).map(([id, nombre, cantidadVentas]) => ({ id, nombre, cantidad: cantidadVentas }))} />
          </BarraLista>
          {eligiendoProvis && posibles.length > 0 && (
            <GrupoProvis key={codigo} posibles={posibles} elegidas={eleccion.elegidas} liq={liq} nombre={nombrePropio(liq.vendedor.nombre)} periodo={periodo} calculo={calculo} onHecho={() => cambiar({ linea: '' })} />
          )}
          {porNivel && !eligiendoProvis && (
            <p className="nota" data-recorrido="comision-por-nivel">
              Todavía no alcanza el nivel 1 de la cuota. Con el nivel 1, sus ventas sumarían {soles(porNivel[1].total)} de comisión. Con el nivel 2, {soles(porNivel[2].total)}.
            </p>
          )}
          <div className={`area ${elegida ? 'area--con-inspector area--ficha' : ''}`}>
            <Region key={codigo} desplazable data-recorrido="ventas-vendedor">
              <DataTable etiqueta={`Ventas de ${nombrePropio(liq.vendedor.nombre)}`} columnas={columnas} filas={filas} seleccion={idLinea}
                onSeleccionar={(id) => cambiar({ linea: id })} accion={(l) => (l.estado === 'por-revisar' ? 'Revisar' : 'Ver')} orden={orden} onOrden={setOrden}
                vacio={eligiendoProvis && !q ? (
                  <EmptyState icono={IconComision} titulo={`Sin más posibles Provis de ${nombrePropio(liq.vendedor.nombre)}`}
                    accion={siguienteProvis
                      ? <Boton variante="primario" icono={IconSiguiente} onClick={() => navegar(rutaDe('vendedores', { codigo: siguienteProvis, periodo: periodo.id, vista: 'lineas', estado: POSIBLES_PROVIS }))}>{`Continuar con ${nombrePropio(calculo.liquidaciones.find((l) => l.codigoVendedor === siguienteProvis)?.vendedor.nombre ?? siguienteProvis)}`}</Boton>
                      : <Boton variante="primario" onClick={() => cambiar({ estado: '', q: '' })}>Ver todas las ventas</Boton>} />
                ) : (
                  <EmptyState icono={q ? IconBuscar : IconRevisar} titulo={q ? `Ninguna venta coincide con "${q}"` : estado === 'por-revisar' ? `Sin ventas con observación de ${nombrePropio(liq.vendedor.nombre)}` : 'Sin ventas en este estado'}
                    accion={<Boton variante="primario" onClick={() => cambiar({ estado: '', q: '' })}>Ver todas las ventas</Boton>} />
                )}
                pie={{
                  producto: `Total de ${plural(filas.length, 'venta', 'ventas')}`,
                  total: <Monto centimos={suma('total')} fuerte />,
                  com: <Monto centimos={suma('comision')} fuerte />,
                  ...(porNivel ? Object.fromEntries([1, 2].map((n) => [`com${n}`, <Monto key={n} centimos={vigentes.reduce((x, l) => x + porNivel[n].porVenta.get(l.id), 0)} fuerte />])) : {}),
                  sp: <Monto centimos={suma('sobreprecio')} fuerte />,
                }} />
            </Region>
            {elegida && <InspectorCompra linea={elegida} periodo={periodo} calculo={calculo} editable={!cerrado} onCerrar={() => cambiar({ linea: '' })} {...cola} />}
          </div>
        </>
      )}
    </div>
  );
}

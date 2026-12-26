import { nombreTotal } from '../domain/calculo.js';
import { situacionDelCierre } from '../domain/cierre.js';
import { useNavigate } from 'react-router-dom';
import { principalesYResto, comisionPorLineaProducto, liquidacionAgregada, pendientesPorMotivo, progresoRevision, situacionCuota, ventasPorDia } from '../domain/analisis.js';
import { sumar } from '../domain/dinero.js';
import { TEXTO_OBS } from '../domain/observaciones.js';
import { nombrePeriodo } from '../domain/periodo.js';
import { nombrePropio, plural, porcentajeTexto, soles } from '../lib/formato.js';
import { IconCargar, IconMarcarRevisada, IconPago, IconRevisar, IconVentas } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { usePeriodo } from '../store/DatosContext.jsx';
import { Boton, CifraAnimada, EmptyState, PageHeader, Region } from '../ui/ui.jsx';
import { GraficoBarras, GraficoCuotas, GraficoVentasDia } from '../ui/charts.jsx';
import { BarraSegmentada, EstadoLiquidacion, Heroe, Pano, Pasos } from '../ui/viz.jsx';
import { ReglasPorConfirmar } from './comun.jsx';

/** respuestas: { faltan, total } de los vendedores, si ya se les envió su liquidación. */
export function pasosDelPeriodo(pendientes, ventas, respuestas = null) {
  return [
    { id: 'en-carga', nombre: 'Carga de ventas', detalle: ventas ? plural(ventas, 'venta cargada', 'ventas cargadas') : 'Archivos de SIEERP por cargar' },
    { id: 'en-revision', nombre: 'Revisión', detalle: pendientes ? plural(pendientes, 'venta por revisar', 'ventas por revisar') : 'Sin ventas por revisar' },
    { id: 'en-visto-bueno', nombre: 'Visto bueno', detalle: respuestas?.faltan ? `${respuestas.faltan === 1 ? 'Falta' : 'Faltan'} ${plural(respuestas.faltan, 'respuesta', 'respuestas')}` : respuestas ? 'Todos los vendedores respondieron' : 'Respuesta de los vendedores' },
    { id: 'cerrado', nombre: 'Cierre y pago', detalle: 'Listo para Finanzas' },
  ];
}

/** Reparte las comisiones en lo que se paga, lo retenido y los demás descuentos. */
function repartoComisiones(filasAgregadas) {
  const comisiones = sumar(filasAgregadas.filter((f) => f.tipo === 'comisiones').map((f) => f.monto));
  const retencion = -sumar(filasAgregadas.filter((f) => f.tipo === 'porcentaje').map((f) => f.monto));
  const total = filasAgregadas.find((f) => f.tipo === 'total')?.monto ?? 0;
  const otros = Math.max(0, comisiones - total - retencion);
  return { comisiones, retencion, total, otros };
}

export default function Resumen() {
  const { periodo, calculo } = usePeriodo();
  const navegar = useNavigate();
  const liq = calculo.liquidaciones;
  const conCuota = liq.filter((l) => l.cuotas.length);
  const progreso = progresoRevision(calculo.lineas, { cerrado: periodo.estado === 'cerrado' });
  const motivos = pendientesPorMotivo(calculo.lineas);
  const agregada = liquidacionAgregada(liq);
  const reparto = repartoComisiones(agregada);
  const ventas = sumar(liq.map((l) => l.ventas));
  const niveles = [2, 1, 0].map((n) => conCuota.filter((l) => l.nivelCuota === n).length);
  const concedidos = conCuota.filter((l) => l.nivelCuota > l.nivelAlcanzado).length;
  const cerca = conCuota.filter((l) => situacionCuota(l.ventas, l.cuotas, l.cuota.nivelConcedido).cerca).length;
  const lineasProducto = principalesYResto(comisionPorLineaProducto(calculo.lineas), 6);
  const ir = (modulo, extra = {}) => navegar(rutaDe(modulo, { periodo: periodo.id, ...extra }));

  return (
    <div className="pagina pagina--tablero" key={periodo.id}>
      <PageHeader antetitulo={nombrePeriodo(periodo)} titulo="Resumen del periodo" estado={<ReglasPorConfirmar periodo={periodo} />} />

      <section className="tarjeta tarjeta--pasos" aria-label="Etapas del periodo" data-recorrido="etapas">
        <Pasos pasos={pasosDelPeriodo(progreso.pendientes, calculo.lineas.length, situacionDelCierre(periodo, calculo))} actual={periodo.estado} />
      </section>

      {!liq.length ? (
        // Sin ventas no hay nada que graficar: solo la etapa y la acción que llena la pantalla.
        <section className="tarjeta tarjeta--vacia">
          <EmptyState icono={IconCargar} titulo="El periodo no tiene ventas"
            accion={<Boton variante="primario" onClick={() => ir('carga')}>Ir a Carga de ventas</Boton>} />
        </section>
      ) : (<>
      <div className="tablero tablero--tres" data-recorrido="cifras">
        <section className="tarjeta" aria-label={nombreTotal(periodo)}>
          <Heroe etiqueta={nombreTotal(periodo)} icono={IconPago} valor={<CifraAnimada valor={reparto.total} formato={soles} />}>
            <p>Comisiones de {plural(liq.length, 'vendedor', 'vendedores')}: {soles(reparto.comisiones)}.</p>
          </Heroe>
          <BarraSegmentada etiqueta="Reparto de las comisiones" segmentos={[
            { id: 'paga', nombre: 'Pago', valor: reparto.total, tono: 'listo' },
            { id: 'ret', nombre: 'Retención', valor: reparto.retencion, tono: 'excluido' },
            { id: 'desc', nombre: 'Descuentos', valor: reparto.otros, tono: 'negativo' },
          ]} formato={soles} />
        </section>

        <section className="tarjeta" aria-label="Avance de la revisión">
          <Heroe etiqueta="Avance de la revisión" icono={IconRevisar} valor={progreso.total ? porcentajeTexto(progreso.fraccion) : 'Sin ventas'}>
            {progreso.total > 0 && `${progreso.resueltas} de ${plural(progreso.total, 'venta revisada', 'ventas revisadas')}.`}
          </Heroe>
          <Pano etiqueta="Avance de la revisión"
            segmentos={[
              { id: 'resueltas', nombre: 'Revisadas', valor: progreso.resueltas, tono: 'listo' },
              { id: 'pendientes', nombre: 'Por revisar', valor: progreso.pendientes, tono: 'pendiente' },
            ]} />
          {progreso.pendientes > 0 ? (
            <Boton variante="primario" icono={IconRevisar} onClick={() => ir('revisar')}>
              Revisar {plural(progreso.pendientes, 'venta', 'ventas')}
            </Boton>
          ) : progreso.total > 0 && <p className="estado-ok"><IconMarcarRevisada className="icono" aria-hidden="true" /> Sin ventas por revisar</p>}
        </section>

        <section className="tarjeta" aria-label="Ventas del periodo">
          <Heroe etiqueta="Ventas del periodo" icono={IconVentas} valor={<CifraAnimada valor={ventas} formato={soles} />}>
            <p>
              {conCuota.length
                ? `${niveles[0] + niveles[1]} de ${plural(conCuota.length, 'vendedor alcanzó', 'vendedores alcanzaron')} su cuota${concedidos > 0 ? `, ${concedidos} por consideración` : ''}.`
                : liq.length > 0 && 'Ningún vendedor tiene cuota registrada.'}
              {cerca > 0 && ` ${plural(cerca, 'vendedor quedó', 'vendedores quedaron')} cerca del siguiente nivel.`}
            </p>
          </Heroe>
          <BarraSegmentada etiqueta="Vendedores por nivel de cuota" segmentos={[
            { id: 'n2', nombre: 'Nivel 2', valor: niveles[0], tono: 'listo' },
            { id: 'n1', nombre: 'Nivel 1', valor: niveles[1], tono: 'magnitud' },
            { id: 'n0', nombre: 'Bajo el nivel 1', valor: niveles[2], tono: 'excluido' },
          ]} />
        </section>
      </div>

      <Region data-recorrido="cuotas" titulo="Avance de cuota por vendedor">
          <GraficoCuotas filas={liq.map((l) => ({
            id: l.codigoVendedor, nombre: nombrePropio(l.vendedor.nombre), ventas: l.ventas, cuotas: l.cuotas, avance: l.avanceCuota,
            nivelConcedido: l.cuota.nivelConcedido,
            onClick: () => ir('vendedores', { codigo: l.codigoVendedor }),
          }))} />
      </Region>

      <div className="tablero tablero--siete-cinco">
        <Region titulo="Ventas por día">
          <GraficoVentasDia dias={ventasPorDia(calculo.lineas, periodo)} />
        </Region>
        <Region data-recorrido="falta" titulo="Ventas con observación">
          <GraficoBarras etiqueta="Ventas con observación" tono="pendiente"
            items={motivos.map((m) => ({
              id: m.codigo, nombre: TEXTO_OBS[m.codigo].nombre, valor: m.cantidad,
              texto: plural(m.cantidad, 'venta', 'ventas'), onClick: () => ir('revisar', { obs: m.codigo }),
            }))}
            vacio={<EmptyState icono={IconMarcarRevisada} titulo="Sin observaciones por resolver" />} />
        </Region>
      </div>

      <div className="tablero tablero--siete-cinco">
        <Region data-recorrido="liquidacion" titulo="Cálculo del total a pagar" subtitulo="Suma de todos los vendedores del periodo.">
          <EstadoLiquidacion filas={agregada} etiqueta="Liquidación de todos los vendedores" />
        </Region>
        <Region titulo="Comisión por línea de producto" subtitulo="De mayor a menor comisión.">
          <GraficoBarras etiqueta="Comisión por línea de producto"
            items={lineasProducto.map((g) => ({ id: g.nombre, nombre: g.nombre, valor: g.comision, texto: soles(g.comision) }))}
            vacio={<p className="nota">Las ventas del periodo no suman comisión.</p>} />
        </Region>
      </div>
      </>)}
    </div>
  );
}

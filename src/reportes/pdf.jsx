// Liquidación en PDF, pensada para imprimir y firmar: portada, resumen del periodo, una página
// por vendedor (con espacio para su visto bueno) y, si se pide, el detalle de sus ventas.

import { CONCEPTO_PROVIS } from '../domain/reglas.js';
import { Document, G, Page, Path, Rect, Svg, Text, View, pdf } from '@react-pdf/renderer';
import { PIEZAS } from '../ui/piezasMarca.js';
import { iniciales } from '../domain/analisis.js';
import { cuentasDelVendedor, notasDelReporte, VENTAS_POR_PAGINA } from '../domain/reporte.js';
import { cantidad, fecha, fechaCorta, numero, plural, porcentajeTexto, soles } from '../lib/formato.js';
import { crearEstilos, MEDIDA, registrarFuentes } from './estiloPdf.js';

function horaDe(iso) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// El detalle se pagina a mano: una tabla de miles de filas en una sola página desborda el
// cálculo de maquetación de la librería, y en bloques fijos el PDF sale además más rápido.
function trozos(lista, n) {
  const r = [];
  for (let i = 0; i < lista.length; i += n) r.push(lista.slice(i, i + n));
  return r;
}

/** Marca de la app. En la portada va invertida: las piezas en azul sobre un cuadro claro. */
function Marca({ c, tam = MEDIDA.marca, invertida = false }) {
  return (
    <Svg viewBox="0 0 64 64" style={{ width: tam, height: tam }}>
      <Rect x="0" y="0" width="64" height="64" rx="14" fill={invertida ? c['sobre-primario'] : c.primario} />
      <G transform="translate(12 12)">
        {PIEZAS.map((d) => <Path key={d} d={d} fill={invertida ? c.primario : c['sobre-primario']} />)}
      </G>
    </Svg>
  );
}

/** Franja superior, encabezado, pie y marca de agua: se repiten en cada hoja. */
function Marco({ r, s, c, derecha }) {
  return (
    <>
      <View style={s.franja} fixed />
      <View style={s.encabezado} fixed>
        <View style={s.marcaGrupo}>
          <Marca c={c} />
          <Text style={s.marcaNombre}>{r.titulo}</Text>
        </View>
        <View style={s.encabezadoDerecha}>
          {r.borrador && <Text style={s.pastillaBorrador}>Borrador</Text>}
          <Text style={s.encabezadoTexto}>{derecha}</Text>
        </View>
      </View>
      {r.borrador && <Text style={s.marcaAgua} fixed>BORRADOR</Text>}
      <View style={s.pie} fixed>
        <Text>Documento interno. Generado el {fecha(r.generado.slice(0, 10), 0)} a las {horaDe(r.generado)}{r.elaboradoPor ? ` por ${r.elaboradoPor}` : ''}.</Text>
        <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
      </View>
    </>
  );
}

function Seccion({ s, numero, titulo }) {
  return (
    <View style={s.seccion} wrap={false}>
      {numero && <Text style={s.seccionNumero}>{numero}</Text>}
      <Text style={s.seccionTitulo}>{titulo}</Text>
      <View style={s.seccionLinea} />
    </View>
  );
}

/** Un solo recuadro con todos los avisos, para que no desplacen el contenido a otra hoja. */
function Avisos({ avisos, s }) {
  if (!avisos.length) return null;
  return (
    <View style={s.avisos}>
      {avisos.map((texto) => (
        <View key={texto} style={s.aviso}>
          <View style={s.avisoPunto} />
          <Text>{texto}</Text>
        </View>
      ))}
    </View>
  );
}

/** Pastilla con el nivel alcanzado, con otro color si fue concedido. */
function Nivel({ s, v }) {
  if (!v.cuotas.length) return <Text style={s.pastillaBajo}>{v.nivel}</Text>;
  if (v.nivelCuota > v.nivelAlcanzado) return <Text style={s.pastillaConcedido}>Nivel {v.nivelCuota} concedido</Text>;
  if (!v.nivelCuota) return <Text style={s.pastillaBajo}>Bajo el nivel 1</Text>;
  return <Text style={v.nivelCuota >= 2 ? s.pastillaNivel2 : s.pastillaNivel1}>Nivel {v.nivelCuota}</Text>;
}

/** Tarjetas de cifras. La primera va en azul: es la que más importa. */
function Cifras({ s, cifras }) {
  return (
    <View style={s.cifras}>
      {cifras.map(([etiqueta, valor, detalle], i) => (
        <View key={etiqueta} style={i === 0 ? [s.cifra, s.cifraPrincipal] : s.cifra}>
          <Text style={i === 0 ? s.cifraEtiquetaInversa : s.cifraEtiqueta}>{etiqueta}</Text>
          <Text style={i === 0 ? s.cifraValorInverso : s.cifraValor}>{valor}</Text>
          {detalle && <Text style={i === 0 ? s.cifraDetalleInverso : s.cifraDetalle}>{detalle}</Text>}
        </View>
      ))}
    </View>
  );
}

/** Tabla. columnas: [{ titulo, ancho (proporción), fin, fuerte, unaLinea, valor(fila) }] */
function Tabla({ s, columnas, filas, total, banda = false, compacta = false, excluida }) {
  const celda = (col) => [s.celda, { flex: col.ancho ?? 1 }, col.fin && s.fin, col.fuerte && s.fuerte];
  return (
    <View style={compacta ? s.tablaCompacta : undefined}>
      <View style={banda ? s.tablaEncabezadoBanda : s.tablaEncabezado} fixed>
        {columnas.map((col) => <Text key={col.titulo} style={celda(col)}>{col.titulo}</Text>)}
      </View>
      {filas.map((f, i) => (
        <View key={f.id ?? f.codigo ?? i} wrap={false}
          style={[i % 2 ? s.filaCebra : s.fila, compacta && s.filaCompacta, excluida?.(f) && s.filaExcluida]}>
          {columnas.map((col) => {
            const v = col.valor(f);
            return typeof v === 'string' || typeof v === 'number'
              ? <Text key={col.titulo} style={[...celda(col), col.unaLinea && s.unaLinea]}>{v}</Text>
              : <View key={col.titulo} style={celda(col)}>{v}</View>;
          })}
        </View>
      ))}
      {total && (
        <View wrap={false}>
          <View style={s.filaTotal}>
            {columnas.map((col, i) => <Text key={col.titulo} style={celda(col)}>{i === 0 ? 'Total' : total[col.titulo] ?? ''}</Text>)}
          </View>
          <View style={s.dobleRaya} />
        </View>
      )}
    </View>
  );
}

/** La liquidación como estado: las restas con sangría, raya en el subtotal y doble raya en el total. */
function Conceptos({ s, filas }) {
  return (
    <View>
      {filas.map((f) => {
        const nombre = f.tipo === 'porcentaje' ? `${f.nombre} (${f.porcentaje} %)` : f.nombre;
        if (f.tipo === 'total') {
          return (
            <View key={f.codigo} wrap={false}>
              <View style={s.conceptoTotal}>
                <Text style={s.conceptoTotalNombre}>{nombre}</Text>
                <Text style={s.conceptoTotalValor}>{soles(f.monto)}</Text>
              </View>
              <View style={s.dobleRaya} />
            </View>
          );
        }
        if (f.tipo === 'subtotal') {
          return (
            <View key={f.codigo} style={s.conceptoSubtotal} wrap={false}>
              <Text>{nombre}</Text>
              <Text>{soles(f.monto)}</Text>
            </View>
          );
        }
        const cero = f.monto === 0;
        return (
          <View key={f.codigo} style={s.concepto} wrap={false}>
            <View style={{ flex: 1 }}>
              <Text style={[f.monto < 0 && s.conceptoResta, cero && s.conceptoCero]}>{nombre}</Text>
              {f.nota && <Text style={[s.nota, f.monto < 0 && s.conceptoResta]}>{f.nota}</Text>}
            </View>
            <Text style={cero ? s.conceptoCero : f.monto < 0 ? s.negativo : undefined}>{soles(f.monto)}</Text>
          </View>
        );
      })}
    </View>
  );
}

function Firmas({ s, firmas }) {
  return (
    <View style={s.firmas} wrap={false}>
      {firmas.map(([rol, nombre]) => (
        <View key={rol} style={s.firma}>
          <View style={s.firmaEspacio} />
          <Text style={s.firmaRol}>{rol}</Text>
          <Text style={s.firmaNombre}>{nombre || ' '}</Text>
          <Text style={s.firmaFecha}>Fecha: ____ / ____ / ________</Text>
        </View>
      ))}
    </View>
  );
}

/* ───────── Portada ───────── */

function Portada({ r, s, c, conDetalle }) {
  const ventas = r.vendedores.reduce((a, v) => a + v.cantidadVentas, 0);
  const indice = [
    ['Resumen del periodo', 'Cifras, liquidación por vendedor y cálculo del total'],
    ['Liquidación de cada vendedor', `${plural(r.vendedores.length, 'vendedor', 'vendedores')}, con espacio para su visto bueno`],
    ...(conDetalle ? [['Detalle de ventas', `${plural(ventas, 'venta', 'ventas')}, una por fila`]] : []),
  ];
  const datos = [
    ['Comisiones', soles(r.totales.comisiones)],
    ['Ventas del periodo', soles(r.totales.ventas)],
    ['Vendedores', String(r.vendedores.length)],
    ['Estado del periodo', r.periodo.estadoNombre],
    ['Fecha de emisión', `${fecha(r.generado.slice(0, 10), 0)}, ${horaDe(r.generado)}`],
    ['Elaborado por', r.elaboradoPor || 'Sin indicar'],
  ];
  return (
    <Page size="A4" style={s.portada}>
      <View style={s.portadaBanda}>
        <View style={s.portadaMarca}>
          <Marca c={c} tam={MEDIDA.marcaPortada} invertida />
          <Text style={s.portadaMarcaTexto}>RomaApp</Text>
        </View>
        <View>
          <Text style={s.portadaAntetitulo}>Periodo {r.periodo.id}</Text>
          <Text style={s.portadaTitulo}>{r.titulo}</Text>
          <Text style={s.portadaPeriodo}>{r.periodo.nombre}</Text>
          <View style={s.portadaFilete} />
        </View>
      </View>

      <View style={s.portadaCuerpo}>
        <View style={s.portadaTotal}>
          <View>
            <Text style={s.etiqueta}>{r.nombreTotal} del periodo</Text>
            <Text style={s.portadaTotalValor}>{soles(r.totales.totalAPagar)}</Text>
          </View>
          <View style={s.alFinal}>
            {r.borrador && <Text style={s.pastillaBorrador}>Borrador</Text>}
          </View>
        </View>

        <View style={s.portadaDatos}>
          {datos.map(([etq, valor]) => (
            <View key={etq} style={s.portadaDato}>
              <Text style={s.etiqueta}>{etq}</Text>
              <Text style={s.portadaDatoValor}>{valor}</Text>
            </View>
          ))}
        </View>

        <Avisos avisos={r.avisos} s={s} />

        <View style={s.bloque}>
          <Text style={s.etiqueta}>Contenido</Text>
          <View style={s.indice}>
            {indice.map(([titulo, detalle], i) => (
              <View key={titulo} style={s.indiceFila}>
                <Text style={s.indiceNumero}>{i + 1}</Text>
                <Text style={s.indiceTexto}>{titulo}</Text>
                <Text style={s.indiceDetalle}>{detalle}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      <View style={s.portadaPie}>
        <Text>Documento interno de uso exclusivo de la empresa.</Text>
        <Text>Liquidación {r.periodo.id}</Text>
      </View>
    </Page>
  );
}

/* ───────── Resumen del periodo ───────── */

/** Cuánto de las comisiones se paga, se retiene o se descuenta. */
function Reparto({ s, c, filas }) {
  const retenido = -filas.filter((f) => f.tipo === 'porcentaje').reduce((a, f) => a + f.monto, 0);
  const descuentos = -filas.filter((f) => (f.tipo === 'monto' || f.tipo === 'sobreprecio') && f.codigo !== CONCEPTO_PROVIS && f.monto < 0).reduce((a, f) => a + f.monto, 0);
  const provis = -(filas.find((f) => f.codigo === CONCEPTO_PROVIS)?.monto ?? 0);
  const paga = filas.at(-1)?.monto ?? 0;
  const partes = [['Pago', paga, c['dato-listo']], ['Tarjeta Provis', provis, c['dato-corregido']], ['Retención', retenido, c['dato-excluido']], ['Descuentos', descuentos, c['dato-negativo']]]
    .filter(([, v]) => v > 0);
  const total = partes.reduce((a, [, v]) => a + v, 0) || 1;
  return (
    <View style={s.panel}>
      <Text style={s.etiqueta}>Destino de las comisiones</Text>
      <View style={s.reparto}>
        {partes.map(([n, v, color]) => <View key={n} style={{ width: `${(v / total) * 100}%`, backgroundColor: color }} />)}
      </View>
      <View style={s.leyendaLista}>
        {partes.map(([n, v, color], i) => (
          <View key={n} style={i === partes.length - 1 ? s.datoUltimo : s.dato}>
            <View style={s.leyenda}>
              <View style={[s.leyendaPunto, { backgroundColor: color }]} />
              <Text style={s.datoEtiqueta}>{n}</Text>
            </View>
            <Text>{soles(v)} <Text style={s.nota}>{porcentajeTexto(v / total)}</Text></Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function PaginaResumen({ r, s, c }) {
  const notas = notasDelReporte(r, soles);
  const firmas = <Firmas s={s} firmas={[['Elaborado por', r.elaboradoPor], ['Revisado por', ''], ['Aprobado por', '']]} />;
  const columnas = [
    { titulo: 'Vendedor', ancho: 2.5, valor: (v) => (
      <>
        <Text style={s.fuerte}>{v.nombre}</Text>
        <Text style={s.nota}>Código {v.codigo}{v.retirado ? ', retirado' : v.desconocido ? ', sin registrar' : ''}</Text>
      </>
    ) },
    { titulo: 'Ventas', ancho: 1.25, fin: true, valor: (v) => soles(v.ventas) },
    { titulo: 'Avance', ancho: 0.95, valor: (v) => (v.avance === null ? <Text style={s.nota}>Sin avance</Text> : (
      <>
        <Text style={s.fin}>{porcentajeTexto(v.avance)}</Text>
        <View style={s.miniBarra}><View style={[s.miniRelleno, { width: `${Math.min(100, v.avance * 100)}%` }]} /></View>
      </>
    )) },
    { titulo: 'Nivel', ancho: 1.35, valor: (v) => <Nivel s={s} v={v} /> },
    { titulo: 'Comisiones', ancho: 1.15, fin: true, valor: (v) => soles(v.comisiones) },
    { titulo: r.nombreTotal, ancho: 1.2, fin: true, fuerte: true, valor: (v) => soles(v.totalAPagar) },
  ];
  return (
    <Page size="A4" style={s.pagina}>
      <Marco r={r} s={s} c={c} derecha={r.periodo.nombre} />
      <Text style={s.antetitulo}>1  Resumen del periodo</Text>
      <Text style={s.titulo}>{r.periodo.nombre}</Text>
      <Text style={s.subtitulo}>Estado del periodo: {r.periodo.estadoNombre}. {plural(r.vendedores.length, 'vendedor', 'vendedores')}.</Text>
      <Avisos avisos={r.avisos} s={s} />
      <Cifras s={s} cifras={[
        [r.nombreTotal, soles(r.totales.totalAPagar)],
        ['Comisiones', soles(r.totales.comisiones)],
        ['Ventas del periodo', soles(r.totales.ventas)],
        ['Sobreprecio sin compensar', soles(r.totales.sinCompensar), 'Se descuenta a los vendedores'],
      ]} />

      <Seccion s={s} titulo="Liquidación por vendedor" />
      <Tabla s={s} columnas={columnas} filas={r.vendedores} total={{
        Ventas: soles(r.totales.ventas), Comisiones: soles(r.totales.comisiones), [r.nombreTotal]: soles(r.totales.totalAPagar),
      }} />

      <View wrap={false}>
        <Seccion s={s} titulo="Cálculo del total" />
        <View style={s.columnas}>
          <View style={[s.columna, { flex: 1.5 }]}><Conceptos s={s} filas={r.totales.filas} /></View>
          <View style={s.columna}><Reparto s={s} c={c} filas={r.totales.filas} /></View>
        </View>
        {!notas.length && firmas}
      </View>

      {/* La lista de notas puede pasar de hoja. La última va con las firmas, para que no queden solas. */}
      {notas.map((n, i) => (
        <View key={`nota-${i + 1}`} wrap={false}>
          {i === 0 && <Seccion s={s} titulo="Notas" />}
          <View style={s.paso}>
            <View style={s.pasoCirculo}><Text style={s.pasoNumero}>{i + 1}</Text></View>
            <Text style={s.pasoTexto}>{n}</Text>
          </View>
          {i === notas.length - 1 && firmas}
        </View>
      ))}
    </Page>
  );
}

/* ───────── Página de cada vendedor ───────── */

/** Barra de avance de cuota con las marcas de cada nivel. */
function Avance({ s, v }) {
  if (!v.cuotas.length) return <Text style={[s.nota, { marginTop: 8 }]}>{v.nivel}</Text>;
  const tope = Math.max(v.ventas, v.cuotas.at(-1)) * 1.08;
  const pct = (x) => `${Math.min(100, (x / tope) * 100)}%`;
  return (
    <View>
      <View style={s.pista}>
        <View style={[s.pistaRelleno, { width: pct(v.ventas) }]} />
        {v.cuotas.map((q) => <View key={q} style={[s.pistaMarca, { left: pct(q) }]} />)}
      </View>
      <View style={s.pistaRotulos}>
        {v.cuotas.map((q, i) => <Text key={q} style={[s.pistaRotulo, { left: pct(q) }]}>N{i + 1}</Text>)}
      </View>
      <Text style={s.pistaPie}>N1 y N2 son los niveles de su cuota.</Text>
    </View>
  );
}

const valorDe = ({ valor, tipo }) => (tipo === 'soles' ? soles(valor) : tipo === 'porcentaje' ? `${numero(valor, Number.isInteger(valor) ? 0 : 2)} %` : String(valor));

/** Una operación como en una cinta de calculadora: un término por renglón, raya y resultado. */
function Cuenta({ s, cuenta }) {
  return (
    <View style={s.cuenta} wrap={false}>
      {cuenta.terminos.map((t, i) => (
        <View key={`${t.nombre}-${i + 1}`} style={s.cuentaFila}>
          <Text style={s.cuentaSigno}>{t.operador ?? ''}</Text>
          <Text style={s.cuentaNombre}>{t.nombre}</Text>
          <Text>{valorDe(t)}</Text>
        </View>
      ))}
      <View style={[s.cuentaFila, s.cuentaResultado, cuenta.final && s.cuentaFinal]}>
        <Text style={s.cuentaSigno}>=</Text>
        <Text style={s.cuentaNombre}>{cuenta.resultado.nombre}</Text>
        <Text>{valorDe(cuenta.resultado)}</Text>
      </View>
    </View>
  );
}

/** Las cuentas en dos columnas, de arriba abajo, con la misma cantidad aproximada de renglones. */
function Calculo({ s, v }) {
  const { textos, cuentas, topes } = cuentasDelVendedor(v);
  const alto = (c) => c.terminos.length + 1.6;
  const total = cuentas.reduce((a, c) => a + alto(c), 0);
  const columnas = [[], []];
  let usado = 0;
  for (const c of cuentas) {
    columnas[usado + alto(c) / 2 < total / 2 ? 0 : 1].push(c);
    usado += alto(c);
  }
  return (
    <View>
      {textos.map((t) => <Text key={t} style={s.calculoTexto}>{t}</Text>)}
      <View style={[s.columnas, s.cuentas]}>
        {columnas.map((lista, i) => (
          <View key={i ? 'derecha' : 'izquierda'} style={s.columna}>
            {lista.map((c, j) => <Cuenta key={`${c.resultado.nombre}-${j + 1}`} s={s} cuenta={c} />)}
          </View>
        ))}
      </View>
      {topes.map((a) => <Text key={a.concepto} style={s.nota}>{a.concepto}: el monto era {soles(a.ingresado)} y se descuenta el máximo, {soles(a.maximo)}.</Text>)}
    </View>
  );
}

function PaginaVendedor({ r, s, c, v, indice }) {
  const cuota = v.cuota;
  const concedido = v.nivelCuota > v.nivelAlcanzado;
  const datosCuota = [
    ['Ventas del periodo', soles(v.ventas), plural(v.cantidadVentas, 'venta', 'ventas')],
    ['Días trabajados', cuota ? `${cuota.dias} de ${cuota.diasPeriodo}${cuota.motivoDias ? ` (${cuota.motivoDias.toLowerCase()})` : ''}` : ''],
    ...v.cuotas.map((q, i) => [`Cuota nivel ${i + 1}${cuota?.proporcional ? ' (proporcional)' : ''}`, soles(q)]),
    ['Avance de cuota', v.avance === null ? v.nivel : porcentajeTexto(v.avance)],
    ...(concedido && cuota.motivoNivel ? [['Motivo del nivel', cuota.motivoNivel]] : []),
    ...(concedido && cuota.autorizadoPor ? [['Confirmado por', cuota.autorizadoPor]] : []),
  ];
  return (
    <Page size="A4" style={s.pagina}>
      <Marco r={r} s={s} c={c} derecha={r.periodo.nombre} />
      <Text style={s.antetitulo}>{indice ? `2  Liquidación del vendedor ${indice}` : 'Liquidación del vendedor'}</Text>

      <View style={s.cabeceraVendedor}>
        <View style={s.identidad}>
          <View style={s.avatar}><Text style={s.avatarTexto}>{iniciales(v.nombre)}</Text></View>
          <View style={s.columna}>
            <Text style={s.titulo}>{v.nombre}</Text>
            <Text style={s.subtitulo}>Código {v.codigo}. {r.periodo.nombre}</Text>
            <View style={s.pastillas}>
              <Nivel s={s} v={v} />
              {v.retirado && <Text style={s.pastillaBajo}>Retirado</Text>}
              {v.desconocido && <Text style={s.pastillaBajo}>Sin registrar</Text>}
            </View>
          </View>
        </View>
        <View style={s.totalVendedor}>
          <Text style={s.cifraEtiquetaInversa}>{r.nombreTotal}</Text>
          <Text style={[s.cifraValorInverso, s.cifraValorGrande]}>{soles(v.totalAPagar)}</Text>
          <Text style={s.cifraDetalleInverso}>Comisiones: {soles(v.comisiones)}</Text>
        </View>
      </View>

      <Avisos avisos={v.avisos} s={s} />

      <View style={s.columnas}>
        <View style={[s.columna, { flex: 1.15 }]}>
          <Seccion s={s} titulo="Liquidación" />
          <Conceptos s={s} filas={v.filas} />
          <View style={s.sobreprecio}>
            <Text style={s.datoEtiqueta}>Saldo de sobreprecio de todas sus ventas</Text>
            <Text style={s.datoEtiqueta}>{soles(v.sobreprecio)}</Text>
          </View>
          {v.provis?.deposito > 0 && (
            <View style={s.sobreprecio}>
              <Text style={s.datoEtiqueta}>Depósito en tarjeta Provis, aparte del total y sin retención</Text>
              <Text style={s.datoEtiqueta}>{soles(v.provis.deposito)}</Text>
            </View>
          )}
        </View>
        <View style={s.columna}>
          <Seccion s={s} titulo="Cuota" />
          <View style={s.panel}>
            {datosCuota.map(([etq, valor, extra], i) => (
              <View key={etq} style={i === datosCuota.length - 1 ? s.datoUltimo : s.dato} wrap={false}>
                <Text style={s.datoEtiqueta}>{etq}</Text>
                <View style={s.datoDerecha}>
                  <Text style={s.datoValor}>{valor}</Text>
                  {extra && <Text style={s.nota}>{extra}</Text>}
                </View>
              </View>
            ))}
            <Avance s={s} v={v} />
          </View>
        </View>
      </View>

      {/* El cálculo y las firmas van juntos: si no entran, pasan los dos y nadie firma una hoja sin cifras. */}
      <View wrap={false}>
        <Seccion s={s} titulo="Cálculo paso a paso" />
        <Calculo s={s} v={v} />
        <Firmas s={s} firmas={[['Visto bueno del vendedor', v.nombre], ['Responsable de comisiones', r.elaboradoPor]]} />
      </View>
    </Page>
  );
}

/* ───────── Detalle de ventas ───────── */

/** Lo que hay que saber de la venta en una línea: si suma, si falta revisarla y por qué no lleva comisión. */
function observacion(d) {
  if (d.excluida) return 'Excluida, no suma';
  return [d.provis && 'Venta Provis', d.sinComision, d.estado !== 'Calculada' && d.estado].filter(Boolean).join('. ');
}

function PaginasVentas({ r, s, c, v, conPortada }) {
  const anio = Number(r.periodo.hasta.slice(0, 4));
  const columnas = [
    { titulo: 'Fecha', ancho: 0.62, valor: (d) => fechaCorta(d.fecha, anio) },
    { titulo: 'Documento', ancho: 1.35, valor: (d) => `${d.tipo === 'Nota de crédito' ? 'NC ' : ''}${d.documento}` },
    { titulo: 'Producto', ancho: 3.3, unaLinea: true, valor: (d) => d.producto },
    { titulo: 'Cantidad', ancho: 0.95, fin: true, valor: (d) => cantidad(d.cantidad, d.unidad) },
    { titulo: 'Precio', ancho: 0.85, fin: true, valor: (d) => soles(d.precioVenta) },
    { titulo: 'Precio real', ancho: 0.85, fin: true, valor: (d) => soles(d.precioReal) },
    { titulo: 'Comisión por unidad', ancho: 1.05, fin: true, valor: (d) => soles(d.comisionUnidad) },
    { titulo: 'Comisión', ancho: 0.95, fin: true, fuerte: true, valor: (d) => soles(d.comision) },
    { titulo: 'Sobreprecio', ancho: 1.12, fin: true, valor: (d) => soles(d.sobreprecio) },
    { titulo: 'Observación', ancho: 2.6, unaLinea: true, valor: observacion },
  ];
  // Las excluidas cierran la lista, en gris y sin sumar.
  const bloques = trozos([...v.detalle, ...v.excluidas], VENTAS_POR_PAGINA);
  const nota = `La comisión de cada venta es la comisión por unidad multiplicada por la cantidad.${v.detalle.some((d) => d.tipo === 'Nota de crédito') ? ' NC significa nota de crédito.' : ''}`;
  return bloques.map((bloque, i) => (
    <Page key={`${v.codigo}-ventas-${i}`} size="A4" orientation="landscape" style={s.pagina}>
      <Marco r={r} s={s} c={c} derecha={`${v.nombre}. ${r.periodo.nombre}`} />
      <View style={s.cabeceraDetalle}>
        <View>
          <Text style={s.antetitulo}>{conPortada ? '3  ' : ''}Detalle de ventas</Text>
          <Text style={[s.titulo, s.tituloDetalle]}>{v.nombre}</Text>
        </View>
        <View style={s.alFinal}>
          {bloques.length > 1 && <Text style={s.nota}>Hoja {i + 1} de {bloques.length}</Text>}
          <Text style={s.nota}>{nota}</Text>
        </View>
      </View>
      <Tabla s={s} columnas={columnas} filas={bloque} banda compacta excluida={(d) => d.excluida}
        total={i === bloques.length - 1 ? { Comisión: soles(v.comisiones), Sobreprecio: soles(v.sobreprecio) } : null} />
    </Page>
  ));
}

export function DocumentoLiquidacion({ reporte: r, colores: c, conDetalle = false }) {
  const s = crearEstilos(c);
  const completo = r.vendedores.length > 1;
  const n = r.vendedores.length;
  return (
    <Document title={`${r.titulo}. ${r.periodo.nombre}`} author={r.elaboradoPor || 'RomaApp'} subject={r.titulo} language="es-PE">
      {completo && <Portada r={r} s={s} c={c} conDetalle={conDetalle} />}
      {completo && <PaginaResumen r={r} s={s} c={c} />}
      {r.vendedores.flatMap((v, i) => [
        <PaginaVendedor key={v.codigo} r={r} s={s} c={c} v={v} indice={completo ? `${i + 1} de ${n}` : null} />,
        ...(conDetalle ? PaginasVentas({ r, s, c, v, conPortada: completo }) : []),
      ])}
    </Document>
  );
}

/** Genera el PDF y devuelve un Blob. fuentes: rutas o URL de los archivos de Roboto y Source Serif. */
export async function documentoPdf({ reporte, colores, fuentes, conDetalle }) {
  registrarFuentes(fuentes);
  return pdf(<DocumentoLiquidacion reporte={reporte} colores={colores} conDetalle={conDetalle} />).toBlob();
}

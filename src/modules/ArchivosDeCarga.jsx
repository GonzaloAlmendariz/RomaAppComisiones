// Lo que la carga de ventas dice de sus archivos: cuáles se eligieron, qué columnas no se reconocen y qué filas no se
// pudieron leer.

import { useState } from 'react';
import { descartarFila } from '../domain/filasPendientes.js';
import { DATO_DE_COLUMNA } from '../domain/sieerp.js';
import { enLista, fechaCorta, nombrePropio, numero, plural } from '../lib/formato.js';
import { useDatos } from '../store/DatosContext.jsx';
import { registrar, todos } from '../store/mutators.js';
import { Banner, CampoSelect } from '../ui/formulario.jsx';
import { Boton, Region } from '../ui/ui.jsx';

const TOPE_ERRORES = 40;
const TOPE_NOMBRES = 3;

/** Los archivos elegidos, con sus vendedores y ventas. El que no se puede leer se señala y no detiene a los demás. */
export function ListaArchivos({ archivos, leido, onQuitar }) {
  const fallas = new Map((leido.fallas ?? []).map((f) => [f.archivo, f.mensaje]));
  const de = (nombre) => (leido.tablas ?? []).filter((t) => t.archivo === nombre);
  const legibles = archivos.filter((a) => !fallas.has(a.name)).length;
  return (
    <section aria-label="Archivos elegidos" data-recorrido="carga-archivos">
      <p className="nota">{legibles === archivos.length ? `${archivos.length} archivos se cargan juntos.` : legibles ? `${legibles === 1 ? 'Se carga 1' : `Se cargan ${legibles}`} de ${archivos.length} archivos.` : 'Ningún archivo se pudo leer.'} Para sumar otro, elígelo arriba.</p>
      <table className="tabla-cambios">
        <thead><tr><th scope="col">Archivo</th><th scope="col">Vendedores</th><th scope="col" className="fin">Ventas</th><th scope="col"><span className="solo-lectores">Quitar</span></th></tr></thead>
        <tbody>
          {archivos.map(({ name }) => {
            const vendedores = [...new Set(de(name).flatMap((t) => t.vendedores ?? []))].map((v) => nombrePropio(v));
            return (
              <tr key={name}>
                <td><strong className="celda-archivo">{name}</strong></td>
                {fallas.has(name)
                  ? <td colSpan={2}><span className="error">No se carga. {fallas.get(name)}</span></td>
                  : <><td>{vendedores.length > TOPE_NOMBRES ? plural(vendedores.length, 'vendedor', 'vendedores') : enLista(vendedores)}</td><td className="fin">{numero(de(name).reduce((n, t) => n + t.ventas, 0), 0)}</td></>}
                <td className="fin"><Boton variante="fantasma" aria-label={`Quitar ${name}`} onClick={() => onQuitar(name)}>Quitar</Boton></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** Pregunta qué columna trae cada dato que falta. La respuesta se recuerda al cargar el archivo. */
export function ColumnasPropias({ porReconocer: { faltan, libres, propuesta }, onUsar }) {
  const [elegidas, setElegidas] = useState(propuesta);
  const completas = faltan.every((c) => elegidas[c]) && new Set(faltan.map((c) => elegidas[c])).size === faltan.length;
  const propuestas = Object.keys(propuesta).length;
  return (
    <section className="formulario-panel" aria-label="Columnas por reconocer" data-recorrido="carga-columnas">
      <Banner>
        <strong>{faltan.length === 1 ? 'Una columna tiene un nombre' : `${faltan.length} columnas tienen un nombre`} que la app no conoce.</strong> Elige cuál trae cada dato. {propuestas > 0 && 'Las que ya figuran se proponen por su contenido. '}La app lo recuerda para los archivos siguientes.
      </Banner>
      {faltan.map((c) => (
        <CampoSelect key={c} etiqueta={`Columna con ${DATO_DE_COLUMNA[c]}`} valor={elegidas[c] ?? ''} onCambio={(v) => setElegidas((e) => ({ ...e, [c]: v }))}
          opciones={[['', 'Elige una columna'], ...libres.map((l) => [l.nombre, `${l.nombre}${l.ejemplos.length ? `, por ejemplo ${l.ejemplos.join(', ')}` : ''}`])]} />
      ))}
      <div className="formulario__acciones">
        <Boton variante="primario" disabled={!completas} motivo="Elige una columna distinta para cada dato" onClick={() => onUsar(Object.fromEntries(faltan.map((c) => [elegidas[c], c])))}>Usar estas columnas</Boton>
      </div>
      <p className="nota">Si el archivo no trae ese dato, descárgalo otra vez de SIEERP.</p>
    </section>
  );
}

/** Cada dato ilegible, con su celda y cómo corregirlo. */
export function TablaErrores({ errores }) {
  return (
    <>
      <table className="tabla-cambios">
        <thead><tr><th scope="col">Celda</th><th scope="col">Columna</th><th scope="col">Motivo y corrección</th></tr></thead>
        <tbody>
          {errores.slice(0, TOPE_ERRORES).map((e) => (
            <tr key={`${e.lugar}-${e.fila}-${e.columna}`}><td><span className="celda-doble"><span>{e.celda ?? `Fila ${e.fila}`}</span>{e.lugar && <span className="nota">{e.lugar}</span>}</span></td><td>{e.columna}</td><td>{e.mensaje}</td></tr>
          ))}
        </tbody>
      </table>
      {errores.length > TOPE_ERRORES && <p className="nota">Y {plural(errores.length - TOPE_ERRORES, 'dato más', 'datos más')}.</p>}
    </>
  );
}

const enTabla = (filas) => filas.flatMap((f) => f.datos.map((d) => ({ ...d, lugar: f.archivo, fila: f.fila })));

/** Las filas dañadas del archivo que se compara: las del periodo quedan pendientes y las demás solo se mencionan. */
export function FilasDanadas({ filas: { quedan, yaCargadas, deOtros, descartadas } }) {
  const suyas = [...quedan.values()].flat();
  return (
    <>
      {suyas.length > 0 && (
        <section className="formulario-panel" aria-label="Filas que no se entienden" data-recorrido="carga-filas">
          <Banner><strong>{plural(suyas.length, 'fila tiene un dato que no se entiende y queda pendiente', 'filas tienen datos que no se entienden y quedan pendientes')}.</strong> Las demás ventas se cargan. Corrige {suyas.length === 1 ? 'la celda' : 'las celdas'} en el Excel y vuelve a elegirlo cuando puedas.</Banner>
          <TablaErrores errores={enTabla(suyas)} />
        </section>
      )}
      {deOtros.length > 0 && <p className="nota">{plural(deOtros.length, 'fila dañada es de un periodo que no se carga', 'filas dañadas son de periodos que no se cargan')}. No hace falta corregirla{deOtros.length === 1 ? '' : 's'} ahora.</p>}
      {yaCargadas.length > 0 && (
        <details className="detalle-plegable">
          <summary>{plural(yaCargadas.length, 'venta ya cargada tiene un dato que no se entiende', 'ventas ya cargadas tienen datos que no se entienden')}</summary>
          <p className="nota">{yaCargadas.length === 1 ? 'Conserva los datos' : 'Conservan los datos'} de una carga anterior y {yaCargadas.length === 1 ? 'sigue' : 'siguen'} contando. Corrige {yaCargadas.length === 1 ? 'la celda' : 'las celdas'} si algo cambió en SIEERP.</p>
          <TablaErrores errores={enTabla(yaCargadas)} />
        </details>
      )}
      {descartadas.length > 0 && <p className="nota">{plural(descartadas.length, 'fila dañada sigue descartada', 'filas dañadas siguen descartadas')}, como decidiste antes.</p>}
    </>
  );
}

/** Las ventas que esperan una corrección en el Excel, hasta que llegan bien o se descartan. */
export function FilasPendientes({ periodo }) {
  const { mutate } = useDatos();
  const filas = periodo.filasPendientes ?? [];
  if (!filas.length || periodo.estado === 'cerrado') return null;
  const nombre = ({ serie, numero: n }) => ([serie, n].filter(Boolean).join('-') || 'Sin documento');
  return (
    <Region titulo="Ventas sin cargar por un dato dañado" data-recorrido="filas-pendientes"
      subtitulo={`${filas.length === 1 ? 'Esta venta todavía no cuenta' : `Estas ${filas.length} ventas todavía no cuentan`} en ninguna comisión. Corrige la celda en el Excel y vuelve a cargarlo, o descarta la fila si no es una venta.`}>
      <table className="tabla-cambios">
        <thead><tr><th scope="col">Venta</th><th scope="col">Dato por corregir</th><th scope="col"><span className="solo-lectores">Descartar</span></th></tr></thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <td><span className="celda-doble"><strong>{f.venta.descripcion || f.venta.codigoProducto || 'Sin producto'}</strong>
                <span className="nota">{[nombre(f.venta), f.venta.fecha && fechaCorta(f.venta.fecha), nombrePropio(f.venta.nombreVendedor) || f.venta.codigoVendedor].filter(Boolean).join(', ')}</span></span></td>
              <td>{f.datos.map((d) => <span key={d.celda} className="celda-doble"><span>{d.mensaje}</span><span className="nota">{d.columna}, {d.celda}{f.archivo && `, ${f.archivo}`}</span></span>)}</td>
              <td className="fin"><Boton aria-label={`Descartar ${nombre(f.venta)}`} onClick={() => mutate(todos(descartarFila(periodo.id, f.id), registrar({ accion: 'descartar-fila', periodo: periodo.id, documento: nombre(f.venta) })), { mensaje: `Descartaste la fila de ${nombre(f.venta)}.` })}>Descartar</Boton></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Region>
  );
}

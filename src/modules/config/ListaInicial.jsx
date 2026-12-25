import { useEffect, useMemo, useRef, useState } from 'react';
import { completarLista } from '../../domain/listaInicial.js';
import { fecha, numero, plural, soles } from '../../lib/formato.js';
import { useAnotarFalla, useConservarExcel, useDatos } from '../../store/DatosContext.jsx';
import { reemplazarProductos, registrar, todos } from '../../store/mutators.js';
import { ACEPTA_EXCEL, PanelLateral, ZonaArchivo } from '../../ui/formulario.jsx';
import { Boton } from '../../ui/ui.jsx';

const MUESTRA = 40;
const comision = (v) => (v === null ? 'Sin dato' : soles(v));

function leerEnSegundoPlano(file, alTerminar) {
  const w = new Worker(new URL('../../lib/lista-inicial.worker.js', import.meta.url), { type: 'module' });
  const terminar = (r) => { w.terminate(); alTerminar(r); };
  w.onmessage = (e) => terminar(e.data);
  w.onerror = () => terminar({ productos: [], error: 'No se pudo leer el archivo. Vuelve a elegirlo.' });
  w.postMessage(file);
  return () => w.terminate();
}

/** Completa la lista de precios del periodo con los precios y comisiones del Excel de comisiones. */
export function ListaInicial({ abierto, onCerrar, periodo, productos }) {
  const { mutate } = useDatos();
  const [archivo, setArchivo] = useState('');
  const [leido, setLeido] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
  useAnotarFalla(leido?.error ? 'Excel de comisiones: no se pudo leer' : null);
  const cancelar = useRef(null);
  const original = useRef(null);
  const conservarExcel = useConservarExcel();
  useEffect(() => () => cancelar.current?.(), []);

  const leer = (file) => {
    if (!file) return;
    cancelar.current?.();
    original.current = file;
    setArchivo(file.name);
    setLeido(null);
    setLeyendo(true);
    cancelar.current = leerEnSegundoPlano(file, (r) => { setLeido(r); setLeyendo(false); });
  };

  const resultado = useMemo(() => (leido && !leido.error ? completarLista(productos, leido.productos) : null), [leido, productos]);
  const cambian = resultado ? resultado.nuevos.length + resultado.completados : 0;
  const porConfirmar = resultado ? resultado.productos.filter((p) => p.porConfirmar).length : 0;

  const aplicar = () => {
    mutate(todos(reemplazarProductos(periodo.id, resultado.productos), registrar({ accion: 'lista-inicial', periodo: periodo.id, archivo, nuevos: resultado.nuevos.length })),
      { mensaje: `Completaste la lista de precios: ${plural(cambian, 'producto', 'productos')}.` });
    conservarExcel([periodo], original.current);
    onCerrar();
  };

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar} ancho="amplio" titulo="Completar la lista de precios"
      pie={(
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" onClick={aplicar} disabled={!cambian}
            motivo={leyendo ? 'Leyendo el archivo' : resultado ? 'La lista ya tiene todos los productos' : 'Falta elegir el archivo'}>
            {cambian ? `Agregar ${plural(cambian, 'producto', 'productos')}` : 'Agregar productos'}
          </Boton>
        </>
      )}>
      <div className="formulario-panel" data-recorrido="lista-inicial" aria-busy={leyendo}>
        <p>Se toman el último precio y la última comisión de cada producto en el Excel de comisiones. Los datos que ya están en la lista no se reemplazan.</p>
        <ZonaArchivo accept={ACEPTA_EXCEL} lista={Boolean(resultado)} onArchivo={leer} titulo={leyendo ? 'Leyendo el archivo' : archivo || 'Elige o arrastra el Excel de comisiones'}
          detalle={resultado ? `${plural(leido.ventas, 'venta', 'ventas')} del ${fecha(leido.desde)} al ${fecha(leido.hasta)}` : 'Es el archivo con una hoja por vendedor. La lectura puede tardar unos segundos'} />
        {leido?.error && <p className="error" role="alert">{leido.error}</p>}

        {resultado && (
          <>
            <div className="resumen-cambios">
              <div><strong>{numero(resultado.nuevos.length, 0)}</strong><span>Nuevos</span></div>
              <div><strong>{numero(resultado.completados, 0)}</strong><span>Completados</span></div>
              <div><strong>{numero(resultado.sinCambio, 0)}</strong><span>Sin cambios</span></div>
              <div className={porConfirmar ? 'resumen-cambios--alerta' : ''}><strong>{numero(porConfirmar, 0)}</strong><span>Por confirmar</span></div>
            </div>
            {porConfirmar > 0 && (
              <p>Un producto queda por confirmar si se vendió menos de 3 veces en su último periodo, si sus ventas tienen montos distintos o si no se sabe cuánto paga con el nivel 1. La comisión de las ventas marcadas PR se guarda como comisión Provis. Se encuentran con el filtro &quot;Por confirmar&quot;.</p>
            )}
            {resultado.nuevos.length > 0 && (
              <section aria-label="Productos nuevos">
                <h3 className="seccion-form__titulo">Productos nuevos</h3>
                <table className="tabla-cambios">
                  <thead><tr><th scope="col">Producto</th><th scope="col" className="fin">Precio público</th><th scope="col" className="fin">Comisión 1</th><th scope="col" className="fin">Comisión 2</th></tr></thead>
                  <tbody>
                    {resultado.nuevos.slice(0, MUESTRA).map((p) => (
                      <tr key={p.codigo}>
                        <td className="tabla-cambios__producto"><strong>{p.descripcion}</strong><span className="nota">Código {p.codigo}{p.porConfirmar ? ', por confirmar' : ''}</span></td>
                        <td className="fin">{soles(p.precioBase)}</td>
                        {p.sinComision ? <td className="fin" colSpan={2}>No paga</td> : <><td className="fin">{comision(p.comision1)}</td><td className="fin">{comision(p.comision2)}</td></>}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {resultado.nuevos.length > MUESTRA && <p className="nota">Y {plural(resultado.nuevos.length - MUESTRA, 'producto más', 'productos más')}.</p>}
              </section>
            )}
          </>
        )}
      </div>
    </PanelLateral>
  );
}

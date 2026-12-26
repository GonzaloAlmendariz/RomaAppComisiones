import { useEffect, useMemo, useRef, useState } from 'react';
import { completarLista } from '../../domain/listaInicial.js';
import { productosDelPeriodo } from '../../domain/listasPrecios.js';
import { nombrePeriodo } from '../../domain/periodo.js';
import { fecha, numero, plural, soles } from '../../lib/formato.js';
import { useAnotarFalla, useConservarExcel, useDatos } from '../../store/DatosContext.jsx';
import { reemplazarProductos, registrar, todos } from '../../store/mutators.js';
import { IconInfo } from '../../lib/icons.js';
import { ACEPTA_EXCEL, Banner, Casillas, PanelLateral, ZonaArchivo } from '../../ui/formulario.jsx';
import { Boton } from '../../ui/ui.jsx';

const MUESTRA = 40;
const cuantos = (r) => (r ? r.nuevos.length + r.completados : 0);
const comision = (v) => (v === null ? 'Sin dato' : soles(v));

function leerEnSegundoPlano(file, periodos, alTerminar) {
  const w = new Worker(new URL('../../lib/lista-inicial.worker.js', import.meta.url), { type: 'module' });
  const terminar = (r) => { w.terminate(); alTerminar(r); };
  w.onmessage = (e) => terminar(e.data);
  w.onerror = () => terminar({ error: 'No se pudo leer el archivo. Vuelve a elegirlo.' });
  w.postMessage({ file, periodos: periodos.map(({ id, hasta }) => ({ id, hasta })) });
  return () => w.terminate();
}

const enPeriodo = (p) => nombrePeriodo(p).replace(/^D/, 'd');

/**
 * Completa la lista de precios del periodo con los precios y comisiones del Excel de comisiones, y la de los
 * otros periodos sin cerrar a los que también les faltan. Cada uno usa las ventas hasta su último día.
 * @param onListaDePrecios (archivo) se eligió una lista de precios: se sigue en el panel que las aplica
 */
export function ListaInicial({ abierto, onCerrar, periodo, productos, archivoElegido = null, onListaDePrecios }) {
  const { datos, mutate } = useDatos();
  const [archivo, setArchivo] = useState('');
  const [listas, setListas] = useState(null);
  const [error, setError] = useState('');
  const [sinCompletar, setSinCompletar] = useState([]);
  const [leyendo, setLeyendo] = useState(false);
  const leido = listas?.[periodo.id];
  const falla = error || leido?.error;
  useAnotarFalla(falla ? 'Excel de comisiones: no se pudo leer' : null);
  const cancelar = useRef(null);
  const original = useRef(null);
  const conservarExcel = useConservarExcel();

  const otros = datos.periodos.filter((p) => p.id !== periodo.id && p.estado !== 'cerrado');

  const leer = (file) => {
    if (!file) return;
    cancelar.current?.();
    original.current = file;
    setArchivo(file.name);
    setListas(null);
    setError('');
    setSinCompletar([]);
    setLeyendo(true);
    cancelar.current = leerEnSegundoPlano(file, [periodo, ...otros], (r) => {
      if (r.esListaDePrecios) { onListaDePrecios(file); return; }
      setListas(r.listas ?? null);
      setError(r.error ?? '');
      setLeyendo(false);
    });
  };
  useEffect(() => {
    if (abierto && archivoElegido) leer(archivoElegido);
    return () => cancelar.current?.();
  }, []);

  const resultado = useMemo(() => (leido && !leido.error ? completarLista(productos, leido.productos) : null), [leido, productos]);
  const enOtros = useMemo(() => (listas ? otros.filter((p) => listas[p.id]?.productos.length)
    .map((p) => ({ periodo: p, resultado: completarLista(productosDelPeriodo(datos, p), listas[p.id].productos) }))
    .filter((x) => cuantos(x.resultado)) : []), [listas, datos, periodo.id]);
  const porAplicar = [...(cuantos(resultado) ? [{ periodo, resultado }] : []), ...enOtros.filter((x) => !sinCompletar.includes(x.periodo.id))];
  const cambian = cuantos(porAplicar[0]?.resultado);
  const porConfirmar = resultado ? resultado.productos.filter((p) => p.porConfirmar).length : 0;

  const aplicar = () => {
    mutate(todos(...porAplicar.flatMap(({ periodo: p, resultado: r }) => [reemplazarProductos(p.id, r.productos), registrar({ accion: 'lista-inicial', periodo: p.id, archivo, nuevos: r.nuevos.length })])),
      { mensaje: porAplicar.length > 1 ? `Completaste la lista de precios de ${porAplicar.length} periodos.` : `Completaste la lista de precios: ${plural(cambian, 'producto', 'productos')}.` });
    conservarExcel(porAplicar.map((x) => x.periodo), original.current);
    onCerrar();
  };

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar} ancho="amplio" titulo="Completar con el Excel de comisiones"
      pie={(
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" onClick={aplicar} disabled={!cambian}
            motivo={leyendo ? 'Leyendo el archivo' : resultado ? 'La lista ya tiene todos los productos' : falla ? 'El archivo no sirve para este periodo' : 'Falta elegir el archivo'}>
            {porAplicar.length > 1 ? `Agregar productos en ${porAplicar.length} periodos` : cambian ? `Agregar ${plural(cambian, 'producto', 'productos')}` : 'Agregar productos'}
          </Boton>
        </>
      )}>
      <div className="formulario-panel" data-recorrido="lista-inicial" aria-busy={leyendo}>
        {archivoElegido?.name === archivo && <Banner tono="info" icono={IconInfo}><strong>El archivo es el Excel de comisiones.</strong> Se abrió aquí, donde corresponde, para completar los datos que faltan.</Banner>}
        <p>Se toman el último precio y la última comisión de cada producto en el Excel de comisiones, sin contar las ventas posteriores al {fecha(periodo.hasta)}. Los datos que ya están en la lista no se reemplazan.</p>
        <ZonaArchivo accept={ACEPTA_EXCEL} lista={Boolean(resultado)} onArchivo={leer} titulo={leyendo ? 'Leyendo el archivo' : archivo || 'Elige o arrastra el Excel de comisiones'}
          detalle={resultado ? `${plural(leido.ventas, 'venta', 'ventas')} del ${fecha(leido.desde)} al ${fecha(leido.hasta)}` : 'Es el archivo con una hoja por vendedor. La lectura puede tardar unos segundos'} />
        {falla && <p className="error" role="alert">{falla}</p>}
        {enOtros.length > 0 && (
          <Casillas etiqueta={enOtros.length === 1 ? 'A otro periodo sin cerrar también le faltan datos' : 'A otros periodos sin cerrar también les faltan datos'}
            elegidas={enOtros.map((x) => x.periodo.id).filter((id) => !sinCompletar.includes(id))}
            onCambio={(id, si) => setSinCompletar((xs) => (si ? xs.filter((x) => x !== id) : [...xs, id]))}
            opciones={enOtros.map((x) => ({ id: x.periodo.id, nombre: `Completar el periodo ${enPeriodo(x.periodo)}`, detalle: `${plural(cuantos(x.resultado), 'producto', 'productos')}, con los precios de sus propias fechas` }))} />
        )}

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

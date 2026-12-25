import { useMemo, useRef, useState } from 'react';
import { aplicarListaPrecios, compararListas, datosDelComunicado, fechaDeVigencia, leerHojasDePrecios, paquetesConLista, preciosEnFecha, resumenCambios } from '../../domain/listasPrecios.js';
import { FORMATOS } from '../../domain/formatos.js';
import { fechaEnPeriodo, nombrePeriodo } from '../../domain/periodo.js';
import { fecha, plural, soles } from '../../lib/formato.js';
import { useAnotarFalla, useConservarExcel, useDatos, usePeriodo } from '../../store/DatosContext.jsx';
import { reemplazarProductos, registrar, todos } from '../../store/mutators.js';
import { ACEPTA_EXCEL, Banner, CampoFecha, CampoTexto, Interruptor, PanelLateral, Segmentado, ZonaArchivo } from '../../ui/formulario.jsx';
import { Boton } from '../../ui/ui.jsx';
import { BotonPlantilla, FormatoArchivo } from '../FormatoArchivo.jsx';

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

/** Actualiza la lista de precios del periodo con el archivo que envía logística. */
export function ActualizarLista({ abierto, onCerrar, periodo, productos }) {
  const { mutate } = useDatos();
  const { calculo } = usePeriodo();
  const [archivo, setArchivo] = useState(null);
  const [lista, setLista] = useState(null);
  const [error, setError] = useState('');
  useAnotarFalla(error ? 'Lista de precios: no se pudo leer' : null);
  const [vaciaNoPaga, setVaciaNoPaga] = useState(true);
  const [filaElegida, setFilaElegida] = useState({}); // de un producto repetido: { [primera fila]: fila que rige }
  const original = useRef(null);
  const conservarExcel = useConservarExcel();
  const lectura = useRef(0); // si se elige otro archivo mientras se lee uno, vale el último
  const [leyendo, setLeyendo] = useState(false);
  const [nombre, setNombre] = useState('');
  const [desde, setDesde] = useState(periodo.desde);
  // Lo que dice el comunicado: número, lista que reemplaza y fecha desde la que rige.
  const [comunicado, setComunicado] = useState(null);
  const fechaValida = Boolean(desde) && fechaEnPeriodo(desde, periodo);
  const vigente = fechaValida ? desde : periodo.desde;
  const conFecha = vigente > periodo.desde;

  const leer = async (file) => {
    if (!file) return;
    setError('');
    setLista(null);
    setVaciaNoPaga(true);
    setFilaElegida({});
    original.current = file;
    setArchivo(file.name);
    if (!/\.xlsx$/i.test(file.name)) { setError('El archivo debe ser un Excel con extensión .xlsx. Si es .xls, ábrelo en Excel y guárdalo como .xlsx.'); return; }
    const turno = lectura.current += 1;
    setLeyendo(true);
    try {
      const { leerLibro } = await import('../../lib/libro.js');
      const l = leerHojasDePrecios(await leerLibro(file, (await import('read-excel-file/browser')).default));
      if (turno !== lectura.current) return;
      if (!l.items.length && !l.repetidos?.length) setError(l.errores[0]?.mensaje ?? 'No se encontraron productos con precio en el archivo.');
      else {
        const c = datosDelComunicado([l.titulo, ...l.detalle], file.name);
        const vigente = fechaDeVigencia(c.vigente, periodo);
        setLista(l);
        setComunicado({ ...c, fecha: vigente });
        setNombre(c.numero ? `Lista ${c.numero}` : l.titulo);
        // Sin una fecha clara se pregunta: aplicarla a todo el periodo cambiaría ventas anteriores a la lista.
        setDesde(!vigente ? '' : vigente > periodo.desde ? vigente : periodo.desde);
      }
    } catch {
      if (turno === lectura.current) setError('No se pudo leer el archivo. Revisa que sea el Excel de la lista de precios.');
    } finally {
      if (turno === lectura.current) setLeyendo(false);
    }
  };

  const origen = nombre.trim() || lista?.titulo || '';
  // La lista con las filas que se eligieron de los productos repetidos.
  const elegida = useMemo(() => lista && { ...lista, items: [...lista.items, ...lista.repetidos.flatMap((g) => g.filter((it) => String(it.fila) === filaElegida[g[0].fila]))] }, [lista, filaElegida]);
  const vacias = elegida?.items.filter((it) => it.comisionVacia).length ?? 0;
  const resultado = useMemo(
    () => (elegida ? aplicarListaPrecios(productos, elegida, { origen, desde: vigente, inicioPeriodo: periodo.desde, vaciaNoPaga }) : null),
    [elegida, productos, origen, vigente, periodo.desde, vaciaNoPaga],
  );
  // Se compara lo que regía en la fecha de vigencia con lo que regirá desde ella.
  const diferencias = useMemo(() => {
    if (!resultado) return null;
    const en = (lista) => lista.map((p) => preciosEnFecha(p, vigente));
    return compararListas(en(productos), en(resultado.productos));
  }, [resultado, productos, vigente]);
  const paquetes = resultado && paquetesConLista(periodo.paquetes, resultado, { origen, desde: vigente });
  const cambianPaquetes = Boolean(paquetes) && JSON.stringify(paquetes) !== JSON.stringify(periodo.paquetes ?? []);
  const hayCambios = fechaValida && Boolean(diferencias && (diferencias.cambios.length || diferencias.nuevos.length || cambianPaquetes));

  const aplicar = () => {
    if (!hayCambios) return;
    const pasos = [reemplazarProductos(periodo.id, resultado.productos, paquetes)];
    pasos.push(registrar({ accion: 'aplicar-lista-precios', periodo: periodo.id, lista: origen, desde: vigente, archivo }));
    mutate(todos(...pasos), {
      mensaje: `Aplicaste ${origen}${conFecha ? ` desde el ${fecha(vigente)}` : ''}: ${resumenCambios({ cambios: diferencias.cambios.length, nuevos: diferencias.nuevos.length })}.`,
      pagos: { periodo, calculo },
    });
    conservarExcel([periodo], original.current);
    onCerrar();
  };

  const cambiosVisibles = diferencias ? diferencias.cambios.slice(0, 60) : [];

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar} hayCambios={Boolean(lista)} ancho="amplio"
      antetitulo={`Periodo del ${nombrePeriodo(periodo).replace(/^Del /, '')}`} titulo="Actualizar la lista de precios"
      pie={(
        <>
          <Boton onClick={onCerrar}>Cancelar</Boton>
          <Boton variante="primario" onClick={aplicar} disabled={!hayCambios}
            motivo={!lista ? 'Primero elige el archivo' : !desde ? 'Falta la fecha desde la que rige' : !fechaValida ? 'La fecha debe estar dentro del periodo' : 'El archivo no tiene cambios'}>
            {conFecha ? `Aplicar desde el ${fecha(vigente)}` : 'Aplicar a este periodo'}
          </Boton>
        </>
      )}>
      <div className="formulario-panel" data-recorrido="lista-archivo">
        <ZonaArchivo accept={ACEPTA_EXCEL} lista={Boolean(lista)} onArchivo={leer}
          titulo={leyendo ? 'Leyendo el archivo' : archivo ? archivo : 'Elige o arrastra el Excel que envió logística'}
          detalle={archivo ? 'Haz clic para elegir otro archivo' : 'Por ejemplo, el comunicado con la lista de un proveedor'} />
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
              <CampoTexto etiqueta="Nombre de la lista" valor={nombre} onCambio={setNombre} placeholder="Lista 53" maxLength={60} />
              <CampoFecha etiqueta="Rige desde" valor={desde} onCambio={setDesde} min={periodo.desde} max={periodo.hasta}
                error={fechaValida || !desde ? undefined : desde > periodo.hasta
                  ? `Rige después de este periodo. Aplícala en el periodo siguiente o elige una fecha hasta el ${fecha(periodo.hasta)}.`
                  : `Elige una fecha del ${fecha(periodo.desde)} al ${fecha(periodo.hasta)}.`} />
            </div>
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

            <div className="resumen-cambios">
              <div><strong>{diferencias.cambios.length}</strong><span>Con cambios</span></div>
              <div><strong>{diferencias.nuevos.length}</strong><span>Nuevos</span></div>
              <div><strong>{diferencias.sinCambio}</strong><span>Sin cambios</span></div>
              <div className={resultado.sinEmparejar.length ? 'resumen-cambios--alerta' : ''}>
                <strong>{resultado.sinEmparejar.length}</strong><span>Sin identificar</span>
              </div>
            </div>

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
                <p className="nota">Sus precios valen dentro del paquete, y no como precio de cada producto. Las ventas a esos precios quedan por revisar si están por debajo del precio mínimo de la lista.</p>
                <ul>{lista.promociones.map((p) => (
                  <li key={`${p.titulo}-${p.filas[0].fila}`}><strong>{p.titulo}</strong>{p.motivo && <span className="nota"> {p.motivo}</span>}
                    <ul>{p.filas.map((f) => <li key={f.fila}>{f.descripcion} <span className="nota">{f.codigo ? `Código ${f.codigo}, ` : ''}precio público {soles(f.p3)}, fila {f.fila}</span></li>)}</ul>
                  </li>
                ))}</ul>
              </details>
            )}

            {cambiosVisibles.length > 0 && (
              <section aria-label="Productos con cambios">
                <h3 className="seccion-form__titulo">Productos con cambios</h3>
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
              </section>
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

            {fechaValida && !hayCambios && <p className="estado-ok">La lista del periodo ya tiene los precios de este archivo.</p>}
          </>
        )}
      </div>
    </PanelLateral>
  );
}

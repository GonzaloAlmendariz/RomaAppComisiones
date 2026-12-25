import { useMemo, useRef, useState } from 'react';
import { CONCEPTO_PROVIS, esAjuste } from '../domain/reglas.js';
import { useNavigate } from 'react-router-dom';
import { leerPegado, revisarFila } from '../domain/registro.js';
import { nombreTotal } from '../domain/calculo.js';
import { ESPERA_CAUSA } from '../lib/movimiento.js';
import { montoSinSimbolo, nombrePropio, numero, plural, soles } from '../lib/formato.js';
import { useDatos } from '../store/DatosContext.jsx';
import { fijarCuotas, fijarMonto, registrar, todos } from '../store/mutators.js';
import { useTextosSinGuardar } from '../store/useBorrador.js';
import { usePerfil } from '../store/PerfilContext.jsx';
import { IconVendedor } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { CuotasPorConfirmar, SaldosPorDescontar } from './porConfirmar.jsx';
import { Boton, CifraAnimada, EmptyState, Region } from '../ui/ui.jsx';
import { BotonFormato, BotonPlantilla, PanelFormato } from './FormatoArchivo.jsx';

const clave = (codigo, columna) => `${codigo}|${columna}`;
const aTexto = (c) => (c === null || c === undefined ? '' : numero(c / 100, c % 100 ? 2 : 0));

/** «Descuento por celular» → «Celular»: el grupo de la columna ya dice que se resta. */
const enColumna = (nombre) => { const t = nombre.replace(/^Descuento por /, '').replace(/ u otros gastos$/, ' y otros').replace(/^Saldo en contra del periodo anterior$/, 'Saldo anterior').replace(/ de otro periodo$/, ''); return t.charAt(0).toUpperCase() + t.slice(1); };

/**
 * Cuotas y descuentos de todos los vendedores en una sola tabla, como en el Excel.
 * Cada celda se guarda al salir de ella. Un monto que no se entiende se queda en su celda, marcado y sin guardar.
 */
export function MontosVendedores({ periodo, calculo }) {
  const { datos, mutate } = useDatos();
  const { perfil } = usePerfil();
  const navegar = useNavigate();
  const [borrador, setBorrador] = useTextosSinGuardar({ tipo: 'montos', periodo: periodo.id, id: 'tabla' }); // { «código|columna»: texto }
  const [activa, setActiva] = useState(null);
  const [aviso, setAviso] = useState('');
  const [formato, setFormato] = useState(null);
  const tabla = useRef(null);
  const cerrado = periodo.estado === 'cerrado';

  const grupos = useMemo(() => {
    const montos = periodo.config.conceptos.filter((c) => c.tipo === 'monto' && !esAjuste(c.codigo)).map((c) => ({ id: c.codigo, nombre: c.nombre, corto: enColumna(c.nombre), signo: c.signo ?? 1, maximo: c.maximo }));
    return [
      { nombre: 'Cuota del periodo completo', columnas: [{ id: 'cuota1', nombre: 'Cuota nivel 1', corto: 'Nivel 1' }, { id: 'cuota2', nombre: 'Cuota nivel 2', corto: 'Nivel 2' }] },
      { nombre: 'Descuentos', columnas: montos.filter((c) => c.signo === -1) },
      { nombre: 'Montos a favor', columnas: montos.filter((c) => c.signo !== -1) },
    ].filter((g) => g.columnas.length);
  }, [periodo.config.conceptos]);
  const columnas = useMemo(() => grupos.flatMap((g) => g.columnas), [grupos]);
  const maximos = useMemo(() => Object.fromEntries(columnas.filter((c) => c.maximo).map((c) => [c.id, c.maximo])), [columnas]);

  const filas = useMemo(() => {
    const liquidaciones = new Map(calculo.liquidaciones.map((l) => [l.codigoVendedor, l]));
    const m = new Map(datos.vendedores.filter((v) => v.estado !== 'retirado' || liquidaciones.has(v.codigo)).map((v) => [v.codigo, v.nombre]));
    calculo.liquidaciones.forEach((l) => { if (!m.has(l.codigoVendedor)) m.set(l.codigoVendedor, nombrePropio(l.vendedor.nombre)); });
    return [...m].map(([codigo, nombre]) => {
      const cuotas = periodo.config.cuotas[codigo] ?? [];
      const c = liquidaciones.get(codigo)?.cuota;
      return { codigo, nombre, sinCuota: Boolean(c?.sinCuota), dias: c?.proporcional ? `${c.dias} de ${c.diasPeriodo} días${c.laborables ? ' laborables' : ''}` : null, total: liquidaciones.get(codigo)?.totalAPagar ?? null, provis: liquidaciones.get(codigo)?.provis, valores: { cuota1: cuotas[0] ?? null, cuota2: cuotas[1] ?? null, ...periodo.montos?.[codigo] } };
    }).sort((a, b) => a.codigo.localeCompare(b.codigo));
  }, [datos.vendedores, calculo, periodo]);

  const textosDe = (codigo, origen) => Object.fromEntries(columnas.filter((c) => clave(codigo, c.id) in origen).map((c) => [c.id, origen[clave(codigo, c.id)]]));

  /** Guarda lo que se entiende de esas filas y deja lo demás en su celda. Devuelve cuántos montos cambiaron. */
  const guardar = (origen, codigos, mensaje) => {
    const pendiente = { ...origen };
    const pasos = [];
    const cambios = [];
    for (const f of filas.filter((x) => codigos.has(x.codigo))) {
      const { valores } = revisarFila(textosDe(f.codigo, origen), f.valores, maximos);
      const distintos = Object.keys(valores).filter((c) => (c === CONCEPTO_PROVIS ? (valores[c] ?? null) !== (f.valores[c] ?? null) : (valores[c] ?? 0) !== (f.valores[c] ?? 0)));
      if (distintos.some((c) => c.startsWith('cuota'))) {
        pasos.push(fijarCuotas(periodo.id, f.codigo, ['cuota1', 'cuota2'].map((c) => (c in valores ? valores[c] : f.valores[c]))));
      }
      for (const c of distintos) {
        if (!c.startsWith('cuota')) pasos.push(fijarMonto(periodo.id, f.codigo, c, valores[c] ?? (c === CONCEPTO_PROVIS ? null : 0)));
        cambios.push({ vendedor: f.codigo, dato: c, antes: f.valores[c] ?? null, ahora: valores[c] });
      }
      Object.keys(valores).forEach((c) => delete pendiente[clave(f.codigo, c)]);
    }
    setBorrador(pendiente);
    if (cambios.length) {
      mutate(todos(...pasos, registrar({ accion: 'editar-montos', periodo: periodo.id, cambios, persona: perfil.nombre })), {
        mensaje: mensaje(cambios),
        pagos: { periodo, calculo, vendedor: codigos.size === 1 ? filas.find((f) => codigos.has(f.codigo)) : undefined },
      });
    }
    return cambios.length;
  };

  const alSalir = (f, c) => {
    setActiva(null);
    if (clave(f.codigo, c.id) in borrador) {
      guardar(borrador, new Set([f.codigo]), (cambios) => (cambios.length === 1
        ? `${f.nombre}, ${c.nombre}: guardaste ${cambios[0].ahora === null ? 'sin monto' : soles(cambios[0].ahora)}.`
        : `Guardaste ${cambios.length} montos de ${f.nombre}.`));
    }
  };

  const alPegar = (e, fila, columna) => {
    const texto = e.clipboardData.getData('text/plain');
    if (!/[\t\n]/.test(texto.replace(/\r?\n$/, ''))) return; // un solo valor se pega como siempre
    e.preventDefault();
    const { celdas, porCodigo, desconocidos, sobran, ignoradas, error: motivo } = leerPegado(texto, filas, columnas, { fila, columna });
    if (motivo) { setAviso(motivo); return; }
    const origen = { ...borrador, ...Object.fromEntries(celdas.map((c) => [clave(c.codigo, c.columna), c.texto])) };
    const codigos = new Set(celdas.map((c) => c.codigo));
    guardar(origen, codigos, (cambios) => `Pegaste ${plural(cambios.length, 'monto', 'montos')} de ${plural(new Set(cambios.map((x) => x.vendedor)).size, 'vendedor', 'vendedores')}${porCodigo ? ', según su código' : ''}.`);
    setAviso(desconocidos.length ? `No se pegaron los montos de ${desconocidos.length === 1 ? 'un código que no está' : 'los códigos que no están'} en la tabla: ${desconocidos.join(', ')}.` : sobran ? `${plural(sobran, 'dato pegado quedó', 'datos pegados quedaron')} fuera de la tabla y no se ${sobran === 1 ? 'guardó' : 'guardaron'}.` : ignoradas.length ? `Columnas que no son de esta tabla y no se pegaron: ${ignoradas.join(', ')}.` : '');
  };

  const irACuota = (codigo) => ir(filas.findIndex((f) => f.codigo === codigo), 0);
  const ir = (fila, columna) => {
    const campo = tabla.current?.querySelector(`[data-celda="${fila}-${columna}"]`);
    campo?.focus();
    return Boolean(campo);
  };
  const alPresionar = (e, fila, columna, f, c) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const sentido = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey) ? -1 : 1;
      if (!ir(fila + sentido, columna) && e.key === 'Enter') e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setBorrador(({ [clave(f.codigo, c.id)]: _, ...resto }) => resto);
    }
  };

  // Un monto que se entiende solo queda pendiente si la app se cerró mientras se escribía.
  const porGuardar = (f) => {
    const { valores, errores } = revisarFila(textosDe(f.codigo, borrador), f.valores, maximos);
    return Object.entries({ ...Object.fromEntries(Object.keys(valores).map((c) => [c, 'Entra a la celda y presiona Enter para guardarlo.'])), ...errores });
  };
  const pendientes = (cerrado ? [] : filas).flatMap((f) => porGuardar(f).map(([c, mensaje]) => ({ id: clave(f.codigo, c), mensaje, nombre: f.nombre, columna: columnas.find((x) => x.id === c)?.nombre })))
    .filter((p) => p.id !== activa);
  const error = (id) => pendientes.find((p) => p.id === id);

  if (!filas.length) {
    return (
      <section className="tarjeta tarjeta--vacia">
        <EmptyState icono={IconVendedor} titulo="Sin vendedores registrados"
          accion={!cerrado && <Boton variante="primario" onClick={() => navegar(rutaDe('carga', { periodo: periodo.id }))}>Ir a Carga de ventas</Boton>}>
          Los vendedores se agregan al cargar las ventas.
        </EmptyState>
      </section>
    );
  }

  return (
    <>
      <div className="montos__cabecera">
        <p className="nota">{cerrado ? 'El periodo está cerrado. Los montos no se pueden cambiar.' : 'Cada monto se guarda al salir de su celda. También se puede pegar una tabla copiada de Excel. Con sus encabezados y la columna de códigos, cada monto va a su vendedor y a su columna. La tarjeta Provis se llena sola con la comisión de las ventas Provis.'}</p>
        {!cerrado && <div className="informacion__acciones"><BotonFormato de="cuotas por vendedor" onClick={() => setFormato('cuotas')} /><BotonPlantilla id="cuotas" /></div>}
      </div>
      <CuotasPorConfirmar periodo={periodo} calculo={calculo} onIrACuota={irACuota} />
      <SaldosPorDescontar periodo={periodo} calculo={calculo} />
      {pendientes.length > 0 && (
        <div className="error" role="alert" id="montos-errores">
          {pendientes.slice(0, 3).map((p) => <p key={p.id}><strong>{p.nombre}, {p.columna}:</strong> sin guardar. {p.mensaje}</p>)}
          {pendientes.length > 3 && <p>Y {plural(pendientes.length - 3, 'monto más', 'montos más')} sin guardar.</p>}
        </div>
      )}
      {aviso && <p className="error" role="status">{aviso}</p>}
      <Region desplazable data-recorrido="montos">
        <div className="tabla-contenedor">
          <table className="tabla tabla--montos" ref={tabla} aria-label="Cuotas y descuentos por vendedor">
            <thead>
              <tr>
                <th scope="col" rowSpan={2}>Vendedor</th>
                {grupos.map((g) => <th key={g.nombre} scope="colgroup" colSpan={g.columnas.length} className="tabla__grupo">{g.nombre}</th>)}
                <th scope="col" rowSpan={2} className="fin"><span className="tabla__rotulo">{nombreTotal(periodo)}</span></th>
              </tr>
              <tr>{columnas.map((c) => <th key={c.id} scope="col" className="fin"><span className="tabla__rotulo">{c.corto}</span></th>)}</tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={f.codigo}>
                  <th scope="row"><span className="celda-doble"><strong>{f.nombre}</strong><span className="nota">Código {f.codigo}{f.dias ? `, ${f.dias}` : f.sinCuota ? ', sin cuota' : ''}</span></span></th>
                  {columnas.map((c, j) => {
                    const id = clave(f.codigo, c.id);
                    return (
                      <td key={c.id}>
                        <input className="celda-monto" inputMode="decimal" autoComplete="off" data-celda={`${i}-${j}`} aria-label={`${c.nombre} de ${f.nombre}`}
                          disabled={cerrado} placeholder={c.id === CONCEPTO_PROVIS && f.provis?.ventas ? aTexto(Math.min(f.provis.ventas, c.maximo ?? Infinity)) : undefined} value={(cerrado ? null : borrador[id]) ?? aTexto(f.valores[c.id])} aria-invalid={error(id) ? true : undefined} aria-describedby={error(id) ? 'montos-errores' : undefined}
                          onFocus={(e) => { setActiva(id); e.target.select(); }} onBlur={() => alSalir(f, c)}
                          onChange={(e) => setBorrador((x) => ({ ...x, [id]: e.target.value }))}
                          onPaste={(e) => alPegar(e, i, j)} onKeyDown={(e) => alPresionar(e, i, j, f, c)} />
                      </td>
                    );
                  })}
                  <td className="fin">{f.total === null ? <span className="nota">Sin ventas</span> : <span className={`monto monto--fuerte${f.total < 0 ? ' monto--negativo' : ''}`}><CifraAnimada valor={f.total} formato={montoSinSimbolo} retraso={ESPERA_CAUSA} /></span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Region>
      <PanelFormato id={formato} onCerrar={() => setFormato(null)} />
    </>
  );
}

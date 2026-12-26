// Registro y edición de un producto en la lista de precios del periodo.

import { useState } from 'react';
import { leerMonto, redondear } from '../domain/dinero.js';
import { CAMPOS_VIGENCIA, cambiarPrecio, precioRigeHasta, preciosEnFecha, sinVigencia } from '../domain/listasPrecios.js';
import { sumarDias } from '../domain/periodo.js';
import { validarProducto } from '../domain/validacion.js';
import { fecha, numero, plural, soles } from '../lib/formato.js';
import { useDatos, useEfecto } from '../store/DatosContext.jsx';
import { guardarProducto, registrar, todos } from '../store/mutators.js';
import { tieneBorrador, useBorrador } from '../store/useBorrador.js';
import { BorradorRecuperado, EstadoBorrador } from '../ui/borrador.jsx';
import { avisoInusual, Banner, CampoFecha, CampoMonto, CampoSelect, CampoTexto, Efecto, Interruptor, PanelLateral, Seccion, Segmentado } from '../ui/formulario.jsx';
import { Boton } from '../ui/ui.jsx';

const aTexto = (c) => (c === null || c === undefined ? '' : numero(c / 100));
export const UNIDADES = [['UND', 'Unidad'], ['MTK', 'Metro cuadrado'], ['MTLIN', 'Metro lineal'], ['BOLSA', 'Bolsa']];

/** Precio que se edita: el del inicio del periodo (''), el que empezó en una fecha o uno nuevo. */
const NUEVO = 'nuevo';

/** Formulario de un producto, con los montos que rigen en el precio que se edita. Sin indicarlo, los del último. */
export function borradorDe(original, tramo = original?.vigencias?.at(-1)?.desde ?? '') {
  const p = original && preciosEnFecha(original, tramo === NUEVO ? '9999-12-31' : tramo);
  return {
    tramo,
    rige: '',
    comunicado: '',
    codigo: p?.codigo ?? '',
    descripcion: p?.descripcion ?? '',
    linea: p?.linea ?? '',
    unidad: p?.unidad || 'UND',
    marca: p?.marca ?? '',
    sap: p?.sap ?? '',
    precioBase: aTexto(p?.precioBase),
    precioTienda: aTexto(p?.precioTienda),
    precioMinimo: aTexto(p?.precioMinimo),
    comision1: aTexto(p?.comision1),
    comision2: aTexto(p?.comision2),
    comisionProvis: aTexto(p?.comisionProvis),
    sinComision: Boolean(p?.sinComision),
  };
}

const precioDe = (p, desde) => { const c = preciosEnFecha(p, desde).precioBase; return c === null || c === undefined ? 'sin precio público' : soles(c); };
const enRige = (rige) => rige || '9999-12-31';

/** @param tramo  precio con que se abre (desde cuándo rige); sin indicarlo, el último */
export function PanelProducto({ abierto, original, previo: registrado, porConfirmar, inicial: ultimo, tramo: pedido = ultimo.tramo, recuperado, urlPanel, calculo, productos, recargo, lineas, onCerrar, onGuardado, periodo, soloLectura }) {
  const { datos, mutate } = useDatos();
  const siguiente = original ? datos.periodos.find((p) => p.desde > periodo.hasta && p.estado !== 'cerrado' && p.productos?.some((x) => x.codigo === original)) : null;
  const vigencias = registrado?.vigencias ?? [];
  // Cada precio tiene su propio borrador: pasar de uno a otro no mezcla sus montos.
  const idDe = (t) => (original ? `${original}${t === ultimo.tramo ? '' : `|${t || 'inicio'}`}` : `nuevo|${ultimo.codigo}`);
  // Al abrir se elige el precio que tiene algo escrito sin guardar. Si no hay ninguno, el que se pidió.
  const alAbrir = () => recuperado?.tramo ?? (original && !soloLectura
    ? [pedido, ultimo.tramo, NUEVO, '', ...vigencias.map((v) => v.desde)].find((t) => tieneBorrador(datos, { tipo: 'producto', periodo: periodo.id, id: idDe(t) })) : null) ?? pedido;
  const [eleccion, setEleccion] = useState(() => ({ abierto, tramo: alAbrir() }));
  let { tramo } = eleccion;
  if (eleccion.abierto !== abierto) { if (abierto) tramo = alAbrir(); setEleccion({ abierto, tramo }); }
  const setTramo = (t) => { setIntentado(false); setEleccion({ abierto, tramo: t }); };
  const nuevo = tramo === NUEVO;
  const inicial = registrado && (nuevo || tramo === '' || vigencias.some((v) => v.desde === tramo)) ? borradorDe(registrado, tramo) : ultimo;
  const borrador = useBorrador({ tipo: 'producto', periodo: periodo.id, id: idDe(inicial.tramo) }, inicial, { recuperado: recuperado?.tramo === inicial.tramo || !original ? recuperado : undefined, activo: abierto && !soloLectura, secundarios: ['rige', 'comunicado'] });
  /** Precios que rigen en lo que se edita, para comparar lo que se escribe. */
  const previo = registrado && preciosEnFecha(registrado, nuevo ? enRige(borrador.b.rige) : inicial.tramo);
  const { b, setB } = borrador;
  const [intentado, setIntentado] = useState(false);
  const cambiar = (campo) => (valor) => setB((x) => ({ ...x, [campo]: valor }));

  const valores = {
    ...b,
    precioBase: leerMonto(b.precioBase),
    precioTienda: leerMonto(b.precioTienda),
    precioMinimo: leerMonto(b.precioMinimo),
    comisionProvis: leerMonto(b.comisionProvis),
    comision1: b.sinComision ? null : leerMonto(b.comision1),
    comision2: b.sinComision ? null : leerMonto(b.comision2),
  };
  // El foco va al dato que falta; si no falta ninguno, al primer campo.
  const codigoListo = original || inicial.codigo;
  const falta = !codigoListo ? null : !inicial.precioBase ? 'precioBase' : !inicial.sinComision && !inicial.comision1 && !inicial.comision2 ? 'comision1' : null;
  const errores = validarProducto(valores, productos, original);
  const cambianMontos = CAMPOS_VIGENCIA.some((c) => b[c] !== inicial[c]);
  if (nuevo) {
    const ocupada = vigencias.find((v) => v.desde === b.rige);
    if (!b.rige) errores.rige = 'Elige la fecha desde la que rige.';
    else if (b.rige <= periodo.desde || b.rige > periodo.hasta) errores.rige = `Elige una fecha del ${fecha(sumarDias(periodo.desde, 1))} al ${fecha(periodo.hasta)}.`;
    else if (ocupada) errores.rige = 'Ya hay un precio desde esa fecha. Para cambiarlo, elige "El precio registrado está mal".';
  }
  const hayCambios = JSON.stringify(b) !== JSON.stringify(inicial) && (!nuevo || cambianMontos);
  const aviso = (c) => avisoInusual(valores[c], previo?.[c], 'el actual');
  const quitarVigencia = (v) => {
    const prod = productos.find((x) => x.codigo === original);
    mutate(todos(guardarProducto(periodo.id, sinVigencia(prod, v.desde), original),
      registrar({ accion: 'quitar-vigencia', producto: original, lista: v.lista, desde: v.desde })),
    { mensaje: `Quitaste ${v.lista || 'la lista'} del ${fecha(v.desde)} en ${prod.descripcion}.`, pagos: { periodo, calculo } });
  };
  const conTarjeta = typeof valores.precioBase === 'number' && !Number.isNaN(valores.precioBase) ? redondear(valores.precioBase * (1 + recargo / 100)) : null;
  const nivel1 = Number.isNaN(valores.comision1) ? 0 : valores.comision1 ?? 0;
  const nivel2 = Number.isNaN(valores.comision2) ? 0 : valores.comision2 ?? nivel1;

  // Los datos del producto se guardan siempre; los montos, solo en el precio que se edita.
  const { tramo: _t, rige, comunicado, ...delProducto } = valores;
  const conMontos = registrado ? cambiarPrecio(registrado, valores, { desde: nuevo ? rige : inicial.tramo || null, nuevo, lista: comunicado.trim() }) : valores;
  const limpio = { ...delProducto, ...Object.fromEntries(CAMPOS_VIGENCIA.map((c) => [c, conMontos[c]])), sap: String(valores.sap ?? '').trim() || undefined, origen: registrado?.origen, vigencias: conMontos.vigencias };
  for (const k of ['sap', 'origen', 'vigencias', 'comisionProvis']) if (!limpio[k]) delete limpio[k];
  const cambio = abierto && !soloLectura && hayCambios && !Object.keys(errores).length ? guardarProducto(periodo.id, limpio, original) : null;
  const efecto = useEfecto(calculo, periodo.id, cambio, JSON.stringify(b));

  const guardar = (e) => {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(errores).length) return;
    borrador.terminar();
    const accion = !original ? { accion: 'registrar-producto' } : nuevo ? { accion: 'cambiar-precio', desde: rige, lista: comunicado.trim() }
      : cambianMontos && registrado.precioBase != null ? { accion: 'corregir-precio', ...(inicial.tramo ? { desde: inicial.tramo } : {}) }
        : { accion: hayCambios ? 'editar-producto' : 'confirmar-producto' };
    mutate(todos(guardarProducto(periodo.id, limpio, original), registrar({ ...accion, producto: valores.codigo.trim() })),
      { mensaje: nuevo ? `Registraste el precio de ${valores.descripcion.trim()} desde el ${fecha(rige)}.` : original ? `Guardaste los cambios de ${valores.descripcion.trim()}.` : `Registraste ${valores.descripcion.trim()}.`, volver: { url: urlPanel, borrador: b }, pagos: { periodo, calculo } });
    onGuardado({ ...limpio, codigo: valores.codigo.trim() });
  };

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar}
      antetitulo={original ? `Código ${original}` : 'Nuevo producto'}
      titulo={original ? (b.descripcion.trim() || 'Producto') : 'Registrar producto'}
      pie={(
        <>
          <EstadoBorrador borrador={borrador} onDescartado={onCerrar} />
          <Boton onClick={onCerrar}>Cerrar</Boton>
          <Boton variante="primario" type="submit" form="form-producto" disabled={soloLectura || (original && !hayCambios && !porConfirmar)}
            motivo={soloLectura ? 'El periodo está cerrado' : nuevo ? 'Escribe el precio nuevo' : 'No hay cambios por guardar'}>
            {original ? (porConfirmar && !hayCambios ? 'Confirmar producto' : 'Guardar cambios') : 'Registrar producto'}
          </Boton>
        </>
      )}>
      <form id="form-producto" data-recorrido="form-producto" className="formulario-panel" onSubmit={guardar} noValidate>
        <BorradorRecuperado borrador={borrador} />
        <fieldset className="sin-borde" disabled={soloLectura}>
        <div className="formulario-panel">
        {porConfirmar && (
          <Banner>
            Precios y comisiones por confirmar. Se obtuvieron de {plural(porConfirmar.ventasDeBase, 'venta', 'ventas')} del Excel de comisiones, donde hay pocas ventas, montos distintos o falta la Comisión 1.
          </Banner>
        )}
        <Seccion titulo="Producto" columnas={2}>
          <CampoTexto etiqueta="Código" valor={b.codigo} onCambio={cambiar('codigo')} error={errores.codigo} mostrar={intentado} maxLength={20} />
          <CampoSelect etiqueta="Unidad" valor={b.unidad} onCambio={cambiar('unidad')} opciones={UNIDADES} />
          <CampoTexto etiqueta="Descripción" valor={b.descripcion} onCambio={cambiar('descripcion')} error={errores.descripcion} mostrar={intentado} ancho />
          <CampoTexto etiqueta="Línea de producto" valor={b.linea} onCambio={cambiar('linea')} list="lineas-producto" />
          <CampoTexto etiqueta="Marca" valor={b.marca} onCambio={cambiar('marca')} />
          <CampoTexto etiqueta="Código SAP" valor={b.sap} onCambio={cambiar('sap')} inputMode="numeric" maxLength={20} />
          <datalist id="lineas-producto">{lineas.map((l) => <option key={l} value={l} />)}</datalist>
        </Seccion>

        <Seccion titulo="Precios" columnas={2}>
          {original && (registrado.precioBase != null || vigencias.length > 0) && !soloLectura && (
            <>
              <div className="campo--completo" data-recorrido="motivo-precio">
                <Segmentado etiqueta="Motivo del cambio" valor={nuevo ? NUEVO : 'corregir'} onCambio={(v) => setTramo(v === NUEVO ? NUEVO : pedido)}
                  opciones={[['corregir', 'El precio registrado está mal'], [NUEVO, 'El precio cambió desde una fecha']]} />
              </div>
              {nuevo && <CampoFecha etiqueta="Rige desde" valor={b.rige} onCambio={cambiar('rige')} min={sumarDias(periodo.desde, 1)} max={periodo.hasta} error={intentado || b.rige ? errores.rige : undefined} />}
              {nuevo && <CampoTexto etiqueta="Comunicado o lista (opcional)" valor={b.comunicado} onCambio={cambiar('comunicado')} maxLength={60} />}
              {!nuevo && vigencias.length > 0 && (
                <CampoSelect etiqueta="Precio por corregir" valor={inicial.tramo} onCambio={setTramo} ancho
                  opciones={[['', `El del inicio del periodo, ${precioDe(registrado, '')}`], ...vigencias.map((v) => [v.desde, `Desde el ${fecha(v.desde)}, ${precioDe(registrado, v.desde)}${v.lista ? ` (${v.lista})` : ''}`])]} />
              )}
              <p className="nota campo--completo">{nuevo
                ? 'Las ventas anteriores a esa fecha conservan su precio.'
                : `Se vuelven a calcular las ventas del ${fecha(inicial.tramo || periodo.desde)} al ${fecha(precioRigeHasta(registrado, inicial.tramo) ?? periodo.hasta)}. El valor anterior queda en Historial de cambios.${precioRigeHasta(registrado, inicial.tramo) ? ' Un monto que el cambio siguiente no modifica se corrige también desde esa fecha.' : ''}`}
                {siguiente && ` El periodo del ${fecha(siguiente.desde)} ya está abierto y tiene su propia lista: si corresponde, cambia el precio también allí.`}</p>
            </>
          )}
          <CampoMonto etiqueta="Precio público (P3)" valor={b.precioBase} onCambio={cambiar('precioBase')} error={errores.precioBase} mostrar={intentado} aviso={aviso('precioBase')} data-foco={falta === 'precioBase' || undefined} />
          <div className="campo">
            <span className="campo__etiqueta">Con tarjeta o Cálidda</span>
            <p className="campo__calculado">{conTarjeta === null ? 'Completa el precio público' : soles(conTarjeta)}</p>
          </div>
          <CampoMonto etiqueta="Precio de tienda (P2)" valor={b.precioTienda} onCambio={cambiar('precioTienda')} error={errores.precioTienda} mostrar={intentado} aviso={aviso('precioTienda')} />
          <CampoMonto etiqueta="Precio mínimo (P1)" valor={b.precioMinimo} onCambio={cambiar('precioMinimo')} error={errores.precioMinimo} mostrar={intentado} aviso={aviso('precioMinimo')} />
        </Seccion>

        <Seccion titulo="Comisión por unidad vendida" columnas={2}>
          <div className="campo--completo">
            <Interruptor etiqueta="No paga comisión" activo={b.sinComision} onCambio={cambiar('sinComision')} />
          </div>
          {!b.sinComision && (
            <>
              <CampoMonto etiqueta="Comisión 1 (nivel 1 de la cuota)" valor={b.comision1} onCambio={cambiar('comision1')} error={errores.comision1} mostrar={intentado} aviso={aviso('comision1')} data-foco={falta === 'comision1' || undefined} />
              <CampoMonto etiqueta="Comisión 2 (nivel 2 de la cuota)" valor={b.comision2} onCambio={cambiar('comision2')} error={errores.comision2} mostrar={intentado} aviso={aviso('comision2')} />
              <p className="campo--completo resumen-comision">
                Comisión por unidad: <strong>{soles(nivel1)}</strong> con el nivel 1 y <strong>{soles(nivel2)}</strong> con el nivel 2.
              </p>
            </>
          )}
          <CampoMonto etiqueta="Comisión en ventas Provis" valor={b.comisionProvis} onCambio={cambiar('comisionProvis')} error={errores.comisionProvis} mostrar={intentado} />
          <p className="nota campo--completo">Llénala solo si una venta Provis paga distinto. Vacía, se usa la Comisión 1.</p>
        </Seccion>
        </div>
        </fieldset>
        {vigencias.length > 0 && (
          <Seccion titulo="Cambios de precio en el periodo">
            <ul className="historial-precio">
              {vigencias.map((v) => (
                <li key={v.desde}>
                  <span className="celda-doble">
                    <span>Desde el {fecha(v.desde)}</span>
                    <span className="nota">{v.lista || 'Lista sin nombre'}</span>
                  </span>
                  <span className="valor-ajustado">
                    <strong>{precioDe(registrado, v.desde)}</strong>
                    {!soloLectura && <Boton variante="fantasma" onClick={() => quitarVigencia(v)}>Quitar</Boton>}
                  </span>
                </li>
              ))}
            </ul>
          </Seccion>
        )}
        {efecto && efecto.ventas > 0 && (
          <Efecto filas={[
            ['Ventas con cambios', { antes: efecto.ventas, despues: efecto.ventas }, (n) => numero(n, 0)],
            ['Comisiones del periodo', efecto.comisiones],
            ['Ventas con observación', efecto.porRevisar, (n) => numero(n, 0)],
          ]} />
        )}
        {soloLectura && <p className="nota">El periodo está cerrado y su lista de precios no se puede cambiar.</p>}
      </form>
    </PanelLateral>
  );
}

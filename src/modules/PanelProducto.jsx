// Registro y edición de un producto en la lista de precios del periodo.

import { useState } from 'react';
import { leerMonto, redondear } from '../domain/dinero.js';
import { sinVigencia } from '../domain/listasPrecios.js';
import { validarProducto } from '../domain/validacion.js';
import { fecha, numero, plural, soles } from '../lib/formato.js';
import { useDatos, useEfecto } from '../store/DatosContext.jsx';
import { guardarProducto, registrar, todos } from '../store/mutators.js';
import { useBorrador } from '../store/useBorrador.js';
import { BorradorRecuperado, EstadoBorrador } from '../ui/borrador.jsx';
import { avisoInusual, Banner, CampoMonto, CampoSelect, CampoTexto, Efecto, Interruptor, PanelLateral, Seccion } from '../ui/formulario.jsx';
import { Boton } from '../ui/ui.jsx';

const aTexto = (c) => (c === null || c === undefined ? '' : numero(c / 100));
export const UNIDADES = [['UND', 'Unidad'], ['MTK', 'Metro cuadrado'], ['MTLIN', 'Metro lineal'], ['BOLSA', 'Bolsa']];

export function borradorDe(p) {
  return {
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

export function PanelProducto({ abierto, original, previo, porConfirmar, inicial, recuperado, urlPanel, calculo, productos, recargo, lineas, onCerrar, onGuardado, periodo, soloLectura }) {
  const { mutate } = useDatos();
  const borrador = useBorrador({ tipo: 'producto', periodo: periodo.id, id: original ?? `nuevo|${inicial.codigo}` }, inicial, { recuperado, activo: abierto && !soloLectura });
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
  const hayCambios = JSON.stringify(b) !== JSON.stringify(inicial);
  const aviso = (c) => avisoInusual(valores[c], previo?.[c], 'el actual');
  const vigencias = (original ? productos.find((x) => x.codigo === original)?.vigencias : null) ?? [];
  const quitarVigencia = (v) => {
    const prod = productos.find((x) => x.codigo === original);
    mutate(todos(guardarProducto(periodo.id, sinVigencia(prod, v.desde), original),
      registrar({ accion: 'quitar-vigencia', producto: original, lista: v.lista, desde: v.desde })),
    { mensaje: `Quitaste ${v.lista || 'la lista'} del ${fecha(v.desde)} en ${prod.descripcion}.`, pagos: { periodo, calculo } });
  };
  const conTarjeta = typeof valores.precioBase === 'number' && !Number.isNaN(valores.precioBase) ? redondear(valores.precioBase * (1 + recargo / 100)) : null;
  const nivel1 = Number.isNaN(valores.comision1) ? 0 : valores.comision1 ?? 0;
  const nivel2 = Number.isNaN(valores.comision2) ? 0 : valores.comision2 ?? nivel1;

  // El formulario edita los precios del inicio del periodo; las listas con fecha se conservan.
  const limpio = { ...valores, sap: String(valores.sap ?? '').trim() || undefined, origen: previo?.origen, vigencias: previo?.vigencias };
  for (const k of ['sap', 'origen', 'vigencias', 'comisionProvis']) if (!limpio[k]) delete limpio[k];
  const cambio = abierto && !soloLectura && hayCambios && !Object.keys(errores).length ? guardarProducto(periodo.id, limpio, original) : null;
  const efecto = useEfecto(calculo, periodo.id, cambio, JSON.stringify(b));

  const guardar = (e) => {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(errores).length) return;
    borrador.terminar();
    mutate(todos(guardarProducto(periodo.id, limpio, original), registrar({ accion: !original ? 'registrar-producto' : hayCambios ? 'editar-producto' : 'confirmar-producto', producto: valores.codigo })),
      { mensaje: original ? `Guardaste los cambios de ${valores.descripcion.trim()}.` : `Registraste ${valores.descripcion.trim()}.`, volver: { url: urlPanel, borrador: b }, pagos: { periodo, calculo } });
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
            motivo={soloLectura ? 'El periodo está cerrado' : 'No hay cambios por guardar'}>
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

        <Seccion titulo={vigencias.length ? 'Precios al inicio del periodo' : 'Precios'} columnas={2}>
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
          <Seccion titulo="Cambios de lista en el periodo">
            <ul className="historial-precio">
              {vigencias.map((v) => (
                <li key={v.desde}>
                  <span className="celda-doble">
                    <span>Desde el {fecha(v.desde)}</span>
                    <span className="nota">{v.lista || 'Lista sin nombre'}</span>
                  </span>
                  <span className="valor-ajustado">
                    <strong>{v.precioBase === null || v.precioBase === undefined ? 'Sin precio' : soles(v.precioBase)}</strong>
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
            ['Ventas por revisar', efecto.porRevisar, (n) => numero(n, 0)],
          ]} />
        )}
        {soloLectura && <p className="nota">El periodo está cerrado y su lista de precios no se puede cambiar.</p>}
      </form>
    </PanelLateral>
  );
}

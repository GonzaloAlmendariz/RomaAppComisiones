import { useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useConsulta } from '../../lib/consulta.js';
import { clavePunto, localesDe, localPorPunto, nuevoIdLocal, proponerLocales, puntosDeVenta, vendedoresDelLocal } from '../../domain/locales.js';
import { validarLocal } from '../../domain/validacion.js';
import { enLista, nombrePropio, plural } from '../../lib/formato.js';
import { IconBuscar, IconLocal } from '../../lib/icons.js';
import { rutaDe } from '../../navigation.js';
import { useDatos, usePeriodo } from '../../store/DatosContext.jsx';
import { elegirLocales, guardarLocal, quitarLocal, registrar, todos } from '../../store/mutators.js';
import { useBorrador } from '../../store/useBorrador.js';
import { BorradorRecuperado, EstadoBorrador } from '../../ui/borrador.jsx';
import { Banner, CampoTexto, Casillas, PanelLateral, Seccion } from '../../ui/formulario.jsx';
import { Boton, Chip, DataTable, EmptyState, Region, SinDato } from '../../ui/ui.jsx';
import { BarraLista, Busqueda } from '../../ui/lista.jsx';

const SI = '1';
const NOMBRES_A_LA_VISTA = 3;

/** «Ana, Luis, María y 2 más», para que una fila no crezca con todo el equipo. */
function nombresCortos(vendedores) {
  const nombres = vendedores.map((v) => nombrePropio(v.nombre));
  return nombres.length <= NOMBRES_A_LA_VISTA + 1 ? enLista(nombres) : `${nombres.slice(0, NOMBRES_A_LA_VISTA).join(', ')} y ${nombres.length - NOMBRES_A_LA_VISTA} más`;
}

/** Registrar o editar un local. Los vendedores se eligen en la ficha de cada uno: aquí solo se ven. */
function PanelLocal({ abierto, original, locales, vendedores, puntos, recuperado, urlPanel, periodo, onCerrar }) {
  const { mutate } = useDatos();
  // Cada punto de venta es un campo del borrador, para que uno nuevo no quede tapado por lo que se dejó escrito.
  const inicial = { nombre: original?.nombre ?? '', ...Object.fromEntries(puntos.map((p) => [`punto|${p.clave}`, p.elegido ? SI : ''])) };
  const borrador = useBorrador({ tipo: 'local', periodo: '', id: original?.id ?? 'nuevo' }, inicial, { recuperado, activo: abierto });
  const { b, setB } = borrador;
  const [intentado, setIntentado] = useState(false);
  const errores = validarLocal(b, locales, original?.id ?? null);
  const hayCambios = JSON.stringify(b) !== JSON.stringify(inicial);
  const suyos = original ? vendedoresDelLocal(original.id, vendedores) : [];
  const nombre = b.nombre.trim();

  const guardar = (e) => {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(errores).length) return;
    const id = original?.id ?? nuevoIdLocal(locales);
    borrador.terminar();
    mutate(todos(guardarLocal({ id, nombre, puntos: puntos.filter((p) => b[`punto|${p.clave}`] === SI).map((p) => p.punto) }),
      registrar({ accion: original ? 'editar-local' : 'registrar-local', local: id })),
    { mensaje: original ? `Guardaste los cambios de ${nombre}.` : `Registraste el local ${nombre}.`, volver: { url: urlPanel, borrador: b } });
    onCerrar();
  };
  const quitar = () => {
    borrador.terminar();
    mutate(todos(quitarLocal(original.id), registrar({ accion: 'quitar-local', local: original.id })), { mensaje: `Quitaste el local ${original.nombre}.` });
    onCerrar();
  };

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar} antetitulo={original ? 'Local' : 'Nuevo local'} titulo={original ? (nombre || 'Local') : 'Registrar local'}
      pie={(
        <>
          <EstadoBorrador borrador={borrador} onDescartado={onCerrar} />
          <Boton onClick={onCerrar}>Cerrar</Boton>
          <Boton variante="primario" type="submit" form="form-local" disabled={original && !hayCambios} motivo="No hay cambios por guardar">
            {original ? 'Guardar cambios' : 'Registrar local'}
          </Boton>
        </>
      )}>
      <form id="form-local" data-recorrido="datos-local" className="formulario-panel" onSubmit={guardar} noValidate>
        <BorradorRecuperado borrador={borrador} />
        <Seccion titulo="Datos del local">
          <CampoTexto etiqueta="Nombre" valor={b.nombre} onCambio={(v) => setB((x) => ({ ...x, nombre: v }))} error={errores.nombre} mostrar={intentado} maxLength={60} />
        </Seccion>
        <Seccion titulo="Puntos de venta en SIEERP">
          {puntos.length > 0 ? (
            <Casillas opciones={puntos.map((p) => ({ id: p.clave, nombre: p.punto, detalle: p.ventas ? plural(p.ventas, 'venta cargada', 'ventas cargadas') : 'Sin ventas cargadas' }))}
              elegidas={puntos.filter((p) => b[`punto|${p.clave}`] === SI).map((p) => p.clave)}
              onCambio={(clave, activa) => setB((x) => ({ ...x, [`punto|${clave}`]: activa ? SI : '' }))} />
          ) : <p className="nota">Todos los puntos de venta de las ventas cargadas ya pertenecen a otro local.</p>}
        </Seccion>
        {original && (
          <Seccion titulo="Vendedores">
            {suyos.length ? (
              <ul className="lista-simple">{suyos.map((v) => (
                <li key={v.codigo}><Link className="enlace" to={rutaDe('equipo', { periodo: periodo.id, editar: v.codigo })}>{nombrePropio(v.nombre)}</Link></li>
              ))}</ul>
            ) : <p className="nota">Ningún vendedor tiene este local.</p>}
            <p className="nota">Los locales de un vendedor se eligen en su ficha, en la pestaña Vendedores y cuotas.</p>
          </Seccion>
        )}
        {original && (
          <Seccion titulo="Retiro del local">
            <p className="nota">{suyos.length ? `${plural(suyos.length, 'vendedor deja', 'vendedores dejan')} de tener este local. ` : ''}Sus ventas y sus comisiones no cambian.</p>
            <div><Boton variante="peligro" onClick={quitar}>Quitar local</Boton></div>
          </Seccion>
        )}
      </form>
    </PanelLateral>
  );
}

const campoRegistrar = (g) => `registrar|${g.clave}`;
const campoNombre = (g) => `nombre|${g.clave}`;
const campoVendedor = (g, v) => `vendedor|${g.clave}|${v.codigo}`;

/** Los locales y vendedores que se deducen de las ventas. Se registra solo lo que queda marcado. */
function PanelPropuesta({ abierto, propuesta, locales, vendedores, recuperado, urlPanel, onCerrar }) {
  const { mutate } = useDatos();
  const inicial = Object.fromEntries(propuesta.flatMap((g) => [
    ...(g.local ? [] : [[campoRegistrar(g), SI], [campoNombre(g), nombrePropio(g.punto)]]),
    ...g.vendedores.map((v) => [campoVendedor(g, v), v.sugerido ? SI : '']),
  ]));
  const borrador = useBorrador({ tipo: 'locales', periodo: '', id: 'propuesta' }, inicial, { recuperado, activo: abierto });
  const { setB } = borrador;
  const b = { ...inicial, ...borrador.b };
  const [intentado, setIntentado] = useState(false);
  const cambiar = (campo) => (valor) => setB((x) => ({ ...x, [campo]: valor }));

  const vigentes = propuesta.filter((g) => g.local || b[campoRegistrar(g)] === SI);
  const nuevos = vigentes.filter((g) => !g.local);
  const errores = Object.fromEntries(nuevos.flatMap((g) => {
    const otros = [...locales, ...nuevos.filter((x) => x !== g).map((x) => ({ id: x.clave, nombre: b[campoNombre(x)] }))];
    const { nombre } = validarLocal({ nombre: b[campoNombre(g)] }, otros);
    if (!nombre) return [];
    const repetido = locales.some((l) => clavePunto(l.nombre) === clavePunto(b[campoNombre(g)]));
    return [[g.clave, repetido ? 'Ya existe un local con ese nombre. Para unirlos, desmarca este y elige el punto de venta en ese local.' : nombre]];
  }));
  const elegidos = vigentes.flatMap((g) => g.vendedores.filter((v) => b[campoVendedor(g, v)] === SI).map((v) => ({ g, codigo: v.codigo })));
  const codigos = [...new Set(elegidos.map((e) => e.codigo))];
  const vacia = !nuevos.length && !elegidos.length;

  const guardar = (e) => {
    e.preventDefault();
    setIntentado(true);
    if (vacia || Object.keys(errores).length) return;
    const ids = new Map(propuesta.filter((g) => g.local).map((g) => [g.clave, g.local.id]));
    const pasos = [];
    let lista = locales;
    for (const g of nuevos) {
      const local = { id: nuevoIdLocal(lista), nombre: b[campoNombre(g)].trim(), puntos: [g.punto] };
      lista = [...lista, local];
      ids.set(g.clave, local.id);
      pasos.push(guardarLocal(local), registrar({ accion: 'registrar-local', local: local.id }));
    }
    for (const codigo of codigos) {
      const previos = vendedores.find((v) => v.codigo === codigo)?.locales ?? [];
      pasos.push(elegirLocales(codigo, [...previos, ...elegidos.filter((x) => x.codigo === codigo).map((x) => ids.get(x.g.clave))]),
        registrar({ accion: 'editar-vendedor', vendedor: codigo }));
    }
    const partes = [nuevos.length && plural(nuevos.length, 'local registrado', 'locales registrados'), codigos.length && `${plural(codigos.length, 'vendedor', 'vendedores')} con sus locales`].filter(Boolean);
    borrador.terminar();
    mutate(todos(...pasos), { mensaje: `${partes.join(' y ')}.`, volver: { url: urlPanel, borrador: b } });
    onCerrar();
  };

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar} antetitulo="Según el punto de venta de SIEERP" titulo="Propuesta de locales"
      pie={(
        <>
          <EstadoBorrador borrador={borrador} onDescartado={onCerrar} />
          <Boton onClick={onCerrar}>Cerrar</Boton>
          <Boton variante="primario" type="submit" form="form-propuesta" disabled={vacia} motivo="No hay nada marcado">Guardar locales</Boton>
        </>
      )}>
      <form id="form-propuesta" className="formulario-panel" onSubmit={guardar} noValidate>
        <BorradorRecuperado borrador={borrador} />
        <p className="nota">Cada vendedor queda marcado en su local principal, y en otro si reúne ahí al menos el 25 % de sus ventas y cinco o más. Las demás se muestran sin marcar. Las cantidades son de su periodo más reciente con ventas.</p>
        {propuesta.map((g) => {
          const registra = g.local || b[campoRegistrar(g)] === SI;
          return (
            <Seccion key={g.clave} titulo={g.local ? g.local.nombre : g.punto}>
              {!g.local && (
                <Casillas opciones={[{ id: 'registrar', nombre: 'Registrar como local', detalle: plural(g.ventas, 'venta cargada', 'ventas cargadas') }]}
                  elegidas={registra ? ['registrar'] : []} onCambio={(_, activa) => cambiar(campoRegistrar(g))(activa ? SI : '')} />
              )}
              {!g.local && registra && (
                <CampoTexto etiqueta="Nombre del local" valor={b[campoNombre(g)]} onCambio={cambiar(campoNombre(g))} error={errores[g.clave]} mostrar={intentado} maxLength={60} />
              )}
              {registra && g.vendedores.length > 0 && (
                <Casillas etiqueta="Vendedores" elegidas={g.vendedores.filter((v) => b[campoVendedor(g, v)] === SI).map((v) => v.codigo)}
                  opciones={g.vendedores.map((v) => ({ id: v.codigo, nombre: nombrePropio(v.nombre), detalle: `${v.ventas} de ${plural(v.total, 'venta', 'ventas')}` }))}
                  onCambio={(codigo, activa) => cambiar(campoVendedor(g, { codigo }))(activa ? SI : '')} />
              )}
            </Seccion>
          );
        })}
      </form>
    </PanelLateral>
  );
}

/** Locales registrados, su punto de venta en SIEERP y los vendedores que los tienen. */
export default function LocalesConfig() {
  const { datos } = useDatos();
  const { periodo } = usePeriodo();
  const [params, cambiar] = useConsulta(['editar', 'nuevo', 'propuesta']);
  const lugar = useLocation();
  const q = params.get('q') ?? '';
  const editar = params.get('editar');
  const nuevo = params.get('nuevo');

  const locales = localesDe(datos);
  const puntos = useMemo(() => puntosDeVenta(datos.periodos), [datos.periodos]);
  const propuesta = useMemo(() => proponerLocales(datos), [datos]);
  const nuevos = propuesta.filter((g) => !g.local);
  const sinLocal = new Set(propuesta.filter((g) => g.local).flatMap((g) => g.vendedores.filter((v) => v.sugerido).map((v) => v.codigo)));

  const original = locales.find((l) => l.id === editar) ?? null;
  const panelAbierto = Boolean(original || nuevo);
  const ultimaClave = useRef('');
  if (panelAbierto) ultimaClave.current = `${editar ?? 'nuevo'}|${lugar.state?.id ?? ''}`;

  // Se ofrecen los que no tienen local y los propios, aunque ya no tengan ventas.
  const duenos = localPorPunto(locales);
  const propios = new Set((original?.puntos ?? []).map(clavePunto));
  const disponibles = [
    ...puntos.filter((p) => !duenos.has(p.clave) || propios.has(p.clave)).map((p) => ({ ...p, elegido: propios.has(p.clave) })),
    ...(original?.puntos ?? []).filter((x) => !puntos.some((p) => p.clave === clavePunto(x))).map((x) => ({ clave: clavePunto(x), punto: x, ventas: 0, elegido: true })),
  ];

  const filas = locales
    .map((l) => ({ ...l, vendedores: vendedoresDelLocal(l.id, datos.vendedores) }))
    .filter((l) => !q || clavePunto([l.nombre, ...l.puntos, ...l.vendedores.map((v) => v.nombre)].join(' ')).includes(clavePunto(q)))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  const columnas = [
    { id: 'local', titulo: 'Local', valor: (l) => l.nombre, celda: (l) => <strong>{l.nombre}</strong> },
    { id: 'puntos', prioridad: 2, titulo: 'Punto de venta en SIEERP', valor: (l) => l.puntos.join(', '), celda: (l) => (l.puntos.length ? l.puntos.join(', ') : <SinDato texto="Sin punto de venta" />) },
    { id: 'vendedores', titulo: 'Vendedores', valor: (l) => l.vendedores.length,
      celda: (l) => (l.vendedores.length ? (
        <span className="celda-doble"><span>{plural(l.vendedores.length, 'vendedor', 'vendedores')}</span><span className="nota">{nombresCortos(l.vendedores)}</span></span>
      ) : <Chip>Sin vendedores</Chip>) },
  ];
  const agregar = () => cambiar({ nuevo: '1', editar: '', propuesta: '' });
  const verPropuesta = <Boton onClick={() => cambiar({ propuesta: '1', editar: '', nuevo: '' })}>Revisar propuesta</Boton>;
  const urlPanel = `${lugar.pathname}${lugar.search}`;

  return (
    <div className="config__workbench">
      {propuesta.length > 0 && (
        <Banner tono="info" icono={IconLocal} data-recorrido="propuesta-locales" accion={verPropuesta}>
          {nuevos.length > 0 && <><strong>{plural(nuevos.length, 'punto de venta sin local', 'puntos de venta sin local')}.</strong> Las ventas cargadas traen {enLista(nuevos.map((g) => g.punto))}. </>}
          {sinLocal.size > 0 && <><strong>{plural(sinLocal.size, 'vendedor sin local', 'vendedores sin local')}.</strong> Se pueden asignar según sus ventas.</>}
        </Banner>
      )}

      {locales.length > 0 && (
        <BarraLista etiqueta="Filtros de locales" visibles={filas.length} total={locales.length} unidad={['local', 'locales']} filtrada={Boolean(q)} onQuitar={() => cambiar({ q: '' })}
          accion={<Boton variante="primario" icono={IconLocal} data-recorrido="agregar-local" onClick={agregar}>Agregar local</Boton>}>
          <Busqueda etiqueta="Buscar local" ejemplo="Local o vendedor" valor={q} onCambio={(texto) => cambiar({ q: texto })} />
        </BarraLista>
      )}

      <Region desplazable data-recorrido="tabla-locales">
        <DataTable etiqueta="Locales registrados" columnas={columnas} filas={filas} seleccion={editar} accion="Editar"
          onSeleccionar={(id) => cambiar({ editar: id, nuevo: '', propuesta: '' })}
          vacio={locales.length
            ? <EmptyState icono={IconBuscar} titulo={`Ningún local coincide con "${q}"`} accion={<Boton onClick={() => cambiar({ q: '' })}>Ver todos los locales</Boton>} />
            : (
              <EmptyState icono={IconLocal} titulo="Sin locales registrados" accion={<Boton variante="primario" icono={IconLocal} data-recorrido="agregar-local" onClick={agregar}>Agregar local</Boton>}>
                Después de registrarlos se eligen en la ficha de cada vendedor.
              </EmptyState>
            )} />
      </Region>

      <PanelLocal key={ultimaClave.current} abierto={panelAbierto} original={original} locales={locales} vendedores={datos.vendedores} puntos={disponibles}
        periodo={periodo} recuperado={lugar.state?.borrador} urlPanel={urlPanel} onCerrar={() => cambiar({ editar: '', nuevo: '' })} />
      <PanelPropuesta key={`propuesta|${lugar.state?.id ?? ''}`} abierto={Boolean(params.get('propuesta')) && propuesta.length > 0} propuesta={propuesta} locales={locales} vendedores={datos.vendedores}
        recuperado={lugar.state?.borrador} urlPanel={urlPanel} onCerrar={() => cambiar({ propuesta: '' })} />
    </div>
  );
}

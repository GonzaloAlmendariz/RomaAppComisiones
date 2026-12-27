import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useConsulta } from '../lib/consulta.js';
import { nombreLinea, productosSinRegistrar } from '../domain/analisis.js';
import { buscarProductos, pendientesDeProducto, ventasPorProducto } from '../domain/catalogo.js';
import { listaQueRige, listasDePrecios } from '../domain/gruposDeListas.js';
import { listasDelPeriodo, listasEnEspera, listasPorAplicar } from '../domain/listasAplicadas.js';
import { alCierre, cambiosDentroDelPeriodo, compararListas, productosDelPeriodo, resumenCambios } from '../domain/listasPrecios.js';
import { nombrePeriodo, periodoDeFecha } from '../domain/periodo.js';
import { fecha, fechaCorta, numero, plural } from '../lib/formato.js';
import { IconBuscar, IconCargar, IconInfo, IconProducto } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos, usePeriodo } from '../store/DatosContext.jsx';
import { quitarListaGuardada, registrar, todos } from '../store/mutators.js';
import { Banner } from '../ui/formulario.jsx';
import { Boton, Chip, DataTable, EmptyState, Monto, ordenarFilas, PageHeader, Region, SinDato } from '../ui/ui.jsx';
import { BarraLista, Busqueda, FiltroLista } from '../ui/lista.jsx';
import { archivoEnCamino, llevarArchivo } from '../lib/archivoEnCamino.js';
import { ActualizarLista } from './config/ActualizarLista.jsx';
import { ListaInicial } from './config/ListaInicial.jsx';
import { EditarLista } from './config/EditarLista.jsx';
import { QuitarLista } from './config/QuitarLista.jsx';
import { ListasDePrecios } from './ListasDePrecios.jsx';
import { FichaProducto } from './FichaProducto.jsx';
import { borradorDe, PanelProducto } from './PanelProducto.jsx';

const NOMBRE_PENDIENTE = { 'sin-precio': 'Sin precio', 'sin-comision': 'Sin comisión', 'sin-comision-1': 'Sin Comisión 1', 'por-confirmar': 'Por confirmar' };

/** Catálogo de productos: la lista de precios del periodo y la ficha de cada producto. */
export default function Productos() {
  const { datos, mutate } = useDatos();
  const { periodo, calculo } = usePeriodo();
  const [params, cambiar] = useConsulta(['producto', 'editar', 'nuevo', 'actualizar', 'inicial', 'quitar', 'editarLista']);
  const [ordenElegido, setOrden] = useState(null);
  const [traspaso, setTraspaso] = useState(archivoEnCamino); // el archivo elegido en otro panel o en Carga de ventas
  useEffect(() => { llevarArchivo(null); }, []);
  const [cola, setCola] = useState(null); // listas elegidas a la vez que faltan aplicar
  const [turno, setTurno] = useState(0); // cada archivo de la cola abre el panel desde cero
  const enListas = params.get('vista') === 'listas';
  const filtroLista = params.get('lista') ?? '';
  const q = params.get('q') ?? '';
  const filtro = params.get('filtro') ?? '';
  const linea = params.get('linea') ?? '';
  const abierto = params.get('producto');
  const editar = params.get('editar');
  const nuevo = params.get('nuevo');
  const actualizando = params.get('actualizar') === '1';
  const inicialAbierta = params.get('inicial') === '1';
  // Recargo con tarjeta, para mostrar cuánto queda el precio público al pagar así.
  const recargo = periodo.config.recargos?.find((r) => r.formaPago === 'T')?.porcentaje ?? 0;
  const lugar = useLocation();
  const navegar = useNavigate();
  const cerrado = periodo.estado === 'cerrado';

  const productos = productosDelPeriodo(datos, periodo);
  const indice = datos.periodos.findIndex((p) => p.id === periodo.id);
  const anterior = indice > 0 ? datos.periodos[indice - 1] : null;
  const diferencias = useMemo(
    () => (anterior ? compararListas(productosDelPeriodo(datos, anterior).map(alCierre), productos.map(alCierre)) : null),
    [datos, anterior, productos],
  );
  const listas = useMemo(() => listasDelPeriodo({ ...periodo, productos }), [periodo, productos]);
  const porQuitar = cerrado ? null : listas.find((l) => l.id === params.get('quitar')) ?? null;
  const porAplicar = listasPorAplicar(datos, periodo);
  const enEspera = periodo === datos.periodos.at(-1) ? listasEnEspera(datos) : [];
  const guardada = porAplicar.find((l) => l.id === params.get('guardada')) ?? null;
  const listasPorGrupo = useMemo(() => listasDePrecios(datos), [datos]);
  const rigen = useMemo(() => listaQueRige(datos, periodo, periodo.hasta, listasPorGrupo), [datos, periodo, listasPorGrupo]);
  const lista = (p) => rigen.get(p.codigo) ?? {};
  const listasConFecha = useMemo(() => cambiosDentroDelPeriodo(productos), [productos]);
  const cambioDe = useMemo(() => {
    const m = new Map();
    diferencias?.nuevos.forEach((p) => m.set(p.codigo, { tipo: 'nuevo' }));
    diferencias?.cambios.forEach((c) => m.set(c.codigo, { tipo: 'cambio', campos: c.campos }));
    productos.forEach((p) => { if (p.vigencias?.length && !m.has(p.codigo)) m.set(p.codigo, { tipo: 'cambio', campos: [] }); });
    return m;
  }, [diferencias, productos]);

  const sinRegistrar = useMemo(() => productosSinRegistrar(calculo.lineas, productos), [calculo, productos]);
  const lineasSieerp = useMemo(() => [...new Set(productos.map((p) => p.linea).filter(Boolean))].sort(), [productos]);
  const ventas = useMemo(() => ventasPorProducto(calculo.lineas), [calculo]);
  const vendidas = (p) => ventas.get(p.codigo)?.ventas ?? 0;

  // Lo que muestra cada fila son los precios que rigen al final del periodo.
  const vigentes = useMemo(() => new Map(productos.map((p) => { const v = alCierre(p); return [p.codigo, { ...v, pendientes: pendientesDeProducto(v), linea: nombreLinea(p.linea) }]; })), [productos]);
  const ver = (p) => vigentes.get(p.codigo) ?? { ...alCierre(p), pendientes: pendientesDeProducto(alCierre(p)), linea: nombreLinea(p.linea) };
  const con = (pendiente) => (p) => ver(p).pendientes.includes(pendiente);
  const FILTROS = [
    { id: '', nombre: 'Todos', cumple: () => true },
    { id: 'con-ventas', nombre: 'Con ventas en el periodo', cumple: (p) => vendidas(p) > 0 },
    ...(anterior ? [{ id: 'cambios', nombre: 'Con cambios en el periodo', cumple: (p) => cambioDe.has(p.codigo) }] : []),
    ...(listasConFecha.length ? [{ id: 'con-fecha', nombre: 'Con cambio de lista', cumple: (p) => p.vigencias?.length > 0 }] : []),
    ...['sin-precio', 'sin-comision', ...(productos.some((p) => p.porConfirmar) || filtro === 'por-confirmar' ? ['por-confirmar'] : [])]
      .map((id) => ({ id, nombre: NOMBRE_PENDIENTE[id], grupo: 'Datos por completar', pendiente: true, cumple: con(id) })),
  ];
  const activo = FILTROS.find((f) => f.id === filtro) ?? FILTROS[0];
  const opcionesLinea = useMemo(() => {
    const m = new Map();
    for (const v of vigentes.values()) m.set(v.linea, (m.get(v.linea) ?? 0) + 1);
    return [{ id: '', nombre: 'Todas', cantidad: vigentes.size },
      ...[...m].map(([nombre, cantidad]) => ({ id: nombre, nombre, cantidad })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))];
  }, [vigentes]);

  const deLista = (p, id) => (id === 'ninguna' ? !lista(p).lista : lista(p).lista?.id === id);
  // Cada lista es una opción más de «Mostrar», para que los filtros quepan en una fila.
  const DE_LISTA = 'lista:';
  const opcionesLista = !listasPorGrupo.length ? [] : [...listasPorGrupo.map((l) => [l.id, l.nombre]), ['ninguna', 'Sin lista']]
    .map(([id, nombre]) => ({ id: `${DE_LISTA}${id}`, nombre, grupo: 'Lista que rige', cantidad: productos.filter((p) => deLista(p, id)).length }))
    .filter((o) => o.cantidad || o.id === `${DE_LISTA}${filtroLista}`);

  const textoCambio = (p) => {
    const c = cambioDe.get(p.codigo);
    if (!c) return <SinDato texto="Sin cambios" />;
    if (c.tipo === 'nuevo') return <Chip tono="info">Nuevo</Chip>;
    const precio = c.campos.find((x) => x.campo === 'precioBase');
    if (precio && precio.antes && precio.despues) {
      const pct = ((precio.despues - precio.antes) / precio.antes) * 100;
      return <Chip tono={pct > 0 ? 'exito' : 'peligro'}>{pct > 0 ? 'Subió' : 'Bajó'} {numero(Math.abs(pct), 1)} %</Chip>;
    }
    if (p.vigencias?.length) return <Chip tono="corregido">{plural(p.vigencias.length + 1, 'precio', 'precios')} en el periodo</Chip>;
    return <Chip tono="corregido">{c.campos.some((x) => /^(comision|sinComision)/.test(x.campo)) ? 'Cambió la comisión' : 'Cambió el precio'}</Chip>;
  };
  const comision = (campo, prioridad) => {
    const n = campo === 'comision1' ? 1 : 2;
    return { id: campo, prioridad, titulo: `Comisión ${n}`, alinear: 'fin', valor: (p) => (ver(p).sinComision ? -1 : ver(p)[campo]),
      celda: (p) => { const v = ver(p); return v.sinComision ? (n === 1 ? 'No paga' : <SinDato texto="No paga" />) : v[campo] === null || v[campo] === undefined ? <SinDato texto={`Sin comisión ${n}`} /> : <Monto centimos={v[campo]} />; } };
  };

  const columnas = [
    {
      id: 'producto', titulo: 'Producto', valor: (p) => p.descripcion,
      celda: (p) => (
        <span className="celda-doble">
          <strong className="celda-producto">{p.descripcion}</strong>
          <span className="nota">Código {p.codigo}, {ver(p).linea}</span>
        </span>
      ),
    },
    ...(listasPorGrupo.length ? [{ id: 'lista', prioridad: 2, titulo: 'Lista que rige', valor: (p) => lista(p).lista?.nombre ?? lista(p).version ?? null,
      celda: (p) => {
        const { lista: l, version, desde, salio } = lista(p);
        if (!version) return <SinDato texto="Sin lista" />;
        return (
          <span className="celda-doble celda-lista">
            <span>{l?.nombre ?? version}</span>
            <span className="nota">{salio ? 'Ya no viene en la lista' : l && l.nombre !== version ? version : `Desde el ${fechaCorta(desde, Number(periodo.hasta.slice(0, 4)))}`}</span>
          </span>
        );
      } }] : []),
    { id: 'real', titulo: 'Precio público', alinear: 'fin', valor: (p) => ver(p).precioBase,
      celda: (p) => {
        const v = ver(p);
        if (v.precioBase === null || v.precioBase === undefined) return <SinDato texto="Sin precio" />;
        const ultima = p.vigencias?.at(-1); // siempre dentro del periodo, por eso va sin año
        return ultima ? (
          <span className="celda-doble celda-doble--fin">
            <Monto centimos={v.precioBase} />
            <span className="nota">Desde el {fechaCorta(ultima.desde, Number(ultima.desde.slice(0, 4)))}</span>
          </span>
        ) : <Monto centimos={v.precioBase} />;
      } },
    { id: 'min', prioridad: 3, titulo: 'Precio mínimo', alinear: 'fin', valor: (p) => ver(p).precioMinimo,
      celda: (p) => { const v = ver(p); return v.precioMinimo === null || v.precioMinimo === undefined ? <SinDato texto="Sin precio mínimo" /> : <Monto centimos={v.precioMinimo} />; } },
    comision('comision1'),
    comision('comision2', 2),
    { id: 'ventas', prioridad: 2, titulo: 'Ventas', alinear: 'fin', valor: vendidas, celda: (p) => (vendidas(p) ? numero(vendidas(p), 0) : <SinDato texto="Sin ventas" />) },
    ...(anterior ? [{ id: 'cambio', prioridad: 3, titulo: 'Cambio', valor: (p) => (cambioDe.has(p.codigo) ? 1 : 0), celda: textoCambio }] : []),
    { id: 'estado', titulo: 'Datos', valor: (p) => ver(p).pendientes.length,
      celda: (p) => { const [primero] = ver(p).pendientes; return primero ? <Chip tono="advertencia">{NOMBRE_PENDIENTE[primero]}</Chip> : <span className="nota">Completo</span>; } },
  ];

  // Con la ficha abierta la lista solo sirve para elegir: los demás datos están en la ficha.
  const columnasVisibles = abierto ? columnas.filter((c) => ['producto', 'real', 'estado'].includes(c.id)) : columnas;

  // Lo que falta completar empieza por lo más vendido. Lo demás, en orden alfabético.
  const orden = ordenElegido ?? (activo.pendiente ? { id: 'ventas', desc: true } : { id: 'producto', desc: false });
  const filas = ordenarFilas(buscarProductos(productos, q).filter((p) => activo.cumple(p) && (!linea || ver(p).linea === linea) && (!filtroLista || deLista(p, filtroLista))), columnas, orden);
  const quitarFiltros = () => cambiar({ q: '', filtro: '', linea: '', lista: '' });

  const elegido = abierto ? productos.find((p) => p.codigo === abierto) : null;
  const lugarEnLista = filas.findIndex((p) => p.codigo === abierto);
  const irA = (p) => cambiar({ producto: p?.codigo ?? '', editar: '', nuevo: '', codigo: '' });
  /** Si el producto ya no pertenece a la lista de pendientes que se ve, se abre el siguiente. */
  const seguir = () => irA(filas[lugarEnLista + 1] ?? filas[lugarEnLista - 1]);

  const original = editar ? productos.find((p) => p.codigo === editar) : null;
  const panelAbierto = Boolean(original || nuevo);
  const pendiente = nuevo && params.get('codigo') ? sinRegistrar.find((x) => x.codigo === params.get('codigo')) : null;
  const inicial = borradorDe(original ?? (pendiente ? { codigo: pendiente.codigo, descripcion: pendiente.descripcion, unidad: pendiente.unidad, linea: pendiente.linea } : null));
  const ultimaClave = useRef('');
  if (panelAbierto) ultimaClave.current = `${editar ?? ''}|${nuevo ?? ''}|${params.get('codigo') ?? ''}|${lugar.state?.id ?? ''}`;
  const alGuardar = (guardado) => {
    if (lugar.state?.volver) navegar(lugar.state.volver);
    else if (activo.pendiente && lugarEnLista >= 0 && !activoCumple(guardado)) seguir();
    else irA(guardado);
  };
  const activoCumple = (p) => pendientesDeProducto(alCierre(p)).includes(activo.id);

  const descartar = (l) => mutate(todos(quitarListaGuardada(l.id), registrar({ accion: 'descartar-lista-precios', periodo: periodo.id, lista: l.nombre, desde: l.desde })), { mensaje: `Descartaste ${l.nombre}.` });
  // Se guardó para otro periodo. Si ya está abierto, se sigue ahí con la misma lista.
  const alGuardarLista = (l, otro) => { setTraspaso(null); setCola(null); return otro ? navegar(rutaDe('productos', { periodo: otro.id, actualizar: '1', guardada: l.id })) : cambiar({ actualizar: '', guardada: '', idLista: '' }); };

  const pasar = (file, cambios) => { setCola(null); setTraspaso(file); cambiar(cambios); };

  const origenes = [...new Set(productos.map((p) => p.origen).filter(Boolean))];

  return (
    <div className="pagina pagina--workbench">
      <PageHeader antetitulo={nombrePeriodo(periodo)} titulo="Catálogo de productos"
        acciones={!cerrado && <Boton icono={IconProducto} data-recorrido="agregar-producto" onClick={() => cambiar({ nuevo: '1', codigo: '', editar: '' })}>Agregar producto</Boton>} />
      <div className="pestanas" role="tablist" aria-label="Vista del catálogo" data-recorrido="pestanas-catalogo">
        {[['', 'Productos'], ['listas', 'Listas de precios']].map(([id, nombre]) => (
          <button key={id || 'productos'} type="button" role="tab" aria-selected={enListas === (id === 'listas')} className="pestana" onClick={() => cambiar({ vista: id, producto: '' })}>{nombre}</button>
        ))}
      </div>
      <div className="lista-cabecera lista-cabecera--compacta">
        <div>
          <p>
            {anterior ? `Lista de precios basada en la del periodo anterior: ${resumenCambios({ cambios: diferencias.cambios.length, nuevos: diferencias.nuevos.length })}.` : productos.length ? 'Primera lista de precios registrada.' : 'Sin lista de precios.'}
            {listasPorGrupo.length > 0 ? (listasPorGrupo.length === 1 ? ' Rige una lista.' : ` Rigen ${listasPorGrupo.length} listas a la vez, cada una con sus productos.`) : origenes.length > 0 && ` Actualizada con ${origenes.join(' y ')}.`}
          </p>
          {listas.length > 0 && (
            <details data-recorrido="listas-con-fecha">
              <summary>{plural(listas.length, 'lista aplicada', 'listas aplicadas')} en el periodo</summary>
              <ul className="listas-con-fecha" aria-label="Listas aplicadas en el periodo">
                {listas.map((l) => (
                  <li key={l.id}>
                    <strong>{l.lista}</strong> <span>Desde el {fecha(l.desde)}</span> <span>{plural(l.productos, 'producto', 'productos')}</span>
                    {!cerrado && <Boton variante="fantasma" aria-label={`Quitar ${l.lista}, desde el ${fecha(l.desde)}`} onClick={() => cambiar({ quitar: l.id, producto: '', editar: '', nuevo: '' })}>Quitar lista</Boton>}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
        {cerrado ? <Chip>Periodo cerrado, solo lectura</Chip> : (
          <div className="lista-cabecera__acciones">
            <Boton data-recorrido="completar-excel" onClick={() => pasar(null, { inicial: '1', editar: '', nuevo: '' })}>Completar con el Excel de comisiones</Boton>
            <Boton variante="primario" icono={IconCargar} data-recorrido="actualizar-lista" onClick={() => pasar(null, { actualizar: '1', editar: '', nuevo: '' })}>Cargar lista de precios</Boton>
          </div>
        )}
      </div>

      {porAplicar.map((l) => (
        <Banner key={l.id} accion={<><Boton onClick={() => descartar(l)}>Descartar</Boton><Boton variante="primario" onClick={() => cambiar({ actualizar: '1', guardada: l.id, editar: '', nuevo: '', producto: '' })}>Ver y aplicar</Boton></>}>
          <strong>{l.nombre} rige desde el {fecha(l.desde)} y todavía no se aplica.</strong> La guardaste para este periodo.
        </Banner>
      ))}
      {enEspera.map((l) => (
        <Banner key={l.id} tono="info" icono={IconInfo} accion={<Boton onClick={() => descartar(l)}>Descartar</Boton>}>
          <strong>{l.nombre} está guardada para el periodo {nombrePeriodo(periodoDeFecha(l.desde)).replace(/^D/, 'd')}.</strong> Cuando lo abras, la app te propone aplicarla.
        </Banner>
      ))}
      {!cerrado && productos.length > 0 && sinRegistrar.length > 0 && (
        <div className="formulario-panel">
          <Banner>
            <strong>{plural(sinRegistrar.length, 'producto vendido no está', 'productos vendidos no están')} en la lista de precios.</strong> {sinRegistrar.length === 1 ? 'Tiene' : 'Tienen'} ventas en SIEERP, pero su código no figura en el catálogo. Sin precio ni comisión, esas ventas quedan en Por revisar. Carga la lista que {sinRegistrar.length === 1 ? 'lo incluya o regístralo' : 'los incluya o regístralos'} aquí. Al cargarla, la app dice por qué falta cada uno.
          </Banner>
          <details className="detalle-plegable" open={sinRegistrar.length <= 3} data-recorrido="sin-registrar">
            <summary>{sinRegistrar.length === 1 ? 'Ver el producto' : `Ver los ${numero(sinRegistrar.length, 0)} productos`}</summary>
            <table className="tabla-cambios" aria-label="Productos vendidos sin registrar">
              <thead><tr><th scope="col">Producto</th><th scope="col" className="fin">Ventas</th><th scope="col"><span className="solo-lectores">Registrar</span></th></tr></thead>
              <tbody>{sinRegistrar.map((x) => (
                <tr key={x.codigo}>
                  <td className="tabla-cambios__producto"><strong>{x.descripcion}</strong><span className="nota">Código {x.codigo}</span></td>
                  <td className="fin">{numero(x.ventas, 0)}</td>
                  <td className="fin"><Boton aria-label={`Registrar ${x.descripcion}`} onClick={() => cambiar({ nuevo: '1', codigo: x.codigo, editar: '' })}>Registrar producto</Boton></td>
                </tr>
              ))}</tbody>
            </table>
          </details>
        </div>
      )}

      {enListas ? (
        <ListasDePrecios listas={listasPorGrupo} periodo={periodo} soloLectura={cerrado} meses={params.get('meses')} onMeses={(meses) => cambiar({ meses })}
          onCargar={(id) => pasar(null, { actualizar: '1', idLista: id ?? '', editar: '', nuevo: '' })} onEditar={(id) => cambiar({ editarLista: id })} onVerProductos={(id) => cambiar({ vista: '', lista: id, q: '', filtro: '', linea: '' })} />
      ) : <>
      <BarraLista etiqueta="Filtros de productos" visibles={filas.length} total={productos.length} unidad={['producto', 'productos']}
        filtrada={Boolean(q || filtro || linea || filtroLista)} onQuitar={quitarFiltros}>
        <Busqueda etiqueta="Buscar producto" ejemplo="Código, SAP, descripción o marca" valor={q} onCambio={(texto) => cambiar({ q: texto })} />
        <FiltroLista etiqueta="Línea de producto" valor={linea} onCambio={(id) => cambiar({ linea: id })} opciones={opcionesLinea} />
        <FiltroLista etiqueta="Mostrar" valor={filtroLista ? `${DE_LISTA}${filtroLista}` : filtro} onCambio={(id) => { setOrden(null); cambiar(id.startsWith(DE_LISTA) ? { filtro: '', lista: id.slice(DE_LISTA.length) } : { filtro: id, lista: '' }); }} data-recorrido="filtros"
          opciones={[...FILTROS.map(({ id, nombre, grupo, cumple }) => ({ id, nombre, grupo, cantidad: productos.filter(cumple).length })), ...opcionesLista]} />
      </BarraLista>

      <div className={`area ${elegido ? 'area--con-inspector area--ficha' : ''}`}>
        <Region desplazable data-recorrido="tabla-productos">
          <DataTable etiqueta="Productos" columnas={columnasVisibles} filas={filas} idFila={(p) => p.codigo} orden={orden} onOrden={setOrden}
            seleccion={abierto} onSeleccionar={(codigo) => cambiar({ producto: codigo, editar: '', nuevo: '' })} accion="Ver"
            vacio={(
              <EmptyState icono={productos.length ? IconBuscar : IconProducto} titulo={productos.length ? 'Ningún producto coincide con la búsqueda y los filtros' : 'La lista de precios no tiene productos'}
                accion={productos.length > 0 ? <Boton onClick={quitarFiltros}>Ver todos los productos</Boton>
                  : !cerrado && <Boton variante="primario" icono={IconCargar} onClick={() => pasar(null, { actualizar: '1', editar: '', nuevo: '' })}>Cargar lista de precios</Boton>}>
                {!productos.length && !cerrado && `Para empezar, elige el Excel con la lista de precios que envió logística. Los productos que no trae se pueden completar después con el Excel de comisiones.${sinRegistrar.length ? ` Las ventas del periodo tienen ${plural(sinRegistrar.length, 'producto', 'productos')} sin registrar.` : ''}`}
                {productos.length > 0 && q && 'Busca con una parte del código o de la descripción.'}
              </EmptyState>
            )} />
        </Region>
        {elegido && (
          <FichaProducto producto={elegido} rige={rigen.get(elegido.codigo)} periodo={periodo} calculo={calculo} soloLectura={cerrado}
            posicion={lugarEnLista >= 0 ? { actual: lugarEnLista + 1, total: filas.length } : null}
            onAnterior={lugarEnLista > 0 ? () => irA(filas[lugarEnLista - 1]) : undefined}
            onSiguiente={lugarEnLista >= 0 && filas[lugarEnLista + 1] ? () => irA(filas[lugarEnLista + 1]) : undefined}
            onEditar={() => cambiar({ editar: elegido.codigo })}
            onConfirmado={() => { if (activo.id === 'por-confirmar' && lugarEnLista >= 0) seguir(); }}
            onCerrar={() => irA(null)} />
        )}
      </div>
      </>}

      <EditarLista key={params.get('editarLista') ?? 'sin-lista'} lista={cerrado ? null : listasPorGrupo.find((l) => l.id === params.get('editarLista')) ?? null} listas={listasPorGrupo} periodo={periodo} onCerrar={() => cambiar({ editarLista: '' })} />
      <PanelProducto key={ultimaClave.current} abierto={panelAbierto} original={original?.codigo ?? null} inicial={inicial} previo={original} recuperado={lugar.state?.borrador} urlPanel={`${lugar.pathname}${lugar.search}`} calculo={calculo}
        porConfirmar={original?.porConfirmar ? original : null} productos={productos} recargo={recargo} lineas={lineasSieerp} periodo={periodo} soloLectura={cerrado} onGuardado={alGuardar}
        onCerrar={() => (lugar.state?.volver ? navegar(lugar.state.volver) : cambiar({ editar: '', nuevo: '', codigo: '' }))} />
      <ListaInicial key={inicialAbierta ? 'lista-abierta' : 'lista-cerrada'} abierto={inicialAbierta} periodo={periodo} productos={productos} archivoElegido={traspaso}
        onListaDePrecios={(file) => pasar(file, { inicial: '', actualizar: '1' })} onCerrar={() => pasar(null, { inicial: '' })} />
      <ActualizarLista key={actualizando ? `abierto|${periodo.id}|${params.get('guardada') ?? ''}|${turno}` : 'cerrado'} abierto={actualizando} periodo={periodo} productos={productos} guardada={guardada} onGuardada={alGuardarLista} archivoElegido={guardada || cola ? null : traspaso}
        cola={cola} idLista={cola ? null : params.get('idLista') || null} onSiguiente={(archivos) => { setCola(archivos); setTurno((n) => n + 1); cambiar({ guardada: '', idLista: '' }); }}
        onExcelDeComisiones={(file) => pasar(file, { actualizar: '', guardada: '', inicial: '1' })} onCerrar={() => pasar(null, { actualizar: '', guardada: '', idLista: '' })} />
      <QuitarLista key={periodo.id} lista={porQuitar} periodo={periodo} calculo={calculo} onCerrar={() => cambiar({ quitar: '' })} />
    </div>
  );
}

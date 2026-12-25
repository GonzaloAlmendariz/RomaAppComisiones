import { useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useConsulta } from '../../lib/consulta.js';
import { vendedoresSinRegistrar } from '../../domain/analisis.js';
import { idsValidos, localesDe, localesDelVendedor, ventasEnLocal, ventasPorPunto } from '../../domain/locales.js';
import { leerMonto } from '../../domain/dinero.js';
import { nombrePeriodo } from '../../domain/periodo.js';
import { validarVendedor } from '../../domain/validacion.js';
import { fecha, fechaCorta, nombrePropio, numero, plural } from '../../lib/formato.js';
import { IconBuscar, IconVendedor } from '../../lib/icons.js';
import { rutaDe } from '../../navigation.js';
import { useDatos, usePeriodo } from '../../store/DatosContext.jsx';
import { fijarCuotas, guardarVendedor, registrar, todos } from '../../store/mutators.js';
import { useBorrador } from '../../store/useBorrador.js';
import { BorradorRecuperado, EstadoBorrador } from '../../ui/borrador.jsx';
import { avisoInusual, Banner, CampoFecha, CampoMonto, CampoTexto, Casillas, PanelLateral, Seccion, Segmentado } from '../../ui/formulario.jsx';
import { Boton, Chip, DataTable, EmptyState, Monto, Region, SinDato } from '../../ui/ui.jsx';
import { BarraLista, Busqueda, FiltroLista } from '../../ui/lista.jsx';
import { Avatar } from '../../ui/viz.jsx';

const normalizar = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const aTexto = (c) => (c === null || c === undefined ? '' : numero(c / 100));

function borradorDe(v, cuotas) {
  return {
    codigo: v?.codigo ?? '',
    nombre: v?.nombre ?? '',
    fechaIngreso: v?.fechaIngreso ?? '',
    estado: v?.estado ?? 'activo',
    fechaSalida: v?.fechaSalida ?? '',
    locales: (v?.locales ?? []).join(),
    cuota1: aTexto(cuotas?.[0]),
    cuota2: aTexto(cuotas?.[1]),
  };
}

/** Lo elegido en el borrador, que guarda texto: «local-1,local-2». */
const idsDe = (texto) => texto.split(',').filter(Boolean);

function PanelVendedor({ abierto, original, inicial, recuperado, urlPanel, periodo, calculo, vendedores, onCerrar }) {
  const { datos, mutate } = useDatos();
  const locales = localesDe(datos);
  const porPunto = useMemo(() => (abierto ? ventasPorPunto(datos.periodos) : new Map()), [abierto, datos.periodos]);
  const borrador = useBorrador({ tipo: 'vendedor', periodo: periodo.id, id: original ?? `nuevo|${inicial.codigo}` }, inicial, { recuperado, activo: abierto });
  const { b, setB } = borrador;
  const [intentado, setIntentado] = useState(false);
  const cambiar = (campo) => (valor) => setB((x) => ({ ...x, [campo]: valor }));
  const cerrado = periodo.estado === 'cerrado';

  const valores = { ...b, cuota1: leerMonto(b.cuota1), cuota2: leerMonto(b.cuota2) };
  const errores = validarVendedor(valores, vendedores, original);
  const hayCambios = JSON.stringify(b) !== JSON.stringify(inicial);
  const err = (c) => (intentado ? errores[c] : undefined);
  const elegidos = idsDe(b.locales);
  const elegirLocal = (id, activo) => cambiar('locales')(idsValidos(activo ? [...elegidos, id] : elegidos.filter((x) => x !== id), locales).join());
  const enEseLocal = (local) => {
    const x = ventasEnLocal(porPunto.get(b.codigo.trim()), local);
    return x && x.ventas ? `${x.ventas} de ${plural(x.total, 'venta', 'ventas')} según SIEERP` : null;
  };
  const previo = (c) => avisoInusual(valores[c], leerMonto(inicial[c]), 'la actual');

  const guardar = (e) => {
    e.preventDefault();
    setIntentado(true);
    if (Object.keys(errores).length) return;
    const codigo = b.codigo.trim();
    const pasos = [guardarVendedor({ ...b, codigo, locales: elegidos }, original)];
    if (!cerrado) {
      if (original && original !== codigo) pasos.push(fijarCuotas(periodo.id, original, []));
      pasos.push(fijarCuotas(periodo.id, codigo, [valores.cuota1, valores.cuota2]));
    }
    pasos.push(registrar({ accion: original ? 'editar-vendedor' : 'registrar-vendedor', vendedor: codigo }));
    borrador.terminar();
    mutate(todos(...pasos), { mensaje: original ? `Guardaste los cambios de ${b.nombre.trim()}.` : `Registraste a ${b.nombre.trim()}.`,
      volver: { url: urlPanel, borrador: b }, pagos: { periodo, calculo, vendedor: original === codigo ? { codigo, nombre: b.nombre.trim() } : undefined } });
    onCerrar();
  };

  return (
    <PanelLateral abierto={abierto} onCerrar={onCerrar}
      antetitulo={original ? `Código ${original}` : 'Nuevo vendedor'}
      titulo={original ? (b.nombre.trim() || 'Vendedor') : 'Registrar vendedor'}
      pie={(
        <>
          <EstadoBorrador borrador={borrador} onDescartado={onCerrar} />
          <Boton onClick={onCerrar}>Cerrar</Boton>
          <Boton variante="primario" type="submit" form="form-vendedor" disabled={original && !hayCambios} motivo="No hay cambios por guardar">
            {original ? 'Guardar cambios' : 'Registrar vendedor'}
          </Boton>
        </>
      )}>
      <form id="form-vendedor" data-recorrido="datos-vendedor" className="formulario-panel" onSubmit={guardar} noValidate>
        <BorradorRecuperado borrador={borrador} />
        <Seccion titulo="Datos del vendedor" columnas={2}>
          <CampoTexto etiqueta="Código en SIEERP" valor={b.codigo} onCambio={cambiar('codigo')} error={errores.codigo} mostrar={intentado} maxLength={6} />
          <CampoFecha etiqueta="Fecha de ingreso" valor={b.fechaIngreso} onCambio={cambiar('fechaIngreso')} />
          <CampoTexto etiqueta="Nombre completo" valor={b.nombre} onCambio={cambiar('nombre')} error={errores.nombre} mostrar={intentado} ancho maxLength={80} />
        </Seccion>

        <Seccion titulo="Locales" data-recorrido="locales-vendedor">
          {locales.length
            ? <Casillas opciones={locales.map((l) => ({ id: l.id, nombre: l.nombre, detalle: enEseLocal(l) }))} elegidas={elegidos} onCambio={elegirLocal} />
            : <p className="nota">Todavía no hay locales. <Link className="enlace" to={rutaDe('locales', { periodo: periodo.id })}>Registrar locales</Link></p>}
        </Seccion>

        <Seccion titulo={`Cuota del periodo del ${nombrePeriodo(periodo).replace(/^Del /, '')}`} columnas={2}>
          <CampoMonto etiqueta="Nivel 1" valor={b.cuota1} onCambio={cambiar('cuota1')} error={errores.cuota1} mostrar={intentado} aviso={previo('cuota1')} disabled={cerrado} placeholder="85 000,00" data-foco={(original && !inicial.cuota1 && !cerrado) || undefined} />
          <CampoMonto etiqueta="Nivel 2" valor={b.cuota2} onCambio={cambiar('cuota2')} error={errores.cuota2} mostrar={intentado} aviso={previo('cuota2')} disabled={cerrado} placeholder="110 000,00" />
          {cerrado && <p className="nota campo--completo">El periodo está cerrado y sus cuotas no se pueden cambiar.</p>}
        </Seccion>

        <Seccion titulo="Situación laboral">
          <Segmentado etiqueta="Estado" valor={b.estado} onCambio={cambiar('estado')} opciones={[['activo', 'Activo'], ['retirado', 'Retirado']]} />
          {b.estado === 'retirado' && (
            <>
              <CampoFecha etiqueta="Fecha de salida" valor={b.fechaSalida} onCambio={cambiar('fechaSalida')} error={err('fechaSalida')} />
              <p className="nota">Sus ventas posteriores a esa fecha quedarán por revisar.</p>
            </>
          )}
        </Seccion>
      </form>
    </PanelLateral>
  );
}

export default function VendedoresConfig() {
  const { datos } = useDatos();
  const { periodo, calculo } = usePeriodo();
  const [params, cambiar] = useConsulta(['editar', 'nuevo']);
  const q = params.get('q') ?? '';
  const filtro = params.get('filtro') ?? '';
  const editar = params.get('editar');
  const nuevo = params.get('nuevo');
  const lugar = useLocation();
  const navegar = useNavigate();

  const cuotas = periodo.config.cuotas;
  const ventas = useMemo(() => {
    const m = new Map();
    calculo.liquidaciones.forEach((l) => m.set(l.codigoVendedor, l.ventas));
    return m;
  }, [calculo]);
  const cuotaDe = useMemo(() => new Map(calculo.liquidaciones.map((l) => [l.codigoVendedor, l.cuota])), [calculo]);
  const celdaCuota = (v, i) => {
    const c = cuotas[v.codigo]?.[i];
    if (!c) return null;
    const ajustada = cuotaDe.get(v.codigo);
    if (!ajustada?.proporcional) return <Monto centimos={c} />;
    return (
      <span className="celda-doble celda-doble--fin">
        <Monto centimos={ajustada.cuotas[i]} />
        <span className="nota">Por {ajustada.dias} de {ajustada.diasPeriodo} días</span>
      </span>
    );
  };
  const sinRegistrar = useMemo(() => vendedoresSinRegistrar(calculo.lineas, datos.vendedores), [calculo, datos.vendedores]);

  const locales = localesDe(datos);
  const suyos = (v) => localesDelVendedor(v, locales).map((l) => l.nombre);

  const FILTROS = [
    ['', 'Todos', () => true],
    ['activos', 'Activos', (v) => v.estado !== 'retirado'],
    ['retirados', 'Retirados', (v) => v.estado === 'retirado'],
    ['sin-local', 'Sin local', (v) => v.estado !== 'retirado' && !suyos(v).length],
    ['sin-cuota', 'Sin cuota', (v) => v.estado !== 'retirado' && !cuotas[v.codigo]?.length],
  ];
  const cumple = FILTROS.find(([id]) => id === filtro)?.[2] ?? (() => true);
  const filas = datos.vendedores
    .filter((v) => cumple(v) && (!q || normalizar(`${v.codigo} ${v.nombre} ${suyos(v).join(' ')}`).includes(normalizar(q))))
    .sort((a, b) => (a.estado === 'retirado') - (b.estado === 'retirado') || a.codigo.localeCompare(b.codigo));

  const original = editar ? datos.vendedores.find((v) => v.codigo === editar) : null;
  const panelAbierto = Boolean(original || nuevo);
  const inicial = original
    ? borradorDe(original, cuotas[original.codigo])
    : borradorDe(nuevo ? { codigo: params.get('codigo') ?? '', nombre: nombrePropio(params.get('nombre') ?? '') } : null);

  // La clave reinicia el borrador al abrir otro vendedor, y se conserva al cerrar para que el panel salga animado.
  const ultimaClave = useRef('');
  if (panelAbierto) ultimaClave.current = `${editar ?? ''}|${nuevo ?? ''}|${params.get('codigo') ?? ''}|${lugar.state?.id ?? ''}`;
  const clavePanel = ultimaClave.current;

  const columnas = [
    {
      id: 'vendedor', titulo: 'Vendedor', valor: (v) => v.nombre,
      celda: (v) => (
        <span className="celda-persona">
          <Avatar nombre={v.nombre} />
          <span className="celda-persona__texto">
            <strong>{v.nombre}</strong>
            <span className="nota">Código {v.codigo}</span>
          </span>
        </span>
      ),
    },
    { id: 'locales', titulo: 'Locales', valor: (v) => suyos(v).join(', '), celda: (v) => suyos(v).join(', ') || <SinDato texto="Sin local" /> },
    { id: 'ingreso', prioridad: 3, titulo: 'Ingreso', valor: (v) => v.fechaIngreso ?? '', celda: (v) => (v.fechaIngreso ? fecha(v.fechaIngreso) : <SinDato />) },
    { id: 'c1', titulo: 'Cuota nivel 1', alinear: 'fin', valor: (v) => cuotas[v.codigo]?.[0] ?? null,
      celda: (v) => celdaCuota(v, 0) ?? (v.estado === 'retirado' ? <SinDato texto="Sin cuota" /> : <Chip tono="advertencia">Sin cuota</Chip>) },
    { id: 'c2', prioridad: 2, titulo: 'Cuota nivel 2', alinear: 'fin', valor: (v) => cuotas[v.codigo]?.[1] ?? null,
      celda: (v) => celdaCuota(v, 1) ?? <SinDato texto="Sin cuota" /> },
    { id: 'ventas', prioridad: 3, titulo: 'Ventas del periodo', alinear: 'fin', valor: (v) => ventas.get(v.codigo) ?? 0,
      celda: (v) => <Monto centimos={ventas.get(v.codigo) ?? 0} /> },
    {
      id: 'estado', titulo: 'Estado', valor: (v) => v.estado,
      celda: (v) => (v.estado === 'retirado'
        ? <Chip>{v.fechaSalida ? `Retirado el ${fechaCorta(v.fechaSalida)}` : 'Retirado'}</Chip>
        : <Chip tono="exito">Activo</Chip>),
    },
  ];

  return (
    <div className="config__workbench">
      {sinRegistrar.map((s) => (
        <Banner key={s.codigo} accion={(
          <Boton onClick={() => cambiar({ nuevo: '1', codigo: s.codigo, nombre: s.nombre, editar: '' })}>Registrar vendedor</Boton>
        )}>
          <strong>El código {s.codigo} no está registrado.</strong> Aparece en {plural(s.ventas, 'venta', 'ventas')} de este periodo
          a nombre de {nombrePropio(s.nombre)}.
        </Banner>
      ))}

      <BarraLista etiqueta="Filtros de vendedores" visibles={filas.length} total={datos.vendedores.length} unidad={['vendedor', 'vendedores']}
        accion={(
          <Boton variante="primario" icono={IconVendedor} data-recorrido="agregar"
            onClick={() => cambiar({ nuevo: '1', codigo: '', nombre: '', editar: '' })}>Agregar vendedor</Boton>
        )}>
        <Busqueda etiqueta="Buscar vendedor" ejemplo="Nombre, código o local" valor={q} onCambio={(texto) => cambiar({ q: texto })} />
        <FiltroLista etiqueta="Situación" valor={filtro} onCambio={(id) => cambiar({ filtro: id })}
          opciones={FILTROS.map(([id, nombre, f]) => ({ id, nombre, cantidad: datos.vendedores.filter(f).length }))} />
      </BarraLista>

      <Region desplazable data-recorrido="tabla-config">
        <DataTable etiqueta="Vendedores registrados" columnas={columnas} filas={filas} idFila={(v) => v.codigo}
          seleccion={editar} onSeleccionar={(codigo) => cambiar({ editar: codigo, nuevo: '' })} accion="Editar"
          vacio={(
            <EmptyState icono={datos.vendedores.length ? IconBuscar : IconVendedor} titulo={!datos.vendedores.length ? 'Sin vendedores registrados' : q ? `Ningún vendedor coincide con "${q}"` : `Ningún vendedor con el filtro "${FILTROS.find(([id]) => id === filtro)?.[1] ?? 'Todos'}"`}
              accion={(q || filtro) && <Boton onClick={() => cambiar({ q: '', filtro: '' })}>Ver todos los vendedores</Boton>} />
          )} />
      </Region>

      <PanelVendedor key={clavePanel} abierto={panelAbierto}
        original={original?.codigo ?? null} inicial={inicial} recuperado={lugar.state?.borrador} urlPanel={`${lugar.pathname}${lugar.search}`} periodo={periodo} calculo={calculo} vendedores={datos.vendedores}
        onCerrar={() => (lugar.state?.volver ? navegar(lugar.state.volver) : cambiar({ editar: '', nuevo: '', codigo: '', nombre: '' }))} />
    </div>
  );
}


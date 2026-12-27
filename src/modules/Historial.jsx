import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { buscarCambios, GRUPOS, leerHistorial } from '../domain/historial.js';
import { nombrePeriodo } from '../domain/periodo.js';
import { useConsulta } from '../lib/consulta.js';
import { fecha, fechaHora, soles } from '../lib/formato.js';
import { IconBuscar, IconHistorial } from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos, usePeriodo } from '../store/DatosContext.jsx';
import { BarraLista, Busqueda, FiltroLista } from '../ui/lista.jsx';
import { MotivoDelCambio } from './ajustes.jsx';
import { textoCambio } from './textosCambio.js';
import { Boton, DataTable, EmptyState, PageHeader, Region, SinDato } from '../ui/ui.jsx';

const DESTINOS = { vendedores: 'Ver vendedor', equipo: 'Ver vendedor', locales: 'Ver locales', productos: 'Ver producto', reglas: 'Ver reglas', carga: 'Ver carga', reportes: 'Ver reportes', revisar: 'Ver ventas' };
const textoDestino = ({ destino }) => (destino.linea ? 'Ver venta' : destino.modulo === 'productos' && !destino.producto ? 'Ver catálogo' : DESTINOS[destino.modulo]);

const COLUMNAS = [
  { id: 'fecha', titulo: 'Fecha', valor: (f) => f.fecha,
    celda: (f) => <span className="celda-doble"><span className="monto">{fechaHora(f.fecha) || 'Sin fecha'}</span><span className="nota">{f.persona || 'Sin nombre'}</span></span> },
  { id: 'cambio', titulo: 'Cambio', valor: (f) => f.titulo,
    celda: (f) => (
      <span className="celda-doble celda-cambio">
        <strong>{f.titulo}</strong>
        {f.sobre && <span>{f.sobre.nombre}</span>}
        {(f.sobre?.detalle || f.sobre?.desde) && <span className="nota">{f.sobre.desde ? `Desde el ${fecha(f.sobre.desde)}` : f.sobre.detalle}</span>}
      </span>
    ) },
  { id: 'detalle', titulo: 'Valores y motivo', valor: (f) => f.cambios.length,
    celda: (f) => (f.cambios.length || f.notas.length || f.ajuste || f.motivo ? (
      <span className="celda-doble celda-cambio">
        {f.cambios.map((c) => <span key={c.dato}>{textoCambio(c)}</span>)}
        {f.notas.map((n) => <span key={n} className="nota">{n}</span>)}
        {/* El motivo se escribe en la misma fila, sin abrir lo que se cambió. */}
        {(f.ajuste || f.motivo) && <span role="presentation" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}><MotivoDelCambio cambio={f} /></span>}
      </span>
    ) : <SinDato texto="Sin valores" />) },
  { id: 'efecto', titulo: 'Cambio en el pago', alinear: 'fin', valor: (f) => (f.efecto ? f.efecto.despues - f.efecto.antes : 0),
    celda: ({ efecto }) => (efecto ? (
      <span className="celda-doble celda-doble--fin">
        <strong className="monto">{efecto.despues > efecto.antes ? '+' : ''}{soles(efecto.despues - efecto.antes)}</strong>
        <span className="nota">{efecto.de === null ? 'Queda' : efecto.de === 'periodo' ? 'El periodo queda' : `${efecto.de} queda`} en {soles(efecto.despues)}</span>
      </span>
    ) : <SinDato texto="Sin cambio en el pago" />) },
];

/** Qué se cambió en el periodo, cuándo y quién lo hizo. Solo se lee: cada fila abre lo que se cambió. */
export default function Historial() {
  const { datos } = useDatos();
  const { periodo } = usePeriodo();
  const navegar = useNavigate();
  const [params, cambiar] = useConsulta();
  const q = params.get('q') ?? '';
  const tipo = params.get('tipo') ?? '';
  const vendedor = params.get('vendedor') ?? '';
  const motivo = params.get('motivo') ?? '';

  // Un registro sin periodo se muestra en todos.
  const filas = useMemo(() => leerHistorial(datos).filter((f) => !f.periodo || f.periodo === periodo.id), [datos, periodo.id]);
  const deTipo = (f, id) => !id || f.grupo === id;
  const deVendedor = (f, codigo) => !codigo || f.vendedor === codigo;
  // Solo a un ajuste le puede faltar el motivo: una carga o una venta revisada no lo necesitan.
  const deMotivo = (f, id) => !id || (id === 'con' ? f.conMotivo : f.ajuste && !f.conMotivo);
  const contar = (cumple) => filas.filter(cumple).length;
  const tipos = [{ id: '', nombre: 'Todos', cantidad: contar((f) => deVendedor(f, vendedor) && deMotivo(f, motivo)) },
    ...GRUPOS.map((g) => ({ ...g, cantidad: contar((f) => f.grupo === g.id && deVendedor(f, vendedor) && deMotivo(f, motivo)) })).filter((g) => g.cantidad || g.id === tipo)];
  const codigos = [...new Set([...filas.map((f) => f.vendedor), vendedor].filter(Boolean))];
  const vendedores = [{ id: '', nombre: 'Todos', cantidad: contar((f) => deTipo(f, tipo) && deMotivo(f, motivo)) },
    ...codigos.map((codigo) => ({ id: codigo, nombre: datos.vendedores.find((v) => v.codigo === codigo)?.nombre ?? `Código ${codigo}`, cantidad: contar((f) => f.vendedor === codigo && deTipo(f, tipo) && deMotivo(f, motivo)) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))];
  const motivos = [['', 'Todos'], ['con', 'Con motivo'], ['sin', 'Ajustes sin motivo']].map(([id, nombre]) => ({ id, nombre, cantidad: contar((f) => deMotivo(f, id) && deTipo(f, tipo) && deVendedor(f, vendedor)) }));
  const visibles = buscarCambios(filas.filter((f) => deTipo(f, tipo) && deVendedor(f, vendedor) && deMotivo(f, motivo)), q);
  const quitar = () => cambiar({ q: '', tipo: '', vendedor: '', motivo: '' });

  return (
    <div className="pagina">
      <PageHeader antetitulo={nombrePeriodo(periodo)} titulo="Historial de cambios" />
      {filas.length > 0 && (
        <BarraLista etiqueta="Filtros del historial" visibles={visibles.length} total={filas.length} unidad={['cambio', 'cambios']}
          filtrada={Boolean(q || tipo || vendedor || motivo)} onQuitar={quitar}>
          <Busqueda etiqueta="Buscar un cambio" ejemplo="Documento, producto o motivo" valor={q} onCambio={(texto) => cambiar({ q: texto })} />
          <FiltroLista etiqueta="Tipo" valor={tipo} onCambio={(id) => cambiar({ tipo: id })} opciones={tipos} data-recorrido="historial-filtros" />
          <FiltroLista etiqueta="Vendedor" valor={vendedor} onCambio={(id) => cambiar({ vendedor: id })} opciones={vendedores} />
          <FiltroLista etiqueta="Motivo" valor={motivo} onCambio={(id) => cambiar({ motivo: id })} opciones={motivos} data-recorrido="historial-motivo" />
        </BarraLista>
      )}
      <Region desplazable className="historial" data-recorrido="historial-tabla">
        <DataTable etiqueta="Cambios del periodo" columnas={COLUMNAS} filas={visibles} accion={textoDestino}
          onSeleccionar={(_, { destino: { modulo, ...consulta } }) => navegar(rutaDe(modulo, consulta))}
          vacio={filas.length
            ? (
              <EmptyState icono={IconBuscar} titulo={q ? `Ningún cambio coincide con "${q}"` : motivo === 'sin' ? 'Todos los ajustes tienen su motivo' : 'Ningún cambio con estos filtros'} accion={<Boton onClick={quitar}>Quitar filtros</Boton>} />
            ) : (
              <EmptyState icono={IconHistorial} titulo="Sin cambios en el periodo">
                Aquí quedan las correcciones, los ajustes de cuotas y descuentos, los precios y las cargas de ventas.
              </EmptyState>
            )} />
      </Region>
    </div>
  );
}

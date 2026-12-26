import { useNavigate } from 'react-router-dom';
import { fechaObjetivoCierre, nombrePeriodo } from '../domain/periodo.js';
import { NOMBRE_ESTADO_PERIODO } from '../domain/reporte.js';
import { enLista, fecha, nombrePropio, plural } from '../lib/formato.js';
import {
  IconAlDia, IconCargar, IconCuota, IconIr, IconObservacion, IconPago, IconProducto, IconRegla, IconRevisar, IconVendedor,
} from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { Region } from '../ui/ui.jsx';

/** «Hay ventas hasta el 5 de setiembre. Comprueba si faltan las de Ana y Luis.» */
function detalleDeCarga({ avance }) {
  if (!avance?.hasta) return 'Se usa el Excel descargado de SIEERP.';
  const { hasta, faltan } = avance;
  if (!faltan.length) return `Hay ventas hasta el ${fecha(hasta)}. Si no hubo más, confírmalo en Carga de ventas.`;
  const nombres = faltan.map((v) => nombrePropio(v.nombre).split(' ')[0]);
  const quienes = faltan.length <= 3 ? enLista(nombres) : `${nombres.slice(0, 2).join(', ')} y ${faltan.length - 2} vendedores más`;
  return `Hay ventas hasta el ${fecha(hasta)}. Comprueba si faltan las de ${quienes}.`;
}

const TEXTO_TAREA = {
  carga: {
    icono: IconCargar,
    pendiente: (t) => (t.avance?.hasta ? 'Cargar las ventas que faltan' : 'Cargar las ventas del periodo'),
    detalle: detalleDeCarga,
    etiqueta: (t) => t.avance?.faltan.length > 0 && `${t.avance.faltan.length === 1 ? 'Falta' : 'Faltan'} ${plural(t.avance.faltan.length, 'vendedor', 'vendedores')}`,
    listo: 'Las ventas del periodo están cargadas',
  },
  'lista-precios': {
    icono: IconProducto,
    pendiente: () => 'Cargar la lista de precios',
    detalle: (t) => `Faltan los datos de ${plural(t.cantidad, 'producto', 'productos')}. Con la lista se completan a la vez.`,
    listo: 'La lista de precios está cargada',
  },
  'filas-pendientes': {
    icono: IconCargar,
    pendiente: (t) => `Corregir ${plural(t.cantidad, 'venta que no se pudo cargar', 'ventas que no se pudieron cargar')}`,
    detalle: () => 'Tienen un dato dañado en el Excel y todavía no cuentan en ninguna comisión.',
    listo: 'No hay ventas sin cargar por un dato dañado',
  },
  'listas-guardadas': {
    icono: IconProducto,
    pendiente: (t) => (t.cantidad === 1 ? `Aplicar ${t.nombre}` : `Aplicar ${t.cantidad} listas de precios guardadas`),
    detalle: (t) => `La guardaste antes de abrir este periodo. Rige desde el ${fecha(t.desde)}.`,
    listo: 'Las listas guardadas están aplicadas',
  },
  revisar: {
    icono: IconRevisar,
    pendiente: (t) => `Revisar ${plural(t.cantidad, 'venta con observación', 'ventas con observación')}`,
    detalle: (t) => (t.trasLaLista ? 'Conviene hacerlo después de cargar la lista de precios. Varias se resuelven con ella.' : 'Necesitan una corrección o una confirmación antes del cierre.'),
    listo: 'Todas las ventas están revisadas',
  },
  'productos-desconocidos': {
    icono: IconProducto,
    pendiente: (t) => `Registrar ${plural(t.cantidad, 'producto que no está', 'productos que no están')} en la lista de precios`,
    detalle: 'Faltan su precio y su comisión.',
    listo: 'Todos los productos vendidos están en la lista de precios',
  },
  'vendedores-desconocidos': {
    icono: IconObservacion,
    pendiente: (t) => `Registrar ${plural(t.cantidad, 'vendedor que no está', 'vendedores que no están')} en la lista`,
    detalle: 'El código figura en SIEERP, pero no está registrado en la app.',
    listo: 'Todos los vendedores están registrados',
  },
  'productos-sin-precio': {
    icono: IconProducto,
    pendiente: (t) => `Completar el precio real de ${plural(t.cantidad, 'producto', 'productos')}`,
    detalle: 'Sin precio real no se puede calcular el sobreprecio.',
    filtro: { filtro: 'sin-precio' },
    listo: 'Todos los productos vendidos tienen precio real',
  },
  'productos-sin-comision': {
    icono: IconProducto,
    pendiente: (t) => `Configurar la comisión de ${plural(t.cantidad, 'producto', 'productos')}`,
    detalle: 'Hasta completarla, esas ventas no suman comisión.',
    filtro: { filtro: 'sin-comision' },
    listo: 'Todos los productos vendidos tienen comisión',
  },
  cuotas: {
    icono: IconCuota,
    pendiente: (t) => (t.sinCuota ? `Registrar la cuota de ${plural(t.sinCuota, 'vendedor', 'vendedores')}` : 'Confirmar las cuotas del periodo'),
    detalle: (t) => (t.sinCuota ? 'Sin cuota registrada, sus ventas se pagan con la Comisión 1.' : `Hay ${plural(t.cantidad, 'pregunta', 'preguntas')} por responder sobre las cuotas.`),
    listo: 'Todas las cuotas están registradas',
  },
  saldos: {
    icono: IconPago,
    pendiente: (t) => `Decidir ${plural(t.cantidad, 'saldo', 'saldos')} en contra del periodo anterior`,
    detalle: 'Elige si se descuentan en este periodo.',
    listo: 'No hay saldos por descontar',
  },
  pagos: {
    icono: IconPago,
    pendiente: (t) => `Confirmar ${plural(t.cantidad, 'pago distinto', 'pagos distintos')} de lo habitual`,
    detalle: 'Cambiaron mucho frente a los periodos anteriores del mismo vendedor.',
    listo: 'Los pagos se parecen a los de periodos anteriores',
  },
  reglas: {
    icono: IconRegla,
    pendiente: () => 'Confirmar las reglas de cálculo',
    detalle: 'Los montos son provisionales hasta que se confirmen.',
    listo: 'Las reglas de cálculo están confirmadas',
  },
  'visto-bueno': {
    icono: IconVendedor,
    pendiente: (t) => (t.parcial ? `Entregar ${plural(t.cantidad, 'liquidación lista', 'liquidaciones listas')}`
      : t.enviado ? `Registrar la respuesta de ${plural(t.cantidad, 'vendedor', 'vendedores')}` : 'Enviar las liquidaciones a visto bueno'),
    detalle: (t) => (t.luego ? 'Si las necesitas antes, puedes enviarlas desde Reportes.'
      : t.parcial ? 'Esos vendedores ya no tienen observaciones por resolver. Puedes registrar su visto bueno.' : 'Cada vendedor revisa su liquidación antes del cierre.'),
    listo: 'Todos los vendedores respondieron',
  },
  cierre: {
    icono: IconAlDia,
    pendiente: () => 'Cerrar el periodo',
    detalle: 'Al cerrarlo, los montos quedan fijos.',
    listo: 'El periodo está cerrado',
  },
};

const segun = (texto, tarea) => (typeof texto === 'function' ? texto(tarea) : texto);

function Tarea({ tarea, periodo }) {
  const navegar = useNavigate();
  const texto = TEXTO_TAREA[tarea.id];
  const Icono = texto.icono;
  const etiqueta = texto.etiqueta?.(tarea) || (tarea.ventas > 0 && `Afecta a ${plural(tarea.ventas, 'venta', 'ventas')}`);
  return (
    <li className="tarea">
      <button type="button" className="tarea__boton" onClick={() => navegar(rutaDe(tarea.modulo, { periodo: periodo.id, ...tarea.filtro, ...texto.filtro }))}>
        <span className="tarea__icono" aria-hidden="true"><Icono className="icono" /></span>
        <span className="tarea__texto">
          <strong>{texto.pendiente(tarea)}</strong>
          <span className="nota">{segun(texto.detalle, tarea)}</span>
        </span>
        {etiqueta && <span className="tarea__ventas">{etiqueta}</span>}
        <IconIr className="icono tarea__flecha" aria-hidden="true" />
      </button>
    </li>
  );
}

const Lista = ({ tareas, periodo }) => <ul className="tareas">{tareas.map((t) => <Tarea key={t.id} tarea={t} periodo={periodo} />)}</ul>;

/** Lo que conviene hacer cuando estén todas las ventas. Se puede hacer antes. */
function MasAdelante({ tareas, periodo }) {
  if (!tareas.length) return null;
  return (
    <div className="mas-adelante">
      <h3 className="avisos__titulo">Más adelante</h3>
      <p className="nota">Cuando estén las ventas hasta el {fecha(periodo.hasta)}.</p>
      <Lista tareas={tareas} periodo={periodo} />
    </div>
  );
}

const repartir = (tareas) => {
  const pendientes = tareas.filter((t) => t.cantidad > 0);
  return { ahora: pendientes.filter((t) => !t.luego), luego: pendientes.filter((t) => t.luego) };
};

/** Tareas del único periodo abierto. */
export function TareasDelPeriodo({ tareas, periodo, ventas }) {
  const { ahora, luego } = repartir(tareas);
  const cerrado = periodo.estado === 'cerrado';
  // Sin ventas cargadas todavía no hay nada que dar por completado.
  const alDia = ventas && !cerrado ? tareas.filter((t) => t.cantidad === 0) : [];
  return (
    <Region data-recorrido="tareas" titulo="Tareas pendientes" subtitulo={ahora.some((t) => t.ventas > 0) ? 'Primero aparecen los datos que afectan a varias ventas.' : undefined}>
      {ahora.length > 0 ? <Lista tareas={ahora} periodo={periodo} /> : (
        <div className="todo-listo">
          <IconAlDia className="todo-listo__icono" aria-hidden="true" />
          <p><strong>Sin tareas pendientes</strong></p>
          <p className="nota">{cerrado ? 'El periodo está cerrado y ya no se modifica.' : 'No falta ningún dato ni queda ninguna venta por revisar.'}</p>
        </div>
      )}
      <MasAdelante tareas={luego} periodo={periodo} />
      {alDia.length > 0 && (
        <details className="al-dia">
          <summary>{plural(alDia.length, 'tarea completada', 'tareas completadas')}</summary>
          <ul>
            {alDia.map((t) => <li key={t.id}><IconAlDia className="icono" aria-hidden="true" /> {TEXTO_TAREA[t.id].listo}</li>)}
          </ul>
        </details>
      )}
    </Region>
  );
}

/** Tareas a la vista por periodo cuando hay varios sin cerrar. Las demás se abren con un clic. */
const A_LA_VISTA = 3;

/** Un bloque por periodo sin cerrar, primero el que se cierra antes. */
export function TareasDeVariosPeriodos({ bloques }) {
  return bloques.map(({ periodo, tareas }, i) => {
    const { ahora, luego } = repartir(tareas);
    const resto = ahora.slice(A_LA_VISTA);
    return (
      <Region key={periodo.id} className="bloque-periodo" data-recorrido={i ? undefined : 'tareas'} titulo={nombrePeriodo(periodo)}
        subtitulo={`${NOMBRE_ESTADO_PERIODO[periodo.estado]}. Cierre previsto para el ${fecha(fechaObjetivoCierre(periodo))}.`}>
        {ahora.length > 0 ? <Lista tareas={ahora.slice(0, A_LA_VISTA)} periodo={periodo} />
          : <p className="bloque-periodo__listo"><IconAlDia className="icono" aria-hidden="true" /> Sin tareas pendientes por ahora.</p>}
        {resto.length > 0 && (
          <details className="al-dia">
            <summary>{plural(resto.length, 'tarea más', 'tareas más')}</summary>
            <Lista tareas={resto} periodo={periodo} />
          </details>
        )}
        <MasAdelante tareas={luego} periodo={periodo} />
      </Region>
    );
  });
}

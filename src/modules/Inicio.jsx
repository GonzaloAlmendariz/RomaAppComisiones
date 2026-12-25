import { useNavigate } from 'react-router-dom';
import { liquidacionAgregada, progresoRevision, tareasPendientes } from '../domain/analisis.js';
import { nombreTotal } from '../domain/calculo.js';
import { situacionDelCierre } from '../domain/cierre.js';
import { sumar } from '../domain/dinero.js';
import { productosDelPeriodo } from '../domain/listasPrecios.js';
import { diasEntre, fechaObjetivoCierre, hoyIso, nombrePeriodo } from '../domain/periodo.js';
import { bienvenida, fechaLarga, saludoSegunHora } from '../domain/saludo.js';
import { fecha, fechaCorta, fechaHora, numero, plural, porcentajeTexto, soles } from '../lib/formato.js';
import {
  IconAlDia, IconCargar, IconExportar, IconIr, IconObservacion, IconPlazo, IconProducto, IconRegla, IconResumen,
  IconPago, IconRevisar, IconVendedor, IconVentas,
} from '../lib/icons.js';
import { rutaDe } from '../navigation.js';
import { useDatos, usePeriodo } from '../store/DatosContext.jsx';
import { usePerfil } from '../store/PerfilContext.jsx';
import { CampoTexto } from '../ui/formulario.jsx';
import { Boton, CifraAnimada, Region } from '../ui/ui.jsx';
import { BotonRecorrido } from '../ui/Recorrido.jsx';
import { PreguntaGuia } from '../ui/PreguntaGuia.jsx';
import { PrimerosPasos } from '../ui/PrimerosPasos.jsx';
import { AvisoCopia } from '../ui/AvisoCopia.jsx';
import { useState } from 'react';
import { Insignia, Medidor, Pano, Pasos } from '../ui/viz.jsx';
import { ReglasPorConfirmar } from './comun.jsx';
import { pasosDelPeriodo } from './Resumen.jsx';

const TEXTO_TAREA = {
  carga: {
    icono: IconCargar,
    pendiente: () => 'Cargar las ventas del periodo',
    detalle: 'Se usa el Excel descargado de SIEERP.',
    listo: 'Las ventas del periodo están cargadas',
  },
  revisar: {
    icono: IconRevisar,
    pendiente: (t) => `Revisar ${plural(t.cantidad, 'venta con observación', 'ventas con observación')}`,
    detalle: 'Necesitan una corrección o una confirmación antes del cierre.',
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
    listo: 'Todos los productos vendidos tienen precio real',
  },
  'productos-sin-comision': {
    icono: IconProducto,
    pendiente: (t) => `Configurar la comisión de ${plural(t.cantidad, 'producto', 'productos')}`,
    detalle: 'Hasta completarla, esas ventas no suman comisión.',
    listo: 'Todos los productos vendidos tienen comisión',
  },
  reglas: {
    icono: IconRegla,
    pendiente: () => 'Confirmar las reglas de cálculo',
    detalle: 'Los montos son provisionales hasta que se confirmen.',
    listo: 'Las reglas de cálculo están confirmadas',
  },
  'visto-bueno': {
    icono: IconVendedor,
    pendiente: (t) => (t.enviado ? `Registrar la respuesta de ${plural(t.cantidad, 'vendedor', 'vendedores')}` : 'Enviar las liquidaciones a visto bueno'),
    detalle: 'Cada vendedor revisa su liquidación antes del cierre.',
    listo: 'Todos los vendedores respondieron',
  },
  cierre: {
    icono: IconAlDia,
    pendiente: () => 'Cerrar el periodo',
    detalle: 'Al cerrarlo, los montos quedan fijos.',
    listo: 'El periodo está cerrado',
  },
  cuotas: {
    icono: IconRegla,
    pendiente: (t) => `Registrar la cuota de ${plural(t.cantidad, 'vendedor', 'vendedores')}`,
    detalle: 'Sin cuota registrada se aplica la Comisión 1.',
    listo: 'Todas las cuotas están registradas',
  },
};

const FILTRO_TAREA = {
  'productos-sin-precio': { filtro: 'sin-precio' },
  'productos-sin-comision': { filtro: 'sin-comision' },
};

function Tarea({ tarea, onIr }) {
  const texto = TEXTO_TAREA[tarea.id];
  const Icono = texto.icono;
  return (
    <li className="tarea">
      <button type="button" className="tarea__boton" onClick={onIr}>
        <span className="tarea__icono" aria-hidden="true"><Icono className="icono" /></span>
        <span className="tarea__texto">
          <strong>{texto.pendiente(tarea)}</strong>
          <span className="nota">{texto.detalle}</span>
        </span>
        {tarea.ventas > 0 && <span className="tarea__ventas">Afecta a {plural(tarea.ventas, 'venta', 'ventas')}</span>}
        <IconIr className="icono tarea__flecha" aria-hidden="true" />
      </button>
    </li>
  );
}

/** Pide el nombre en el mismo saludo. Se puede dejar vacío y cambiar después en Perfil. */
function PedirNombre({ onGuardar }) {
  const [nombre, setNombre] = useState('');
  return (
    <form className="bienvenida__nombre" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) onGuardar(nombre); }}>
      <CampoTexto etiqueta="Nombre para el saludo" valor={nombre} onCambio={setNombre} maxLength={60} autoComplete="given-name" />
      <Boton type="submit" disabled={!nombre.trim()} title="Escribe un nombre">Guardar nombre</Boton>
    </form>
  );
}

export default function Inicio() {
  const { datos } = useDatos();
  const { perfil, guardar } = usePerfil();
  const { periodo, calculo } = usePeriodo();
  const navegar = useNavigate();
  const ahora = new Date();
  const hoy = hoyIso(ahora);

  const tareas = tareasPendientes({ datos, periodo, calculo });
  const pendientes = tareas.filter((t) => t.cantidad > 0);
  // Sin ventas cargadas todavía no hay nada que dar por completado.
  const alDia = calculo.lineas.length ? tareas.filter((t) => t.cantidad === 0) : [];
  const progreso = progresoRevision(calculo.lineas);
  const total = liquidacionAgregada(calculo.liquidaciones).find((f) => f.tipo === 'total')?.monto ?? 0;
  const ventas = sumar(calculo.liquidaciones.map((l) => l.ventas));

  const hasta = periodo.lineas.reduce((m, l) => (l.fecha > m ? l.fecha : m), '');
  const ultimaCarga = periodo.cargas?.at(-1);

  const objetivo = fechaObjetivoCierre(periodo);
  const faltan = diasEntre(hoy, objetivo);
  const plazoTotal = Math.max(1, diasEntre(periodo.hasta, objetivo));
  const transcurrido = Math.min(1, Math.max(0, diasEntre(periodo.hasta, hoy) / plazoTotal));
  const cerrado = periodo.estado === 'cerrado';

  const ir = (modulo, extra = {}) => navegar(rutaDe(modulo, { periodo: periodo.id, ...extra }));

  // Sin ninguna venta en ningún periodo todavía no hay un periodo que revisar.
  const vacia = !cerrado && datos.periodos.every((p) => !p.lineas.length);

  const resumen = vacia ? 'Todavía no hay datos.' : cerrado
    ? 'Este periodo ya está cerrado. Puedes consultar sus resultados y reportes.'
    : pendientes.length
      ? `Tienes ${plural(pendientes.length, 'tarea pendiente', 'tareas pendientes')} en el periodo del ${nombrePeriodo(periodo).replace(/^Del /, '')}.`
      : 'No hay tareas pendientes en este periodo. Ya puedes exportar los reportes.';

  const acciones = [
    !cerrado && ['revisar', 'Revisar ventas', IconRevisar, progreso.pendientes ? `${numero(progreso.pendientes, 0)} por revisar` : 'Sin ventas por revisar'],
    !cerrado && ['carga', 'Cargar ventas', IconCargar, ultimaCarga ? `Última carga: ${fechaHora(ultimaCarga.fecha).split(',')[0]}` : hasta ? `Hay ventas hasta el ${fechaCorta(hasta)}` : 'Sin ventas cargadas'],
    ['vendedores', 'Ver los vendedores', IconVendedor, 'Cuotas y liquidación'],
    ['productos', 'Consultar precios', IconProducto, 'Precios y comisiones'],
    ['resumen', 'Ver el resumen', IconResumen, 'Resultados del periodo'],
    ['reportes', 'Exportar reportes', IconExportar, 'En Excel o PDF'],
  ].filter(Boolean);

  return (
    <div className="pagina pagina--tablero pagina--inicio" key={periodo.id}>
      <header className="bienvenida" data-recorrido="saludo">
        <div className="bienvenida__arriba">
          <p className="bienvenida__fecha">{saludoSegunHora(ahora)}. {fechaLarga(ahora)}</p>
          <div className="bienvenida__ayuda" data-recorrido="ayuda">
            <BotonRecorrido />
          </div>
        </div>
        <h1 className="bienvenida__saludo">{bienvenida(perfil.nombre)}</h1>
        <p className="bienvenida__resumen">{resumen}</p>
        {!perfil.nombre && <PedirNombre onGuardar={(nombre) => guardar({ nombre })} />}
      </header>

      <section className="tarjeta" aria-label="Pregunta a la guía" data-recorrido="pregunta">
        <PreguntaGuia titulo="¿Qué quieres hacer?" soloEnter onPregunta={(q) => ir('guia', { q: q.trim() })} />
      </section>
      <AvisoCopia onDatos={(extra) => ir('datos', extra)} />

      <div className="tablero tablero--siete-cinco">
        {vacia ? <PrimerosPasos conLista={productosDelPeriodo(datos, periodo).length > 0} onIr={ir} /> : (
          <Region data-recorrido="tareas" titulo="Tareas pendientes" subtitulo={pendientes.some((t) => t.ventas > 0) ? 'Primero aparecen los datos que afectan a varias ventas.' : undefined}>
            {pendientes.length > 0 ? (
              <ul className="tareas">
                {pendientes.map((t) => (
                  <Tarea key={t.id} tarea={t} onIr={() => ir(t.modulo, { ...t.filtro, ...FILTRO_TAREA[t.id] })} />
                ))}
              </ul>
            ) : (
              <div className="todo-listo">
                <IconAlDia className="todo-listo__icono" aria-hidden="true" />
                <p><strong>Sin tareas pendientes</strong></p>
                <p className="nota">{cerrado ? 'El periodo está cerrado y ya no se modifica.' : 'No falta ningún dato ni queda ninguna venta por revisar.'}</p>
              </div>
            )}
            {!cerrado && alDia.length > 0 && (
              <details className="al-dia">
                <summary>{plural(alDia.length, 'tarea completada', 'tareas completadas')}</summary>
                <ul>
                  {alDia.map((t) => (
                    <li key={t.id}><IconAlDia className="icono" aria-hidden="true" /> {TEXTO_TAREA[t.id].listo}</li>
                  ))}
                </ul>
              </details>
            )}
          </Region>
        )}

        <div className="columna">
          <Region titulo="Accesos directos" data-recorrido="acciones">
            <div className="accesos">
              {acciones.map(([id, texto, Icono, detalle]) => (
                <button key={id} type="button" className="acceso" onClick={() => ir(id)}>
                  <Insignia icono={Icono} />
                  <span className="acceso__texto"><strong>{texto}</strong><span className="nota">{detalle}</span></span>
                </button>
              ))}
            </div>
          </Region>

          <section className="tarjeta" aria-label="Cifras del periodo" data-recorrido="cifras">
            <div className="cifras">
              <div>
                <p className="heroe__etiqueta"><Insignia icono={IconPago} />{nombreTotal(periodo)}</p>
                <p className="cifras__valor"><CifraAnimada valor={total} formato={soles} /></p>
              </div>
              <div>
                <p className="heroe__etiqueta"><Insignia icono={IconVentas} />Ventas del periodo</p>
                <p className="cifras__valor cifras__valor--secundario"><CifraAnimada valor={ventas} formato={soles} /></p>
              </div>
            </div>
            {progreso.total > 0 && <Pano etiqueta="Avance de la revisión" centro={porcentajeTexto(progreso.fraccion)} pie="revisado"
              segmentos={[
                { id: 'resueltas', nombre: 'Resueltas', valor: progreso.resueltas, tono: 'listo' },
                { id: 'pendientes', nombre: 'Por revisar', valor: progreso.pendientes, tono: 'pendiente' },
              ]} />}
          </section>
        </div>
      </div>

      <section className="tarjeta tarjeta--periodo" aria-label="Periodo en curso" data-recorrido="etapas">
        <div className="tarjeta--periodo__cabecera">
          <div>
            <p className="heroe__etiqueta">Periodo</p>
            <p className="tarjeta--periodo__nombre">{nombrePeriodo(periodo)}</p>
          </div>
          <ReglasPorConfirmar periodo={periodo} />
        </div>
        {hasta && !cerrado && (
          <p className="nota">Ventas hasta el {fecha(hasta)}.{ultimaCarga ? ` Última carga: ${fechaHora(ultimaCarga.fecha)}.` : ''}</p>
        )}
        <Pasos pasos={pasosDelPeriodo(progreso.pendientes, calculo.lineas.length, situacionDelCierre(periodo, calculo))} actual={periodo.estado} />
        {!cerrado && (
          <div className="plazo">
            <IconPlazo className="icono plazo__icono" aria-hidden="true" />
            <div className="plazo__texto">
              <strong>
                {faltan > 0 ? `Faltan ${plural(faltan, 'día', 'días')} para el cierre previsto` : faltan === 0 ? 'El cierre está previsto para hoy' : `${plural(-faltan, 'día', 'días')} después del cierre previsto`}
              </strong>
              <span className="nota">Fecha prevista: {fecha(objetivo)}.</span>
            </div>
            <div className="plazo__barra">
              <Medidor fraccion={transcurrido} tono={faltan < 5 ? 'alerta' : 'listo'} etiqueta="Tiempo transcurrido hasta el cierre previsto" />
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { liquidacionAgregada, progresoRevision, tareasPendientes } from '../domain/analisis.js';
import { calcularPeriodo, nombreTotal } from '../domain/calculo.js';
import { situacionDelCierre } from '../domain/cierre.js';
import { sumar } from '../domain/dinero.js';
import { productosDelPeriodo } from '../domain/listasPrecios.js';
import { diasEntre, fechaObjetivoCierre, hoyIso, nombrePeriodo } from '../domain/periodo.js';
import { bienvenida, fechaLarga, saludoSegunHora } from '../domain/saludo.js';
import { fecha, fechaCorta, fechaHora, numero, plural, porcentajeTexto, soles } from '../lib/formato.js';
import {
  IconCargar, IconExportar, IconPlazo, IconProducto, IconResumen,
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
import { Insignia, Medidor, Pano, Pasos } from '../ui/viz.jsx';
import { ReglasPorConfirmar } from './comun.jsx';
import { pasosDelPeriodo } from './Resumen.jsx';
import { TareasDelPeriodo, TareasDeVariosPeriodos } from './TareasInicio.jsx';
import { TrabajoSinTerminar } from './TrabajoSinTerminar.jsx';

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
  const pendientes = tareas.filter((t) => t.cantidad > 0 && !t.luego);
  // El periodo que termina se cierra semanas después, cuando el siguiente ya tiene ventas: se ven los dos.
  const abiertos = useMemo(() => datos.periodos.filter((p) => p.estado !== 'cerrado' && p.lineas.length).sort((a, b) => a.desde.localeCompare(b.desde)), [datos.periodos]);
  const varios = periodo.estado !== 'cerrado' && abiertos.length + (abiertos.includes(periodo) ? 0 : 1) > 1;
  const bloques = useMemo(() => (varios ? [...abiertos, ...(abiertos.includes(periodo) ? [] : [periodo])].map((p) => {
    const c = p === periodo ? calculo : calcularPeriodo(datos, p);
    return { periodo: p, ventas: c.lineas.length, tareas: tareasPendientes({ datos, periodo: p, calculo: c }) };
  }) : []), [varios, abiertos, datos, periodo, calculo]);
  const progreso = progresoRevision(calculo.lineas, { cerrado: periodo.estado === 'cerrado' });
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

  const enTotal = bloques.reduce((n, b) => n + b.tareas.filter((t) => t.cantidad > 0 && !t.luego).length, 0);
  const resumen = vacia ? 'Todavía no hay datos.' : cerrado
    ? 'Este periodo ya está cerrado. Puedes consultar sus resultados y reportes.'
    : varios
      ? `Tienes ${bloques.length} periodos sin cerrar${enTotal ? ` y ${plural(enTotal, 'tarea pendiente', 'tareas pendientes')}` : ''}.`
    : pendientes.length
      ? `Tienes ${plural(pendientes.length, 'tarea pendiente', 'tareas pendientes')} en el periodo del ${nombrePeriodo(periodo).replace(/^Del /, '')}.`
      : tareas.some((t) => t.cantidad > 0) ? 'Estás al día. Lo que sigue se hace cuando estén todas las ventas.'
        : 'No hay tareas pendientes en este periodo. Ya puedes exportar los reportes.';

  const acciones = [
    !cerrado && ['revisar', 'Revisar ventas', IconRevisar, progreso.pendientes ? `${numero(progreso.pendientes, 0)} por revisar` : 'Sin ventas por revisar'],
    !cerrado && ['carga', 'Cargar ventas', IconCargar, ultimaCarga ? `Última carga: ${fechaHora(ultimaCarga.fecha).split(',')[0]}` : hasta ? `Hay ventas hasta el ${fechaCorta(hasta)}` : 'Sin ventas cargadas'],
    ['vendedores', 'Ver los vendedores', IconVendedor, 'Cuotas y liquidación'],
    ['productos', 'Consultar precios', IconProducto, 'Precios y comisiones'],
    ['resumen', 'Ver el resumen', IconResumen, 'Resultados del periodo'],
    ['reportes', 'Exportar reportes', IconExportar, 'En Excel o PDF'],
  ].filter(Boolean);

  const accesos = (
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
  );
  const cifras = (
    <section className="tarjeta" aria-label="Cifras del periodo" data-recorrido="cifras">
      {varios && <p className="nota">{nombrePeriodo(periodo)}</p>}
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
  );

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

      {varios ? (
        <>
          <div className="tablero tablero--periodos"><TareasDeVariosPeriodos bloques={bloques} /></div>
          <TrabajoSinTerminar />
          <div className="tablero tablero--siete-cinco">{accesos}{cifras}</div>
        </>
      ) : (
        <div className="tablero tablero--siete-cinco">
          {vacia ? <PrimerosPasos conLista={productosDelPeriodo(datos, periodo).length > 0} onIr={ir} /> : (
            <div className="columna">
              <TareasDelPeriodo tareas={tareas} periodo={periodo} ventas={calculo.lineas.length} />
              <TrabajoSinTerminar />
            </div>
          )}
          <div className="columna">{accesos}{cifras}</div>
        </div>
      )}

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

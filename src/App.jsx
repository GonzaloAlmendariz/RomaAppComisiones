import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { progresoRevision } from './domain/analisis.js';
import { desplazarPeriodo, lineasPeriodo, nombrePeriodo, periodoPorId } from './domain/periodo.js';
import { ICONO_MODULO, IconAgregar, IconAjustes, IconDesplegar, IconInfo, IconPeriodo, IconProblema } from './lib/icons.js';
import { modulosDeSeccion, pantallaDe, REDIRECCIONES, rutaDe, SECCIONES } from './navigation.js';
import { useDatos, usePeriodo, useEnLinea } from './store/DatosContext.jsx';
import { abrirPeriodo, registrar, todos } from './store/mutators.js';
import { EstadoGuardado } from './ui/EstadoGuardado.jsx';
import { Aviso, CifraAnimada } from './ui/ui.jsx';
import { numero, plural } from './lib/formato.js';
import { desplazado, useDeslizar, useOnda, usePulso } from './ui/movimiento.js';
import { ESPERA_CAUSA } from './lib/movimiento.js';
import { ETAPAS, Marca } from './ui/Marca.jsx';
import { ErrorDePantalla, LimiteDeError } from './ui/ErrorDeDatos.jsx';
import { Bienvenida } from './ui/Bienvenida.jsx';
import { GuiarCtx, useGuiaDeTareas } from './ui/Guia.jsx';
import { usePractica } from './store/PracticaContext.jsx';
import { FranjaPractica } from './ui/FranjaPractica.jsx';
import { Presentacion } from './ui/Presentacion.jsx';
import { Avatar, Insignia } from './ui/viz.jsx';
import { CARGOS, usePerfil } from './store/PerfilContext.jsx';
import { EstadoPeriodo } from './modules/comun.jsx';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';

// Cada pantalla se descarga al abrirla: los gráficos solo pesan donde se usan.
const Inicio = lazy(() => import('./modules/Inicio.jsx'));
const Guia = lazy(() => import('./modules/Guia.jsx'));
const Perfil = lazy(() => import('./modules/Perfil.jsx'));
const ConfiguracionLayout = lazy(() => import('./modules/ConfiguracionLayout.jsx'));
const Resumen = lazy(() => import('./modules/Resumen.jsx'));
const PorRevisar = lazy(() => import('./modules/PorRevisar.jsx'));
const ListaVendedores = lazy(() => import('./modules/Vendedores.jsx').then((m) => ({ default: m.ListaVendedores })));
const DetalleVendedor = lazy(() => import('./modules/Vendedores.jsx').then((m) => ({ default: m.DetalleVendedor })));
const Productos = lazy(() => import('./modules/Productos.jsx'));
const VendedoresConfig = lazy(() => import('./modules/config/Vendedores.jsx'));
const Locales = lazy(() => import('./modules/config/Locales.jsx'));
const Reglas = lazy(() => import('./modules/config/Reglas.jsx'));
const Carga = lazy(() => import('./modules/Carga.jsx'));
const Datos = lazy(() => import('./modules/config/Datos.jsx'));
const Reportes = lazy(() => import('./modules/Reportes.jsx'));
// Solo existe en la versión web: en la app instalada no se incluye.
const Acceso = import.meta.env.MODE === 'web' ? lazy(() => import('./nube/Acceso.jsx')) : null;
const FranjaSoporte = import.meta.env.MODE === 'web' ? lazy(() => import('./nube/FranjaSoporte.jsx')) : null;
const ReportarProblema = import.meta.env.MODE === 'web' ? lazy(() => import('./nube/ReportarProblema.jsx')) : null;
const Historial = lazy(() => import('./modules/Historial.jsx'));

/** Redirección que conserva la consulta (?periodo, ?filtro...). */
function Redirigir({ a }) {
  const { search } = useLocation();
  return <Navigate to={`${a}${search}`} replace />;
}

/** Esqueleto mientras carga una pantalla: respeta la geometría real (encabezado + regiones). */
function Esqueleto() {
  return (
    <div className="pagina" aria-busy="true" aria-label="Cargando">
      <div className="esqueleto esqueleto--titulo" />
      <div className="tablero tablero--tres">
        <div className="esqueleto esqueleto--tarjeta" /><div className="esqueleto esqueleto--tarjeta" /><div className="esqueleto esqueleto--tarjeta" />
      </div>
      <div className="esqueleto esqueleto--region" />
    </div>
  );
}

/** «del 22 de agosto al 21 de setiembre», para usar dentro de una oración. */
const enFrase = (p) => nombrePeriodo(p).replace(/^Del/, 'del');

/** El nombre siempre ocupa dos líneas, así el menú no cambia de alto al cambiar de periodo. */
function NombrePeriodo({ de, className = '' }) {
  const [desde, hasta] = lineasPeriodo(de);
  return <span className={`periodo-lineas ${className}`}><span>{desde}</span>{' '}<span>{hasta}</span></span>;
}

function SelectorPeriodo() {
  const { datos, mutate } = useDatos();
  const { periodo } = usePeriodo();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const navegar = useNavigate();
  const [abierto, setAbierto] = useState(false);
  const contenedor = useRef(null);

  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => { if (!contenedor.current?.contains(e.target)) setAbierto(false); };
    const tecla = (e) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('pointerdown', fuera); document.removeEventListener('keydown', tecla); };
  }, [abierto]);

  const ir = (id) => {
    const n = new URLSearchParams(params);
    n.set('periodo', id);
    n.delete('linea');
    setAbierto(false);
    navegar(`${pathname}?${n}`);
  };

  const siguiente = periodoPorId(desplazarPeriodo(datos.periodos.at(-1).id, 1));
  const abrir = () => {
    mutate(todos(abrirPeriodo(siguiente.id), registrar({ accion: 'abrir-periodo', periodo: siguiente.id })), { mensaje: `Abriste el periodo ${enFrase(siguiente)}.` });
    ir(siguiente.id);
  };

  return (
    <div className="selector-periodo" ref={contenedor} data-recorrido="periodo">
      <p className="campo__etiqueta">Periodo</p>
      <button type="button" className="selector-periodo__boton" aria-haspopup="listbox" aria-expanded={abierto} onClick={() => setAbierto((a) => !a)}>
        <Insignia icono={IconPeriodo} />
        <NombrePeriodo de={periodo} className="selector-periodo__nombre" />
        <IconDesplegar className="icono selector-periodo__flecha" aria-hidden="true" />
      </button>
      <EstadoPeriodo estado={periodo.estado} />
      <AnimatePresence>
        {abierto && (
          <motion.ul className="selector-periodo__lista" role="listbox" aria-label="Elige un periodo"
            initial={{ opacity: 0, transform: desplazado('translateY(-4%)') }} animate={{ opacity: 1, transform: 'translateY(0%)' }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}>
            {[...datos.periodos].reverse().map((p) => (
              <li key={p.id} role="option" aria-selected={p.id === periodo.id}>
                <button type="button" onClick={() => ir(p.id)} autoFocus={p.id === periodo.id}>
                  <NombrePeriodo de={p} />
                  <EstadoPeriodo estado={p.estado} />
                </button>
              </li>
            ))}
            <li role="presentation" className="selector-periodo__abrir" data-recorrido="abrir-periodo">
              <button type="button" onClick={abrir}>
                <span className="selector-periodo__accion"><IconAgregar className="icono" aria-hidden="true" />Abrir periodo</span>
                <NombrePeriodo de={siguiente} className="nota" />
              </button>
            </li>
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

const enteros = (n) => numero(n, 0);

function Shell() {
  const { datos, aviso, deshacer, cerrarAviso } = useDatos();
  const { perfil, bienvenidaAbierta, cerrarBienvenida } = usePerfil();
  const contenido = useRef(null);
  const contador = useRef(null);
  const { idPeriodo, periodo, calculo } = usePeriodo();
  const { activa: practica } = usePractica();
  const enLinea = useEnLinea();
  const deSoporte = Boolean(enLinea?.soporte);
  // Solo en la versión web hay a quién enviarlo. Soporte los recibe.
  const [reportando, setReportando] = useState(null);
  const alReportar = ReportarProblema && enLinea && !deSoporte ? () => setReportando(true) : null;
  const guiar = useGuiaDeTareas();
  const porRevisar = progresoRevision(calculo.lineas, { cerrado: periodo.estado === 'cerrado' }).pendientes;
  useOnda();
  // Un periodo posterior entra desde la derecha y uno anterior, desde la izquierda.
  useDeslizar(contenido, idPeriodo, idPeriodo);
  usePulso(contador, porRevisar, 'salto', ESPERA_CAUSA);
  const { pathname, search } = useLocation();
  // La revisión a pantalla completa usa todo el ancho, sin la barra lateral.
  const completa = pathname === '/revisar' && new URLSearchParams(search).get('vista') === 'completa';
  // La guía sabe de qué pantalla y de qué venta se viene, para ofrecer primero lo que corresponde.
  const consulta = new URLSearchParams(search);
  consulta.delete('periodo');
  const origen = pathname === rutaDe('guia') ? consulta.get('desde') : `${pathname}${consulta.size ? `?${consulta}` : ''}`;
  const navegar = useNavigate();
  // Deshacer devuelve los datos y también el lugar, con lo que se había escrito.
  const alDeshacer = () => {
    deshacer();
    if (aviso.volver) navegar(aviso.volver.url, { state: aviso.volver.borrador ? { borrador: aviso.volver.borrador, id: aviso.id } : null });
  };
  // Un archivo soltado fuera de su zona no debe reemplazar la app en la ventana.
  useEffect(() => {
    const evitar = (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); };
    window.addEventListener('dragover', evitar);
    window.addEventListener('drop', evitar);
    return () => { window.removeEventListener('dragover', evitar); window.removeEventListener('drop', evitar); };
  }, []);
  return (
    <GuiarCtx.Provider value={guiar}>
    <div className={`shell ${completa ? 'shell--completa' : ''} ${practica || deSoporte ? 'shell--practica' : ''}`}>
      {practica && <FranjaPractica />}
      {deSoporte && <Suspense fallback={<span />}><FranjaSoporte /></Suspense>}
      <nav className="riel" hidden={completa} aria-label="Navegación principal">
        <div className="riel__marca">
          <Marca className="riel__logo" etapa={ETAPAS.indexOf(periodo.estado) + 1} />
          <span>
            <strong>RomaApp</strong>
            <span className="riel__sub">Comisiones de ventas</span>
          </span>
        </div>
        <SelectorPeriodo />
        {/* Configuración no va en la lista: es la tuerca junto a tu nombre, al pie. */}
        {SECCIONES.filter((s) => s.id !== 'ajustes').map((s) => (
          <div className="riel__seccion" key={s.id}>
            {s.nombre && <p className="riel__titulo">{s.nombre}</p>}
            <ul>
              {modulosDeSeccion(s.id).map((m) => {
                const Icono = ICONO_MODULO[m.icono];
                return (
                  <li key={m.id}>
                    <NavLink className="riel__enlace" data-recorrido={`menu-${m.id}`} to={m.id === 'guia' ? rutaDe('guia', { periodo: idPeriodo, desde: origen }) : `${m.ruta}?periodo=${idPeriodo}`}>
                      {({ isActive }) => (<>
                      {isActive && <motion.span layoutId="riel-activo" className="riel__activo" aria-hidden="true" />}
                      <Icono className="icono" aria-hidden="true" />
                      <span>{m.nombre}</span>
                      {m.id === 'revisar' && porRevisar > 0 && (
                        <span className="riel__contador" ref={contador} aria-label={plural(porRevisar, 'pendiente', 'pendientes')}>
                          <CifraAnimada key={idPeriodo} valor={porRevisar} formato={enteros} retraso={ESPERA_CAUSA} />
                        </span>
                      )}
                      </>)}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <div className="riel__pie">
          {datos.demo && !practica && <p className="riel__demo"><IconInfo className="icono" aria-hidden="true" /><span>Datos de demostración. Ningún nombre ni monto es real.</span></p>}
          <EstadoGuardado />
          {alReportar && (
            <button type="button" className="riel__problema" data-recorrido="reportar-problema" onClick={alReportar}>
              <IconProblema className="icono" aria-hidden="true" /><span>Reportar un problema</span>
            </button>
          )}
          <div className="riel__persona" data-recorrido="persona">
            <NavLink className="riel__persona-enlace" to={`/configuracion/${deSoporte ? 'acceso' : 'perfil'}?periodo=${idPeriodo}`}>
              <Avatar nombre={perfil.nombre || '?'} />
              <span className="riel__persona-texto">
                <strong>{perfil.nombre || 'Agregar nombre'}</strong>
                <span>{deSoporte ? 'Acceso para corregir fallas' : perfil.nombre ? CARGOS[perfil.cargo] : 'Perfil'}</span>
              </span>
            </NavLink>
            <NavLink className="riel__tuerca" to={`/configuracion?periodo=${idPeriodo}`} aria-label="Configuración" data-tip="Configuración" data-tip-pos="arriba">
              <IconAjustes className="icono" aria-hidden="true" />
            </NavLink>
          </div>
        </div>
      </nav>
      <main className="principal" ref={contenido}>
        <LimiteDeError key={pantallaDe(pathname)} respaldo={<ErrorDePantalla onReportar={alReportar} />}>
          <Suspense fallback={<Esqueleto />}>
            <Outlet />
          </Suspense>
        </LimiteDeError>
      </main>
      {alReportar && reportando !== null && <Suspense fallback={null}><ReportarProblema abierto={reportando} onCerrar={() => setReportando(false)} /></Suspense>}
      {bienvenidaAbierta && <Bienvenida onCerrar={(conGuia) => { cerrarBienvenida(); if (conGuia) navegar(rutaDe('guia', { periodo: idPeriodo })); }} />}
      <Presentacion nombre={perfil.nombre} activa={perfil.presentacion && !bienvenidaAbierta} />
      <AnimatePresence>
        {aviso && <Aviso key={aviso.id} aviso={aviso} onDeshacer={alDeshacer} onCerrar={cerrarAviso} />}
      </AnimatePresence>
    </div>
    </GuiarCtx.Provider>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        {Object.entries(REDIRECCIONES).map(([desde, hacia]) => (
          <Route key={desde} path={desde} element={<Redirigir a={hacia} />} />
        ))}
        <Route path="/inicio" element={<Inicio />} />
        <Route path="/guia" element={<Guia />} />
        <Route path="/resumen" element={<Resumen />} />
        <Route path="/revisar" element={<PorRevisar />} />
        <Route path="/vendedores" element={<ListaVendedores />} />
        <Route path="/vendedores/:codigo" element={<DetalleVendedor />} />
        <Route path="/productos" element={<Productos />} />
        <Route path="/carga" element={<Carga />} />
        <Route path="/reportes" element={<Reportes />} />
        <Route path="/historial" element={<Historial />} />
        <Route path="/configuracion" element={<ConfiguracionLayout />}>
          <Route path="vendedores" element={<VendedoresConfig />} />
          <Route path="datos" element={<Datos />} />
          {Acceso && <Route path="acceso" element={<Acceso />} />}
          <Route path="perfil" element={<Perfil />} />
          <Route path="locales" element={<Locales />} />
          <Route path="reglas" element={<Reglas />} />
        </Route>
        <Route path="*" element={<Navigate to="/inicio" replace />} />
      </Route>
    </Routes>
  );
}

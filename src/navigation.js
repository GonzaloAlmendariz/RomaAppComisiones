// Contrato de navegación: módulos, secciones y rutas. Sin React, testeable en Node.
// El periodo activo viaja en la URL (?periodo=AAAA-MM) para que toda vista sea enlazable.

export const SECCIONES = Object.freeze([
  { id: 'general', nombre: null },
  { id: 'periodo', nombre: 'Periodo' },
  { id: 'ajustes', nombre: null },
]);

export const MODULOS = Object.freeze([
  { id: 'inicio', seccion: 'general', nombre: 'Inicio', ruta: '/inicio', icono: 'inicio',
    alias: ['pendientes', 'hoy', 'bienvenida', 'tareas'] },
  { id: 'guia', seccion: 'general', nombre: 'Guía de uso', ruta: '/guia', icono: 'guia',
    alias: ['ayuda', 'manual', 'practicar', 'cómo se hace', 'pasos'] },
  { id: 'resumen', seccion: 'periodo', nombre: 'Resumen del periodo', ruta: '/resumen', icono: 'resumen',
    alias: ['dashboard', 'tablero', 'total', 'gráficos'] },
  { id: 'revisar', seccion: 'periodo', nombre: 'Por revisar', ruta: '/revisar', icono: 'revisar',
    alias: ['observaciones', 'alertas', 'excepciones', 'pendientes'] },
  { id: 'vendedores', seccion: 'periodo', nombre: 'Vendedores', ruta: '/vendedores', icono: 'vendedor',
    alias: ['vendedor', 'liquidación', 'detalle'] },
  { id: 'productos', seccion: 'periodo', nombre: 'Catálogo de productos', ruta: '/productos', icono: 'producto',
    alias: ['productos y precios', 'precio real', 'lista de precios', 'comunicado'] },
  { id: 'carga', seccion: 'periodo', nombre: 'Carga de ventas', ruta: '/carga', icono: 'cargar',
    alias: ['sieerp', 'importar', 'archivo', 'excel'] },
  { id: 'reportes', seccion: 'periodo', nombre: 'Reportes', ruta: '/reportes', icono: 'exportar',
    alias: ['exportar', 'excel', 'pdf', 'pago', 'visto bueno', 'cierre', 'cerrar periodo', 'reabrir periodo'] },
  { id: 'historial', seccion: 'periodo', nombre: 'Historial de cambios', ruta: '/historial', icono: 'historial',
    alias: ['cambios', 'correcciones', 'quién cambió'] },
  { id: 'configuracion', seccion: 'ajustes', nombre: 'Configuración', ruta: '/configuracion', icono: 'ajustes',
    alias: ['ajustes', 'preferencias'] },
  // Pestañas de Configuración: no van en el menú; se abren dentro de Configuración.
  { id: 'equipo', padre: 'configuracion', nombre: 'Vendedores y cuotas', ruta: '/configuracion/vendedores', icono: 'vendedor',
    alias: ['equipo', 'vendedores', 'cuotas', 'códigos'] },
  { id: 'locales', padre: 'configuracion', nombre: 'Locales', ruta: '/configuracion/locales', icono: 'local',
    alias: ['tiendas', 'sucursales', 'punto de venta', 'locales del vendedor'] },
  { id: 'reglas', padre: 'configuracion', nombre: 'Reglas de cálculo', ruta: '/configuracion/reglas', icono: 'regla',
    alias: ['factor', 'retención', 'liquidación'] },
  { id: 'datos', padre: 'configuracion', nombre: 'Datos', ruta: '/configuracion/datos', icono: 'datos',
    alias: ['guardado', 'copia de seguridad', 'respaldo', 'restaurar'] },
  { id: 'acceso', padre: 'configuracion', nombre: 'Acceso', ruta: '/configuracion/acceso', icono: 'clave', soloWeb: true,
    alias: ['clave', 'código de autorización', 'laptops', 'cerrar sesión', 'registro de accesos'] },
  { id: 'perfil', padre: 'configuracion', nombre: 'Perfil', ruta: '/configuracion/perfil', icono: 'perfil',
    alias: ['nombre', 'usuario', 'saludo', 'cuenta'] },
]);

/** Rutas antiguas o alternativas que redirigen. */
export const REDIRECCIONES = Object.freeze({
  '/': '/inicio',
  '/dashboard': '/resumen',
  '/alertas': '/revisar',
  '/configuracion': '/configuracion/vendedores',
  '/perfil': '/configuracion/perfil',
  '/configuracion/productos': '/productos',
  '/locales': '/configuracion/locales',
  '/datos': '/configuracion/datos',
  '/reglas': '/configuracion/reglas',
});

export function modulosDeSeccion(idSeccion) {
  return MODULOS.filter((m) => m.seccion === idSeccion);
}

/** Pestañas que viven dentro de un módulo (por ejemplo, las de Configuración). «web» incluye las que solo tiene la versión web. */
export function pestanasDe(idModulo, { web = false } = {}) {
  return MODULOS.filter((m) => m.padre === idModulo && (web || !m.soloWeb));
}

/** Módulo más específico que corresponde a la ruta (una pestaña gana sobre su módulo padre). */
export function moduloDeRuta(pathname) {
  const ruta = REDIRECCIONES[pathname] ?? pathname;
  const candidatos = MODULOS.filter((m) => ruta === m.ruta || ruta.startsWith(`${m.ruta}/`));
  return candidatos.sort((a, b) => b.ruta.length - a.ruta.length)[0] ?? null;
}

/** Pantalla de una ruta. El detalle de un vendedor es una sola: al pasar a otro se conservan el foco y el desplazamiento. */
export function pantallaDe(pathname) {
  return pathname.replace(/^\/vendedores\/[^/]+$/, '/vendedores/:codigo');
}

/** Arma una ruta conservando el periodo: rutaDe('vendedores', { codigo: '01', periodo: '2026-01' }). */
export function rutaDe(idModulo, { codigo, periodo, ...consulta } = {}) {
  const m = MODULOS.find((x) => x.id === idModulo);
  if (!m) throw new Error(`Módulo desconocido: ${idModulo}`);
  // Solo el detalle de un vendedor lleva el código en la ruta; en las demás pantallas es un dato de la consulta.
  const ruta = codigo && idModulo === 'vendedores' ? `${m.ruta}/${encodeURIComponent(codigo)}` : m.ruta;
  const q = new URLSearchParams();
  if (periodo) q.set('periodo', periodo);
  if (codigo && idModulo !== 'vendedores') q.set('codigo', codigo);
  for (const [k, v] of Object.entries(consulta)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
  const s = q.toString();
  return s ? `${ruta}?${s}` : ruta;
}

const normalizar = (s) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

/** Búsqueda por nombre o alias, para la paleta de comandos. */
export function buscarModulos(texto) {
  const q = normalizar(texto);
  if (!q) return [...MODULOS];
  return MODULOS.filter((m) => [m.nombre, ...m.alias].some((a) => normalizar(a).includes(q)));
}

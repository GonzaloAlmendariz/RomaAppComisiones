// Comisiones Roma para el escritorio: abre la app ya compilada en su propia ventana, sin internet
// ni servidor. Los datos quedan en la carpeta de usuario de la app (en Windows,
// %APPDATA%\Comisiones Roma), aparte del programa: actualizar o desinstalar no los toca.
const { app, BrowserWindow, dialog, Menu, net, protocol, session } = require('electron');
const { existsSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// El origen identifica los datos guardados: si cambia, la app abriría vacía.
const ESQUEMA = 'comisiones';
const ORIGEN = `${ESQUEMA}://roma`;
const PERMISOS = new Set(['fileSystem', 'persistent-storage', 'clipboard-sanitized-write', 'clipboard-read']);
const ESPERA_COPIA = 15000; // ms, por si la carpeta de copias no responde
const COLOR_FONDO = '#2270AD'; // primario de design/identity.json

// La página solo usa sus propios archivos. El PDF necesita 'wasm-unsafe-eval' para calcular su disposición.
const POLITICA = [
  "default-src 'none'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:", "img-src 'self' data: blob:", "connect-src 'self' data: blob:", "manifest-src 'self'", "base-uri 'none'", "form-action 'none'",
].join('; ');

const RAIZ = app.isPackaged ? path.join(__dirname, 'app') : path.join(__dirname, '..', 'dist');
const datosDePrueba = process.env.COMISIONES_DATOS; // carpeta aparte para las pruebas

app.setName('Comisiones Roma');
if (datosDePrueba) app.setPath('userData', path.resolve(datosDePrueba));
app.commandLine.appendSwitch('disable-component-update'); // la app no usa internet
app.setAppUserModelId('pe.comisionesroma.app');

protocol.registerSchemesAsPrivileged([
  { scheme: ESQUEMA, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

/** Archivo de la app que corresponde a una dirección. Las rutas de pantalla abren index.html. */
function archivoDe(url) {
  const pedido = path.normalize(path.join(RAIZ, decodeURIComponent(new URL(url).pathname)));
  const dentro = pedido.startsWith(RAIZ + path.sep);
  if (dentro && path.extname(pedido)) return existsSync(pedido) ? pedido : null;
  return path.join(RAIZ, 'index.html');
}

const archivoVentana = () => path.join(app.getPath('userData'), 'ventana.json');
function ventanaAnterior() {
  try { return JSON.parse(readFileSync(archivoVentana(), 'utf8')); } catch { return { maximizada: true }; }
}

let ventana = null;

function abrirVentana() {
  const antes = ventanaAnterior();
  ventana = new BrowserWindow({
    width: antes.ancho ?? 1360,
    height: antes.alto ?? 860,
    minWidth: 960,
    minHeight: 640,
    title: 'Comisiones Roma',
    backgroundColor: COLOR_FONDO,
    icon: app.isPackaged ? undefined : path.join(__dirname, 'recursos', 'icono.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  if (antes.maximizada) ventana.maximize();
  ventana.once('ready-to-show', () => ventana.show());
  ventana.on('page-title-updated', (e) => e.preventDefault());

  const { webContents } = ventana;
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`${ORIGEN}/`)) e.preventDefault(); });

  // La página retiene el cierre mientras termina de guardar un cambio.
  webContents.on('will-prevent-unload', (e) => {
    const r = dialog.showMessageBoxSync(ventana, {
      type: 'warning',
      title: 'Comisiones Roma',
      message: 'Hay un cambio que todavía no se guarda',
      detail: 'Espera unos segundos y vuelve a cerrar. Si cierras ahora, ese cambio se pierde.',
      buttons: ['Seguir en la app', 'Cerrar sin guardar'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (r === 1) e.preventDefault(); else copiaHecha = false;
  });
  webContents.on('render-process-gone', (_, { reason }) => {
    if (reason === 'clean-exit') return;
    const r = dialog.showMessageBoxSync(ventana, {
      type: 'error',
      title: 'Comisiones Roma',
      message: 'La app se detuvo',
      detail: 'Lo que ya se había guardado se conserva.',
      buttons: ['Abrir de nuevo', 'Cerrar'],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    });
    if (r === 0) webContents.reload(); else app.quit();
  });

  // Al cerrar se escribe primero la copia automática pendiente. Un segundo clic en cerrar no espera.
  let copiaHecha = false;
  ventana.on('close', (e) => {
    if (!copiaHecha && !webContents.isCrashed()) {
      e.preventDefault();
      copiaHecha = true;
      Promise.race([webContents.executeJavaScript('window.alCerrarVentana?.()'), new Promise((r) => { setTimeout(r, ESPERA_COPIA); })])
        .catch(() => {}).finally(() => ventana?.close());
      return;
    }
    const { width: ancho, height: alto } = ventana.getNormalBounds();
    try { writeFileSync(archivoVentana(), JSON.stringify({ ancho, alto, maximizada: ventana.isMaximized() })); } catch { /* solo es comodidad */ }
  });
  ventana.on('closed', () => { ventana = null; });
  ventana.loadURL(`${ORIGEN}/`);
}

/** El menú se muestra con la tecla Alt. Sus atajos funcionan siempre. */
function crearMenu() {
  return Menu.buildFromTemplate([
    { label: 'Edición', submenu: [
      { role: 'undo', label: 'Deshacer' }, { role: 'redo', label: 'Rehacer' }, { type: 'separator' },
      { role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' }, { role: 'selectAll', label: 'Seleccionar todo' },
    ] },
    { label: 'Ver', submenu: [
      { role: 'zoomIn', label: 'Agrandar', accelerator: 'CmdOrCtrl+Plus' }, { role: 'zoomIn', visible: false, accelerator: 'CmdOrCtrl+=' },
      { role: 'zoomOut', label: 'Achicar' }, { role: 'resetZoom', label: 'Tamaño normal' }, { type: 'separator' },
      { role: 'reload', label: 'Volver a cargar' }, { role: 'togglefullscreen', label: 'Pantalla completa' },
    ] },
    { label: 'Ayuda', submenu: [
      { label: 'Versión instalada', click: () => dialog.showMessageBox(ventana, {
        type: 'info', title: 'Comisiones Roma', message: `Comisiones Roma ${app.getVersion()}`,
        detail: 'Para actualizar, abre el instalador de la versión nueva. Los datos se conservan.', buttons: ['Aceptar'], noLink: true,
      }) },
      { role: 'toggleDevTools', label: 'Detalle técnico' },
    ] },
  ]);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Dos ventanas sobre los mismos datos se estorbarían: el segundo doble clic muestra la que ya está.
  app.on('second-instance', () => {
    if (!ventana) return;
    if (ventana.isMinimized()) ventana.restore();
    ventana.focus();
  });

  app.whenReady().then(() => {
    session.defaultSession.setSpellCheckerLanguages([]); // descargaría un diccionario
    protocol.handle(ESQUEMA, async (pedido) => {
      const archivo = archivoDe(pedido.url);
      if (!archivo) return new Response('', { status: 404 });
      const r = await net.fetch(pathToFileURL(archivo).href);
      return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream', 'content-security-policy': POLITICA } });
    });
    // Los datos no salen del equipo: toda conexión de red se rechaza aquí, venga de donde venga.
    session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_, responder) => responder({ cancel: true }));
    const propio = (origen) => origen?.startsWith(ORIGEN);
    session.defaultSession.setPermissionCheckHandler((_, permiso, origen) => propio(origen) && PERMISOS.has(permiso));
    session.defaultSession.setPermissionRequestHandler((contenido, permiso, responder) => responder(propio(contenido.getURL()) && PERMISOS.has(permiso)));
    // Windows protege carpetas como la del usuario. Sin este aviso, elegir una no haría nada.
    session.defaultSession.on('file-system-access-restricted', async (_, { isDirectory }, responder) => {
      await dialog.showMessageBox(ventana, {
        type: 'info', title: 'Comisiones Roma', message: isDirectory ? 'Esa carpeta está protegida por el sistema' : 'Ese archivo está protegido por el sistema',
        detail: isDirectory ? 'Crea una carpeta nueva dentro de ella, por ejemplo "Copias de comisiones", y elige esa.' : 'Guárdalo en otra carpeta.', buttons: ['Aceptar'], noLink: true,
      });
      responder('tryAgain');
    });
    Menu.setApplicationMenu(crearMenu());
    abrirVentana();
  });
  app.on('window-all-closed', () => app.quit());
}

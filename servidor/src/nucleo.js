// Lo que guarda el servidor. Los datos llegan cifrados desde la laptop: aquí solo hay piezas ilegibles,
// huellas de claves y el registro de accesos. Recibe `sql` con la forma de ctx.storage.sql y todas sus
// operaciones son síncronas, así que comprobar y escribir es una sola acción.

const MINUTO = 60000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;
const TROZO = 1024 * 1024; // Un valor de SQLite admite hasta 2 MB.

/** Día en Lima de una fecha ISO: AAAA-MM-DD. */
const diaDe = (fecha) => new Date(Date.parse(fecha) - 5 * HORA).toISOString().slice(0, 10);

export const LIMITES = {
  /** Fallos seguidos de la clave antes de la primera espera, que se duplica con cada fallo siguiente. */
  fallosLibres: 4, esperaInicial: MINUTO / 2, esperaMaxima: 30 * MINUTO,
  /** Desde una laptop que nunca ingresó: claves equivocadas cada 15 minutos por red, y entre todas. */
  intentosPorRed: 8, intentosEnTotal: 60, ventana: 15 * MINUTO,
  /** Una laptop que no ingresa en este tiempo se olvida. */
  laptopSinUso: 390 * DIA,
  sesionSinUso: 45 * MINUTO, sesionMaxima: 12 * HORA,
  /** El reglamento de datos personales pide conservar el registro dos años. */
  registro: 760 * DIA,
  envioSinTerminar: DIA,
  /** Copias diarias que se conservan. De los meses anteriores queda además la última de cada uno. */
  copias: 30,
  pieza: 24 * 1024 * 1024,
  /** Excel originales: los más recientes, dentro de los 5 GB del plan gratuito. */
  archivos: 60, archivosEnTotal: 1024 * 1024 * 1024,
  errores: 300,
  /** Problemas que reportó una persona. Al pasar del límite salen primero los resueltos. */
  problemas: 500,
};

export function crearNucleo(sql, { ahora = () => Date.now(), transaccion = (fn) => fn() } = {}) {
  for (const tabla of [
    'ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)',
    'usuarios (cuenta TEXT PRIMARY KEY, dni TEXT NOT NULL, clave TEXT NOT NULL, sobreClave TEXT NOT NULL)',
    // Un DNI de soporte ve todo y no modifica nada, salvo que lo pida en esa sesión.
    'soporte (cuenta TEXT PRIMARY KEY)',
    'ediciones (sesion TEXT PRIMARY KEY)',
    'equipos (id TEXT PRIMARY KEY, huella TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, creado INTEGER NOT NULL, usado INTEGER NOT NULL, fallos INTEGER NOT NULL DEFAULT 0, espera INTEGER NOT NULL DEFAULT 0)',
    'sesiones (huella TEXT PRIMARY KEY, equipo TEXT NOT NULL, cuenta TEXT NOT NULL, creada INTEGER NOT NULL, usada INTEGER NOT NULL)',
    'intentos (red TEXT NOT NULL, fecha INTEGER NOT NULL)',
    'accesos (n INTEGER PRIMARY KEY AUTOINCREMENT, fecha INTEGER NOT NULL, evento TEXT NOT NULL, equipo TEXT NOT NULL, cuenta TEXT NOT NULL)',
    'canales (canal TEXT PRIMARY KEY, revision INTEGER NOT NULL, envio TEXT NOT NULL, guardado TEXT NOT NULL)',
    'piezas (canal TEXT NOT NULL, nombre TEXT NOT NULL, revision INTEGER NOT NULL, envio TEXT NOT NULL, PRIMARY KEY (canal, nombre))',
    'copias (id TEXT PRIMARY KEY, fecha TEXT NOT NULL, tipo TEXT NOT NULL)',
    'copias_piezas (copia TEXT NOT NULL, nombre TEXT NOT NULL, envio TEXT NOT NULL, PRIMARY KEY (copia, nombre))',
    'archivos (id TEXT PRIMARY KEY, fecha INTEGER NOT NULL, ficha TEXT NOT NULL, tamano INTEGER NOT NULL)',
    'archivos_trozos (id TEXT NOT NULL, n INTEGER NOT NULL, contenido BLOB NOT NULL, PRIMARY KEY (id, n))',
    'errores (n INTEGER PRIMARY KEY AUTOINCREMENT, fecha INTEGER NOT NULL, contenido TEXT NOT NULL)',
    'problemas (id TEXT PRIMARY KEY, fecha INTEGER NOT NULL, contenido TEXT NOT NULL, resuelto INTEGER)',
    'trozos (envio TEXT NOT NULL, nombre TEXT NOT NULL, n INTEGER NOT NULL, contenido BLOB NOT NULL, fecha INTEGER NOT NULL, PRIMARY KEY (envio, nombre, n))',
  ]) sql.exec(`CREATE TABLE IF NOT EXISTS ${tabla}`);

  const filas = (q, ...v) => sql.exec(q, ...v).toArray();
  const una = (q, ...v) => filas(q, ...v)[0] ?? null;
  const ajuste = (clave) => una('SELECT valor FROM ajustes WHERE clave = ?', clave)?.valor ?? null;
  const poner = (clave, valor) => sql.exec('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)', clave, valor);
  const anotar = (evento, equipo = '', cuenta = '') => {
    sql.exec('INSERT INTO accesos (fecha, evento, equipo, cuenta) VALUES (?, ?, ?, ?)', ahora(), evento, equipo, cuenta);
    sql.exec('DELETE FROM accesos WHERE fecha < ?', ahora() - LIMITES.registro);
  };
  const canalDe = (canal) => una('SELECT revision, envio, guardado FROM canales WHERE canal = ?', canal) ?? { revision: 0, envio: '', guardado: null };
  const agregarLaptop = (huella, nombre) => {
    sql.exec('DELETE FROM equipos WHERE usado < ?', ahora() - LIMITES.laptopSinUso);
    const id = crypto.randomUUID();
    sql.exec('INSERT INTO equipos (id, huella, nombre, creado, usado) VALUES (?, ?, ?, ?, ?)', id, huella, nombre, ahora(), ahora());
    return id;
  };
  const abrirSesion = (huella, equipo, cuenta) => {
    sql.exec('DELETE FROM sesiones WHERE usada < ? OR creada < ?', ahora() - LIMITES.sesionSinUso, ahora() - LIMITES.sesionMaxima);
    sql.exec('INSERT INTO sesiones (huella, equipo, cuenta, creada, usada) VALUES (?, ?, ?, ?, ?)', huella, equipo, cuenta, ahora(), ahora());
    sql.exec('UPDATE equipos SET usado = ?, fallos = 0, espera = 0 WHERE id = ?', ahora(), equipo);
  };
  /** Milisegundos que faltan para aceptar otro intento. */
  const esperaDeIntentos = (red) => {
    sql.exec('DELETE FROM intentos WHERE fecha < ?', ahora() - LIMITES.ventana);
    const propios = una('SELECT COUNT(*) AS n, MIN(fecha) AS desde FROM intentos WHERE red = ?', red);
    const todos = una('SELECT COUNT(*) AS n, MIN(fecha) AS desde FROM intentos');
    if (propios.n >= LIMITES.intentosPorRed) return propios.desde + LIMITES.ventana - ahora();
    if (todos.n >= LIMITES.intentosEnTotal) return todos.desde + LIMITES.ventana - ahora();
    return 0;
  };
  const usuario = (cuenta) => una('SELECT cuenta, clave, sobreClave FROM usuarios WHERE cuenta = ?', cuenta);
  const esSoporte = (cuenta) => Boolean(una('SELECT 1 AS si FROM soporte WHERE cuenta = ?', cuenta));
  const usuarios = () => filas('SELECT cuenta, dni FROM usuarios ORDER BY rowid').map((u) => ({ ...u, soporte: esSoporte(u.cuenta) }));
  const contarIntento = (red, evento) => { sql.exec('INSERT INTO intentos (red, fecha) VALUES (?, ?)', red, ahora()); anotar(evento); };
  /** Comprueba la clave en una laptop que ya ingresó antes y aplica la espera por fallos. Devuelve el error, o null si es correcta. */
  const revisarClave = (equipo, bien) => {
    if (equipo.espera > ahora()) return { error: 'espera', espera: equipo.espera - ahora() };
    if (bien) return null;
    const fallos = equipo.fallos + 1;
    const espera = fallos <= LIMITES.fallosLibres ? 0 : Math.min(LIMITES.esperaInicial * 2 ** (fallos - LIMITES.fallosLibres - 1), LIMITES.esperaMaxima);
    sql.exec('UPDATE equipos SET fallos = ?, espera = ? WHERE id = ?', fallos, espera ? ahora() + espera : 0, equipo.id);
    anotar('ingreso-fallido', equipo.nombre);
    return espera ? { error: 'espera', espera } : { error: 'clave' };
  };
  const leerTrozos = (envio, nombre) => filas('SELECT contenido FROM trozos WHERE envio = ? AND nombre = ? ORDER BY n', envio, nombre).map((t) => t.contenido);
  /** Borra el contenido de una pieza si ya no la usan los datos ni ninguna copia. */
  const soltar = (envio, nombre) => {
    if (una('SELECT 1 AS si FROM piezas WHERE envio = ? AND nombre = ?', envio, nombre) || una('SELECT 1 AS si FROM copias_piezas WHERE envio = ? AND nombre = ? LIMIT 1', envio, nombre)) return;
    sql.exec('DELETE FROM trozos WHERE envio = ? AND nombre = ?', envio, nombre);
  };
  /** Conserva los datos como están. La copia señala las mismas piezas: solo ocupa espacio lo que después cambie. */
  const copiar = (tipo) => {
    const { guardado } = canalDe('datos');
    if (!guardado) return;
    const id = crypto.randomUUID();
    sql.exec('INSERT INTO copias (id, fecha, tipo) VALUES (?, ?, ?)', id, guardado, tipo);
    sql.exec("INSERT INTO copias_piezas (copia, nombre, envio) SELECT ?, nombre, envio FROM piezas WHERE canal = 'datos'", id);
    const mes = (c) => diaDe(c.fecha).slice(0, 7);
    const sobran = filas('SELECT id, fecha FROM copias ORDER BY fecha DESC').filter((c, i, todas) => i >= LIMITES.copias && mes(c) === mes(todas[i - 1]));
    for (const c of sobran) {
      const piezas = filas('SELECT nombre, envio FROM copias_piezas WHERE copia = ?', c.id);
      sql.exec('DELETE FROM copias_piezas WHERE copia = ?', c.id);
      sql.exec('DELETE FROM copias WHERE id = ?', c.id);
      for (const p of piezas) soltar(p.envio, p.nombre);
    }
  };
  const enTransaccion = (fn) => (...a) => transaccion(() => fn(...a));

  return {
    hayUsuarios: () => usuarios().length > 0,
    equipo: (huella) => (huella ? una('SELECT id, nombre, fallos, espera FROM equipos WHERE huella = ?', huella) : null),

    /** Sesión vigente de una laptop, o null. */
    sesion(huella, equipo) {
      if (!huella || !equipo) return null;
      const s = una('SELECT cuenta, creada, usada FROM sesiones WHERE huella = ? AND equipo = ?', huella, equipo.id);
      if (!s || ahora() - s.usada > LIMITES.sesionSinUso || ahora() - s.creada > LIMITES.sesionMaxima) return null;
      if (ahora() - s.usada > MINUTO) sql.exec('UPDATE sesiones SET usada = ? WHERE huella = ?', ahora(), huella);
      const soporte = esSoporte(s.cuenta);
      return { equipo: equipo.id, cuenta: s.cuenta, huella, soporte, soloLectura: soporte && !una('SELECT 1 AS si FROM ediciones WHERE sesion = ?', huella) };
    },

    /** Lo que necesita quien administra: el sobre con la llave de datos y los DNI permitidos, que vienen cifrados. */
    administrar: () => ({ sobreCodigo: ajuste('sobreCodigo'), usuarios: usuarios() }),

    /** Agrega un DNI o cambia su clave, y cierra las sesiones que tenía abiertas. */
    ponerUsuario: enTransaccion(({ cuenta, dni, clave, sobreClave, sobreCodigo, soporte }) => {
      // Todos los sobres deben contener la misma llave de datos.
      if ((ajuste('sobreCodigo') ?? sobreCodigo) !== sobreCodigo) return { error: 'cambio' };
      poner('sobreCodigo', sobreCodigo);
      const estaba = usuario(cuenta);
      sql.exec('INSERT OR REPLACE INTO usuarios (cuenta, dni, clave, sobreClave) VALUES (?, ?, ?, ?)', cuenta, dni, clave, sobreClave);
      sql.exec('DELETE FROM soporte WHERE cuenta = ?', cuenta);
      if (soporte) sql.exec('INSERT INTO soporte (cuenta) VALUES (?)', cuenta);
      sql.exec('DELETE FROM sesiones WHERE cuenta = ?', cuenta);
      anotar(estaba ? 'clave-cambiada' : 'dni-agregado', '', cuenta);
      return { ok: true };
    }),

    /** Código de administrador nuevo. Desde aquí vale este y deja de servir el anterior, también el que se dio al publicar. */
    huellaAdmin: () => ajuste('admin'),
    cambiarCodigo: enTransaccion(({ nuevo, sobreCodigo }) => {
      poner('admin', nuevo);
      poner('sobreCodigo', sobreCodigo);
      anotar('codigo-cambiado');
      return { ok: true };
    }),

    quitarUsuario: enTransaccion(({ cuenta }) => {
      if (!usuario(cuenta)) return { error: 'dni' };
      sql.exec('DELETE FROM usuarios WHERE cuenta = ?', cuenta);
      sql.exec('DELETE FROM soporte WHERE cuenta = ?', cuenta);
      sql.exec('DELETE FROM sesiones WHERE cuenta = ?', cuenta);
      anotar('dni-retirado', '', cuenta);
      return { ok: true };
    }),

    /**
     * Ingreso con DNI y clave. Una laptop que ya ingresó tiene su propia cuenta de fallos, así que los intentos
     * de un extraño no la dejan esperando.
     */
    entrar: enTransaccion(({ red, equipo, nombre, cuenta, clave, huellaEquipo, huellaSesion }) => {
      const quien = usuario(cuenta);
      const bien = quien?.clave === clave;
      if (equipo) {
        const mal = revisarClave(equipo, bien);
        if (mal) return mal;
      } else {
        const espera = esperaDeIntentos(red);
        if (espera > 0) return { error: 'espera', espera };
        if (!bien) { contarIntento(red, 'ingreso-fallido'); return { error: 'clave' }; }
      }
      abrirSesion(huellaSesion, equipo?.id ?? agregarLaptop(huellaEquipo, nombre), cuenta);
      anotar(equipo ? 'ingreso' : 'laptop-nueva', equipo?.nombre ?? nombre, cuenta);
      return { sobreClave: quien.sobreClave, soporte: esSoporte(cuenta) };
    }),

    /** Permite o deja de permitir cambios en esta sesión de soporte. Queda en el registro de accesos. */
    edicion: enTransaccion((sesion, equipo, activa) => {
      if (!sesion.soporte) return { error: 'soporte' };
      sql.exec('DELETE FROM ediciones WHERE sesion = ? OR sesion NOT IN (SELECT huella FROM sesiones)', sesion.huella);
      if (activa) sql.exec('INSERT INTO ediciones (sesion) VALUES (?)', sesion.huella);
      anotar(activa ? 'soporte-modifica' : 'soporte-solo-ve', equipo.nombre, sesion.cuenta);
      return { ok: true };
    }),

    /** Excel originales que se eligieron en la app, del más reciente al más antiguo. La ficha viene cifrada. */
    archivos: () => filas('SELECT id, fecha, ficha FROM archivos ORDER BY fecha DESC, rowid DESC'),
    archivo(id) {
      const trozos = filas('SELECT contenido FROM archivos_trozos WHERE id = ? ORDER BY n', id).map((t) => t.contenido);
      return trozos.length ? trozos : null;
    },
    guardarArchivo: enTransaccion((id, ficha, bytes) => {
      sql.exec('DELETE FROM archivos_trozos WHERE id = ?', id);
      sql.exec('INSERT OR REPLACE INTO archivos (id, fecha, ficha, tamano) VALUES (?, ?, ?, ?)', id, ahora(), ficha, bytes.byteLength);
      for (let n = 0; n * TROZO < bytes.byteLength; n += 1) sql.exec('INSERT INTO archivos_trozos (id, n, contenido) VALUES (?, ?, ?)', id, n, bytes.slice(n * TROZO, (n + 1) * TROZO));
      let suma = 0;
      filas('SELECT id, tamano FROM archivos ORDER BY fecha DESC, rowid DESC').forEach((a, i) => {
        suma += a.tamano;
        if (i < LIMITES.archivos && suma <= LIMITES.archivosEnTotal) return;
        sql.exec('DELETE FROM archivos_trozos WHERE id = ?', a.id);
        sql.exec('DELETE FROM archivos WHERE id = ?', a.id);
      });
      return { ok: true };
    }),

    /** Fallas de la app, cifradas. Quedan las más recientes. */
    errores: () => filas('SELECT fecha, contenido FROM errores ORDER BY n DESC'),
    anotarErrores: enTransaccion((lista) => {
      for (const contenido of lista) sql.exec('INSERT INTO errores (fecha, contenido) VALUES (?, ?)', ahora(), contenido);
      sql.exec('DELETE FROM errores WHERE n <= (SELECT MAX(n) FROM errores) - ?', LIMITES.errores);
      return { ok: true };
    }),

    /** Problemas reportados, del más reciente al más antiguo. El texto viene cifrado. `resuelto` es la fecha, o null. */
    problemas: () => filas('SELECT id, fecha, contenido, resuelto FROM problemas ORDER BY fecha DESC, rowid DESC'),
    // Un envío repetido porque se perdió la respuesta no crea otro ni reabre uno resuelto.
    guardarProblema: enTransaccion(({ id, contenido }) => {
      sql.exec('INSERT OR IGNORE INTO problemas (id, fecha, contenido) VALUES (?, ?, ?)', id, ahora(), contenido);
      sql.exec('DELETE FROM problemas WHERE id IN (SELECT id FROM problemas ORDER BY resuelto IS NOT NULL, fecha DESC, rowid DESC LIMIT -1 OFFSET ?)', LIMITES.problemas);
      return { ok: true };
    }),
    resolverProblema: enTransaccion((sesion, { id, resuelto }) => {
      if (!sesion.soporte) return { error: 'soporte' };
      if (!una('SELECT 1 AS si FROM problemas WHERE id = ?', id)) return { error: 'problema' };
      sql.exec('UPDATE problemas SET resuelto = ? WHERE id = ?', resuelto ? ahora() : null, id);
      return { ok: true };
    }),

    salir: enTransaccion((huella, equipo, cuenta) => { sql.exec('DELETE FROM sesiones WHERE huella = ?', huella); anotar('salida', equipo.nombre, cuenta); }),

    accesos: (equipo) => ({
      equipos: filas('SELECT id, nombre, creado, usado FROM equipos ORDER BY usado DESC').map((e) => ({ ...e, actual: e.id === equipo.id })),
      registro: filas('SELECT fecha, evento, equipo, cuenta FROM accesos ORDER BY n DESC LIMIT 200'),
      usuarios: usuarios(),
    }),

    retirar: enTransaccion((id, equipo, cuenta) => {
      const otro = una('SELECT nombre FROM equipos WHERE id = ?', id);
      if (!otro || id === equipo.id) return { error: 'laptop' };
      sql.exec('DELETE FROM sesiones WHERE equipo = ?', id);
      sql.exec('DELETE FROM equipos WHERE id = ?', id);
      anotar('laptop-retirada', otro.nombre, cuenta);
      return { ok: true };
    }),

    indice(canal) {
      const { revision, envio, guardado } = canalDe(canal);
      return { revision, envio, guardado, piezas: filas('SELECT nombre, revision FROM piezas WHERE canal = ? ORDER BY nombre', canal) };
    },

    pieza(canal, nombre, revision) {
      const p = una('SELECT envio FROM piezas WHERE canal = ? AND nombre = ? AND revision = ?', canal, nombre, revision);
      return p && leerTrozos(p.envio, nombre);
    },

    /** Copias en línea, de la más reciente a la más antigua. */
    copias: () => filas('SELECT id, fecha, tipo FROM copias ORDER BY fecha DESC'),
    piezasDeCopia: (id) => filas('SELECT nombre FROM copias_piezas WHERE copia = ? ORDER BY nombre', id).map((p) => p.nombre),
    piezaDeCopia(id, nombre) {
      const p = una('SELECT envio FROM copias_piezas WHERE copia = ? AND nombre = ?', id, nombre);
      return p && leerTrozos(p.envio, nombre);
    },
    /** Antes de restaurar: conserva también lo de hoy. */
    copiarAhora: enTransaccion(() => { copiar('antes de restaurar'); return { ok: true }; }),

    /** Recibe una pieza de un envío que todavía no cambia nada: solo cuenta al confirmarlo. */
    recibir: enTransaccion((envio, nombre, bytes) => {
      // Un envío ya confirmado no se puede reescribir.
      if (una('SELECT 1 AS si FROM piezas WHERE envio = ? LIMIT 1', envio) || una('SELECT 1 AS si FROM copias_piezas WHERE envio = ? LIMIT 1', envio)) return { error: 'envio' };
      sql.exec('DELETE FROM trozos WHERE envio = ? AND nombre = ?', envio, nombre);
      for (let n = 0; n * TROZO < bytes.byteLength; n += 1) {
        sql.exec('INSERT INTO trozos (envio, nombre, n, contenido, fecha) VALUES (?, ?, ?, ?, ?)', envio, nombre, n, bytes.slice(n * TROZO, (n + 1) * TROZO), ahora());
      }
      return { ok: true };
    }),

    /** Aplica el envío completo si nadie guardó después de `base`. */
    confirmar: enTransaccion((canal, envio, { base, nombres, borrar, guardado }) => {
      const hay = canalDe(canal);
      // La respuesta anterior se perdió en el camino, pero el envío sí se aplicó.
      if (hay.envio === envio) return { revision: hay.revision };
      if (hay.revision !== base) return { error: 'conflicto', revision: hay.revision };
      const recibidas = new Set(filas('SELECT DISTINCT nombre FROM trozos WHERE envio = ?', envio).map((t) => t.nombre));
      if (nombres.some((n) => !recibidas.has(n))) return { error: 'incompleto' };
      const revision = base + 1;
      // El primer cambio de un día conserva cómo quedaron los datos el último día en que se trabajó.
      if (canal === 'datos' && hay.guardado && diaDe(hay.guardado) < diaDe(guardado)) copiar('diaria');
      const anteriores = [...nombres, ...borrar].map((nombre) => [una('SELECT envio FROM piezas WHERE canal = ? AND nombre = ?', canal, nombre)?.envio, nombre]).filter(([e]) => e);
      for (const nombre of nombres) {
        sql.exec('INSERT OR REPLACE INTO piezas (canal, nombre, revision, envio) VALUES (?, ?, ?, ?)', canal, nombre, revision, envio);
      }
      for (const nombre of borrar) sql.exec('DELETE FROM piezas WHERE canal = ? AND nombre = ?', canal, nombre);
      for (const [e, nombre] of anteriores) soltar(e, nombre);
      sql.exec('INSERT OR REPLACE INTO canales (canal, revision, envio, guardado) VALUES (?, ?, ?, ?)', canal, revision, envio, guardado);
      // Restos de envíos que nunca se confirmaron.
      sql.exec('DELETE FROM trozos WHERE fecha < ? AND envio NOT IN (SELECT envio FROM piezas) AND envio NOT IN (SELECT envio FROM copias_piezas)', ahora() - LIMITES.envioSinTerminar);
      return { revision };
    }),
  };
}

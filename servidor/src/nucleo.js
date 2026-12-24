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
  /** Desde una laptop que nunca ingresó: claves o códigos equivocados cada 15 minutos por red, y entre todas. */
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
};

export function crearNucleo(sql, { ahora = () => Date.now(), transaccion = (fn) => fn() } = {}) {
  for (const tabla of [
    'ajustes (clave TEXT PRIMARY KEY, valor TEXT NOT NULL)',
    'equipos (id TEXT PRIMARY KEY, huella TEXT NOT NULL UNIQUE, nombre TEXT NOT NULL, creado INTEGER NOT NULL, usado INTEGER NOT NULL, fallos INTEGER NOT NULL DEFAULT 0, espera INTEGER NOT NULL DEFAULT 0)',
    'sesiones (huella TEXT PRIMARY KEY, equipo TEXT NOT NULL, creada INTEGER NOT NULL, usada INTEGER NOT NULL)',
    'intentos (red TEXT NOT NULL, fecha INTEGER NOT NULL)',
    'accesos (n INTEGER PRIMARY KEY AUTOINCREMENT, fecha INTEGER NOT NULL, evento TEXT NOT NULL, equipo TEXT NOT NULL)',
    'canales (canal TEXT PRIMARY KEY, revision INTEGER NOT NULL, envio TEXT NOT NULL, guardado TEXT NOT NULL)',
    'piezas (canal TEXT NOT NULL, nombre TEXT NOT NULL, revision INTEGER NOT NULL, envio TEXT NOT NULL, PRIMARY KEY (canal, nombre))',
    'copias (id TEXT PRIMARY KEY, fecha TEXT NOT NULL, tipo TEXT NOT NULL)',
    'copias_piezas (copia TEXT NOT NULL, nombre TEXT NOT NULL, envio TEXT NOT NULL, PRIMARY KEY (copia, nombre))',
    'trozos (envio TEXT NOT NULL, nombre TEXT NOT NULL, n INTEGER NOT NULL, contenido BLOB NOT NULL, fecha INTEGER NOT NULL, PRIMARY KEY (envio, nombre, n))',
  ]) sql.exec(`CREATE TABLE IF NOT EXISTS ${tabla}`);

  const filas = (q, ...v) => sql.exec(q, ...v).toArray();
  const una = (q, ...v) => filas(q, ...v)[0] ?? null;
  const ajuste = (clave) => una('SELECT valor FROM ajustes WHERE clave = ?', clave)?.valor ?? null;
  const poner = (clave, valor) => sql.exec('INSERT OR REPLACE INTO ajustes (clave, valor) VALUES (?, ?)', clave, valor);
  const anotar = (evento, equipo = '') => {
    sql.exec('INSERT INTO accesos (fecha, evento, equipo) VALUES (?, ?, ?)', ahora(), evento, equipo);
    sql.exec('DELETE FROM accesos WHERE fecha < ?', ahora() - LIMITES.registro);
  };
  const canalDe = (canal) => una('SELECT revision, envio, guardado FROM canales WHERE canal = ?', canal) ?? { revision: 0, envio: '', guardado: null };
  const agregarLaptop = (huella, nombre) => {
    sql.exec('DELETE FROM equipos WHERE usado < ?', ahora() - LIMITES.laptopSinUso);
    const id = crypto.randomUUID();
    sql.exec('INSERT INTO equipos (id, huella, nombre, creado, usado) VALUES (?, ?, ?, ?, ?)', id, huella, nombre, ahora(), ahora());
    return id;
  };
  const abrirSesion = (huella, equipo) => {
    sql.exec('DELETE FROM sesiones WHERE usada < ? OR creada < ?', ahora() - LIMITES.sesionSinUso, ahora() - LIMITES.sesionMaxima);
    sql.exec('INSERT INTO sesiones (huella, equipo, creada, usada) VALUES (?, ?, ?, ?)', huella, equipo, ahora(), ahora());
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
  const esCuenta = (cuenta) => ajuste('cuenta') === cuenta;
  const contarIntento = (red, evento) => { sql.exec('INSERT INTO intentos (red, fecha) VALUES (?, ?)', red, ahora()); anotar(evento); };
  const revisarCodigo = (red, cuenta, codigo) => {
    const espera = esperaDeIntentos(red);
    if (espera > 0) return { error: 'espera', espera };
    if (esCuenta(cuenta) && ajuste('codigo') === codigo) return null;
    contarIntento(red, 'codigo-equivocado');
    return { error: 'codigo' };
  };
  /** Comprueba la clave en una laptop que ya ingresó antes y aplica la espera por fallos. Devuelve el error, o null si es correcta. */
  const revisarClave = (equipo, clave) => {
    if (equipo.espera > ahora()) return { error: 'espera', espera: equipo.espera - ahora() };
    if (ajuste('clave') === clave) return null;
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
    hayCuenta: () => Boolean(ajuste('cuenta')),
    equipo: (huella) => (huella ? una('SELECT id, nombre, fallos, espera FROM equipos WHERE huella = ?', huella) : null),

    /** Sesión vigente de una laptop, o null. */
    sesion(huella, equipo) {
      if (!huella || !equipo) return null;
      const s = una('SELECT creada, usada FROM sesiones WHERE huella = ? AND equipo = ?', huella, equipo.id);
      if (!s || ahora() - s.usada > LIMITES.sesionSinUso || ahora() - s.creada > LIMITES.sesionMaxima) return null;
      if (ahora() - s.usada > MINUTO) sql.exec('UPDATE sesiones SET usada = ? WHERE huella = ?', ahora(), huella);
      return { equipo: equipo.id };
    },

    /** Crea la cuenta. Solo ocurre una vez. */
    alta: enTransaccion(({ red, permitido, cuenta, clave, codigo, sobreClave, sobreCodigo, equipo, huellaEquipo, huellaSesion }) => {
      if (ajuste('cuenta')) return { error: 'ya-existe' };
      const espera = esperaDeIntentos(red);
      if (espera > 0) return { error: 'espera', espera };
      if (!permitido) { contarIntento(red, 'codigo-equivocado'); return { error: 'codigo' }; }
      for (const [k, v] of Object.entries({ cuenta, clave, codigo, sobreClave, sobreCodigo })) poner(k, v);
      abrirSesion(huellaSesion, agregarLaptop(huellaEquipo, equipo));
      anotar('cuenta-creada', equipo);
      return { ok: true };
    }),

    /** Clave olvidada: entrega el sobre que solo abre el código de recuperación. */
    recuperar: enTransaccion(({ red, cuenta, codigo }) => revisarCodigo(red, cuenta, codigo) ?? { sobreCodigo: ajuste('sobreCodigo') }),

    /**
     * Ingreso con DNI y clave. Una laptop que ya ingresó tiene su propia cuenta de fallos, así que los intentos
     * de un extraño no la dejan esperando.
     */
    entrar: enTransaccion(({ red, equipo, nombre, cuenta, clave, huellaEquipo, huellaSesion }) => {
      const propuesta = esCuenta(cuenta) ? clave : '';
      if (equipo) {
        const mal = revisarClave(equipo, propuesta);
        if (mal) return mal;
      } else {
        const espera = esperaDeIntentos(red);
        if (espera > 0) return { error: 'espera', espera };
        if (ajuste('clave') !== propuesta) { contarIntento(red, 'ingreso-fallido'); return { error: 'clave' }; }
      }
      abrirSesion(huellaSesion, equipo?.id ?? agregarLaptop(huellaEquipo, nombre));
      anotar(equipo ? 'ingreso' : 'laptop-nueva', equipo?.nombre ?? nombre);
      return { sobreClave: ajuste('sobreClave') };
    }),

    /** Con el código de recuperación o con la clave actual. Cierra las demás sesiones. */
    cambiarClave: enTransaccion(({ red, equipo, nombre, cuenta, codigo, actual, clave, sobreClave, huellaEquipo, huellaSesion }) => {
      const mal = codigo ? revisarCodigo(red, cuenta, codigo) : revisarClave(equipo, actual);
      if (mal) return mal;
      poner('clave', clave);
      poner('sobreClave', sobreClave);
      sql.exec('DELETE FROM sesiones');
      abrirSesion(huellaSesion, equipo?.id ?? agregarLaptop(huellaEquipo, nombre));
      anotar('clave-cambiada', equipo?.nombre ?? nombre);
      return { ok: true };
    }),

    cambiarCodigo: enTransaccion(({ equipo, actual, codigo, sobreCodigo }) => {
      const mal = revisarClave(equipo, actual);
      if (mal) return mal;
      poner('codigo', codigo);
      poner('sobreCodigo', sobreCodigo);
      anotar('codigo-cambiado', equipo.nombre);
      return { ok: true };
    }),

    salir: enTransaccion((huella, equipo) => { sql.exec('DELETE FROM sesiones WHERE huella = ?', huella); anotar('salida', equipo.nombre); }),

    accesos: (equipo) => ({
      equipos: filas('SELECT id, nombre, creado, usado FROM equipos ORDER BY usado DESC').map((e) => ({ ...e, actual: e.id === equipo.id })),
      registro: filas('SELECT fecha, evento, equipo FROM accesos ORDER BY n DESC LIMIT 200'),
    }),

    retirar: enTransaccion((id, equipo) => {
      const otro = una('SELECT nombre FROM equipos WHERE id = ?', id);
      if (!otro || id === equipo.id) return { error: 'laptop' };
      sql.exec('DELETE FROM sesiones WHERE equipo = ?', id);
      sql.exec('DELETE FROM equipos WHERE id = ?', id);
      anotar('laptop-retirada', otro.nombre);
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

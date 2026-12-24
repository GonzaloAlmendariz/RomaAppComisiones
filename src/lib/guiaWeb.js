// La guía de uso en la versión web. Son las mismas tareas (guia.js), salvo las que dependen de la computadora:
// las copias quedan en línea, los reportes se descargan y se ingresa con DNI y clave.

const DESCARGA = 'Se descarga en la computadora, en la carpeta de descargas del navegador.';

const CAMBIOS = {
  'exportar-reportes': (t) => ({
    pasos: t.pasos.map((p) => (p.en === 'reporte-formatos' ? { ...p, texto: `Usa el PDF para imprimir y firmar el visto bueno, y el Excel para revisar la fórmula de cada monto. Si quedan ventas por revisar, el documento sale marcado como borrador. ${DESCARGA}` } : p)),
  }),
  'guardar-copia': () => ({
    resumen: 'Se guarda sola en línea, una por cada día con cambios.',
    pasos: [
      { modulo: 'datos', en: 'copia-archivo', titulo: 'Mira la última copia', texto: 'En Configuración, Datos, aparece la fecha de la última copia en línea. No hay que hacer nada para que se guarde.' },
      { modulo: 'datos', en: 'copia-archivo', titulo: 'Descarga una aparte', texto: '"Descargar copia" guarda todo en un archivo, también lo que dejaste escrito sin guardar. Sirve si se pierden la clave y el código de recuperación.', practica: 'En la práctica el botón está apagado.' },
    ],
  }),
  'encontrar-archivos': () => ({
    titulo: 'Encontrar los reportes de cada periodo', resumen: 'Se vuelven a exportar en cualquier momento.',
    pasos: [
      { modulo: 'inicio', en: 'periodo', titulo: 'Elige el periodo', texto: 'Haz clic en el periodo, arriba en la barra lateral, y elige el que buscas.' },
      { modulo: 'reportes', en: 'reporte-formatos', titulo: 'Expórtalo otra vez', texto: `En Reportes, elige PDF o Excel. ${DESCARGA} El Excel original de SIEERP no se guarda en la app.` },
    ],
  }),
  'restaurar-copia': () => ({
    resumen: 'Para volver a cómo estaban los datos otro día.',
    pasos: [
      { modulo: 'datos', en: 'copia-archivo', titulo: 'Abre la restauración', texto: 'En Configuración, Datos, haz clic en "Restaurar una copia" y elige una fecha de la lista o un archivo descargado. Si solo cambiaste de computadora no hace falta: ingresa con tu DNI y tu clave.', practica: 'En la práctica el botón está apagado.' },
      { modulo: 'datos', en: 'copia-archivo', titulo: 'Compara antes de reemplazar', texto: 'La app muestra qué tienes ahora y qué trae la copia. Al confirmar, guarda primero en línea una copia de lo actual y después lo reemplaza.' },
    ],
  }),
};

const PROPIAS = [
  {
    id: 'otra-laptop', grupo: 'app', sinPractica: true, dice: ['trabajar desde mi casa', 'abrir la app en mi casa', 'entrar desde mi casa', 'usar dos computadoras', 'entrar desde otra laptop', 'seguir en la laptop de la casa'],
    titulo: 'Trabajar desde otra laptop', resumen: 'Con el mismo DNI y la misma clave.',
    pasos: [
      { modulo: 'inicio', titulo: 'Abre la misma dirección', texto: 'En la otra laptop, abre la dirección de la app e ingresa con tu DNI y tu clave. Encuentras todo como lo dejaste, también los borradores.' },
      { modulo: 'inicio', titulo: 'Espera el "Guardado en línea"', texto: 'Antes de cambiar de laptop, mira abajo en la barra lateral. Si dice "Guardado en línea", ya puedes seguir en la otra.' },
    ],
  },
  {
    id: 'sin-internet', grupo: 'app', sinPractica: true, dice: ['se fue el internet', 'no hay wifi', 'trabajar sin conexión', 'dice sin conexión', 'dice pendiente de envío'],
    titulo: 'Trabajar sin internet', resumen: 'Los cambios quedan en la laptop y se envían al volver la conexión.',
    pasos: [
      { modulo: 'inicio', titulo: 'Sigue trabajando', texto: 'La barra lateral dice "Sin conexión" y los cambios quedan guardados en esa laptop. Se envían solos cuando vuelve internet.' },
      { modulo: 'inicio', titulo: 'No cambies de laptop todavía', texto: 'Si sigues en la otra antes de que se envíen, habrá dos versiones. La app te muestra qué cambió en cada una y eliges cuál queda.' },
    ],
  },
  {
    id: 'cambiar-clave', grupo: 'app', sinPractica: true, dice: ['cambiar mi clave', 'poner otra contraseña', 'olvidé mi clave', 'alguien sabe mi clave', 'me robaron la laptop', 'cerrar sesión'],
    titulo: 'Cambiar la clave', resumen: 'También cierra la sesión en la otra laptop.',
    pasos: [
      { modulo: 'acceso', titulo: 'Abre Acceso', texto: 'En Configuración, Acceso, haz clic en "Cambiar clave". Ahí también puedes cerrar sesión y ver desde qué laptops se ingresó.' },
      { modulo: 'acceso', titulo: 'Si la olvidaste', texto: 'En la pantalla de ingreso, haz clic en "Olvidé la clave". Hace falta el código de recuperación, que tiene quien publicó la app.' },
    ],
  },
];

export const tareasWeb = (tareas) => [...tareas.map((t) => (CAMBIOS[t.id] ? { ...t, ...CAMBIOS[t.id](t) } : t)), ...PROPIAS];

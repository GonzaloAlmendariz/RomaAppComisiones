// Gate de diálogos: cada panel se abre en dos viewports y se comprueba
// foco inicial, botón principal alcanzable, errores anunciados, deshabilitados con motivo y cierre con Esc.

import { abrir, iniciar, opciones, reposo, rutas, terminar } from './comun.mjs';

const VIEWPORTS = [[1440, 900], [1180, 720]];

const o = opciones();
const navegador = await iniciar();
const hallazgos = [];
let medidos = 0;
const dialogos = rutas().filter((r) => r.dialogo && (!o.ruta || r.id === o.ruta));

for (const ruta of dialogos) {
  for (const [ancho, alto] of (o.ancho ? [[o.ancho, o.alto ?? 900]] : VIEWPORTS)) {
    const vista = `${ancho}×${alto}`;
    const { pagina, contexto, errores } = await abrir(navegador, ruta, { ancho, alto });
    const h = (tipo, detalle) => hallazgos.push({ tipo, ruta: ruta.id, viewport: vista, detalle });
    const dialogo = pagina.locator('[role="dialog"][aria-modal="true"]');
    if (!(await dialogo.count())) { h('sin diálogo', 'el panel no se abrió'); await contexto.close(); continue; }
    medidos += 1;

    const r = await pagina.evaluate(() => {
      const d = document.querySelector('[role="dialog"][aria-modal="true"]');
      const foco = document.activeElement;
      const etiqueta = d.getAttribute('aria-labelledby') && document.getElementById(d.getAttribute('aria-labelledby'))?.textContent.trim();
      const principal = d.querySelector('.panel__pie .boton--primario');
      let alcanzable = null;
      if (principal) {
        const b = principal.getBoundingClientRect();
        const x = b.left + b.width / 2; const y = b.top + b.height / 2;
        const en = document.elementFromPoint(x, y);
        alcanzable = Boolean(en && principal.contains(en)) && b.right <= innerWidth && b.bottom <= innerHeight;
      }
      const deshabilitados = [...d.querySelectorAll('button:disabled')]
        .filter((b) => !b.getAttribute('title') && !b.getAttribute('aria-describedby'))
        .map((b) => b.textContent.trim());
      return {
        etiqueta,
        focoDentro: d.contains(foco),
        focoEnCampo: foco?.matches?.('input, select, textarea') ?? false,
        tieneCampos: Boolean(d.querySelector('input:not([type="file"]):not([disabled]), select:not([disabled])')),
        alcanzable,
        deshabilitados,
      };
    });
    if (!r.etiqueta) h('sin título', 'el diálogo no tiene título accesible');
    if (!r.focoDentro) h('foco', 'el foco no entra al panel al abrirlo');
    else if (r.tieneCampos && !r.focoEnCampo) h('foco', 'el foco no queda en el primer campo');
    if (r.alcanzable === false) h('botón principal', 'el botón principal está tapado o fuera de la ventana');
    for (const t of r.deshabilitados) h('deshabilitado sin motivo', `«${t}» está apagado sin decir por qué`);

    // Errores anunciados: se intenta guardar un formulario vacío o inválido cuando aplica.
    if (ruta.id === 'panel-vendedor-nuevo') {
      await pagina.locator('.panel__pie .boton--primario').click();
      await reposo(pagina);
      const e = await pagina.evaluate(() => [...document.querySelectorAll('[aria-invalid="true"]')].map((c) => {
        const id = c.getAttribute('aria-describedby');
        return { campo: c.id, texto: id ? document.getElementById(id)?.textContent.trim() : '' };
      }));
      if (!e.length) h('errores', 'al guardar vacío no se marcó ningún campo');
      for (const x of e) if (!x.texto) h('errores', `el campo ${x.campo} está marcado sin texto que diga qué corregir`);
    }

    // Cierre con Esc (sin cambios no debe preguntar nada).
    if (ruta.id !== 'panel-vendedor-nuevo') {
      await pagina.keyboard.press('Escape');
      await reposo(pagina);
      if (await pagina.locator('[role="dialog"][aria-modal="true"]').count()) h('Esc', 'el panel no se cierra con Esc');
    }
    for (const e of errores) h('error de página', e.slice(0, 160));
    await contexto.close();
  }
}
await navegador.close();
if (!medidos) hallazgos.push({ tipo: 'sin medición', ruta: '-', detalle: 'no se abrió ningún diálogo' });
terminar('qa:dialogos', hallazgos, { json: o.json, medidas: { dialogos: medidos } });

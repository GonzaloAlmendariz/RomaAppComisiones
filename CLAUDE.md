# RomaApp: indicaciones para trabajar en el repositorio

Este repositorio es público. No se suben datos reales: ventas, montos, cuotas, códigos de
producto, documentos ni nombres de personas. Esto incluye pruebas, comentarios y textos de PR.

## Skills

- Al crear, cambiar o revisar una pantalla se usa `criterio-app-web`, en `.claude/skills/`.
- Al escribir o cambiar un texto visible se usa `criterio-redaccion`, en la misma carpeta, junto
  con el glosario y su sección "Redacción de los textos visibles".

## Orden de prioridad

Las reglas del repositorio valen sobre las de los skills cuando son más específicas:
`docs/decisiones.md`, `docs/glosario.md` y `docs/qa.md`. Casos en los que difieren:

| Tema | Skill | Regla de RomaApp |
| --- | --- | --- |
| Movimiento | Las barras no crecen al cargar | Las barras se descubren desde su base al abrir una pantalla (decisiones, 7) |
| Ayuda de una pantalla | "Ver cómo funciona" | "Ver recorrido" (glosario) |
| Colores, letra y tamaños | Tokens del anexo A | `design/identity.json` (decisiones, 3) |

## Comprobación

`npm run check` y, si cambia una pantalla, `npm run qa` con `npm run dev` abierto.

## Integrar es publicar

Cada merge a main publica la versión web (`servidor/LEEME.md`, "Publicación automática"). Por eso ningún PR se integra
sin consultar antes a Gonzalo, aunque sus pruebas estén en verde. Su sí vale para los PR que nombra.

# RomaApp: comisiones de ventas

Aplicación para cargar las ventas de SIEERP, calcular comisiones por periodo
(del 22 al 21), revisar solo las líneas con observaciones y obtener la
liquidación de cada vendedor.

- Decisiones de diseño: [docs/decisiones.md](docs/decisiones.md)
- Glosario de la interfaz: [docs/glosario.md](docs/glosario.md)

## Comandos

```bash
npm run dev      # app en http://localhost:5183 con datos de demostración
npm run iconos   # favicon, iconos de instalación y .icns desde la marca
npm test         # tests del cálculo (node --test)
npm run check    # tokens + tests + gate de literales visuales + build
npm run qa       # gates visuales con Playwright (con npm run dev corriendo)
npm run qa:carga # tiempos de carga sobre el build
npm run mac:app  # crea «Comisiones Roma» en el Escritorio: doble clic y abre la app
npm run web:local # versión web en esta computadora, con su servidor (servidor/LEEME.md)
npm run windows:instalador # crea el instalador de Windows en escritorio/salida/
```

El instalador se puede crear desde Mac, Windows o Linux (en Linux hace falta `wine`). Para sacar una
versión nueva, sube `version` en `package.json` y vuelve a crearlo: se instala encima de la anterior y
conserva los datos.

Control de calidad y cifras de cada gate: [docs/qa.md](docs/qa.md).

## Estructura

```
design/identity.json      fuente única de colores, tipografía, espacios; valida contrastes
scripts/                  build-tokens (genera src/styles/tokens.css) y check-tokens (gate)
src/domain/               cálculo puro, sin React, con tests al lado
  dinero.js               montos en céntimos enteros y redondeo
  periodo.js              periodos del 22 al 21
  sieerp.js               lectura y validación del archivo de SIEERP
  carga.js                compara un archivo con el periodo y lo aplica
  copia.js                copia de los datos: crear, comprobar y resumir
  reglas.js               reglas del periodo como datos (factor, cuotas, conceptos)
  calculo.js              cálculo por línea, observaciones y liquidación
  cuotas.js               cuota proporcional a los días trabajados y nivel concedido
  reporte.js              contenido de los reportes (lo usan el Excel y el PDF)
  cierre.js               visto bueno de los vendedores y montos fijos de un periodo cerrado
  registro.js             efecto de un cambio antes de guardarlo, montos inusuales y pegado desde Excel
  observaciones.js        motivos de «Por revisar»
  demo.js                 datos ficticios para probar la interfaz
escritorio/               app de escritorio (Electron) e instalador de Windows, con sus propias dependencias
servidor/                 servidor de la versión web (Cloudflare) y su guía
src/nube/                 versión web: ingreso, cifrado y envío de los datos
src/navigation.js         módulos, rutas y alias (testeable en Node)
src/store/                estado { datos, mutate }, mutadores puros y guardado (almacen.js, guardado.js)
src/lib/                  formato de cifras y registro de iconos
src/ui/ui.jsx             componentes base (tabla, encabezado, KPI, aviso con deshacer)
src/reportes/             Excel (exceljs) y PDF (@react-pdf/renderer) de la liquidación
src/modules/              pantallas
```

Los datos de demostración y de los tests son ficticios. No subas archivos reales de ventas: `.gitignore` excluye los de Excel, Word y CSV.

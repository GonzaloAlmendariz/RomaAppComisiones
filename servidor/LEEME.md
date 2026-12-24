# Versión web de Comisiones Roma

La misma app, con los datos disponibles desde cualquier laptop, con DNI y clave. Usa el plan gratuito de Cloudflare.

## Probar en esta computadora

```bash
npm run web:local
```

Funciona con el servidor real y sin cuenta de Cloudflare. El enlace para crear la cuenta aparece en la terminal.

## Publicar

```bash
npm run web:publicar
```

Muestra las cuentas de Cloudflare disponibles y pide elegir una. Va en una cuenta propia, separada de otras apps, y el ingreso a esa cuenta se guarda aparte. La primera vez entrega el enlace para crear la cuenta, que sirve una sola vez, y el código de recuperación. Ese código repone una clave olvidada y, junto con el DNI, permite abrir los datos: guárdalo en un lugar seguro.

**Antes de subir datos reales hace falta la aprobación escrita de la empresa**, porque la app guarda documentos de clientes, ventas y pagos.

## Primer uso

1. La encargada abre el enlace y crea la cuenta con su DNI y una clave.
2. En Configuración, Datos, restaura la última copia de la app instalada y compara los totales.
3. En la otra laptop abre la dirección e ingresa con el DNI y la clave.

## Piezas

| Archivo | Función |
| --- | --- |
| `src/worker.js` | Entrada: `/api` va al servidor y lo demás son los archivos de la app |
| `src/api.js` | Rutas, cookies y validación de cada petición |
| `src/nucleo.js` | Cuenta, laptops, espera por intentos, registro de accesos y datos cifrados |
| `../src/nube/` | La parte que corre en la laptop: cifrado, ingreso, guardado y envío |

## Protección

- **Cifrado:** los datos se cifran en la laptop con AES-256. El servidor guarda piezas ilegibles y no recibe el DNI, la clave ni el código. Sí ve qué periodos existen, cuándo cambian y su tamaño.
- **Intentos:** desde una laptop desconocida, 8 cada 15 minutos por red y 60 entre todas. En una que ya ingresó, tras 5 claves equivocadas hay una espera de 30 segundos que se duplica hasta 30 minutos.
- **Clave:** mínimo 8 caracteres con letras, sin el DNI ni las combinaciones más comunes.
- **Copias:** una por día con cambios, en línea y cifradas. Quedan las 30 más recientes y la última de cada mes.
- **Sesión:** se cierra a los 30 minutos sin uso y a las 12 horas en el servidor.
- **Registro:** los accesos se conservan 760 días.
- **Código de recuperación perdido:** con la sesión abierta se crea otro en Configuración, Acceso. Si además se olvidó la clave, los datos solo se recuperan con una copia descargada.

## Pruebas

`npm test` prueba el ingreso y los datos con el servidor sobre SQLite en memoria. `npm run qa:web` recorre dos laptops en el navegador, con `npm run web:local -- --limpio` abierto.

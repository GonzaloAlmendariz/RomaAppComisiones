# Versión web de Comisiones Roma

La misma app, con los datos disponibles en las laptops que se autoricen. Usa el plan gratuito de Cloudflare.

## Probar en esta computadora

```bash
npm run web:local
```

Abre `http://localhost:8787`. Funciona con el servidor real y sin cuenta de Cloudflare. El código de alta aparece en la terminal.

## Publicar

```bash
npm run web:publicar
```

Muestra las cuentas de Cloudflare disponibles y pide elegir una. Va en una cuenta propia, separada de otras apps, y el ingreso a esa cuenta se guarda aparte. La primera vez entrega el código de alta, que sirve una sola vez.

**Antes de subir datos reales hace falta la aprobación escrita de la empresa**, porque la app guarda documentos de clientes, ventas y pagos.

## Primer uso

1. La encargada abre la dirección y crea la cuenta con el código de alta, su DNI y una clave.
2. Imprime dos hojas con el código de autorización. Una queda con ella y la otra en la empresa.
3. En Configuración, Datos, restaura la última copia de la app instalada y compara los totales.
4. En la otra laptop escribe su DNI y el código de autorización, y después ingresa con la clave.

## Piezas

| Archivo | Función |
| --- | --- |
| `src/worker.js` | Entrada: `/api` va al servidor y lo demás son los archivos de la app |
| `src/api.js` | Rutas, cookies y validación de cada petición |
| `src/nucleo.js` | Cuenta, laptops, espera por intentos, registro de accesos y datos cifrados |
| `../src/nube/` | La parte que corre en la laptop: cifrado, ingreso, guardado y envío |

## Protección

- **Cifrado:** los datos se cifran en la laptop con AES-256. El servidor guarda piezas ilegibles y no recibe el DNI, la clave ni el código. Sí ve qué periodos existen, cuándo cambian y su tamaño.
- **Dos requisitos:** la clave sola no sirve. Hace falta una laptop autorizada con el código impreso, de 125 bits.
- **Intentos:** tras 5 claves equivocadas hay una espera de 30 segundos que se duplica hasta 30 minutos. Un código admite 8 errores cada 15 minutos por red.
- **Sesión:** se cierra a los 30 minutos sin uso y a las 12 horas en el servidor.
- **Registro:** los accesos se conservan 760 días.
- **Código perdido:** desde una laptop autorizada se crea otro. Si además se olvidó la clave, los datos solo se recuperan con una copia de seguridad.

## Pruebas

`npm test` prueba el ingreso y los datos con el servidor sobre SQLite en memoria. `npm run qa:web` recorre dos laptops en el navegador, con `npm run web:local -- --limpio` abierto.

# Versión web de Comisiones Roma

La misma app, con los datos disponibles desde cualquier laptop, con DNI y clave. Usa el plan gratuito de Cloudflare.

## Probar en esta computadora

```bash
npm run web:local
```

Funciona con el servidor real y sin cuenta de Cloudflare. Los DNI de prueba se definen en otra terminal con `npm run web:accesos -- --local`.

## Publicar

```bash
npm run web:publicar
```

Muestra las cuentas de Cloudflare disponibles y pide elegir una. Va en una cuenta propia, separada de otras apps, y el ingreso a esa cuenta se guarda aparte. La primera vez crea el código de administrador y pide los DNI permitidos con sus claves.

## Publicación automática

Cada cambio integrado en main se publica solo, después de las pruebas y del recorrido con dos laptops (`.github/workflows/publicar.yml`). Los datos, los accesos y los secretos no cambian. Si la versión nueva no responde, vuelve la anterior.

Se conecta una vez, después de la primera publicación desde la terminal:

1. Crea un token en la cuenta de Cloudflare de la app, con el permiso [Workers Scripts, Edit](https://dash.cloudflare.com/?to=/:account/api-tokens&permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%5D&name=RomaApp%20GitHub).
2. En el repositorio, en Settings, Secrets and variables, Actions, agrega dos secretos: `CLOUDFLARE_API_TOKEN` con el token y `CLOUDFLARE_ACCOUNT_ID` con el identificador de la cuenta, que son los 32 caracteres después de `dash.cloudflare.com/` en la dirección del panel.

No se usa la conexión con GitHub que ofrece Cloudflare porque pide que una cuenta de GitHub se conecte con una sola cuenta de Cloudflare, y esta es distinta de la de las otras apps.

## DNI permitidos y claves

```bash
npm run web:accesos
```

Muestra los DNI permitidos y permite agregar uno, cambiar su clave o quitarlo. Los cambios valen al momento, sin publicar otra vez. Todos los DNI ven los mismos datos. Uno puede ser de soporte: ve todo, descarga los Excel, lee los problemas reportados y el registro de errores, y no modifica hasta permitirlo. La app no permite registrarse ni cambiar la clave.

El código de administrador queda en `~/.comisiones-roma-cloudflare/administrador.json`, fuera del repositorio. La terminal no lo muestra. Conviene guardar una copia de ese archivo en otro lugar: permite abrir los datos y administrar desde otra computadora. Si alguien más lo vio, `npm run web:accesos -- --codigo-nuevo` crea otro y el anterior deja de servir.

La app guarda documentos de clientes, ventas y pagos. Antes de cargar datos reales, comprueba el ingreso en la app publicada.

## Primer uso

1. La encargada abre la dirección e ingresa con el DNI y la clave que se le entregan.
2. En Configuración, Datos, restaura la última copia de la app instalada y compara los totales.
3. En la otra laptop abre la dirección e ingresa con los mismos.

## Piezas

| Archivo | Función |
| --- | --- |
| `src/worker.js` | Entrada: `/api` va al servidor y lo demás son los archivos de la app |
| `src/api.js` | Rutas, cookies y validación de cada petición |
| `src/nucleo.js` | DNI permitidos, laptops, espera por intentos, registro de accesos y datos cifrados |
| `scripts/desplegar.mjs` | Publicación automática y vuelta a la versión anterior |
| `scripts/accesos.mjs` | DNI permitidos y claves, desde la terminal |
| `../src/nube/` | La parte que corre en la laptop: cifrado, ingreso, guardado y envío |

## Protección

- **Cifrado:** los datos se cifran en la laptop con AES-256. El servidor guarda piezas ilegibles y no recibe el DNI, la clave ni el código de administrador en forma legible. Sí ve qué periodos existen, cuándo cambian y su tamaño.
- **Intentos:** desde una laptop desconocida, 8 cada 15 minutos por red y 60 entre todas. En una que ya ingresó, tras 5 claves equivocadas hay una espera de 30 segundos que se duplica hasta 30 minutos.
- **Clave:** mínimo 8 caracteres con letras, sin el DNI ni las combinaciones más comunes.
- **Copias:** una por día con cambios, en línea y cifradas. Quedan las 30 más recientes y la última de cada mes.
- **Sesión:** se cierra a los 30 minutos sin uso y a las 12 horas en el servidor.
- **Registro:** los accesos se conservan 760 días.
- **Clave olvidada o laptop perdida:** se define otra clave con `npm run web:accesos`. Si se pierden a la vez todas las claves y el código de administrador, los datos solo se recuperan con una copia descargada.

## Pruebas

`npm test` prueba el ingreso y los datos con el servidor sobre SQLite en memoria. `npm run qa:web` recorre dos laptops en el navegador, con `npm run web:local -- --limpio` abierto.

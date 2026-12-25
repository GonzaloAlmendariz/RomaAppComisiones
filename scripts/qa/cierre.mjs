// Gate del cierre: recorre en el navegador el paso final del periodo, del último caso revisado a la reapertura.
// Usa los datos de demostración y necesita el servidor de desarrollo.

import { abrir, dejarRevisado, iniciar, terminar } from './comun.mjs';

const navegador = await iniciar();
const hallazgos = [];
let pruebas = 0;
const comprobar = (nombre, bien, detalle = '') => { pruebas += 1; if (!bien) hallazgos.push({ tipo: 'cierre', ruta: nombre, detalle: String(detalle).slice(0, 300) }); };

const { pagina: p, contexto, errores } = await abrir(navegador, { url: '/reportes' });
p.setDefaultTimeout(5000);
const boton = (name) => p.getByRole('button', { name });
const region = (nombre) => p.getByRole('region', { name: nombre });
const guardado = () => p.locator('.riel__guardado', { hasText: 'Guardado' }).waitFor();
const totales = () => p.getByRole('table', { name: 'Visto bueno de cada vendedor' }).locator('tbody td:nth-child(2)').allInnerTexts();
const ir = async (ruta) => { await guardado(); await p.goto(new URL(ruta, p.url()).href, { waitUntil: 'networkidle' }); };

try {
  comprobar('con ventas por revisar no se ofrece el envío', !(await boton('Enviar a visto bueno').count()));
  await dejarRevisado(p, { reglas: true });
  await boton('Enviar a visto bueno').click();
  const cerrar = boton('Cerrar periodo');
  comprobar('no se cierra sin respuestas', await cerrar.isDisabled());
  await boton(/^Otra respuesta de/).first().click();
  await boton('Guardar respuesta').click();
  comprobar('una consulta pide su texto', (await p.locator('.panel .campo__error').count()) === 1);
  await p.getByLabel('Consulta del vendedor').fill('Falta la venta del 5 de setiembre.');
  await p.keyboard.press('Escape');
  await p.locator('.panel').waitFor({ state: 'detached' });
  await boton(/^Otra respuesta de/).first().click();
  comprobar('lo escrito sigue ahí después de cerrar el panel', await p.getByLabel('Consulta del vendedor').inputValue() === 'Falta la venta del 5 de setiembre.');
  await boton('Guardar respuesta').click();
  await p.getByText('Falta la venta del 5 de setiembre.').waitFor();
  const pendientes = boton(/^Registrar visto bueno de/);
  for (let n = await pendientes.count(); n; n -= 1) {
    await pendientes.first().click();
    await p.waitForFunction((x) => [...document.querySelectorAll('button')].filter((b) => /^Registrar visto bueno de/.test(b.ariaLabel ?? '')).length < x, n);
  }
  comprobar('una consulta impide cerrar', await cerrar.isDisabled());
  await boton(/^Ver consulta de/).click();
  await p.locator('.panel label', { hasText: 'Visto bueno' }).click();
  await boton('Guardar respuesta').click();
  await p.waitForFunction(() => ![...document.querySelectorAll('button')].some((b) => b.textContent === 'Cerrar periodo' && b.disabled));

  // Un descuento nuevo cambia el total: ese visto bueno deja de valer.
  await ir('/vendedores?vista=montos&periodo=2026-09');
  await p.locator('[data-celda="1-3"]').fill('77,00');
  await p.locator('[data-celda="2-3"]').focus();
  await p.locator('.aviso').waitFor();
  await ir('/reportes?periodo=2026-09');
  comprobar('si el total cambia, el vendedor vuelve a quedar pendiente', (await pendientes.count()) === 1 && await cerrar.isDisabled(), await pendientes.count());
  await pendientes.click();

  const antes = await totales();
  await cerrar.click();
  await p.getByRole('dialog').getByRole('button', { name: 'Cerrar periodo' }).click();
  await region('Periodo cerrado').waitFor();
  await ir('/configuracion/vendedores?editar=14&periodo=2026-09');
  await p.getByRole('dialog').locator('label', { hasText: 'Retirado' }).click();
  await p.getByLabel('Fecha de salida').fill('2026-08-25');
  await p.getByRole('dialog').getByRole('button', { name: /Guardar/ }).click();
  await p.locator('.aviso').waitFor();
  await ir('/reportes?periodo=2026-09');
  comprobar('los montos siguen iguales después de recargar y cambiar la ficha de un vendedor', JSON.stringify(await totales()) === JSON.stringify(antes), await totales());
  comprobar('un periodo cerrado no admite respuestas', !(await boton(/respuesta de|visto bueno de/i).count()));
  await ir('/vendedores?vista=montos&periodo=2026-09');
  comprobar('los descuentos quedan de solo lectura', !(await p.locator('[data-celda]:enabled').count()));

  await ir('/reportes?periodo=2026-09');
  await boton('Reabrir periodo').click();
  await p.getByRole('dialog').getByRole('button', { name: 'Reabrir periodo' }).click();
  // Con el periodo abierto, la fecha de salida señala ventas ya revisadas. Al quitarla, vuelven a estar resueltas.
  await region('Periodo cerrado').waitFor({ state: 'detached' });
  comprobar('al reabrir, un motivo nuevo devuelve ventas a Por revisar', !(await boton('Enviar a visto bueno').count()));
  await ir('/configuracion/vendedores?editar=14&periodo=2026-09');
  await p.getByRole('dialog').locator('label', { hasText: 'Activo' }).click();
  await p.getByRole('dialog').getByRole('button', { name: /Guardar/ }).click();
  await p.locator('.aviso').waitFor();
  await ir('/reportes?periodo=2026-09');
  await boton('Enviar a visto bueno').click();
  comprobar('al reabrir se borran los vistos buenos', (await pendientes.count()) === antes.length, await pendientes.count());
  await ir('/historial?periodo=2026-09');
  const historial = await p.getByRole('table', { name: 'Cambios del periodo' }).innerText();
  comprobar('el envío, las respuestas, el cierre y la reapertura quedan en el historial', ['Periodo enviado a visto bueno', 'Respuesta del vendedor registrada', 'Periodo cerrado', 'Periodo reabierto'].every((x) => historial.includes(x)) && !historial.includes('Otro cambio'), historial);
} catch (e) { comprobar('el recorrido termina', false, e.message); }
comprobar('sin errores en consola', !errores.length, errores[0]);
await contexto.close();
await navegador.close();
terminar('qa:cierre', hallazgos, { medidas: { comprobaciones: pruebas } });

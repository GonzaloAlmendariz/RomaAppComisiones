// Lo que la app propone al revisar, hecho de principio a fin en el mes de práctica: ventas que se resuelven juntas,
// posibles Provis, clientes con ventas excluidas y motivo de una decisión.

import { abrir, iniciar, terminar } from './comun.mjs';

const navegador = await iniciar();
const hallazgos = [];
let pruebas = 0;

async function flujo(nombre, url, pasos) {
  const comprobar = (que, bien, detalle = '') => { pruebas += 1; if (!bien) hallazgos.push({ tipo: 'revisión', ruta: nombre, detalle: `${que}. ${detalle}` }); };
  const { contexto, pagina, errores } = await abrir(navegador, { url, antes: () => sessionStorage.setItem('romaapp:practica', '{}') });
  pagina.setDefaultTimeout(6000);
  try { await pasos(pagina, comprobar); } catch (e) { comprobar('el flujo termina', false, e.message.replace(/\s+/g, ' ').slice(0, 300)); }
  comprobar('sin errores', !errores.length, errores.join(' | '));
  await contexto.close();
}
const quedan = (p, n) => p.locator(`.riel__contador[aria-label="${n} pendientes"]`).waitFor();
const aviso = (p, texto) => p.locator('.aviso', { hasText: texto }).waitFor();
const deshacer = (p) => p.locator('.aviso').getByRole('button', { name: 'Deshacer' }).click();

await Promise.all([
  flujo('bajo el precio real', '/revisar', async (p, comprobar) => {
    await quedan(p, 10);
    await p.getByRole('button', { name: /^Bajo el precio real, por vendedor/ }).click();
    await p.getByRole('heading', { name: /compensa sus ventas bajo el precio real/ }).waitFor();
    comprobar('la lista queda con las ventas del grupo', await p.locator('tbody tr[data-index]').count() === 2);
    await p.getByRole('button', { name: 'Marcar las 2 como revisadas' }).click();
    await quedan(p, 8);
    await deshacer(p);
    await quedan(p, 10);
  }),
  flujo('devoluciones', '/revisar', async (p) => {
    await p.getByRole('button', { name: /^Devoluciones que coinciden/ }).click();
    await p.getByRole('heading', { name: '1 devolución coincide con su venta' }).waitFor();
    await p.getByRole('button', { name: 'Marcarla como revisada' }).click();
    await quedan(p, 9);
  }),
  flujo('posibles Provis', '/revisar', async (p, comprobar) => {
    await p.getByRole('link', { name: /^Posibles Provis/ }).click();
    const casillas = p.getByRole('checkbox', { name: /^Es Provis/ });
    await casillas.first().waitFor();
    const marcadas = await p.getByRole('checkbox', { name: /^Es Provis/, checked: true }).count();
    const total = await casillas.count();
    comprobar('no todas vienen marcadas', marcadas > 0 && marcadas < total, `${marcadas} de ${total}`);
    await p.getByRole('checkbox', { name: /^Es Provis/, checked: false }).first().click();
    comprobar('elegir una venta no abre su detalle', !(await p.locator('.inspector').count()));
    await p.getByRole('button', { name: `Marcar ${marcadas + 1} como Provis` }).click();
    await aviso(p, `Marcaste como Provis ${marcadas + 1} ventas`);
    await p.getByRole('button', { name: /^(Ninguna|No) es Provis$/ }).click();
    await p.getByText(/^Sin más posibles Provis de/).waitFor();
    await p.getByRole('button', { name: /^Continuar con/ }).click();
    await casillas.first().waitFor();
  }),
  flujo('cliente con ventas excluidas', '/revisar?obs=CLIENTE_EXCLUIDO', async (p, comprobar) => {
    await p.locator('tbody tr[data-index="0"]').click();
    await p.getByText('2 ventas excluidas de este cliente').click();
    comprobar('muestra las excluidas con su motivo', await p.locator('.antecedentes li', { hasText: 'Compra de trabajador' }).count() === 2);
    await p.getByRole('button', { name: 'Sí cuenta' }).click();
    await quedan(p, 9);
    await deshacer(p);
    await quedan(p, 10);
    await p.goto(p.url());
    await p.locator('tbody tr[data-index="0"]').click();
    await p.getByRole('button', { name: 'Anotar motivo' }).click();
    await p.getByLabel('Motivo (opcional)').fill('Compra de trabajador');
    await p.getByRole('button', { name: 'Excluir venta' }).click();
    await quedan(p, 9);
    await p.locator('.riel').getByRole('link', { name: 'Vendedores' }).click();
    await p.locator('tbody tr[data-index="0"]').click();
    await p.getByRole('tab', { name: /^Ventas/ }).click();
    await p.getByRole('button', { name: /^Excluida/ }).or(p.getByRole('radio', { name: /^Excluida/ })).first().click();
    await p.locator('tbody tr[data-index="0"]').click();
    await p.getByText('Motivo: Compra de trabajador').waitFor();
  }),
]);
await navegador.close();
terminar('qa:revision', hallazgos, { medidas: { comprobaciones: pruebas } });

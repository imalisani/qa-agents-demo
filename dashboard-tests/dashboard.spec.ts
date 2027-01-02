import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';

const url = '/dashboard/';
const snapshotPath = 'test-results/quality-dashboard/site/dashboard/snapshot.json';
const load = async () => JSON.parse(await readFile(snapshotPath, 'utf8'));
const views = ['Producto', 'Automatización', 'Rendimiento', 'Workflows', 'Evaluaciones IA', 'Recursos', 'Salud del laboratorio'];

test('conserva el gate, el denominador y la procedencia en el resumen', async ({ page }) => {
  const data = await load();
  await page.goto(url);
  await expect(page.getByText(`${data.product.counts.passed} / ${data.product.counts.total} ejecuciones aprobadas`)).toBeVisible();
  await expect(page.getByText('Checkout · ' + data.scope.commitSha)).toBeVisible();
  if (data.scope.prHeadSha) await expect(page.getByText('Head del PR · ' + data.scope.prHeadSha)).toBeVisible();
  const source = data.sources.find((item: { key: string }) => item.key === 'qa-evidence');
  await expect(page.getByRole('link', { name: 'Evidence Pack v2', exact: true })).toHaveAttribute('href',
    'https://github.com/imalisani/qa-agents-demo/actions/runs/' + data.scope.runId + '/artifacts/' + source.artifactId);
});

test('navega entre vistas y presenta productores futuros como ausentes', async ({ page }) => {
  await page.goto(url);
  for (const name of views) {
    const link = page.getByRole('navigation').getByRole('link', { name, exact: true });
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
  await page.getByRole('link', { name: 'Evaluaciones IA', exact: true }).click();
  await expect(page.getByText('Sin productor verificado · Entrega 15')).toBeVisible();
  await expect(page.getByText(/0\s*%/)).toHaveCount(0);
  await page.getByRole('link', { name: 'Recursos', exact: true }).click();
  await expect(page.getByText('Señales de Entrega 16 · sin productor')).toBeVisible();
});

test('filtra tecnología, plataforma y escenario y mantiene el drill-down', async ({ page }) => {
  await page.goto(url + '#automation');
  await page.getByLabel('Tecnología').selectOption('Cypress');
  await page.getByLabel('Plataforma').selectOption('Ubuntu');
  await page.getByLabel('Escenario').selectOption('RF-T22');
  const table = page.getByRole('table', { name: 'Casos dentro de la selección' });
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByRole('row').nth(1)).toContainText('RF-T22');
  await expect(table.getByRole('row').nth(1)).toContainText('Cypress');
  await expect(table.getByRole('row').nth(1).getByRole('link')).toHaveAttribute('href', /github\.com\/imalisani\/qa-agents-demo\/actions\/runs\/\d+\/artifacts\/\d+/);
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(page.getByLabel('Escenario')).toHaveValue('');
});

test('separa las pruebas negativas y conserva la clasificación simulada', async ({ page }) => {
  await page.goto(url + '#automation');
  await page.getByLabel('Tecnología').selectOption('Cypress');
  await expect(page.getByText('Stub y recuperación real').first()).toBeVisible();
  await page.getByLabel('Tecnología').selectOption('Postman / Newman');
  await page.getByLabel('Plataforma').selectOption('Ubuntu');
  const cases = page.getByRole('table', { name: 'Casos dentro de la selección' });
  await expect(cases.getByRole('row', { name: /JS-N01-intentional/ })).toContainText('Control negativo');
  const replay = cases.getByRole('row', { name: /RF-T04-replay/ });
  await expect(replay).toHaveCount(2);
  await expect(replay.filter({ hasText: 'API real' })).toHaveCount(2);
  await expect(cases.getByText('Preparación', { exact: true })).toHaveCount(4);
  await page.getByRole('link', { name: 'Rendimiento', exact: true }).click();
  await expect(page.getByText(/k6 .* · negativo/)).toBeVisible();
  await expect(page.getByRole('table', { name: 'k6 y JMeter · muestras, ventana y resultados' })).toBeVisible();
  await page.getByRole('link', { name: 'Workflows', exact: true }).click();
  await page.getByLabel('Workflow').selectOption('typescript · crash_effect');
  await expect(page.getByText('Proveedor simulado · decisiones del fixture')).toBeVisible();
  await expect(page.getByText('Efectos observados en el ledger · 1')).toBeVisible();
});

test('presenta fuentes parciales, vencidas e inválidas con estados propios', async ({ page }) => {
  const d = await load();
  d.sources[0].state = 'INVALID_EVIDENCE';
  d.sources[1].state = 'EXPIRED';
  d.sources[2].state = 'SOURCE_ERROR';
  d.product = null;
  await page.route('**/snapshot.json', route => route.fulfill({ json: d }));
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Proyección parcial' })).toBeVisible();
  await expect(page.getByText('Evidencia inválida', { exact: true })).toBeVisible();
  await expect(page.getByText('Evidencia vencida', { exact: true })).toBeVisible();
  await expect(page.getByText('Error de fuente', { exact: true })).toBeVisible();
});

test('la fecha de vencimiento cambia el agregado y la fila de la fuente', async ({ page }) => {
  const d = await load();
  d.sources[1].expiresAt = '2000-01-01T00:00:00Z';
  await page.route('**/snapshot.json', route => route.fulfill({ json: d }));
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Proyección parcial' })).toBeVisible();
  await expect(page.getByText((d.sources.length - 1) + ' / ' + d.sources.length, { exact: true })).toBeVisible();
  await expect(page.getByText('Evidencia vencida', { exact: true })).toBeVisible();
  await expect(page.getByText('2000-01-01', { exact: true })).toBeVisible();
});

test('cero ejecutadas se muestra como sin datos', async ({ page }) => {
  const d = await load();
  d.product.counts.passed = 0;
  d.product.counts.total = 0;
  d.product.gates[0].passed = 0;
  d.product.gates[0].total = 0;
  d.product.gate = 'NO_DATA';
  await page.route('**/snapshot.json', route => route.fulfill({ json: d }));
  await page.goto(url + '#product');
  await expect(page.getByText('Sin datos', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/100\s*%/)).toHaveCount(0);
});

test('una red inaccesible no se presenta como aprobación', async ({ page }) => {
  await page.route('**/snapshot.json', route => route.fulfill({ status: 503, body: '' }));
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Error de fuente' })).toBeVisible();
  await expect(page.getByText('Aprobado', { exact: true })).toHaveCount(0);
});

test('rechaza el formato incompatible y enlaces fuera del dominio autorizado', async ({ page }) => {
  const d = await load();
  d.sources[0].artifactId = 'https://example.invalid';
  await page.route('**/snapshot.json', route => route.fulfill({ json: d }));
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Evidencia inválida' })).toBeVisible();
  await expect(page.locator('[href*="example.invalid"]')).toHaveCount(0);
});

test('muestra las cadenas de evidencia como texto y no como markup', async ({ page }) => {
  const d = await load();
  d.sources[0].label = '<b id="injected">Datos externos</b>';
  await page.route('**/snapshot.json', route => route.fulfill({ json: d }));
  await page.goto(url);
  await expect(page.getByText('<b id="injected">Datos externos</b>', { exact: true }).first()).toBeVisible();
  await expect(page.locator('#injected')).toHaveCount(0);
});

test('accesibilidad del resumen y los filtros, con captura de escritorio', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 980 });
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Trazabilidad de fuentes' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('dashboard-desktop.png'), animations: 'disabled' });
  for (const view of ['#overview', '#automation']) {
    await page.goto(url + view);
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.locator('#dashboard')).toHaveAttribute('aria-busy', 'false');
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    await testInfo.attach('axe-' + view.slice(1), { contentType: 'application/json', body: JSON.stringify(result) });
    expect(result.violations).toEqual([]);
  }
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Saltar al contenido' })).toBeFocused();
});

test('móvil conserva navegación y limita el desbordamiento a las tablas', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Trazabilidad de fuentes' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('dashboard-mobile.png'), animations: 'disabled' });
  await page.getByRole('link', { name: 'Automatización', exact: true }).click();
  await expect(page.getByLabel('Tecnología')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('muestra los agregados auditados de memoria sin exponer contenido interno', async ({ page }) => {
  const data = await load();
  await page.goto(url + '#health');
  await expect(page.getByRole('heading', { name: 'Contexto y memoria' })).toBeVisible();
  const table = page.getByRole('table', { name: 'Controles de memoria con evidencia de CI' });
  if (process.env.GITHUB_ACTIONS === 'true') {
    expect(data.memory.map((row: { platform: string }) => row.platform)).toEqual(['Ubuntu', 'Windows']);
  }
  if (data.memory.length) {
    await expect(table.getByRole('row')).toHaveCount(data.memory.length + 1);
    await expect(table.getByRole('link').first()).toHaveAttribute('href', /github\.com\/imalisani\/qa-agents-demo\/actions\/runs\/\d+\/artifacts\/\d+/);
  } else {
    await expect(table).toHaveCount(0);
  }
  await expect(page.getByText('SYNTH_PRIVATE_CONTEXT_13', { exact: true })).toHaveCount(0);
});

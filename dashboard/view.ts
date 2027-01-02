import { artifactUrl, ratio, readSnapshot, repo, type Execution, type Snapshot, type Source, type State } from './model.js';

type Cell = string | number | HTMLElement;
const tabs = {
  overview: ['Resumen', 'Quality Intelligence', 'Estado original del producto, gates y evidencia de la ejecución.'],
  product: ['Producto', 'Product Quality', 'Resultados por suite y escenarios lógicos observados.'],
  automation: ['Automatización', 'Automation & Engineering', 'Ejecuciones por herramienta, entorno y escenario.'],
  performance: ['Rendimiento', 'Performance Engineering', 'Mediciones locales de k6, JMeter y Lighthouse.'],
  workflows: ['Workflows', 'Agent Workflows', 'Trazas auditadas de LangGraph con proveedor simulado.'],
  evaluations: ['Evaluaciones IA', 'AI Evaluations', 'Evidencia de evaluación por dataset y versión.'],
  resources: ['Recursos', 'Observability & Resources', 'Consumo observado de los generadores locales.'],
  health: ['Salud del laboratorio', 'Lab Health', 'Auditorías, contratos y recibos de ejecución.'],
} as const;
type View = keyof typeof tabs;
const status: Record<string, string> = {
  PASSED: 'Aprobado', PASS: 'Aprobado', FAILED: 'Fallido', FAIL: 'Fallido', DENIED: 'Denegado',
  PARTIAL: 'Parcial', PENDING: 'Pendiente', NOT_RUN: 'Pendiente', NO_DATA: 'Sin datos',
  INVALID_EVIDENCE: 'Evidencia inválida', EXPIRED: 'Evidencia vencida', SOURCE_ERROR: 'Error de fuente',
  EFFECT_UNKNOWN: 'Efecto incierto', UNCERTAIN_EFFECT: 'Efecto incierto', COMPLETED: 'Completado',
  GO: 'GO', 'GO WITH LIMITATIONS': 'GO WITH LIMITATIONS', 'NO-GO': 'NO-GO',
  FLAKY: 'Inestable', SKIPPED: 'Omitido', OK: 'Aprobado',
};
const labels: Record<string, string> = {
  REAL_EXECUTION: 'Ejecución real', REAL_UI: 'UI real', REAL_API: 'API real', NOT_DISPATCHED: 'No despachado',
  SIMULATED_PROVIDER: 'Proveedor simulado', SIMULATED_EXECUTION: 'Simulación', STUBBED_THEN_REAL: 'Stub y recuperación real',
  NEGATIVE_CONTROL: 'Control negativo', SETUP: 'Preparación',
  unit: 'Unidad', functional: 'Funcional', integration: 'Integración', security: 'Seguridad',
  data: 'Datos', performance: 'Rendimiento', api: 'API', ui: 'UI', accessibility: 'Accesibilidad',
};
const main = document.querySelector<HTMLDivElement>('#dashboard')!;
const nav = document.querySelector<HTMLElement>('#navigation')!;
let snapshot: Snapshot | null = null;
let problem = '';
let nextView: View = 'overview';
let platform = '';
let runner = '';
let scenario = '';
let activeWorkflow = '';

function node<K extends keyof HTMLElementTagNameMap>(tag: K, value?: string, cls?: string): HTMLElementTagNameMap[K] {
  const result = document.createElement(tag);
  if (value !== undefined) result.textContent = value;
  if (cls) result.className = cls;
  return result;
}
function link(text: string, url: string) {
  const result = node('a', text);
  result.href = url;
  result.rel = 'noreferrer';
  return result;
}
function pill(value: string) {
  const style = ['PASSED', 'PASS', 'GO', 'COMPLETED', 'OK'].includes(value) ? 'good'
    : ['FAILED', 'FAIL', 'INVALID_EVIDENCE', 'SOURCE_ERROR', 'NO-GO'].includes(value) ? 'bad' : 'warn';
  return node('span', status[value] ?? value, 'pill ' + style);
}
function notice(title: string, detail: string) {
  const panel = node('section', undefined, 'notice');
  panel.append(node('h2', title), node('p', detail));
  return panel;
}
function card(title: string, value: string, detail: string) {
  const item = node('div', undefined, 'card');
  item.append(node('h2', title), node('strong', value, 'value'), node('p', detail, 'muted'));
  return item;
}
function group(...items: HTMLElement[]) {
  const result = node('div', undefined, 'cards');
  result.append(...items);
  return result;
}
function table(caption: string, headings: string[], rows: Cell[][]) {
  if (!rows.length) return notice('Sin datos', 'No hay resultados que coincidan con esta vista o selección.');
  const wrapper = node('div', undefined, 'scroll');
  wrapper.tabIndex = 0;
  wrapper.setAttribute('role', 'region');
  wrapper.setAttribute('aria-label', caption);
  const grid = node('table');
  grid.append(node('caption', caption));
  const heading = grid.createTHead().insertRow();
  for (const label of headings) {
    const column = node('th', label);
    column.scope = 'col';
    heading.append(column);
  }
  const body = grid.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    row.forEach((value, index) => {
      const cell = node(index === 0 ? 'th' : 'td');
      if (cell instanceof HTMLTableCellElement && index === 0) cell.scope = 'row';
      if (typeof value === 'string' || typeof value === 'number') cell.textContent = String(value);
      else cell.append(value);
      tr.append(cell);
    });
  }
  wrapper.append(grid);
  return wrapper;
}
function panel(title: string, ...items: HTMLElement[]) {
  const wrap = node('section', undefined, 'panel');
  wrap.append(node('h2', title), ...items);
  return wrap;
}
function source(key: string): Source | undefined { return snapshot?.sources.find(item => item.key === key); }
function origin(key: string) {
  const item = source(key);
  const url = item && snapshot ? artifactUrl(snapshot.scope, item) : null;
  return url ? link(item!.label, url) : node('span', item?.label ?? 'Sin referencia', 'muted');
}
function sourceState(item: Source): State {
  if (item.expiresAt && Date.parse(item.expiresAt) < Date.now() && item.state === 'PASSED') return 'EXPIRED';
  return item.state;
}
function decimal(value: number | null, unit = ''): string {
  return value === null ? 'Sin datos' : new Intl.NumberFormat('es', { maximumFractionDigits: 3 }).format(value) + unit;
}

function overview(data: Snapshot) {
  const p = data.product;
  const lab = data.lab.find(item => item.source === 'lab-qa');
  const good = data.sources.filter(item => sourceState(item) === 'PASSED').length;
  const missing = data.sources.length - good;
  main.append(group(
    card('Producto', p ? status[p.gate] ?? p.gate : 'Sin datos', p ? ratio(p.counts.passed, p.counts.total) + ' ejecuciones aprobadas' : 'Evidence Pack v2 no verificable'),
    card('Gates del producto', p ? ratio(p.gates.filter(gate => gate.state === 'PASSED').length, p.gates.length) : 'Sin datos', 'Suites obligatorias de CI'),
    card('Lab Quality Assurance', lab?.verdict ?? 'Sin datos', 'Veredicto original de su auditoría'),
    card('Fuentes verificadas', ratio(good, data.sources.length), missing ? 'Vista parcial · fuentes pendientes o inválidas' : 'Artefactos de la misma ejecución y del mismo intento'),
  ));
  if (missing) main.append(notice('Proyección parcial', 'Las fuentes sin evidencia válida conservan su estado. Los resultados disponibles mantienen la procedencia de origen.'));
  main.append(panel('Trazabilidad de fuentes', table('Artefactos autorizados', ['Fuente', 'Plataforma', 'Estado', 'Retención UTC', 'Referencia'],
    data.sources.map(item => [item.label, item.platform ?? 'Entorno desconocido', pill(sourceState(item)), item.expiresAt?.slice(0, 10) ?? 'Sin fecha', origin(item.key)]))));
}

function product(data: Snapshot) {
  if (!data.product) { main.append(notice('Producto sin datos verificables', 'Consultá el estado de Evidence Pack v2 en el resumen.')); return; }
  const p = data.product;
  main.append(group(card('Ejecuciones aprobadas', ratio(p.counts.passed, p.counts.total), 'Evidence Pack v2'),
    card('Escenarios lógicos observados', String(p.logicalIds.length), 'IDs explícitos de Playwright. Universo aplicable sin consolidar.'),
    card('Fallos observados', decimal(p.counts.failed), 'Suite de producto. Los controles negativos del laboratorio permanecen separados.')));
  main.append(panel('Resultados por suite', table('Veredictos y conteos del pack', ['Suite', 'Estado', 'Aprobados / total', 'Fuente'],
    p.gates.map(item => [labels[item.suite] ?? item.suite, pill(item.state), ratio(item.passed, item.total), origin(p.source)]))));
  if (p.limitations.length) main.append(notice('Limitaciones del Evidence Pack', p.limitations.join(' ')));
  main.append(panel('Tipos de ejecución', table('Desglose del total del pack', ['Categoría', 'Ejecuciones'],
    ['unit', 'api', 'ui', 'integration', 'security', 'data', 'accessibility'].map(key => [labels[key] ?? key, p.counts[key] ?? 'Sin datos']))));
}

function select(label: string, values: string[], selected: string, change: (item: string) => void, all = 'Todos') {
  const wrap = node('label', label);
  const field = node('select');
  field.add(new Option(all, ''));
  for (const value of values) field.add(new Option(value, value));
  field.value = selected;
  field.addEventListener('change', () => {
    change(field.value);
    render();
    const current = [...document.querySelectorAll<HTMLLabelElement>('.filters label')].find(item => item.firstChild?.textContent === label);
    current?.querySelector('select')?.focus();
  });
  wrap.append(field);
  return wrap;
}
function automation(data: Snapshot) {
  const list = data.executions;
  const uniq = (values: (string | null)[]) => [...new Set(values.filter((item): item is string => item !== null))].sort();
  const filters = node('div', undefined, 'filters');
  filters.append(select('Plataforma', uniq(list.map(item => item.platform)), platform, value => { platform = value; }),
    select('Tecnología', uniq(list.map(item => item.runner)), runner, value => { runner = value; }),
    select('Escenario', uniq(list.map(item => item.logicalId)), scenario, value => { scenario = value; }));
  const clear = node('button', 'Limpiar filtros');
  clear.addEventListener('click', () => { platform = ''; runner = ''; scenario = ''; render(); main.querySelector('select')?.focus(); });
  filters.append(clear);
  main.append(filters);
  const selected = list.filter(item => (!platform || item.platform === platform) && (!runner || item.runner === runner)
    && (!scenario || item.logicalId === scenario));
  const real = selected.filter(item => !item.control && item.classification !== 'SETUP');
  const ids = uniq(real.map(item => item.logicalId));
  main.append(group(card('Ejecuciones de prueba', ratio(real.filter(item => item.state === 'PASSED').length, real.length), 'Aprobadas / observadas'),
    card('Escenarios distintos', ids.length ? String(ids.length) : 'Sin datos', 'IDs compartidos, deduplicados entre runners'),
    card('Controles negativos', selected.length ? decimal(selected.filter(item => item.control && item.state === 'FAILED').length) : 'Sin datos', 'Fallos intencionales observados')));
  const detail = (item: Execution) => {
    const wrap = node('div');
    wrap.append(origin(item.source));
    if (item.receipt) wrap.append(node('small', ' · recibo ' + item.receipt, 'muted'));
    return wrap;
  };
  main.append(panel('Resultados por runner', table('Casos dentro de la selección', ['Escenario / caso', 'Runner', 'Plataforma', 'Estado', 'Modo', 'Evidencia'],
    selected.map(item => [item.logicalId ? item.logicalId + ' · ' + item.runnerId : item.runnerId, item.runner, item.platform,
      pill(item.state), labels[item.classification] ?? item.classification, detail(item)]))));
}
function performance(data: Snapshot) {
  const load = data.performance.filter(item => item.tool !== 'lighthouse' && !item.negative);
  if (load.length) {
    const bars = node('div');
    const max = Math.max(1, ...load.map(item => item.p95 ?? 0));
    load.forEach((row, index) => {
      const line = node('div', undefined, 'bar');
      const meter = node('meter');
      meter.max = max;
      meter.value = row.p95 ?? 0;
      meter.setAttribute('aria-label', row.tool + ' p95 · corrida ' + (index + 1));
      line.append(node('span', row.tool + ' · ' + (index + 1)), meter, node('strong', decimal(row.p95, ' ms')));
      bars.append(line);
    });
    main.append(panel('Latencia p95 por repetición', node('p', 'Percentiles de las muestras medidas por cada runner. Warm-up excluido. Guardrail de laboratorio.', 'muted'), bars));
  }
  main.append(panel('Carga local', table('k6 y JMeter · muestras, ventana y resultados',
    ['Herramienta', 'VUs', 'Warm-up / VU', 'Ventana', 'Solicitudes', 'Errores', 'solicitudes/s', 'p50 / p95 / p99', 'Estado', 'Fuente'],
    data.performance.filter(item => item.tool !== 'lighthouse').map(row => [
      row.tool + ' ' + row.version + (row.negative ? ' · negativo' : ''), decimal(row.vus), decimal(row.warmup),
      decimal(row.windowMs, ' ms'), decimal(row.requests), ratio(row.failures, row.requests),
      decimal(row.requests !== null && row.windowMs ? row.requests * 1000 / row.windowMs : null),
      [row.p50, row.p95, row.p99].map(value => decimal(value, ' ms')).join(' / '), pill(row.result), origin(row.source),
    ]))));
  main.append(panel('Frontend · Lighthouse', table('Navegación local · tres mediciones independientes',
    ['Versión', 'LCP', 'FCP', 'CLS', 'TBT', 'Evidencia'], data.performance.filter(item => item.tool === 'lighthouse')
      .map(row => [row.version, decimal(row.lcp, ' ms'), decimal(row.fcp, ' ms'), decimal(row.cls),
        decimal(row.tbt, ' ms'), origin(row.source)]))));
}
function memoryHealth(data: Snapshot) {
  const rows = data.memory ?? [];
  return panel('Contexto y memoria', table('Controles de memoria con evidencia de CI',
    ['Plataforma', 'Proyectadas', 'Rechazadas', 'Fuentes vigentes', 'Fuentes vencidas', 'Contaminación rechazada',
      'Eliminaciones verificadas', 'Evidencia'],
    rows.map(row => [row.platform, row.metrics.projected, row.metrics.rejectedProjections, row.metrics.currentSources,
      row.metrics.expiredSources, row.metrics.contaminated, row.metrics.deletions, origin(row.source)])));
}
function workflows(data: Snapshot) {
  const filters = node('div', undefined, 'filters');
  const options = data.workflows.map(row => row.runtime + ' · ' + row.caseId);
  if (!activeWorkflow && options.length) activeWorkflow = options[0];
  filters.append(select('Workflow', options, activeWorkflow, value => { activeWorkflow = value; }, 'Seleccionar'));
  main.append(filters, memoryHealth(data));
  const row = data.workflows.find(item => item.runtime + ' · ' + item.caseId === activeWorkflow);
  if (!row) { main.append(notice('Workflows sin datos', 'Consultá las fuentes de corpus y auditoría de LangGraph.')); return; }
  const list = node('ol', undefined, 'path');
  for (const event of row.trace) list.append(node('li',
    `${event.id} · ${event.role} → ${event.node} · ${event.transition}${event.parent ? ' · causal ' + event.parent : ''}`
      + (event.approval ? ' · aprobación ' + event.approval : '') + (event.receipt ? ' · recibo ' + event.receipt : '')));
  main.append(group(card('Estado del workflow', status[row.status] ?? row.status, row.outcome),
    card('Resultado del auditor', row.audit, 'Proveedor simulado · decisiones del fixture'),
    card('Tiempo activo', decimal(row.activeMs, ' ms'), `${row.retries} reintentos · ${row.invocations} invocaciones`)));
  const decisions = row.approvals.length ? row.approvals.join(', ') : 'Sin decisiones registradas';
  main.append(panel('Secuencia causal', node('p', 'Aprobaciones · ' + decisions), node('p', 'Efectos observados en el ledger · ' + decimal(row.effects)), list, origin(row.source), node('p'), origin(row.auditSource)));
}

function health(data: Snapshot) {
  main.append(memoryHealth(data));
  main.append(panel('Controles del laboratorio', table('Veredictos y denominadores de origen',
    ['Control', 'Veredicto', 'Comprobados / previstos', 'Observación', 'Evidencia'],
    data.lab.map(item => [item.title, pill(item.verdict), ratio(item.passed, item.total), item.detail, origin(item.source)]))));
  const tree = node('details', undefined, 'more');
  tree.append(node('summary', 'Recibos Foundation · ' + data.receipts.length), table('Identidades, ejecución y procedencia',
    ['Recibo', 'Run del productor', 'Entorno', 'Versión / intento', 'Modo', 'Estado', 'SHA-256', 'Limitaciones', 'Evidencia'],
    data.receipts.map(item => [item.id, item.producerRun, item.environment, item.version + ' / ' + item.attempt, labels[item.mode] ?? item.mode,
      pill(item.execution), item.hashes.length ? item.hashes.join(' · ') : 'Sin artefactos', item.limitations.join(' · ') || 'Sin observaciones', origin(item.source)])));
  main.append(tree, notice('Alcance de la evidencia', 'Recibos sin firma y CI de confianza. La revisión de contraste cubre los resultados automatizados disponibles.'));
}
function resources(data: Snapshot) {
  main.append(panel('Recursos del generador', table('Uso del proceso local por invocación', ['Herramienta', 'CPU', 'RSS pico', 'Evidencia'],
    data.performance.map(row => [row.tool + (row.negative ? ' · negativo' : ''), decimal(row.cpuMs, ' ms'), decimal(row.rssKiB, ' KiB'), origin(row.source)]))),
    notice('Señales de Entrega 16 · sin productor', 'Spans, costos y telemetría distribuida aún no tienen mediciones verificadas.'));
}

function render() {
  main.replaceChildren();
  nav.replaceChildren();
  for (const [key, [label]] of Object.entries(tabs)) {
    const item = link(label, '#' + key);
    if (key === nextView) item.setAttribute('aria-current', 'page');
    nav.append(item);
  }
  main.append(node('h1', tabs[nextView][1]), node('p', tabs[nextView][2], 'desc'));
  if (!snapshot) {
    main.append(notice(problem || 'Cargando evidencia', 'Se requiere una proyección versionada de la ejecución seleccionada.'));
    return;
  }
  const { scope } = snapshot;
  const context = node('div', undefined, 'context');
  context.append(link('Ejecución ' + scope.runId, repo + '/actions/runs/' + scope.runId), node('span', 'Intento ' + scope.attempt),
    node('code', 'Checkout · ' + scope.commitSha));
  if (scope.prHeadSha) context.append(node('code', 'Head del PR · ' + scope.prHeadSha));
  main.append(context);
  if (nextView === 'overview') overview(snapshot);
  else if (nextView === 'product') product(snapshot);
  else if (nextView === 'automation') automation(snapshot);
  else if (nextView === 'performance') performance(snapshot);
  else if (nextView === 'workflows') workflows(snapshot);
  else if (nextView === 'resources') resources(snapshot);
  else if (nextView === 'health') health(snapshot);
  else main.append(notice('Sin productor verificado · Entrega 15', 'Las métricas de evaluación estarán disponibles cuando exista evidencia verificada.'));
  const meta = node('footer', undefined, 'meta');
  meta.append(node('span', 'Proyección v' + snapshot.schemaVersion + ' · '), link('Allure y Evidence Pack v2 de esta corrida',
    repo + '/actions/runs/' + scope.runId + '#artifacts'));
  main.append(meta);
}
function navigate() {
  const key = location.hash.slice(1);
  if (key === 'content') return;
  nextView = Object.hasOwn(tabs, key) ? key as View : 'overview';
  render();
}

window.addEventListener('hashchange', navigate);
navigate();
try {
  const response = await fetch('./snapshot.json', { cache: 'no-store' });
  if (!response.ok) problem = 'Error de fuente';
  else {
    try { snapshot = readSnapshot(await response.json()); }
    catch { problem = 'Evidencia inválida'; }
  }
} catch { problem = 'Error de fuente'; }
main.setAttribute('aria-busy', 'false');
render();

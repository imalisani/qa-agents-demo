# Entrega 12 · Quality Intelligence Dashboard

El dashboard proyecta una ejecución de GitHub Actions en ocho vistas de lectura. La vista no reemplaza los veredictos de Evidence Pack v2, Lab QA, Foundation ni los productores. Allure conserva sus rutas y su función de diagnóstico.

## Arquitectura y trazabilidad

| Componente | Responsabilidad |
| --- | --- |
| GitHub Actions | Descarga artefactos del mismo run e intento y lista sus identificadores con acceso de lectura. El token queda en un solo paso de CI. |
| `dashboard/source.ts` y `dashboard/project-data.ts` | Abren archivos acotados, cotejan ámbitos y hashes, y seleccionan campos públicos. Las fuentes que fallan conservan su estado y pierden sus métricas. |
| `dashboard/model.ts` | Contrato v1 de la proyección. El SHA de checkout probado y el head del PR aparecen separados. Los identificadores nativos de los recibos y casos se conservan junto a la procedencia CI. |
| `dashboard/view.ts` | TypeScript, HTML semántico y CSS locales, sin dependencias nuevas. Renderiza cadenas como texto y construye enlaces al repositorio a partir de IDs decimales. |
| `lab-quality/dashboard_audit.py` | Recalcula contra los artefactos originales, incluso una muestra de JMeter desde el JTL. Comprueba 29 mutaciones y conserva un informe separado. |

Las fuentes siguen sus contratos de origen. Los resultados de LangGraph se ligan por hash del corpus y por el identificador del caso nativo. Los dos runtimes son ejecuciones reales del harness, con proveedor simulado. El caso de checkpoint incompatible conserva el rechazo observado sin interpretar sus campos fuera de contrato. Los recibos de Foundation usan el identificador nativo del productor dentro del artefacto de CI.

La vista de producto cuenta resultados del pack. Los escenarios lógicos de Playwright se deduplican por RF-T y aparecen separados de las ejecuciones por runner. Los recuentos observados no se presentan como porcentaje de cobertura porque el catálogo aplicable completo no está consolidado. Los controles negativos y las preparaciones de los runners permanecen identificados y separados de los aprobados funcionales. La ventana, el warm-up y la muestra de k6/JMeter se muestran por repetición. Los percentiles usan el rango más próximo sobre las solicitudes medidas. Lighthouse conserva métricas del frontend en ms y CLS sin unidad. Las mediciones son de laboratorio.

El preview local y cada publicación contienen una sola corrida identificada por run, attempt y checkout. Los filtros de plataforma, tecnología y escenario operan dentro de ella. Fuentes pendientes, vencidas, inválidas y con error se distinguen. Los denominadores vacíos y las capacidades sin productor se presentan como ausencia de datos. Evaluación IA y observabilidad distribuida quedan pendientes de sus productores.

## Reproducción desde un pipeline autorizado

Usar un checkout de la versión del dashboard, Node 24 y Python 3.14. Descargar con acceso de lectura únicamente el run e intento seleccionados. Para un pipeline de PR, establecer también `DASHBOARD_PR_HEAD` con el head del PR, separado del checkout registrado.

```sh
export GITHUB_RUN_ID=53168162346 GITHUB_RUN_ATTEMPT=1
export GITHUB_SHA=2d9d434a4cb6e0c3b594f715985a6124e8e086f4
INPUT=test-results/quality-dashboard-input
SITE=test-results/quality-dashboard/site/dashboard
gh run download "$GITHUB_RUN_ID" -R imalisani/qa-agents-demo -p "*-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT" -D "$INPUT"
gh api --paginate --slurp "repos/imalisani/qa-agents-demo/actions/runs/$GITHUB_RUN_ID/artifacts" > "$INPUT/artifacts-api.json"
npm ci --ignore-scripts
node --test dashboard/projection.test.ts
DASHBOARD_STRICT=1 node dashboard/project.ts "$INPUT" "$INPUT/artifacts-api.json" "$SITE"
npx --no-install tsc -p dashboard/tsconfig.server.json
npx --no-install tsc -p dashboard/tsconfig.json
node dashboard/stage.mjs "$INPUT"
python -B lab-quality/dashboard_audit.py "$INPUT" "$INPUT/artifacts-api.json" "$SITE/snapshot.json"
npx --no-install playwright install chromium
npx --no-install playwright test --config playwright.dashboard.config.ts
node dashboard/serve.mjs
```

El servidor de preview escucha en `127.0.0.1:4179/dashboard/`. El artefacto del gate conserva la proyección, el informe de reconciliación, los E2E, axe y las capturas. La instalación de Chromium en Ubuntu sigue la configuración de sandbox de CI.

## Publicación y retención

Los PR generan un artefacto privado a la ejecución, sin despliegue. Al integrar en `main` con aprobación humana, el workflow empaqueta los bytes de Allure y de Evidence Pack v2 junto al dashboard en `/dashboard/`, condicionado a los gates existentes y al nuevo. El deployment smoke coteja la procedencia de los tres puntos de acceso. La verificación pública efectiva queda para ese despliegue autorizado.

Los artefactos de productores conservan la retención existente. Puede descargarse el snapshot sanitizado y su informe para conservar una evidencia histórica derivada. Al vencer la fuente se muestra la fecha de expiración y el estado vencido, y el snapshot archivado conserva el SHA de los archivos consultados. Reconstruir la muestra exige haber archivado los originales con acceso autorizado. Una ausencia nunca se completa con otro intento o con datos de otra publicación.

El dashboard no descarga archivos privilegiados desde el navegador. Los resultados dependen de CI y de recibos sin firma. La auditoría de privacidad comprueba los campos publicados y el renderizado por texto dentro del alcance ensayado. Axe cubre las vistas y estados probados; la validación manual de accesibilidad y el historial público de múltiples corridas quedan fuera de esta entrega.

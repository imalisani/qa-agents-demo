# Validación ejecutable del baseline

- Fecha local 2026-12-02 (Buenos Aires).
- SHA `97b81fb09fef9c8f0ab19cf43a89ce0a998bea98`.
- Las rutas de evidencia de este documento son relativas a `test-results/baseline-97b81fb/`, carpeta ignorada por Git.

## Plan y entorno

El plan se basó en el [análisis de requisitos](../../test-plans/refund-requirement-analysis.md) y la [estrategia existente](../../test-plans/refund-automation-strategy.md). Se priorizaron montos y límites pagados, idempotencia y efectos persistidos, interacción accesible, límites de confianza y resultados del proveedor simulado. La revisión cubrió casos positivos, negativos, de borde, integración y regresión ya automatizados. Las preguntas de Producto quedaron abiertas según los documentos existentes. La última comprobación fue la procedencia del reporte publicado.

Se extrajo `git archive HEAD` a una carpeta aislada y se ejecutó con configuración original y dependencias npm instaladas en el proyecto. Las 13 dependencias directas coincidieron en versión con el lockfile. Entorno Windows, Node 24.13.0, npm 11.9.0, Java 21.0.13.1, Playwright 1.62.1, Chromium 151.0.7922.34 (build 1234) ya instalado, Allure CLI 2.43.0, Docker 29.9.2, PostgreSQL 17.11 y k6 2.2.0. Se usó una instancia Compose descartable y la imagen k6 cacheada sin descargas. El entorno CI histórico utiliza Ubuntu y Java 17 según el workflow.

## Resultados de ejecución local

| Comando o comprobación | Estado | Resultado y evidencia |
| --- | --- | --- |
| `npm run lint` | Aprobado | Salida 0, `lint.log` |
| `npm run typecheck` | Aprobado | Salida 0, `typecheck.log` |
| `npm run evidence:prepare` | Aprobado | Directorios de ejecución aislados, `evidence-prepare.log` |
| `npm run test:unit` | Aprobado | 8 aprobadas, 100% en líneas, ramas y funciones para los dos módulos incluidos, mínimo de ramas 90%; `evidence/raw/unit-tests.txt` |
| `npm run test:functional` | Aprobado | 33 aprobadas (18 API, 13 UI, 2 accesibilidad según el pack), `evidence/raw/functional.json` |
| `npm run test:integration` | Aprobado | 6 aprobadas contra el proveedor simulado, `evidence/raw/integration.json` |
| `npm run test:security` | Aprobado | 7 aprobadas, `evidence/raw/security.json` |
| `docker compose -p qa-baseline-97b81fb up --pull never --wait postgres` y `npm run test:data` | Aprobado | 5 aprobadas, `evidence/raw/data.json`; contenedor y red de esta ejecución retirados al terminar |
| `k6 run performance/refund-api.js` con `K6_PROFILE=smoke` | Aprobado | Equivalente al script npm, ejecutado en la imagen `grafana/k6:latest` cacheada con `BASE_URL=http://host.docker.internal:4188` hacia la app en memoria local. 1 VU, 5 iteraciones, 15 solicitudes, 25/25 checks, 0% fallos HTTP, p95 3,727735 ms, ~256,39 solicitudes/s. Los tres umbrales existentes pasaron. `evidence/raw/k6-summary.json`, `k6-smoke.log` |
| `npm run test:bug-showcase` | Fallida, controlada | Salida 1 y una falla inducida. La aserción esperaba `$80.00` y la interfaz intervenida por el test mostró `$120.00`. `test-bug-showcase.log`, captura y trace en `test-results/bug-showcase/`. Coincide con el [caso documentado](../bug-reporting-showcase.md). |
| `npm run allure:bug-showcase` | Aprobado | Reporte separado de la demostración con 1 fallo. `reports/allure-bug-showcase/widgets/summary.json` |
| `npm run evidence:generate` y `npm run allure:generate` | Aprobado | Se exigieron `unit,functional,integration,security,data,performance`. Pack `passed`, 59/59, 0 fallidas y 0 omitidas, SHA auditado y run `local`. Allure actual 51/51 (las 8 unitarias quedan en el pack), archivo histórico 6/6. `evidence/qa-evidence.json`, `reports/allure-current/` |
| `npm run test:deploy` | Aprobado | 1 aprobada contra GitHub Pages con `REPORT_URL`, SHA auditado y `GITHUB_RUN_ID=34919086587`. `test-deploy.log` |
| `npm audit --omit=optional --json` | Fallido como chequeo de dependencias | Salida 1. Un hallazgo crítico (`cross-spawn` 7.0.6), uno alto (`brace-expansion`) y siete moderados. `npm-audit.log` |
| `npm audit --omit=dev --json` | Aprobado | Salida 0 y cero hallazgos para esa consulta de producción. `npm-audit-prod.json` |

El gate de la aplicación suma **59 aprobadas, 0 fallidas y 0 omitidas**. El smoke de Pages agrega una prueba aprobada. El showcase aporta una falla intencional por separado. El smoke k6 y el audit de dependencias se miden independientemente de los recuentos de casos.

### Bloqueadas, omitidas y no ejecutadas

- **Bloqueada por alcance:** ejecución con proveedor LLM real del runtime local. Se evitaron claves, llamadas y cargos. El comando `node --test runtime-tests/runtime.test.ts` verificó 19 casos deterministas con 0 fallos y 0 skips, incluido transporte simulado. El log `runtime-offline.log` corresponde al árbol local y queda fuera del gate de 59. `runtime-tests/execution.test.ts`, el CLI operativo y su variante live quedaron sin ejecución nueva.
- **Omitidas:** cero marcadas como skip por las suites de baseline ejecutadas. Las reglas de negocio pendientes no se convirtieron en casos con expectativas inventadas.
- **No ejecutadas en esta aceptación:** el portfolio externo (`test:portfolio`), perfiles k6 baseline/load, stress/soak, navegador distinto de Chromium, validación manual con tecnologías de asistencia, despliegue nuevo y generación de una falla intencional de GitHub Actions. El showcase local controlado sí se ejercitó.
- **Incidentes recuperados:** la primera ubicación aislada bajo `node_modules` produjo `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING` antes de cargar Playwright (`initial-playwright-node-modules.log`). Se reextrajo el SHA fuera de ese directorio y se usó el Chromium existente con acceso a loopback. Docker no respondió en la primera inspección y en el primer arranque devolvió `Docker Desktop terminated unexpectedly`. Un segundo arranque habilitó PostgreSQL y k6. Estos incidentes corresponden al entorno de ejecución.

## Evidencia pública contrastada

- Se observaron los jobs `Quality gate`, `Publish verified report` y `Published report smoke test` exitosos en el run de push `34919086587`, asociado al SHA del baseline. La API pública no devolvió artefactos retenidos al momento de la consulta. [Run original](https://github.com/imalisani/qa-agents-demo/actions/runs/34919086587)
- La procedencia del Allure público registra **51 aprobadas** y `2026-09-15T01:55:41.82Z`. El pack público registra el mismo run/SHA, **59 aprobadas**, 100% de ramas de cobertura unitaria medida y smoke k6 p95 **0,7253726 ms**, 15 solicitudes, 0% fallos y 100% checks, generado a `2026-09-15T01:55:36.079Z`. Los p95 pertenecen a runners distintos. [Procedencia](https://imalisani.github.io/qa-agents-demo/provenance.json) · [QA Evidence Pack](https://imalisani.github.io/qa-agents-demo/qa-evidence.json)
- Los reportes actuales derivan de los JSON de Playwright, stdout unitario, resumen k6 y archivos Allure de la corrida. El workflow sube diagnósticos aunque falle la calidad cuando la ejecución no se cancela, sujeto a que existan archivos. Solo una ejecución exitosa de `main` ajena a un PR prepara el artefacto de Pages. El histórico de seis pruebas se copia a `/archive/`; su widget `executors.json` está vacío. [Workflow](../../.github/workflows/publish-allure.yml) · [Histórico](https://imalisani.github.io/qa-agents-demo/archive/)

## Aceptación, revisión y cierre Git

- Estado inicial y remoto identificados, tag local verificable, inventario y arquitectura clasificados, validaciones disponibles registradas y resultados omitidos o bloqueados declarados.
- La revisión del alcance comprendió los seis archivos, JSON, referencias relativas, recuentos y hashes de evidencia. Los cambios ajenos siguen presentes. No se añadió una dependencia, alteró un threshold ni se reemplazó la publicación existente.
- La segunda revisión fue una autorrevisión. La entrega conserva la limitación de revisión independiente y el hallazgo crítico de dependencia. Por el estado ajeno del working tree y el hallazgo preexistente queda pendiente la publicación. La API pública de ramas devolvió `protected: false` para `main`; no se evaluaron reglas adicionales de publicación. No hay SHA de entrega ni pipeline nuevo. `main` permanece en el SHA auditado. El working tree conserva los cambios anteriores y los seis archivos documentales sin preparar en el índice.

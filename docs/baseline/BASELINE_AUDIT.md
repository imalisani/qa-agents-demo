# Auditoría técnica del baseline

**Registro histórico de 01A.** Sus resultados, hallazgos y decisión corresponden al SHA original y la fecha indicada. Las correcciones, la validación y la decisión de 01B están en [Baseline Hardening](BASELINE_HARDENING.md).

**GO WITH LIMITATIONS** para usar el baseline. **NO-GO** para publicar esta entrega desde el árbol actual.

- Fecha local 2026-12-02 (America/Argentina/Buenos_Aires).
- Repositorio `imalisani/qa-agents-demo`.
- Commit auditado `97b81fb09fef9c8f0ab19cf43a89ce0a998bea98`.

## Resumen ejecutivo

El laboratorio versionado ofrece una aplicación de reembolsos, automatización JS/TS, PostgreSQL, un proveedor simulado y evidencia pública trazable. Se reprodujeron localmente las capas del quality gate y se contrastaron los resultados con GitHub Pages y el run original. La arquitectura agéntica de este commit consta de 13 roles y 10 skills en Markdown. El árbol de trabajo contiene un runtime TypeScript preexistente que se inspeccionó por separado y queda fuera del tag y de las métricas del baseline. [Validación](BASELINE_VALIDATION.md) · [Arquitectura agéntica](AGENT_ARCHITECTURE_AS_IS.md)

## Estado inicial y preservación

- `main`, `origin/main` y `refs/heads/main` consultado en GitHub coincidían en el SHA auditado (`0` commits por delante y `0` por detrás). Último commit del baseline `feat(showcase): add controlled failing bug-reporting test`, del 14 de septiembre de 2026, hora de Buenos Aires.
- El índice y el listado de conflictos estaban vacíos. Había siete archivos versionados modificados (`.github/workflows/publish-allure.yml`, `.gitignore`, `README.md`, `agents/qa-orchestrator.md`, `docs/ci-pipeline.md`, `package.json`, `tsconfig.json`) y 58 archivos sin seguimiento al expandir los directorios. Incluían runtime, pruebas, scripts, documentación y evidencia previos. Se preservaron.
- No había tags locales al inicio. La búsqueda exacta del tag remoto devolvió solo `refs/heads/main`. Se creó el tag anotado local `baseline-v1-pre-harness` y se verificó que apunta al commit auditado. El remoto conserva el mismo SHA y no recibió un commit ni un tag de esta entrega.
- Se revisaron nombres de archivos de configuración/credenciales, rutas ignoradas y patrones de claves en contenido versionado sin mostrar valores. No se detectaron archivos `.env`, claves privadas ni tokens en el alcance de esas comprobaciones. El workflow y Compose contienen credenciales fijas de PostgreSQL de laboratorio. `DATABASE_URL` se inyecta al ejecutar la suite, y los resultados generados, vídeos de ejecución y dependencias locales contienen material ajeno a la entrega. La revisión por patrones tiene cobertura limitada.

## Arquitectura e inventario

El navegador o el cliente HTTP llaman al servidor nativo `node:http`. El servidor procesa el reembolso en centavos enteros para una orden de demostración y delega la persistencia al store en memoria o PostgreSQL. El proveedor determinista entra mediante una opción explícita. Los runners producen salidas por suite y el pipeline agrega evidencia y despliega un reporte estático. La [matriz](CAPABILITY_MATRIX.md) detalla mecanismo, evidencia, madurez y límites de las suites.

| Componente / ubicación | Tecnología, dependencia y ejecución | Madurez, límites y riesgo |
| --- | --- | --- |
| [Servidor](../../app/server.mjs) y [UI](../../app/public/) | JavaScript ESM, HTML, CSS; `npm start` en Node ≥24; escucha en loopback | Demo ejecutable validada por HTTP y navegador; una orden compartida, ruta de reset para el laboratorio y sin identidad de usuario |
| [Store en memoria](../../app/refund-store.mjs) | JavaScript, sin almacenamiento externo; modo por defecto | Verificado con unitarias y funcionales; el estado se pierde al reiniciar |
| [PostgreSQL](../../app/postgres-refund-store.mjs), [DDL](../../db/schema.sql) y [Compose](../../compose.yaml) | `pg` 8.23.0, imagen `postgres:17-alpine`, `PERSISTENCE_MODE=postgres` y `DATABASE_URL`; transacción y bloqueo de orden | Verificado contra SQL y API; el entorno debe ser descartable porque la suite resetea datos de la demo |
| [Proveedor](../../app/refund-provider-simulator.mjs) | JavaScript; habilitación explícita y escenarios deterministas | Simulación verificada; no cubre webhooks, conciliación ni respuestas de un tercero |
| [Toolchain](../../package-lock.json) | npm lockfile, TypeScript 5.9.3, ESLint 9.39.5, typescript-eslint 8.68.0, Playwright 1.62.1, axe 4.13.0, cross-env 10.1.0, Allure CLI 2.43.0 y reporter 3.11.0 | Lint, tipado y ejecución verificados; Chromium, Java, Docker y k6 son prerrequisitos de capas específicas |
| [Contratos y planificación](../../test-plans/) | DDL, aserciones TypeScript, requisitos, riesgos, Gherkin y estrategia; revisión y ejecución mediante los tests asociados | DDL y comportamiento comprobados; Gherkin se lee como documentación y no hay un OpenAPI ni un schema JSON publicado para el pack |
| [CI/CD](../../.github/workflows/publish-allure.yml) y [scripts](../../scripts/) | GitHub Actions Ubuntu/Node 24/Java 17/PostgreSQL 17/k6; npm, Playwright, Allure y Pages | Run y publicación verificados; dependencia de imágenes, acciones, binarios y disponibilidad de GitHub |
| [Documentación y reportes](../ci-pipeline.md) | [Portafolio](../portfolio-evidence.md), [caso controlado](../bug-reporting-showcase.md), [evidencia](../../evidence/README.md), [requisitos](../../test-plans/refund-requirement-analysis.md) y [análisis histórico](../../reports/failure-investigation-2026-08-26.md) | Material rastreable a su contexto; reportes históricos no son resultados frescos |

## Hallazgos y riesgos preexistentes

| ID | Prioridad | Hallazgo y consecuencia |
| --- | --- | --- |
| B-01 | Alta | El audit de npm del lockfile notificó una alerta crítica de desarrollo en `cross-spawn` 7.0.6, una alta y siete moderadas. El audit de producción devolvió cero. La severidad proviene del registro y no se probó explotabilidad en este repositorio. [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m) |
| B-02 | Alta | El generador de evidencia considera aprobado un JSON Playwright presente con cero fallos, aunque la suite esté vacía, contenga skips o informe errores globales. `flaky` entra en la rama de aprobados. El gate de cobertura unitario pertenece al proceso Node, mientras el agregador determina el estado unitario a partir de los contadores. CI añade una barrera mediante los códigos de salida de los comandos. [Agregador](../../scripts/generate-qa-evidence.mjs) · [Workflow](../../.github/workflows/publish-allure.yml) |
| B-03 | Alta | El pack anota SHA, run y fecha al agregar. Los insumos carecen de una verificación de pertenencia al mismo run mediante hashes o un identificador común. La limpieza del directorio al inicio y el runner aislado reducen el riesgo de mezclar resultados. [Preparación](../../scripts/prepare-test-results.mjs) · [Agregador](../../scripts/generate-qa-evidence.mjs) |
| B-04 | Media | `npm run validate` ejecuta el núcleo en memoria, con integración simulada y seguridad. Datos y performance están en comandos propios y en CI. La cobertura del 100% corresponde únicamente al store en memoria y al simulador. La configuración principal de Playwright reutiliza un servidor existente fuera de CI. [Scripts npm](../../package.json) · [Playwright](../../playwright.config.ts) |
| B-05 | Media | La descripción de roles del README concuerda con los Markdown para el SHA auditado. La publicación de pruebas de la aplicación por CI y la mención de routing en los roles tienen mecanismos diferentes. Los riesgos de redondeo residual, elegibilidad, envío, descuentos y resultados por vendedor siguen abiertos según el análisis de requisitos. [README](../../README.md) · [Requisitos](../../test-plans/refund-requirement-analysis.md) |
| B-06 | Media | El smoke de despliegue verifica SHA/run, gates, una UI navegable y métricas mínimas. La evidencia de fallos se retiene por 14 días según YAML y la API listó cero artefactos para el run auditado. No se provocó una falla de CI para verificar esa ruta. [Smoke](../../deployment-tests/report.spec.ts) · [Run público](https://github.com/imalisani/qa-agents-demo/actions/runs/34919086587) |

La aplicación mantiene acotadas las responsabilidades del servidor, el store y la simulación. La calidad del propio laboratorio se apoya en lint, TypeScript estricto y el smoke de publicación. Los scripts de agregación, su contrato y los estados de error del pipeline tienen cobertura directa insuficiente. Las propuestas de QA independiente y los criterios de evidencia quedan en el [análisis de brechas](GAP_ANALYSIS.md).

## Revisión de la entrega

Se contrastaron los seis documentos con el SHA, el código, los reportes y el manifiesto. Se realizó una segunda revisión focalizada de referencias, alcance, consistencia y exposición de datos. La revisión fue del mismo ejecutor y no hubo una revisión independiente. El trabajo agregó documentación bajo `docs/baseline/` y no modificó componentes ejecutables ni evidencia pública. La [validación](BASELINE_VALIDATION.md) registra los resultados, el criterio de cierre y las comprobaciones pendientes.

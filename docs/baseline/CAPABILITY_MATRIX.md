# Matriz de capacidades

La clasificación se aplica al SHA del [baseline](BASELINE_AUDIT.md). `IMPLEMENTED_AND_VERIFIED` exige evidencia de ejecución vigente para el SHA. `IMPLEMENTED_NOT_VERIFIED` indica código inspeccionado sin ejecución comprobada. `DECLARATIVE_ONLY` identifica instrucciones o descripciones. `SIMULATED` identifica un comportamiento emulado. `PARTIALLY_IMPLEMENTED` indica cobertura parcial de la capacidad. `NOT_IMPLEMENTED` indica ausencia de mecanismo en el alcance. `BLOCKED` indica una capacidad cuya comprobación requiere un prerrequisito indisponible o fuera del alcance autorizado.

| Componente | Estado | Ubicación y ejecución | Evidencia | Brecha o límite |
| --- | --- | --- | --- | --- |
| Aplicación y store en memoria | IMPLEMENTED_AND_VERIFIED | [app/](../../app/), `npm start` | Unitarias y Playwright | Demo de una orden, memoria volátil |
| Unitarias y cobertura | IMPLEMENTED_AND_VERIFIED | [unit-tests/](../../unit-tests/), Node `--test` por `npm run test:unit` | 8 aprobadas, 100% de ramas en dos módulos | El servidor, el store SQL y los scripts de evidencia quedan fuera del denominador |
| Validación funcional y de contrato HTTP | IMPLEMENTED_AND_VERIFIED | [API](../../tests/api/), [reembolsos](../../tests/refund/) y [UI](../../tests/ui/); `npm run test:functional` | 18 API, 13 UI, más 2 de accesibilidad | Contrato implícito en implementación y aserciones, estados y reglas de demo |
| Accesibilidad | IMPLEMENTED_AND_VERIFIED | [a11y](../../tests/a11y/), axe y Chromium dentro de la suite funcional | 2 aprobadas | Umbral de axe y teclado acotados; falta evaluación manual con tecnologías de asistencia |
| Persistencia e integridad de datos | IMPLEMENTED_AND_VERIFIED | [SQL](../../db/schema.sql), [suite](../../tests/data/), `npm run test:data` en PostgreSQL 17 | 5 aprobadas | Base de prueba descartable; invariantes financieras de una sola orden |
| Integración/resiliencia | SIMULATED | [Simulador](../../app/refund-provider-simulator.mjs) y [suite](../../tests/integration/), `npm run test:integration` | 6 aprobadas sobre el simulador | Dependencia real, webhooks y conciliación pendientes |
| Seguridad enfocada en producto | IMPLEMENTED_AND_VERIFIED | [suite](../../tests/security/), `npm run test:security` | 7 aprobadas | Validación y estado acotados; autenticación, autorización y rate limiting fuera del demo |
| Performance smoke | IMPLEMENTED_AND_VERIFIED | [k6](../../performance/refund-api.js), `K6_PROFILE=smoke` contra la app local | 5 iteraciones y 3 thresholds aprobados | Métricas de demo con un VU, sin objetivo de servicio de producto |
| Performance baseline/load | IMPLEMENTED_NOT_VERIFIED | [k6](../../performance/refund-api.js), `npm run test:performance:baseline` o `test:performance:load` | Perfiles inspeccionados | Sin medición nueva en esta auditoría |
| Showcase de defecto | SIMULATED | [Test](../../tests/showcase/bug-reporting.spec.ts) y [config](../../playwright.bug-showcase.config.ts), `npm run test:bug-showcase` | Una aserción fallida inducida, Allure separado | Artefacto de demostración aparte del gate principal |
| Showcase de comercio electrónico | BLOCKED | [Portfolio](../../tests/portfolio/), `npm run test:portfolio` en navegador visible | Vídeo histórico versionado descrito en [portfolio](../portfolio-evidence.md) | La ejecución contacta un tercero fuera del alcance de esta auditoría |
| Lint y tipado | IMPLEMENTED_AND_VERIFIED | [ESLint](../../eslint.config.mjs), [tsconfig](../../tsconfig.json), npm | Ambos con salida 0 | Alcance TypeScript según `include`; exclusiones de reportes y resultados en lint |
| Agregación y validación de evidencia | PARTIALLY_IMPLEMENTED | [Scripts](../../scripts/), `evidence:generate`, `allure:generate`, [smoke](../../deployment-tests/) | Pack, Allure, Pages y smoke comprobados | Fallas de agregación y autenticidad de insumos descritas en B-02/B-03 |
| Quality gate y Pages | IMPLEMENTED_AND_VERIFIED | [Workflow](../../.github/workflows/publish-allure.yml), GitHub Actions | Run del SHA, tres jobs exitosos y documentos publicados correlacionados | Rama `main` exitosa para publicar; retención de diagnósticos acotada |
| Roles, routing, delegación y skills de QA | DECLARATIVE_ONLY | [agents/](../../agents/), [skills/](../../skills/) y [AGENTS.md](../../AGENTS.md); lectura humana o por asistente externo | Inventario y referencias inspeccionados | El repositorio carece de runner agéntico versionado en este SHA |
| Invocaciones de agentes, estado, contratos, permisos, reintentos, aprobaciones, evaluación y telemetría agéntica | NOT_IMPLEMENTED | Sin runtime versionado para estas funciones | Entradas npm, árbol Git y flujos inspeccionados | Ver el anexo sobre el runtime local en [arquitectura](AGENT_ARCHITECTURE_AS_IS.md) |

Las fuentes de los recuentos y los resultados por ejecución están en [BASELINE_VALIDATION.md](BASELINE_VALIDATION.md).

## Evidencia posterior al baseline

La capacidad de auditoría de Foundation se verifica por corrida. El replay de la Entrega 05 verificó las salidas de Windows y Ubuntu y ejecutó el dataset LAB-001 sobre copias. La referencia de implementación y los resultados son posteriores al SHA de esta matriz. [Resultados de Lab Quality Assurance](../lab-quality/VALIDATION_RESULTS.md)

La PoC de LangGraph documenta el workflow común y conserva la evidencia de los casos ejecutados por cada runtime. [Resultados y límites del alcance](../harness-poc/VALIDATION_RESULTS.md)

La suite Java ejecutó en Windows seis casos sobre la aplicación local, incluidos dos recorridos de Selenium y un reintento idempotente con REST Assured. [Alcance de Java Automation](../java-automation/JAVA_AUTOMATION.md)

La Entrega 08 verifica Cypress y Postman/Newman contra una instancia local del producto en Windows. La exploración WebdriverIO verifica un caso de navegador y su diagnóstico intencional. [Control y evidencia de JavaScript](../javascript-automation/JAVASCRIPT_AUTOMATION.md)

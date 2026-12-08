# Radar tecnológico

Corte del 3 de diciembre de 2026. El radar separa alcance propuesto, madurez técnica y menciones observadas. CORE profundiza una capacidad. MARKET-DRIVEN cubre una competencia mediante un caso aplicado, que puede apoyarse en un patrón solicitado aunque la herramienta particular tenga demanda UNKNOWN. INNOVATION acota experimentos. DEFERRED reserva la decisión. REJECTED deja la incorporación fuera de esta propuesta. [Matriz y fuentes](technology-matrix.json)

| Dominio | CORE / MARKET-DRIVEN | INNOVATION | DEFERRED / REJECTED |
| --- | --- | --- | --- |
| Web | Playwright, Selenium, Cypress | WebdriverIO | — |
| Lenguajes | TypeScript, JavaScript, Java, Python | — | C#, Scala |
| API | Playwright API, REST Assured, Pytest, Postman, Newman | — | — |
| Mobile | Appium | — | Maestro |
| Performance | k6, JMeter | Lighthouse | Gatling, Locust |
| Unit y componentes | JUnit | Vitest | Jest, TestNG |
| Datos | PostgreSQL y SQL | — | MongoDB, BigQuery |
| Build JVM | Maven (complemento) | — | — |
| Datos e integración | Pact, Testcontainers | — | — |
| CI/CD | GitHub Actions | — | Jenkins, Azure DevOps |
| Infraestructura | Docker | — | Kubernetes |
| Cloud | — | — | AWS, Google Cloud, Azure |
| Observabilidad | — | OpenTelemetry, Grafana, Prometheus | Datadog |
| Harness | — | LangGraph | OpenAI Agents SDK, CrewAI, Semantic Kernel (REJECTED) |
| Evaluación IA | — | Promptfoo | LangSmith, DeepEval, Ragas |
| Seguridad y accesibilidad | axe-core | Agent security testing | OWASP ZAP |
| Reporting | Allure | — | Xray, TestRail (REJECTED) |

## Madurez y uso

- **Consolidado** designa herramientas con ejecución y formatos establecidos. **Activo** señala un ecosistema en evolución con releases verificadas. **Gestionado** identifica un servicio con términos operativos, y **disciplina** un conjunto de controles independientes de producto.
- El baseline integra Playwright 1.62.1, TypeScript 5.9.3, PostgreSQL 17, axe-core 4.13.0, Allure CLI 2.43.0, Docker y Actions. Existe un smoke de k6 en CI. La versión publicada upstream de cada candidato es una referencia de investigación. [Baseline y validación](../baseline/BASELINE_HARDENING.md)
- Las releases, licencias y mantenimiento se cotejaron en documentación corporativa, repositorios originales y registros oficiales. Algunas referencias corresponden a ramas o ediciones concretas (Allure 2, Pact JVM, Moby, Collector, SDK Python). El JSON identifica esa unidad y deja UNKNOWN cuando la versión exacta sigue abierta. Los servicios de nube no tienen un único número de versión comparable.
- Playwright conserva profundidad. Cypress demostraría una suite representativa y Postman se limita a una colección parametrizada que Newman ejecutaría por CLI. WebdriverIO, Vitest y Lighthouse quedan en exploraciones con un caso y un criterio de salida. Se difiere C# pese a menciones locales verificadas y Scala por falta de caso actual. Semantic Kernel queda fuera por su transición oficial y TestRail por ausencia de un caso propio frente a la evidencia existente. [Microsoft · transición](https://microsoft.github.io/Microsoft-AI-Decision-Framework/docs/technologies.html)
- LangGraph conserva prioridad como PoC en fase 06. La elección entre TypeScript y Python sigue pendiente. [Comparación y criterios](PORTFOLIO_STACK_PROPOSAL.md#decisión-pendiente-de-runtime)
- Los experimentos de telemetría o evaluación pueden usar ejecución local, datos sintéticos y dobles. La oferta gestionada de los proveedores puede requerir credenciales, límites o contratación. Las fichas separan ambos casos. [Docker Desktop · licencia](https://docs.docker.com/subscription-billing/desktop-license/) · [LangSmith · data plane](https://docs.langchain.com/langsmith/data-plane)

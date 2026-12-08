# Mapa de competencias

Las cifras cuentan vacantes con un código de competencia asignado desde requisitos o responsabilidades en la selección de 41. La etiqueta agrupa formulaciones equivalentes, y no representa una certificación ni una evaluación individual. [Registros](market-sample.json)

| Competencia codificada | Avisos de 41 |
| --- | ---: |
| CI/CD | 22 |
| Test architecture | 20 |
| Observability | 16 |
| LLM evaluation | 14 |
| Performance analysis | 14 |
| API testing | 13 |
| SQL and data validation | 11 |
| Testing de integraciones | 11 |
| Risk-based testing | 10 |
| Agent orchestration | 9 |
| Test data management | 8 |
| API contracts | 7 |
| Agent reliability | 6 |
| Agent security | 6 |
| Automatización UI | 6 |
| Human-in-the-loop | 6 |
| Quality gates | 6 |
| Shift-left | 6 |
| Automatización mobile | 4 |
| Context engineering | 4 |
| Cost optimization | 4 |
| Fault tolerance | 4 |
| State management | 4 |
| Containerized test environments | 3 |
| Design patterns | 3 |
| Cloud testing | 2 |
| Distributed systems testing | 1 |
| Multi-agent communication | 1 |

OOP y prompt engineering se consideran capacidades a investigar a mayor profundidad. Las filas se codificaron por tareas observables, como POM/fixtures, prompting como parte del stack y evaluación de cambios de prompts. En este corte no se contabilizaron dos etiquetas independientes para OOP y prompt engineering. Los patrones de diseño se mantuvieron separados de la arquitectura general.

| Grupo | Práctica transferible | Demostración verificable propuesta | Fuentes de señal |
| --- | --- | --- | --- |
| Diseño de frameworks, OOP y patrones | Encapsular estado y reutilizar fixtures con límites claros | Un runner Java con objetos pequeños, un contrato legible y decisiones registradas sobre composición, datos y aislamiento | MI-030, MI-018, MI-012 |
| API contracts, integración distribuida, SQL y datos | Controlar contrato, reintentos de dependencia y consistencia | Mismo caso financiero contrastado por API y SQL, con estado y fallas simuladas reproducibles | MI-002, MI-015, MI-019 |
| Arquitectura de pruebas, shift-left y gates | Traducir riesgo y criterios de aceptación a una compuerta ejecutable | Especificación acotada, fixtures aislados, test de regresión del agregador y publicación trazable | MI-011, MI-012, MI-013 |
| Performance, observabilidad y cloud | Diseñar cargas y correlacionar resultados con señales del sistema | Curvas y errores con p95 y filtros por run, comparados entre dos generadores locales, telemetría opcional | MI-037, MI-038, MI-039, MI-040 |
| Orquestación, estado y comunicación | Definir transiciones y contratos verificables, con recuperación | Grafo y baseline determinista con checkpoints, trazas de transición y resultados válidos después de reanudar | MI-004, MI-023, MI-036 |
| Contexto, prompting y evaluación LLM | Versionar casos, rubricas, contexto y criterio de aceptación | Dataset de regresión, validadores deterministas, acuerdo juez/humano en evaluación aparte y presupuesto | MI-006, MI-022, MI-040, MI-041 |
| Seguridad, aprobación y fallos | Verificar permisos, comportamiento ante interrupciones y datos mínimos | Herramientas acotadas, decisiones registradas y fallas inyectadas en un entorno propio y aislado | MI-006, MI-024, MI-029 |
| Recursos y confiabilidad de agentes | Aislar intentos y diagnosticar costo, latencia y falta de evidencia | Presupuesto por tarea, checklist de independencia y medidas correlacionadas por corrida | MI-023, MI-029, MI-040 |

Los nombres de producto conservan sus conteos en la investigación de mercado. El mapa usa el riesgo y el criterio de aceptación como unidad de demostración.

## Alineación de alcance

| Competencia | Aplicación propuesta | Evidencia y límite |
| --- | --- | --- |
| Portabilidad en UI | Comparar un recorrido de Playwright con fixtures, interceptación y restauración de estado en Cypress. Explorar sincronización y diagnóstico de un escenario en WebdriverIO. | Mismo identificador lógico y expectativas comparables, con resultados por runner y una decisión de alcance. |
| Portabilidad HTTP | Versionar una colección Postman v2.1 y ejecutar casos positivos y negativos con Newman local. | JSON/JUnit normalizados mediante un recibo separado. La señal de Postman corresponde a la muestra. Newman cubre ejecución CLI. |
| Build JVM reproducible | Fijar JDK, Maven y plugins para la suite de contratos Java y sus fixtures. | Comando reproducible y test report verificable. Maven conserva su mención de contexto y carece de puntaje original. |
| Evaluación y gobierno del harness | Comparar TypeScript y Python con el mismo dataset, mock LLM, políticas y criterios deterministas. | Reanudación, validación de contratos y evaluación independiente en fase 06. Los contratos se acuerdan en fases 03–04 y su evolución continúa en 13–17. |

[Roadmap y condiciones de incorporación](PORTFOLIO_STACK_PROPOSAL.md) · [Frecuencias segmentadas](MARKET_RESEARCH.md#segmentación-de-entrega-02b)

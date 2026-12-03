# Matriz de decisión tecnológica

Cada fila cruza evidencia de demanda con juicio técnico para el laboratorio. Se incluyen 57 candidatos, con ficha y fuente por herramienta. El puntaje ponderado orienta el debate y la decisión también considera duplicación, dependencia de servicios y preservación del stack. [Matriz estructurada](technology-matrix.json)

| Dimensión | Peso | Criterios de escala 1–5 |
| --- | ---: | --- |
| Demanda | 30% | Menciones calificadas en la unión de O, A y D. 1 equivale a 1 aviso, 2 a 2–3, 3 a 4–6, 4 a 7–10 y 5 a 11 o más. Se exige evidencia en al menos dos empresas. Sin ella, UNKNOWN. |
| Diferencial profesional | 25% | 1 duplica una habilidad demostrada; 2 diferencia levemente; 3 agrega una práctica; 4 muestra amplitud aplicada; 5 demuestra decisiones complejas y verificables. |
| Valor para el lab | 20% | 1 carece de caso; 2 añade alcance marginal; 3 habilita un caso opcional; 4 mejora un caso claro; 5 cubre un riesgo propio o profundiza un componente clave. |
| Competencias | 10% | 1 evidencia superficial; 2 habilidad menor; 3 habilidad repetible; 4 varias prácticas evaluables; 5 competencia transferible con evidencia medible. |
| Costo e infraestructura | 10% | 1 depende de servicio/cuenta y operación significativa; 2 stack gestionado o pesado; 3 host, driver o recursos adicionales; 4 depende de runtimes conocidos; 5 corre localmente con recursos mínimos. |
| Mantenibilidad | 5% | 1 alta fragilidad; 2 superficie operativa grande o transición; 3 adaptadores y versiones requieren cuidado; 4 práctica estable; 5 se incorpora con mantenimiento bajo o ya asumido. |

Puntaje = suma de `nota × peso / 100`, con dos decimales. Los casos UNKNOWN mantienen total vacío y quedan fuera de ranking numérico. Con el mínimo de dos empresas el nivel 1 de demanda resulta inalcanzable para esta muestra. Las columnas técnicas son juicio de arquitectura. La evidencia de versiones, costos, riesgos y las vacantes de cada fila figuran en el JSON.

| Tecnología | Demanda | Diferencial | Lab | Competencia | Costo | Mantenibilidad | Total | Propuesta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Playwright | 5 | 5 | 5 | 5 | 5 | 4 | 4.95 | CORE |
| Selenium | 5 | 4 | 4 | 5 | 4 | 4 | 4.40 | MARKET-DRIVEN |
| Cypress | 5 | 3 | 2 | 3 | 4 | 4 | 3.55 | DEFERRED |
| WebdriverIO | 2 | 3 | 2 | 3 | 4 | 3 | 2.60 | DEFERRED |
| TypeScript | 5 | 5 | 5 | 5 | 5 | 5 | 5.00 | CORE |
| JavaScript | 5 | 4 | 5 | 5 | 5 | 5 | 4.75 | CORE |
| Java | 4 | 5 | 4 | 5 | 4 | 4 | 4.35 | MARKET-DRIVEN |
| Python | 5 | 5 | 5 | 5 | 5 | 4 | 4.95 | MARKET-DRIVEN |
| C# | 2 | 3 | 2 | 4 | 4 | 4 | 2.75 | DEFERRED |
| Scala | UNKNOWN | 2 | 1 | 3 | 4 | 3 | — | DEFERRED |
| Playwright API | UNKNOWN | 4 | 5 | 5 | 5 | 5 | — | CORE |
| Postman | 5 | 3 | 2 | 3 | 3 | 3 | 3.40 | DEFERRED |
| Newman | UNKNOWN | 2 | 2 | 3 | 4 | 3 | — | DEFERRED |
| REST Assured | 4 | 4 | 4 | 5 | 4 | 4 | 4.10 | MARKET-DRIVEN |
| Pytest | UNKNOWN | 4 | 5 | 5 | 5 | 4 | — | MARKET-DRIVEN |
| Appium | 4 | 5 | 4 | 5 | 3 | 3 | 4.20 | MARKET-DRIVEN |
| Maestro | UNKNOWN | 3 | 2 | 3 | 3 | 3 | — | DEFERRED |
| k6 | 3 | 5 | 5 | 5 | 5 | 4 | 4.35 | CORE |
| JMeter | 4 | 4 | 4 | 5 | 4 | 3 | 4.05 | MARKET-DRIVEN |
| Gatling | UNKNOWN | 3 | 2 | 4 | 3 | 3 | — | DEFERRED |
| Locust | UNKNOWN | 3 | 2 | 4 | 4 | 4 | — | DEFERRED |
| Lighthouse | UNKNOWN | 4 | 4 | 4 | 4 | 4 | — | INNOVATION |
| Vitest | UNKNOWN | 3 | 2 | 3 | 4 | 3 | — | DEFERRED |
| Jest | 2 | 2 | 2 | 3 | 4 | 4 | 2.40 | DEFERRED |
| JUnit | 2 | 3 | 4 | 5 | 4 | 5 | 3.30 | MARKET-DRIVEN |
| TestNG | 2 | 2 | 2 | 3 | 4 | 4 | 2.40 | DEFERRED |
| PostgreSQL | 2 | 5 | 5 | 5 | 4 | 5 | 4.00 | CORE |
| MongoDB | UNKNOWN | 2 | 2 | 3 | 3 | 3 | — | DEFERRED |
| BigQuery | UNKNOWN | 3 | 2 | 3 | 2 | 3 | — | DEFERRED |
| Pact | UNKNOWN | 5 | 4 | 5 | 4 | 3 | — | MARKET-DRIVEN |
| Testcontainers | UNKNOWN | 4 | 5 | 5 | 3 | 4 | — | MARKET-DRIVEN |
| GitHub Actions | 4 | 4 | 5 | 5 | 4 | 4 | 4.30 | CORE |
| Jenkins | 3 | 3 | 2 | 3 | 2 | 2 | 2.65 | DEFERRED |
| Azure DevOps | 2 | 2 | 2 | 3 | 2 | 3 | 2.15 | DEFERRED |
| Docker | 3 | 4 | 5 | 5 | 4 | 4 | 4.00 | CORE |
| Kubernetes | 2 | 3 | 2 | 4 | 2 | 2 | 2.45 | DEFERRED |
| AWS | 5 | 3 | 2 | 4 | 1 | 3 | 3.30 | DEFERRED |
| Google Cloud | 2 | 2 | 2 | 3 | 1 | 3 | 2.05 | DEFERRED |
| Azure | 3 | 2 | 2 | 3 | 1 | 3 | 2.35 | DEFERRED |
| OpenTelemetry | UNKNOWN | 5 | 5 | 5 | 4 | 3 | — | INNOVATION |
| Grafana | UNKNOWN | 4 | 4 | 4 | 4 | 4 | — | INNOVATION |
| Prometheus | UNKNOWN | 4 | 4 | 4 | 4 | 4 | — | INNOVATION |
| Datadog | UNKNOWN | 2 | 2 | 3 | 1 | 3 | — | DEFERRED |
| LangGraph | 3 | 5 | 5 | 5 | 4 | 3 | 4.20 | INNOVATION |
| OpenAI Agents SDK | UNKNOWN | 4 | 4 | 4 | 3 | 3 | — | DEFERRED |
| CrewAI | 2 | 4 | 3 | 4 | 3 | 3 | 3.05 | DEFERRED |
| Semantic Kernel | UNKNOWN | 2 | 2 | 3 | 3 | 2 | — | REJECTED |
| LangSmith | 2 | 3 | 3 | 4 | 2 | 3 | 2.70 | DEFERRED |
| Promptfoo | 2 | 4 | 4 | 5 | 4 | 3 | 3.45 | INNOVATION |
| DeepEval | 2 | 4 | 3 | 4 | 3 | 3 | 3.05 | DEFERRED |
| Ragas | 2 | 4 | 3 | 4 | 3 | 3 | 3.05 | DEFERRED |
| OWASP ZAP | UNKNOWN | 3 | 3 | 4 | 4 | 3 | — | DEFERRED |
| axe-core | UNKNOWN | 4 | 5 | 5 | 5 | 4 | — | CORE |
| Agent security testing | UNKNOWN | 5 | 5 | 5 | 5 | 4 | — | INNOVATION |
| Allure | UNKNOWN | 4 | 5 | 5 | 5 | 4 | — | CORE |
| Xray | 2 | 2 | 2 | 3 | 1 | 3 | 2.05 | DEFERRED |
| TestRail | 3 | 2 | 1 | 3 | 1 | 3 | 2.15 | REJECTED |

AWS tiene señal de mercado y exige cuenta, credenciales y recursos remotos. Se difiere por el costo y alcance del lab. Playwright API, PostgreSQL, axe-core y Allure conservan CORE por sus funciones comprobadas y una demanda sin suficiente señal individual. Pact, Pytest y Testcontainers se proponen por valor aplicado, con demanda UNKNOWN. LangGraph queda como experimento prioritario por el control de estado y la capacidad de reanudar. [Casos y criterios](PORTFOLIO_STACK_PROPOSAL.md)

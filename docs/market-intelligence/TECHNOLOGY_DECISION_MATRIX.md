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

Puntaje = suma de `nota × peso / 100`, con dos decimales. Los casos UNKNOWN mantienen total vacío y quedan fuera de ranking numérico. El nivel 1 se conserva como referencia histórica. Con el mínimo de dos publicadores distintos, la escala efectiva es 2–5 o UNKNOWN. Las columnas técnicas son juicio de arquitectura. La evidencia de versiones, costos, riesgos y las vacantes de cada fila figuran en el JSON.

| Tecnología | Demanda | Diferencial | Lab | Competencia | Costo | Mantenibilidad | Total | Propuesta |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| Playwright | 5 | 5 | 5 | 5 | 5 | 4 | 4.95 | CORE |
| Selenium | 5 | 4 | 4 | 5 | 4 | 4 | 4.40 | MARKET-DRIVEN |
| Cypress | 5 | 3 | 2 | 3 | 4 | 4 | 3.55 | MARKET-DRIVEN |
| WebdriverIO | 2 | 3 | 2 | 3 | 4 | 3 | 2.60 | INNOVATION |
| TypeScript | 5 | 5 | 5 | 5 | 5 | 5 | 5.00 | CORE |
| JavaScript | 5 | 4 | 5 | 5 | 5 | 5 | 4.75 | CORE |
| Java | 4 | 5 | 4 | 5 | 4 | 4 | 4.35 | MARKET-DRIVEN |
| Python | 5 | 5 | 5 | 5 | 5 | 4 | 4.95 | MARKET-DRIVEN |
| C# | 2 | 3 | 2 | 4 | 4 | 4 | 2.75 | DEFERRED |
| Scala | UNKNOWN | 2 | 1 | 3 | 4 | 3 | — | DEFERRED |
| Playwright API | UNKNOWN | 4 | 5 | 5 | 5 | 5 | — | CORE |
| Postman | 5 | 3 | 2 | 3 | 3 | 3 | 3.40 | MARKET-DRIVEN |
| Newman | UNKNOWN | 2 | 2 | 3 | 4 | 3 | — | MARKET-DRIVEN |
| REST Assured | 4 | 4 | 4 | 5 | 4 | 4 | 4.10 | MARKET-DRIVEN |
| Pytest | UNKNOWN | 4 | 5 | 5 | 5 | 4 | — | MARKET-DRIVEN |
| Appium | 4 | 5 | 4 | 5 | 3 | 3 | 4.20 | MARKET-DRIVEN |
| Maestro | UNKNOWN | 3 | 2 | 3 | 3 | 3 | — | DEFERRED |
| k6 | 3 | 5 | 5 | 5 | 5 | 4 | 4.35 | CORE |
| JMeter | 4 | 4 | 4 | 5 | 4 | 3 | 4.05 | MARKET-DRIVEN |
| Gatling | UNKNOWN | 3 | 2 | 4 | 3 | 3 | — | DEFERRED |
| Locust | UNKNOWN | 3 | 2 | 4 | 4 | 4 | — | DEFERRED |
| Lighthouse | UNKNOWN | 4 | 4 | 4 | 4 | 4 | — | INNOVATION |
| Vitest | UNKNOWN | 3 | 2 | 3 | 4 | 3 | — | INNOVATION |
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

## Decisión estratégica y condiciones

Las frecuencias muestran la presencia de cada herramienta en la muestra. El total ponderado conserva las notas de la Entrega 02. La profundidad y las condiciones de incorporación se definen según la competencia demostrable, el costo y los contratos del laboratorio. El JSON documenta estos criterios para los 57 candidatos e incluye todas las frecuencias segmentadas.

| Tecnología | Menciones totales | Puntaje | Decisión | Profundidad | Condición de incorporación | Justificación estratégica |
| --- | ---: | ---: | --- | --- | --- | --- |
| Cypress | 13/41 | 3.55 | MARKET-DRIVEN | Applied competency | Un recorrido y una falla controlada, con comparación semántica y evidencia local. | Suite aplicada y acotada para contrastar fixtures, interceptación, restauración de estado y semántica con Playwright. |
| Postman | 13/41 | 3.40 | MARKET-DRIVEN | Applied competency | Colección v2.1 con casos positivos y negativos, sin secretos ni dependencia de un workspace remoto. | La señal del aviso es Postman. Se propone una sola colección HTTP versionada y parametrizada como experiencia aplicada. |
| Newman | 0/41 | — | MARKET-DRIVEN | Applied competency | Comprobar compatibilidad v2.1, salida no exitosa ante aserciones fallidas y recibos JSON/JUnit reproducibles en CLI. | La adopción o exploración propuesta responde al caso técnico y conserva UNKNOWN como evidencia de demanda. |
| WebdriverIO | 2/41 | 2.60 | INNOVATION | Technology exploration | Reutilizar un journey, fijar navegador, comparar sincronización, arquitectura, ergonomía y reporting. | Exploración de cliente y runner WebDriver en un escenario. La señal es acotada y no fundamenta una suite adicional. |
| Vitest | 2/41 | — | INNOVATION | Technology exploration | Elegir una transformación agregada con prueba de estados y reportar el aporte frente a node:test. | La adopción o exploración propuesta responde al caso técnico y conserva UNKNOWN como evidencia de demanda. |
| Lighthouse | 0/41 | — | INNOVATION | Technology exploration | Recorrido inicial repetible y reporte JSON. Comparar dispersión con idéntico dispositivo y configuración. | La adopción o exploración propuesta responde al caso técnico y conserva UNKNOWN como evidencia de demanda. |
| LangGraph | 4/41 | 4.20 | INNOVATION | Technology exploration | Mismo dataset, proveedor simulado, grafo, recuperación, permisos y evidencia bajo ambos runtimes. | Candidato a PoC temprana en fase 06. El runtime JS/TypeScript o Python se decidirá mediante criterios simétricos. |
| AWS | 11/41 | 3.30 | DEFERRED |  | Reabrir solo si se confirma un caso distinto, con costo y mantenimiento justificados. | La señal es clara, usar diseño portable y emulación antes de presupuesto cloud |

SQL se profundiza como parte de PostgreSQL y Maven acompaña el build JVM aplicado. Se registran como capacidades estratégicas complementarias con sus frecuencias observadas y sin puntaje original propio. Playwright API, axe-core y Allure conservan CORE por su función comprobada en el lab. Pact, Pytest y Testcontainers se proponen por su valor aplicado con demanda UNKNOWN. [Casos y criterios](PORTFOLIO_STACK_PROPOSAL.md)

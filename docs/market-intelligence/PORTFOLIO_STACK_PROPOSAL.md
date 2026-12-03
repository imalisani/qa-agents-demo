# Propuesta de stack para el portafolio

La propuesta profundiza el stack que sostiene el Evidence Pack v2, añade profundidad JVM y Python donde aportan una demostración distinta, y mantiene LangGraph como candidato a una prueba acotada. La prioridad de adopción considera demanda, valor del caso, costo, mantenibilidad y compatibilidad con el baseline. [Mercado](MARKET_RESEARCH.md) · [Decisiones](TECHNOLOGY_DECISION_MATRIX.md) · [Baseline](../baseline/BASELINE_HARDENING.md)

## Mapeo de implementación futura

**Deep** requiere diseño mantenible, variantes de fallo, CI y recibos completos. **Applied** exige una suite útil, reproducible y con al menos un caso negativo. **Exploration** limita la inversión a una comparación y una decisión registrada. La complejidad es juicio preliminar.

| Tecnología recomendada | Profundidad y competencia | Caso, dependencia y costo principal | Recibo, Tool Registry y dashboard |
| --- | --- | --- | --- |
| Playwright, TypeScript y JavaScript | Deep · diseño de fixtures, UI, contrato tipado y CI | Regresión de un flujo de reembolso con datos aislados, PR gate y trazas. Node y Chromium existentes. Complejidad media. | Mantener gate actual; adaptador futuro de runner con JSON Playwright, JUnit exportable y traces. Dashboard navega a suite, intento y recibo. |
| Playwright API | Deep · invariantes y validación HTTP | Añadir profundidad conceptual a la verificación de idempotencia y consistencia API/historia cuando se autorice. Reusa servicio y fixtures propios. Complejidad baja. | Adaptador API seguro, resultado Playwright JSON y enlaces a comprobaciones; preserva el conteo actual. |
| PostgreSQL y Docker | Deep · ambientes y reconciliación | Base descartable con SQL parametrizado, rollback y evaluación de cambios de esquema. Considerar licencia de Desktop en Windows y recursos de daemon. Complejidad media. | Adaptador SQL de solo lectura y runner contenedorizado autorizados; recibos por instancia y versión de imagen con evidencia v2 en su alcance existente. |
| GitHub Actions y Allure | Deep · ejecución reproducible, promoción y evidencia | Conservar el workflow y artefactos actuales, con publicación posterior a las compuertas. Costos sujetos a cuota y tipo de runner. Complejidad media. | Registry consume recibos como capacidades con permisos; dashboard reconcilia fuente canónica con vistas y traces de Allure. |
| axe-core | Deep · accesibilidad dentro de QA | Revisar teclado, foco y estados de interacción del formulario además del scan. Navegador local y verificación manual acotada. Complejidad baja. | Adaptador Playwright/axe; adjuntos de reglas y discriminación de automatizado y manual en el dashboard. |
| Java, REST Assured y JUnit | Applied · contratos, OOP y estructura de suites JVM | Una suite de creación/repetición de reembolsos con aserciones de contrato, estado e invariantes. Elegir JDK LTS y build reproducible. Complejidad media. | Adaptador JVM fijo, reporte JUnit XML con resultado y un manifiesto por suite cuya equivalencia se comprueba con el recibo. |
| Selenium | Applied · sincronización WebDriver y reutilización de diseño | Uno o dos journeys UI semánticamente equivalentes que permitan comparar tiempo, diagnóstico y ergonomía frente a Playwright. JDK, navegador y driver locales. Complejidad media. | Mismo ID de escenario y diferentes IDs de runner. XML y capturas; vistas de comparación que contabilizan cada ejecución como tal. |
| Pact y Testcontainers | Applied · contrato consumer-driven y aislamiento | Contrato pequeño de un consumidor con proveedor local simulado; Testcontainers levanta una sola dependencia descartable con readiness visible. JVM y Docker. Complejidad media. | Pact JSON más comprobación del proveedor, XML y log del contenedor; sin broker gestionado hasta justificarlo. |
| Python y Pytest | Applied · validación de datos y testabilidad | Verificar historias y estados con fixtures Pytest y datos sintéticos versionados. Cliente HTTP explícito si se usa API. CPython y venv. Complejidad media. | Runner Pytest con JUnit XML y detalle de asserts transformado a JSON; mismo dialecto de resultados para verificadores deterministas. |
| Appium | Applied · pruebas en dispositivo y diagnóstico | Android primero. Una prueba funcional y otra de restauración/reintento sobre una superficie mobile propia cuando exista. SDK, emulador y driver. Complejidad media-alta. | Runner Pytest/Appium, XML, modelo de dispositivo y logs o capturas filtrados. Requiere identificar cada plataforma en el dashboard. |
| k6 | Deep · Performance as Code | Modelar tráfico de API con escenario, mezcla, umbrales explícitos y perfil local controlado sobre el servicio propio. Costo de CPU/RAM propio. Complejidad media. | Adaptador de workload de lectura local y resumen k6 versionado. Separar latencia, errores y throughput de cada corrida. |
| JMeter | Applied · comparación multiprotocolo/portabilidad | Un plan JMX headless con el mismo workload HTTP y condiciones de k6. JDK local. Complejidad media. | JTL y resumen normalizado; dashboard compara el perfil y registra versión/entorno de ambos generadores. |
| Lighthouse | Exploration · performance web | Auditar carga inicial del formulario propio con Chrome y configuración fija. Complejidad baja. | Adaptador Lighthouse devuelve JSON por corrida; dashboard muestra métricas frontend separadas de carga API. |
| OpenTelemetry, Prometheus y Grafana | Exploration · correlación e instrumentación | Señales OTLP de app/runner y métricas de host, almacenamiento Prometheus y visualización Grafana local. Sin servicio contratado. Complejidad media. | IDs de corridas, spans y recibos; series agregadas con etiquetas de cardinalidad controlada. Grafana consume métricas sin convertirse en fuente del gate. |
| LangGraph | Exploration · grafo y estado persistente | Comparar grafo de QA acotado con ejecución determinista equivalente, checkpointer local y proveedor simulado. CPython; sin cuenta. Complejidad media-alta. | Tool Registry con capacidades tipadas y permisos, recibos por nodo y decisiones HITL. Dashboard separa transiciones, reintentos y costo. |
| Promptfoo | Exploration · evaluación de regresión | Mismos casos dorados para verificación determinista y comparación declarativa, usando fixtures/provider local compatible. Node. Complejidad media. | CLI produce JSON versionado con ID de caso, versión de dataset y verificador. Se evalúa un adaptador sin incorporar resultados al gate de producto. |
| Agent security testing | Exploration · permisos, privacidad y confiabilidad | Definir casos defensivos de rechazo, límites y datos mínimos con herramientas propias en sandbox, sin endpoints externos. Complejidad media. | Recibo sanitizado por intento, decisión y política; dashboard muestra razón del bloqueo y correlación por estado. |

No hay una superficie nativa versionada en el baseline. La propuesta mobile depende de definir una fixture propia con un comportamiento verificable. Evitar crear una app completa si basta una superficie acotada. En Java y Python se reutiliza el dominio y se propone cobertura por riesgo, con duplicación intencional solo en los casos comparables.

## Contrato y gobierno de evidencia

El Evidence Pack v2 actual recibe un conjunto fijo de seis fuentes (unit, functional, integration, security, data y performance), exige una corrida correlacionada y reconcilia sus estados con Allure. Las herramientas nuevas no se anexarían como archivos arbitrarios dentro de esas entradas. Primero se propone una capa experimental de recibos separada y versionada con identificador de ejecución, productor y versión, check, ambiente, estado explícito, tiempos, hash de artefacto y clasificación de datos reales o sintéticos. La correspondencia v2 se preserva hasta aprobar un adaptador que valide esquemas y una eventual evolución de contrato.

El Tool Registry futuro expondría capacidades por riesgo y permiso (lectura, entorno local descartable, acción con aprobación), con esquema de entrada y salida, límites y recuperación. El dashboard leería resultados verificables por suite y corrida. Se registrarían exclusiones, omisiones y dependencias sin convertir un agregado incompleto en aprobación. [Contrato actual](../../evidence/README.md)

## Performance Engineering

En 41 avisos hubo **10 menciones de JMeter** (2 individuales, 3 alternativas, 5 deseables) y **4 de k6** (todas deseables en esta codificación). Entre los 23 avisos con fecha reciente fueron 3 y 2. El resultado justifica aplicar JMeter en un caso comparativo y conservar k6 como núcleo porque ya tiene smoke reproducible y salida JSON. Gatling apareció como contexto aislado y Locust en un deseable. Gatling aporta una opción JVM y Locust permite escenarios en Python. Ambos quedan fuera del primer experimento.

| Capa | Ámbito | Señal esperada |
| --- | --- | --- |
| Generación | k6 para perfiles como código; JMeter headless para la comparación | Tasa objetivo, mezcla de tráfico, usuarios, ramp-up, duración, seeds y configuración reproducibles |
| Observación | OTel, Prometheus y Grafana locales | CPU, memoria, cola/conexiones, métricas de app, error rate y trazas por ventana de carga; separar saturación del generador y del target |
| Análisis | Pack/resumen y dashboard, con Lighthouse aparte | Percentiles p50/p95/p99, throughput, errores, validez de checks y métricas frontend con configuración controlada. Informar distribución y tamaño de muestra |

El smoke existente queda como referencia: p95 < 500 ms, errores < 1% y checks > 99%. Son guardrails de CI del demo. Los perfiles futuros necesitarán distribución, criterios de parada y objetivos acordados. **Load** explora carga esperada. **Stress** aumenta hasta degradación controlada. **Spike** mira una transición abrupta. **Soak** busca degradación acumulada. **Recovery** mide el retorno tras retirar carga o restaurar una dependencia. Los cuatro últimos requieren un entorno dedicado y ejecución deliberada, con límites y rebote previsto. Las cargas siempre apuntarían al servicio propio. [Workload actual](../../performance/refund-api.js) · [k6 · thresholds](https://grafana.com/docs/k6/latest/using-k6/thresholds/) · [JMeter · buenas prácticas](https://jmeter.apache.org/usermanual/best-practices.html)

Para comparar k6 con JMeter se fija el mismo escenario, mezcla, warm-up, protocolo, host y target aislado. Registrar repeticiones y criterio de descarte de corridas inválidas. Para agentes se mide latencia de ejecución completa y por tool/model, throughput de tareas, latencia humana separada, reintentos, tokens de entrada/salida y **costo total por tarea exitosa**. Si no hay tareas exitosas, ese último indicador queda indefinido. Las simulaciones pueden medir tiempos de software, sin imputar un costo de proveedor inexistente.

## Harness Engineering y AI Evaluation

**LangGraph conserva la prioridad de PoC.** Permite modelar routing con estado explícito, checkpoint por hilo e interrupciones reanudables, propiedades verificables con un provider simulado. Los nodos que puedan repetirse requieren efectos idempotentes. El proyecto sigue siendo responsable de esquemas, presupuesto, control de permisos, reanudación, persistencia y aislamiento. [Persistencia](https://docs.langchain.com/oss/python/langgraph/persistence) · [Interrupciones](https://docs.langchain.com/oss/python/langgraph/interrupts)

| Alternativa | Ventaja a contrastar | Decisión provisional |
| --- | --- | --- |
| DAG determinista de referencia | Prueba simple de estados, permisos y recuperaciones sin SDK | Diseñar un control comparable a partir del baseline versionado; código local ajeno a 01B queda fuera de la comparación |
| OpenAI Agents SDK | Interfaces de modelos, tools, tracing y aprobación; utilidades deterministas | Comparador documental. Reabrir si ergonomía, proveedor simulado y reanudación cumplen los mismos criterios. [Testing](https://openai.github.io/openai-agents-python/testing/) · [Ejecución](https://openai.github.io/openai-agents-python/running_agents/) |
| CrewAI | Roles y tareas con Flows | Contrastar si aporta visibilidad de routing y recuperación con menos complejidad. [Documentación](https://docs.crewai.com/) |
| Semantic Kernel | Ecosistema .NET y plugins | Queda fuera por transición oficial. [Migración](https://learn.microsoft.com/en-us/agent-framework/migration-guide/from-semantic-kernel/) |

Criterios de salida de la PoC:

1. **Flujo y contratos.** Una historia llega a requisitos confirmados/ambiguos, riesgo, selección de checks permitidos y resultado trazable. Un esquema tipado rechaza mensajes inválidos. Los nodos se comunican por estado compartido con un dueño de escritura por decisión. Validar routing y salida con un grafo esperado.
2. **Recuperación y HITL.** Persistir y reanudar desde un checkpoint tras interrupción controlada. Una aprobación se liga al alcance y expira. Revocar o denegar bloquea acciones. Verificar que un paso ya completado no se repite y que las fallas se registran con intentos limitados.
3. **Provider y permisos.** Interfaz de provider sustituible y fake por defecto. Un registro autorizado restringe tools y entornos. Probar defensivamente el rechazo de instrucciones no confiables, cambios de estado fuera de permiso y datos sensibles en salidas, usando escenarios propios y sintéticos sin publicar cargas adversariales ni credenciales. [OWASP GenAI](https://genai.owasp.org/)
4. **Evaluación.** Dataset versionado con casos positivos, ambiguos, negativos y fallos controlados; expectativa definida fuera del motor. Evaluadores deterministas para formato, estado, permisos, procedencia y evidencia. Un LLM-as-a-Judge futuro requeriría aprobación, rúbrica, calibración contra humanos, resultados repetidos y casos con desacuerdo, sin convertir su juicio en único gate. Promptfoo sirve para comparar ejecución declarativa; DeepEval y Ragas se reconsideran si hay una métrica con caso específico. LangSmith queda diferido hasta justificar un backend y sus términos.
5. **Observabilidad y recursos.** Trazar tarea, transición, tool, evidencia, intento y decisión, con minimización de datos. Registrar latencia, tokens medidos cuando corresponda, presupuesto y señales de cancelación. Inyectar timeout, respuesta inválida o falla de almacenamiento controlada.
6. **QA independiente.** Un verificador separado coteja artefactos y expectativas, reproduce un caso de falso verde y prueba un veredicto incompatible con la evidencia. Comparar ambos diseños por trazabilidad, recuperación, complejidad y costo antes de decidir adopción.

## Relación con las fases del roadmap

| Fase | Resultado de investigación que informa la decisión |
| --- | --- |
| 03 · Architecture & Governance | Aprobar fronteras del contrato v2, permisos, política de datos y decisión registrada de portabilidad. |
| 04 · Multi-stack Foundation | Definir JDK/CPython y adaptadores de recibos antes de incorporar runners. |
| 05 · Lab Quality Assurance | Priorizar verificación independiente de contratos y de falsos positivos. |
| 06 · Java Automation | REST Assured/JUnit, un slice Selenium y, si el contrato se justifica, Pact/Testcontainers. |
| 07 · JavaScript Automation Ecosystem | Profundizar Playwright/TypeScript y fixtures; evaluar alternativas solo con un caso concreto. |
| 08 · Python & Mobile Automation | Pytest para datos y Appium Android sobre fixture propia. |
| 09 · Advanced Quality Engineering | Contratos, integración, accesibilidad, fallas controladas y escenarios de datos. |
| 10 · Performance Engineering | Workload común k6/JMeter y exploración breve Lighthouse. |
| 11 · Quality Intelligence Dashboard | Reconciliar datos observados con recibos y distinguir histórico, actual y sintético. |
| 12 · LangGraph Harness | PoC sujeto a criterios de salida y comparación determinista. |
| 13 · Context & Memory Engineering | Versionar contexto, minimizar datos y definir política de retención. |
| 14 · Agent Communication & Resilience | Tipar handoffs, caracterizar idempotencia, timeouts y recuperación. |
| 15 · AI Evaluation Engineering | Dataset dorado, validador determinista y experimento comparativo de métricas. |
| 16 · Observability & Resource Control | Propagación OTel y presupuestos; instrumentación local primero. |
| 17 · Autonomous Quality Workflow | Exigir gates de autorización, trazabilidad y costo. |
| 18 · Portfolio Release & Independent Audit | Reproducibilidad completa, evidencia pública sanitizada y validación independiente. |

Se propone acordar identidad de corrida, presupuesto y campos mínimos de correlación en fase 03 para evitar rediseño en las fases 11, 15 y 16. Este documento no modifica la secuencia oficial.

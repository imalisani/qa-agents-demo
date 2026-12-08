# Project Charter

**Agentic Quality & Harness Engineering Lab**

*Multi-stack automation. Agentic systems. Evaluated intelligence.*

El laboratorio es un portafolio técnico para equipos de Quality Engineering, SDET, plataformas de prueba e ingeniería de sistemas agénticos. Usa el dominio de reembolsos para demostrar diseño orientado a riesgos, automatización multi-stack, control de herramientas, resiliencia, evaluación y observabilidad con evidencia reproducible.

## Alcance y criterios de éxito

- El producto propio cubre web, API, persistencia de una orden y un proveedor de reembolsos simulado. Appium Android queda condicionado a una superficie propia y acotada.
- Una competencia se demuestra mediante un caso ejecutable, su oráculo, resultados trazables y límites publicados. Los casos comparativos comparten un escenario lógico y conservan sus ejecuciones específicas.
- Todo agente tiene una salida medible. Toda métrica identifica fuente, población y corrida. Toda decisión crítica depende de validación determinista. La revisión del laboratorio tiene independencia funcional.
- La reproducción comienza localmente con herramientas fijadas, entornos descartables y un presupuesto explícito por corrida. El laboratorio funciona sin servicios pagos ni proveedor comercial. Las pruebas de inferencia real requieren autorización posterior.
- Quedan fuera la distribución comercial como framework, la operación en sistemas ajenos, la autonomía de publicación y el uso de datos privados. La fase 03 termina con especificaciones revisadas, sin cambios en producto, suites, umbrales o pipeline.

## Estado de las capacidades

Cada declaración identifica capacidad, revisión, alcance y fuente. Para una misma capacidad se registra un estado principal. Cuando la simulación y el software ejecutado difieren, se registran como capacidades distintas.

| Estado | Criterio | Aplicación en este corte |
| --- | --- | --- |
| IMPLEMENTED_AND_VERIFIED | Software versionado con evidencia de ejecución del SHA y entorno declarado. | App, QA funcional y de datos, smoke k6, Evidence Pack v2, Allure y Pages en el [run de main 47955574974](https://github.com/imalisani/qa-agents-demo/actions/runs/47955574974), SHA `189c33c2343898ccb33e0fcbac9cffdb2cac846d`. |
| IMPLEMENTED_NOT_VERIFIED | Software versionado sin ejecución constatada en el alcance que se declara. | Perfiles k6 baseline y load en este cierre. |
| DECLARATIVE_ONLY | Instrucciones o metodología sin ejecución atribuible a un runtime versionado. | Los 13 roles y las 10 skills del [inventario](../baseline/AGENT_ARCHITECTURE_AS_IS.md#baseline-versionado). |
| SIMULATED | Comportamiento emulado con alcance declarado. | Proveedor de reembolsos simulado en las pruebas de integración. La suite ejecuta software real. |
| PROPOSED | Diseño con dependencias, criterio y fase de verificación. | Contratos, control plane, auditor, dashboard y PoC LangGraph. |
| DEFERRED | Incorporación pospuesta hasta que se cumpla una condición técnica o de alcance. | Decisiones de diferimiento de la [matriz aprobada](../market-intelligence/TECHNOLOGY_DECISION_MATRIX.md). |
| BLOCKED | Prerrequisito identificado impide ejecutar o verificar la capacidad. | Evaluación de un LLM real mientras falten selección, autorización y protocolo de medición. |

## Profundidad tecnológica

| Nivel | Evidencia esperada | Selección aprobada |
| --- | --- | --- |
| Deep · núcleo | Casos por riesgo, variantes de fallo, CI y evidencia reconciliada. | Playwright, TypeScript, JavaScript, Playwright API, SQL, PostgreSQL, k6, Docker, GitHub Actions, Allure y axe-core. |
| Applied · competencia | Un caso reproducible con variación negativa, oráculo y recibo. | Java, Maven, Selenium, JUnit, REST Assured, Python, Pytest, Appium Android, Cypress, Postman/Newman, JMeter, Pact y Testcontainers. |
| Exploration · comparación | Caso limitado, hipótesis medible y decisión registrada. | WebdriverIO, Vitest y Lighthouse. LangGraph es el candidato a PoC. Promptfoo y el stack local OpenTelemetry, Prometheus y Grafana quedan sujetos a casos y fases aprobados. |

[Arquitectura objetivo](ARCHITECTURE.md) · [Gobernanza](QUALITY_POLICY.md) · [Roadmap oficial](ROADMAP.md) · [Alcance aprobado de fase 02](../market-intelligence/PORTFOLIO_STACK_PROPOSAL.md)

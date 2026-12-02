# Arquitectura agéntica observada

## Baseline versionado

El commit auditado contiene 13 definiciones Markdown y 10 skills metodológicas. `AGENTS.md` orienta a un asistente externo en Shift-Left, diseño, ejecución e investigación. La existencia de esas instrucciones no demuestra que un host configure los roles, delegue tareas o invoque herramientas con sus identidades. Los scripts npm y GitHub Actions sí ejecutan las herramientas de QA por su cuenta.

```mermaid
flowchart LR
  User[Historia, cambio o fallo] --> Host[Humano o asistente externo]
  Host -. lee .-> Orchestrator[Rol QA Orchestrator]
  Orchestrator -. flujo sugerido .-> Roles[12 roles especialistas]
  Roles -. guía metodológica .-> Skills[10 skills Markdown]
  Host --> Commands[npm o GitHub Actions]
  Commands --> Runners[Node, Playwright, PostgreSQL y k6]
  Runners --> App[Servidor de reembolsos]
  App -. modo opt-in .-> Provider[Proveedor determinista simulado]
  Runners --> Evidence[JSON, Allure y Pages]
  Roles -. capacidad ausente en el SHA .-> Missing[Runtime, estado, aprobaciones y evaluación agéntica]
  classDef runnable fill:#d8f3dc,stroke:#287044,color:#162419
  classDef declared fill:#dceaff,stroke:#315691,color:#12203a
  classDef simulated fill:#fff1ce,stroke:#8a5b00,color:#332300
  classDef pending fill:#f0edf1,stroke:#6d6371,color:#2e2631,stroke-dasharray:5 4
  class Commands,Runners,App,Evidence runnable
  class Orchestrator,Roles,Skills declared
  class Provider simulated
  class Missing pending
```

| Rol declarativo | Entrada → salida | Dependencia y práctica asociada |
| --- | --- | --- |
| [QA Orchestrator](../../agents/qa-orchestrator.md) | Objetivo, restricciones y hallazgos → síntesis, límites y próximos pasos | Decide ruta; requisitos, riesgos y diseño preceden a implementación; fallos observados originan investigación |
| [Requirements](../../agents/requirements-agent.md) | Historia/criterios → reglas, ambigüedades, preguntas e impacto | `requirement-analysis`; las decisiones de producto siguen abiertas |
| [Risk](../../agents/risk-agent.md) | Requisitos y gaps → riesgos priorizados, impacto y mitigación | `risk-analysis`; alimenta el diseño |
| [Test Design](../../agents/test-design-agent.md) | Riesgos y requisitos → escenarios, prioridad y trazabilidad | `test-design`; salida de diseño antes de automatización |
| [Automation](../../agents/automation-agent.md) | Escenarios claros y repo → candidatos, código Playwright y resultados si se autoriza | `playwright-testing`; fixtures y cobertura existentes |
| [API](../../agents/api-agent.md) | Contrato HTTP y requisitos → escenarios y evidencia de respuesta/estado | `api-testing`; Playwright HTTP y revisión de efectos |
| [UI Automation](../../agents/ui-automation-agent.md) | Flujo y estado esperado → pruebas y evidencia de navegador | `playwright-testing`; fixtures, locators y reportes |
| [Accessibility](../../agents/accessibility-agent.md) | Interfaz y alcance → barreras, cobertura automatizable y manual | Revisión de UI, teclado y axe; sin skill exclusiva |
| [Data Integrity](../../agents/data-integrity-agent.md) | Contrato de datos y DB aislada → reconciliación y comprobación de invariantes | `data-validation`; SQL y Playwright |
| [Security](../../agents/security-agent.md) | Límites de confianza y alcance → pruebas defensivas y riesgo residual | `security-testing`; HTTP y observación de estado |
| [Performance](../../agents/performance-agent.md) | Carga, objetivo y runner → perfil, umbrales y métricas | `performance-testing`; k6 y alcance de demo |
| [PR Analysis](../../agents/pr-analysis-agent.md) | Diff y contexto → impacto, riesgos y regresión | Diff, requisitos y pruebas existentes; sin skill exclusiva |
| [Failure Analysis](../../agents/failure-analysis-agent.md) | Fallo observado y artefactos → causa, incertidumbre y decisión de reporte | `failure-investigation`, `bug-reporting`; evidencia, reruns y comparación con requisitos |

Las prácticas proceden de [skills/](../../skills/) y de las instrucciones de los roles. Los retornos esperados se expresan como texto (alcance, prioridad, evidencia, incógnitas y próximos pasos). Routing y delegación son `DECLARATIVE_ONLY`. Comunicación estructurada, estado compartido y persistido, validación de contrato agéntico, gestión de errores/reintentos por agente, aprobaciones, permisos y presupuestos de agente, trazas y evaluación son `NOT_IMPLEMENTED` en el SHA. Los workers, retries, gates y reportes de pruebas pertenecen al harness de pruebas existente. Tampoco hay inferencia LLM versionada en el SHA.

## Runtime local anterior a la auditoría

Este anexo referencia rutas observadas en el árbol local que no forman parte del commit. Los nombres se muestran como código porque son archivos sin seguimiento. Se inspeccionaron el código, los tests y la descripción del caso de estudio. La validación offline de este código se registra por separado en [validación](BASELINE_VALIDATION.md).

| Capacidad local | Estado y evidencia |
| --- | --- |
| CLI | `IMPLEMENTED_NOT_VERIFIED` en esta entrega. `runtime/cli.ts` expone inicio, estado, registro, reanudación y decisión. |
| Roles y routing | `IMPLEMENTED_AND_VERIFIED` en los casos offline de `runtime-tests/runtime.test.ts`. `engine.ts` crea un DAG acotado. Requirements, Risk y Test Design analizan el objetivo, API y Security tienen asignados checks específicos, Failure Analysis recibe fallos y el orchestrator programa tareas. |
| Estado, contratos y evaluación | `IMPLEMENTED_AND_VERIFIED` en casos offline de `contracts.ts`, `evaluation.ts`, `engine.ts` y `storage.ts`. JSON de run/tareas/eventos con checkpoint atómico, bloqueo local y hashes de evidencia; validación de formas y referencias; el control narrativo es lexical y la persistencia está bajo un operador local. |
| Catálogo y permisos | `IMPLEMENTED_AND_VERIFIED` para límites offline. `registry.ts` registra roles, cinco herramientas y diez skills marcadas como metodología. Valida rutas y permisos por rol. El motor puede leer referencias permitidas, lanzar Playwright refund/security, solicitar análisis externo o registrar una propuesta sin editar la fuente. El check offline del contrato no equivale por sí solo a un recibo de ejecución de esos procesos. |
| Reintentos, recursos y aprobación | `IMPLEMENTED_AND_VERIFIED` en casos offline. Códigos de error, plazos, watchdog, concurrencia, profundidad, tareas, intentos y bytes de contexto tienen límites. La aprobación liga una decisión a alcance/expiración. El actor del CLI es texto del operador; no hay autenticación ni presupuesto monetario consolidado. |
| Inyección de fallos y trazas | `SIMULATED` en las pruebas con hooks y transporte de modelo simulado. El motor genera eventos y resúmenes locales; no se verificó exportación a un sistema de observabilidad. |
| Inferencia real | `BLOCKED` para verificación en esta entrega. El adaptador HTTP para OpenAI existe y exige opt-in, configuración y aprobación. Se ejercitó con transporte simulado, sin credenciales ni llamadas a un LLM. No existe una selección multiproveedor. |

Las salidas preexistentes de `docs/evidence/agentic-case-study/` pertenecen a sus propias corridas y condiciones. No se reutilizaron como evidencia nueva del baseline ni se incorporaron a la entrega.

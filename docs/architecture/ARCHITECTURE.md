# Arquitectura objetivo

El baseline versionado ejecuta la app de reembolsos en Node sobre loopback, con store en memoria o PostgreSQL y proveedor de reembolsos simulado habilitado explícitamente. Playwright, Node y k6 producen evidencia. Los roles y skills son declarativos. El pipeline agrega Evidence Pack v2 y genera Allure. El diseño de esta fase introduce fronteras lógicas y contratos para capacidades futuras. [Servidor](../../app/server.mjs) · [Evidence Pack v2](../../evidence/README.md) · [Estado observado](PROJECT_CHARTER.md#estado-de-las-capacidades)

**Los agentes razonan y proponen. El harness autoriza, controla y verifica el cumplimiento de las reglas.** Los especialistas pueden interpretar requisitos, identificar riesgos, diseñar escenarios, sugerir herramientas e investigar evidencia. La autoridad de permisos, rutas, presupuesto, versiones de política, aprobaciones y veredictos se ejerce fuera de los agentes. Un agente no puede cambiar sus criterios, aprobar excepciones ni acreditar evidencia incompleta.

## Componentes y flujos

```mermaid
flowchart LR
  subgraph UserZone["B1 · Operador y entradas sin confianza"]
    User["Historia, alcance y aprobación humana"]
  end
  subgraph Control["B2 · Control y persistencia restringidos"]
    Harness["Harness Control Plane"]
    Memory["Estado, historial y referencias de evidencia"]
  end
  subgraph Proposal["B3 · Propuestas de agentes y modelos"]
    Runtime["Agent Runtime y skills"]
    Provider["Puerto de modelo y mock"]
  end
  subgraph Sandbox["B4 · Ejecución local aislada"]
    Tools["Tool Registry y adaptadores"]
    Product["Product Under Test"]
  end
  subgraph Verify["B5 · Verificación y publicación"]
    Audit["Lab Quality Assurance independiente"]
    Views["Dashboard futuro y Allure vigente"]
  end
  User --> Harness
  Harness -->|proyección mínima| Runtime
  Runtime --> Provider
  Runtime -->|propuesta validada| Harness
  Harness -->|invocación autorizada| Tools
  Tools --> Product
  Tools -->|recibos y artefactos| Memory
  Harness --> Memory
  Memory -->|lectura trazable| Audit
  Audit -->|veredicto y hallazgos| Harness
  Audit -->|lectura sanitizada| Views
```

| Frontera | Responsabilidad y dependencias |
| --- | --- |
| Product Under Test | Web/API y persistencia actuales, simulador actual y superficie Android futura. Los runners usan una instancia descartable autorizada. El producto desconoce agentes y contratos de gobierno. |
| Harness Control Plane | Aplica políticas versionadas, permisos, rutas, estado, reservas de presupuesto, timeouts, reintentos, cancelación, checkpoints, recuperación y aprobación humana. Consume contratos, con un escritor transaccional local para estado y decisiones. |
| Agent Runtime | Ejecuta roles y proyecta el contexto mínimo. Orquestador propone orden y especialistas devuelven resultados tipados. Las skills orientan metodología. El modelo se invoca mediante puerto sujeto a política. |
| Tool Registry | Traduce capacidades explícitas a adaptadores multi-stack. Revalida esquemas y permisos efectivos en el límite de ejecución. Aísla procesos y registra recibos. |
| Memory & Evidence | Conserva estado de trabajo, historial, conocimiento curado y artefactos. Los productores escriben mediante interfaces acotadas. Evidencia y estado se correlacionan por identificadores, no por texto de logs. |
| Independent Lab Quality Assurance | Lee evidencia y versiones, ejecuta validadores independientes y emite veredictos. La política aplica gates deterministas. El equipo responsable decide excepciones y publicación dentro del proceso de desarrollo. |
| Presentation & Observability | Proyecciones de lectura para dashboard, Allure, métricas, logs y trazas. Los veredictos y artefactos originales conservan autoridad. Las señales del producto y del harness tienen ámbitos distintos. |

La primera implementación puede operar en un proceso de control local y adaptadores en procesos aislados. Cada flecha hacia una zona menos confiable exige esquema, alcance y procedencia. El registro de decisión vuelve al estado por validación del harness. La separación facilita probar límites sin microservicios, brokers, Kubernetes ni dependencias distribuidas. Cualquier cambio requiere un caso reproducible y decisión revisada. [Comunicación](AGENT_COMMUNICATION.md) · [Fronteras y permisos](SECURITY_AND_THREAT_MODEL.md)

## Contexto y memoria

| Capa | Escritura y acceso | Vigencia, retención y eliminación |
| --- | --- | --- |
| Working Memory | Harness controla el estado de la corrida. Cada rol recibe una proyección con campos y referencias permitidos. | Se conserva durante ejecución y recuperación. Caduca al cerrar la ventana de reanudación aprobada. |
| Episodic Memory | Eventos y decisiones sanitizados, anexados por el control plane y leídos por auditoría. | Se conserva por la política versionada de corrida. Al vencer, eliminar contenido y registrar una marca de eliminación sin datos sensibles. |
| Knowledge Base | Fuentes versionadas y curadas por responsable humano, con autoría, fecha, alcance y fuente. | Marcar reemplazo o caducidad y excluir material vencido de nuevas tareas. Las versiones citadas quedan resolubles mientras la política de evidencia lo permita. |
| Evidence Store | Recibos y artefactos identificados por hash, con acceso separado a internos y sanitizados. | Respetar la retención del artefacto original. Una referencia vencida informa evidencia no disponible y no acredita un gate nuevo. |

Las proyecciones aplican límites de tamaño y permisos antes de entregar contexto. Cada entrada distingue hecho con fuente, inferencia con incertidumbre o propuesta. Solo una decisión explícita de la autoridad de producto confirma un requisito. Material externo al dominio, salidas sin validar y conclusiones de otras corridas permanecen datos sin autoridad. Los períodos y responsables quedan en política explícita de 03–04 antes de persistir datos. La PoC usa datos sintéticos y retención local acotada. No se requiere recuperación vectorial ni RAG. [ADR-006](adr/ADR-006.md)

## Puerto de modelo

La solicitud conceptual identifica proveedor lógico y modelo, mensajes proyectados, esquema de salida, capacidades consultables, deadline, señal de cancelación y presupuesto reservado. La respuesta aporta salida estructurada o error tipado, versión declarada, uso observado con unidad y fuente, y propuestas de tool calls. El modelo jamás ejecuta herramientas. El harness valida salida, decide autorización y registra uso. Un dato de uso faltante queda desconocido.

Los errores distinguen contrato inválido, cancelación, agotamiento, indisponibilidad transitoria y fallo terminal. Los reintentos solo se habilitan por política para errores transitorios dentro del saldo y deadline. Se exige nueva reserva y se registra cada intento. Fallback requiere autorización previa, compatibilidad de esquema, límites equivalentes y atribución al modelo realmente usado. El mock determinista usa respuestas versionadas por caso y permite fallos controlados de timeout, formato y disponibilidad.

La validación de infraestructura confirma routing y límites. El comportamiento simulado prueba transiciones bajo entradas conocidas. Una evaluación real de modelo exige dataset, ejecución real, condiciones y autorización propias. [ADR-004](adr/ADR-004.md) · [Evaluación](QUALITY_POLICY.md)

## PoC fase 06

Un workflow analiza un cambio de reembolsos, deriva riesgo y selecciona un check local de alcance aprobado. Se comparan LangGraph.js/TypeScript y LangGraph/Python con el mismo contrato, dataset, mock, herramienta de semántica equivalente y oráculo determinista de fase 05. La comparación cubre contratos tipados interoperables, persistencia/checkpointing, reinicio, HITL, permisos, efecto único verificable, observabilidad y costo de integración. Se usa el mismo host, presupuesto, escenario y backend comparable cuando sea viable. Se registran al menos tres corridas por runtime con arranque, latencia, CPU/memoria y costo de mantenimiento estimado con supuestos.

Casos obligatorios: ruta esperada y estado compartido, mensaje inválido, acción denegada, aprobación acotada, expiración, reinicio antes y después de efecto, reconciliación sin duplicado, correlación completa y límite de recursos. Si falta equivalencia o falla un gate crítico, la decisión queda pendiente. La PoC usa el mínimo de control y adaptadores de 04–05. La memoria profunda, la evaluación semántica y la operación integrada pertenecen a 13–17. [ADR-011](adr/ADR-011.md) · [Comparación aprobada para la PoC](../market-intelligence/PORTFOLIO_STACK_PROPOSAL.md#decisión-pendiente-de-runtime)

[Contratos](CONTRACT_SPECIFICATIONS.md) · [Política de calidad](QUALITY_POLICY.md) · [Dashboard](DASHBOARD_SPECIFICATION.md)

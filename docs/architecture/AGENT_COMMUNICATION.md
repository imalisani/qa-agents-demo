# Comunicación entre agentes

**Shared State with Controlled Routing.** El harness es el único escritor físico. Cada productor entrega un resultado tipado y solo el propietario lógico puede proponer cambios en sus campos. El router aplica el grafo versionado, valida transiciones contra estado y alcance, y proyecta los campos estrictamente necesarios. Los especialistas carecen de canal peer-to-peer libre. Los handoffs se registran con correlación y causa. [Contrato](CONTRACT_SPECIFICATIONS.md#agent-message--handoff) · [ADR-001](adr/ADR-001.md)

## Responsabilidades

Se inspeccionaron los [13 roles](../../agents/) y las [10 skills](../../skills/) versionados. El [inventario de baseline](../baseline/AGENT_ARCHITECTURE_AS_IS.md#baseline-versionado) conserva la correspondencia de entradas, salidas y método. El siguiente diseño asigna resultados sin crear agentes adicionales para reintentos, routing o control de permisos.

| Propietario lógico | Resultado medible y consumidor |
| --- | --- |
| QA Orchestrator | Plan ordenado y síntesis con enlaces. El harness valida dependencias y autoriza ruta. |
| Requirements | Reglas candidatas, fuentes, preguntas y ambigüedades. Risk y Test Design leen el subconjunto aplicable. Producto resuelve reglas disputadas. |
| Risk | Registro de riesgos con prioridad, impacto y referencias. Test Design selecciona cobertura. |
| Test Design | IDs de escenarios, oráculos y prioridad. Automation y especialistas reciben solo casos asignados. |
| Automation | Selección y viabilidad automatizable por ID, incluidos gaps. Los especialistas conservan la evidencia de sus superficies. |
| API · UI Automation · Accessibility | API propone checks de contrato HTTP, UI los de comportamiento visible, Accessibility los de barreras. Cada uno entrega referencias por escenario y ámbito. El mismo caso mantiene un ID lógico común. |
| Data Integrity · Security · Performance | Invariantes de persistencia, controles defensivos y resultados de workload respectivamente. Los tres aportan oráculos medibles y procedencia del adaptador. |
| PR Analysis | Impacto de un diff versionado y riesgos de regresión. Alimenta Requirements y Risk cuando el origen es un cambio. |
| Failure Analysis | Clasificación del fallo con hipótesis, evidencia, incertidumbre y reproducción autorizada. Consume recibos y entrega recomendación para QA. |
| Lab Quality Auditor, propuesto | Veredicto y hallazgos del laboratorio con prueba reproducible. Pertenece a Lab QA y no depende del Orchestrator. Se inicia como función de revisión independiente en 05. |

Los métodos existentes cubren análisis de requisitos y riesgos, diseño, Playwright, API, datos, seguridad, performance, investigación de fallos y reporte de bugs. Cada skill se versiona como guía. Su uso carece de autoridad para mutar estado, invocar procesos o cambiar el resultado observado.

## Secuencia y estados

```mermaid
sequenceDiagram
  participant H as Harness
  participant R as Requirements
  participant A as Analista especialista
  participant U as Responsable humano
  participant T as Adaptador local
  participant Q as Lab QA
  H->>R: Proyecta historia y alcance autorizado
  R-->>H: Resultado tipado con fuente y ambigüedad
  H->>A: Handoff de riesgo y check con correlación
  A-->>H: Propuesta de capacidad
  alt Falta una regla o se requiere aprobación
    H->>U: Solicita decisión de negocio o aprobación de efecto
    U-->>H: Decisión autenticada y acotada
    H->>H: Valida autoridad, revisión, vigencia y alcance
  end
  alt Política habilita la acción
    H->>T: Invocación autorizada y presupuesto reservado
    T-->>H: Recibo o efecto incierto
    H->>Q: Referencias verificables
    Q-->>H: Veredicto independiente
  else Denegación o insuficiencia
    H->>H: Registra bloqueo y finaliza alcance afectado
  end
```

```mermaid
stateDiagram-v2
  [*] --> CREATED
  CREATED --> VALIDATING
  VALIDATING --> READY
  VALIDATING --> BLOCKED
  READY --> WAITING_APPROVAL
  READY --> RUNNING
  WAITING_APPROVAL --> READY: decisión válida
  WAITING_APPROVAL --> BLOCKED: vencimiento o rechazo
  RUNNING --> WAITING_APPROVAL: nueva decisión requerida
  RUNNING --> RECOVERING: interrupción o efecto incierto
  RECOVERING --> READY: efecto reconciliado, ruta autorizada
  RECOVERING --> BLOCKED: estado inconcluso
  RUNNING --> VERIFYING
  VERIFYING --> COMPLETED: proceso cerrado y veredicto registrado
  VERIFYING --> BLOCKED: evidencia requerida ausente
  RUNNING --> FAILED: fallo de control terminal
  READY --> CANCELLED
  WAITING_APPROVAL --> CANCELLED
  RUNNING --> CANCELLED: detención confirmada
  RECOVERING --> CANCELLED: detención y efectos reconciliados
```

Las ramas terminales no se reabren. Un nuevo intento operativo referencia la corrida y conserva el historial. Una cancelación con efecto incierto pasa por recuperación. Los checkpoints persisten revisión y versiones. Cada evento aprobado coteja versión esperada e identidad, y el commit de estado agrega evento y revisión en la misma transacción. El plan de transición es acíclico para el trabajo lógico. Bucles de espera, recuperación y reintento tienen contador y deadline. La política fija profundidad de delegación, tareas, intentos, concurrencia y presupuesto. Los roles no delegan fuera del grafo. Al agotar límites, el harness termina o bloquea y registra por qué.

## Concurrencia y vías de fallo

| Situación | Comportamiento |
| --- | --- |
| Resultado inválido | Rechazar esquema y conservar motivo y referencia segura. Reintentar solo si la política clasifica el fallo como recuperable. |
| Discrepancia | Guardar alternativas con fuentes. El oráculo resuelve hechos comprobables. El responsable humano resuelve ambigüedades de negocio. |
| Evidencia faltante | Marcar alcance incompleto y bloquear gates requeridos. |
| Sin respuesta | Aplicar deadline, cancelar y comprobar cierre del proceso. Reintentar solo con presupuesto y reconciliación previa si hubo efecto posible. |
| Duplicado | Misma identidad y digest devuelven confirmación anterior. Digest distinto causa conflicto y cuarentena. |
| Transición o campo no autorizados | Rechazar sin mutar estado y registrar regla, actor y revisión. |
| Resultados paralelos | Acumular por task y productor en un orden estable. Aceptar merge de campos disjuntos con precondiciones válidas. Cambios competidores requieren releer/validar. El merge jamás sobrescribe una decisión aprobada. |
| Concurrencia de workers | Compare-and-swap protege revisión. Una única reserva por clave de efecto protege el despacho. Cualquier estado ambiguo requiere reconciliación antes de volver a lanzar. |

[Recuperación y fronteras](SECURITY_AND_THREAT_MODEL.md) · [Política de evaluación](QUALITY_POLICY.md)

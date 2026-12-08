# Especificaciones conceptuales de contratos

Seis contratos JSON interoperables para TypeScript, Python y Java. Fase 04 materializará esquemas, ejemplos dorados y adaptadores iniciales. Los ejemplos de este documento son **ilustrativos** y no acreditan ejecuciones.

## Formato común

- `schemaVersion` es un entero de versión de contrato, distinto de la versión de productor y del v2 vigente. Todos los campos listados como obligatorios están presentes. Los campos opcionales solo se omiten bajo su condición explícita. No se presupone semántica de valores nulos. IDs opacos de texto acotado, timestamps UTC RFC 3339 y duraciones enteras no negativas en ms. Contadores e importes menores son enteros seguros para JSON/JavaScript. Métricas decimales son texto decimal con unidad y escala explícitas.
- `workflowId` identifica la definición versionada, `runId` la instancia y `taskId` el trabajo lógico dentro de la instancia. `correlationId` enlaza un flujo o subflujo y `causationId` indica el evento inmediato anterior. El primer evento omite causa y registra origen. Toda referencia se valida por tipo, corrida y alcance, con excepción expresa para artefactos externos de solo lectura autorizados y versionados.
- Los consumidores negocian versiones soportadas antes de ejecutar. Cambios aditivos requieren campos opcionales dentro de una extensión explícitamente negociada. Cualquier cambio de significado, campo obligatorio o estado requiere versión nueva y corpus de compatibilidad. Un contrato desconocido o ambiguo se rechaza y registra como evidencia inválida. Las extensiones desconocidas jamás relajan permisos ni gates.
- Los fingerprints y digests se calculan sobre una representación canónica aprobada en 04. Los hashes de artefactos son SHA-256 de sus bytes. Las referencias son identificadores validados, nunca rutas de libre elección. Un manifiesto liga tamaño, tipo, posición y hash. Se valida longitud, unicidad y alcance antes de persistir.

## Workflow State

| Obligatorios | Consumo e invariantes |
| --- | --- |
| `schemaVersion, workflowId, runId, taskId, revision, status, objective, scope` | Harness y auditor. `revision` crece por commit de estado con compare-and-swap. El objetivo y alcance provienen del operador. Cada tarea referencia el run y la versión del flujo. |
| `confirmedRequirements, ambiguities, risks, evidenceRefs, decisions, approvals, budget, policyVersions, checkpointRefs` | Proyecciones para roles y dashboard. Colecciones vacías explícitas. Requisitos confirmados ligan fuente y decisión, riesgos ligan requisito o ambigüedad. `budget` establece límites, reservas y consumo por unidad. `policyVersions` fija routing, permisos, calidad y datos. Checkpoints referencian revisión y versiones. |

Ejemplo de una tarea suspendida ante una ambigüedad de negocio.

```json
{"schemaVersion":1,"workflowId":"refund-qa@1","runId":"run-01","taskId":"task-req","revision":3,"status":"WAITING_APPROVAL","objective":"Verificar el contrato de reembolsos","scope":{"environmentRef":"refund-local-fixture"},"confirmedRequirements":[],"ambiguities":[{"id":"amb-01","status":"OPEN","sourceRef":"story-01"}],"risks":[],"evidenceRefs":[],"decisions":[],"approvals":[],"budget":{"wallMs":{"limit":10000,"reserved":0,"used":350}},"policyVersions":{"routing":"r1","permissions":"p1","quality":"q1","data":"d1"},"checkpointRefs":["cp-03"]}
```

## Agent Message / Handoff

| Obligatorios | Condicionales y consumidores |
| --- | --- |
| `schemaVersion, messageId, runId, taskId, correlationId, producer, recipientCapability, messageType, payload, evidenceRefs, attempt, timestamp, validationStatus` | Router valida payload por tipo y escribe el estado de validación. El productor se asigna desde la identidad del proceso. `causationId` se exige después del evento raíz. Tipos iniciales `ANALYSIS_RESULT, TOOL_PROPOSAL, HANDOFF`. Deduplicar por run y message ID, y rechazar la misma identidad con contenido diferente. |

```json
{"schemaVersion":1,"messageId":"msg-02","runId":"run-01","taskId":"task-req","correlationId":"corr-01","causationId":"evt-01","producer":"requirements","recipientCapability":"assess-risk","messageType":"HANDOFF","payload":{"ambiguityIds":["amb-01"]},"evidenceRefs":[],"attempt":1,"timestamp":"2026-12-07T12:00:00Z","validationStatus":"ACCEPTED"}
```

## Tool Invocation

| Obligatorios | Condicionales y consumidores |
| --- | --- |
| `schemaVersion, invocationId, runId, taskId, correlationId, toolId, toolVersion, capability, input, scope, requiredPermissions, authorizationRef, timeoutMs, resourceLimits, idempotencyKey, expectedOutputContract, attempt` | Harness crea y adaptador consume. Autorización referencia principal, alcance, revisión de política, vencimiento y eventual aprobación. El adaptador resuelve permisos desde registry y política, valida el input tipado y compara la autorización efectiva. Cada intento tiene nuevo invocation ID. La clave idempotente se mantiene para un mismo efecto lógico y un fingerprint distinto exige una nueva decisión de autorización. |

```json
{"schemaVersion":1,"invocationId":"inv-01","runId":"run-01","taskId":"task-check","correlationId":"corr-01","toolId":"refund-check","toolVersion":"1","capability":"inspect-refund","input":{"orderRef":"order-fixture"},"scope":{"environmentRef":"refund-local-fixture"},"requiredPermissions":["READ_ONLY"],"authorizationRef":"auth-01","timeoutMs":3000,"resourceLimits":{"memoryBytes":67108864},"idempotencyKey":"effect-01","expectedOutputContract":"refund-check@1","attempt":1}
```

## Execution Receipt

| Obligatorios | Condicionales y consumidores |
| --- | --- |
| `schemaVersion, receiptId, runId, invocationId, producer, commitSha, environmentRef, attempt, recordedAt, executionStatus, resultSummary, artifacts, mode, dataClass, limitations` | El productor que registra puede ser el harness o el adaptador, identificado con ID y versión. El auditor verifica y el dashboard proyecta. La fila por caso exige `logicalScenarioId` y `runnerTestId`. Una decisión previa al lanzamiento carece de identidad de runner. `startedAt` se exige si se observó el inicio y `endedAt` si se observó el fin. `exitCode` es obligatorio si se observó salida de proceso. Las ausencias por efecto incierto se justifican en `limitations`. Cada artefacto aporta ref, SHA-256, tamaño y tipo. |

`mode=REAL_EXECUTION` acredita que el software indicado corrió. `dataClass=SYNTHETIC` indica fixtures sintéticos, aunque la ejecución sea real. `mode=SIMULATED_EXECUTION` indica un stand-in para la herramienta o el modelo evaluado. Una suite real contra un proveedor simulado conserva modo real respecto de la suite y delimita la dependencia simulada. Para resultados múltiples, se conserva identidad por caso y la relación con el recibo de la suite. Un rechazo previo al lanzamiento registra `DENIED` con `mode=NOT_DISPATCHED` y cero casos ejecutados. Para un alcance sin datos se registra `dataClass=NOT_APPLICABLE`. Un lanzamiento con efecto incierto conserva los datos observados hasta reconciliar y usa `EFFECT_UNKNOWN`.

El harness reserva el `invocationId` antes de decidir. Si deniega, el ID resuelve al evento de decisión con tarea, política, alcance, correlación y motivo. Solo si autoriza emite el sobre Tool Invocation ejecutable con `authorizationRef`.

```json
{"schemaVersion":1,"receiptId":"rcpt-01","runId":"run-01","invocationId":"inv-01","producer":{"id":"refund-check","version":"1"},"commitSha":"1111111111111111111111111111111111111111","environmentRef":"refund-local-fixture","logicalScenarioId":"refund-state","runnerTestId":"playwright:refund-state","attempt":1,"recordedAt":"2026-12-07T12:01:02Z","startedAt":"2026-12-07T12:01:00Z","endedAt":"2026-12-07T12:01:01Z","executionStatus":"COMPLETED","exitCode":0,"resultSummary":{"caseStatus":"PASSED","suiteRef":"suite-api"},"artifacts":[{"ref":"artifact-01","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","bytes":520,"mediaType":"application/json"}],"mode":"REAL_EXECUTION","dataClass":"SYNTHETIC","limitations":[]}
```

Un segundo ejemplo ilustra una denegación previa al despacho.

```json
{"schemaVersion":1,"receiptId":"rcpt-02","runId":"run-01","invocationId":"inv-02","producer":{"id":"harness","version":"1"},"commitSha":"1111111111111111111111111111111111111111","environmentRef":"refund-local-fixture","attempt":1,"recordedAt":"2026-12-07T12:02:00Z","executionStatus":"DENIED","resultSummary":{"executedCases":0},"artifacts":[],"mode":"NOT_DISPATCHED","dataClass":"NOT_APPLICABLE","limitations":["Despacho fuera del alcance autorizado"]}
```

## Human Approval

| Obligatorios | Condicionales y consumidores |
| --- | --- |
| `schemaVersion, approvalId, runId, taskId, authorizedScope, actionFingerprint, authorizedIdentity, approvedBy, issuedAt, expiresAt, status, conditions, consumptionLog` | El canal autentica a `approvedBy` y verifica que tenga competencia sobre el alcance. `authorizedIdentity` identifica al principal habilitado a despachar. `revocation` es obligatoria al revocar, con actor, fecha y motivo. Si falta la decisión se registra solicitud, separada del grant. El grant se gasta una vez con reserva de efecto y vence antes del despacho si llega su deadline. El log registra invocation ID, efecto y fecha. Una reanudación solo consulta el efecto ya reservado hasta reconciliar. |

```json
{"schemaVersion":1,"approvalId":"approval-01","runId":"run-01","taskId":"task-check","authorizedScope":{"environmentRef":"refund-local-fixture"},"actionFingerprint":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","authorizedIdentity":"harness/refund-runner","approvedBy":"demo-operator/qa-owner","issuedAt":"2026-12-07T12:00:00Z","expiresAt":"2026-12-07T12:05:00Z","status":"APPROVED","conditions":{"maxUses":1},"consumptionLog":[]}
```

## Evaluation Result

| Obligatorios | Condicionales y consumidores |
| --- | --- |
| `schemaVersion, evaluationId, runId, datasetVersion, evaluatorVersion, targetRef, expected, observed, metric, verdict, evidenceRefs, uncertainty, limitations` | Evaluador independiente y dashboard. `metric` identifica definición, unidad, escala y población. `score` solo si hay escala y observación válida. Registran incertidumbre y discrepancias. Todo veredicto crítico usa criterios deterministas y evidencia admisible. La evaluación semántica declara método y versión. |

```json
{"schemaVersion":1,"evaluationId":"eval-01","runId":"run-01","datasetVersion":"golden@1","evaluatorVersion":"lab-oracle@1","targetRef":"rcpt-01","expected":{"caseStatus":"PASSED"},"observed":{"caseStatus":"PASSED"},"metric":{"id":"expected-state-match","unit":"binary","scale":{"min":"0","max":"1"},"population":"target-case"},"score":"1","verdict":"PASS","evidenceRefs":["rcpt-01"],"uncertainty":"NONE_FOR_ORACLE","limitations":[]}
```

## Estados por entidad

| Entidad | Estados iniciales |
| --- | --- |
| Prueba | PASSED, FAILED, FLAKY, SKIPPED, NOT_RUN, INVALID_EVIDENCE |
| Suite | PASSED, FAILED, FLAKY, PARTIAL, BLOCKED, NOT_RUN, INVALID_EVIDENCE |
| Ejecución de herramienta | COMPLETED, FAILED, TIMED_OUT, CANCELLED, DENIED, EFFECT_UNKNOWN |
| Workflow | CREATED, VALIDATING, READY, WAITING_APPROVAL, RUNNING, RECOVERING, VERIFYING, COMPLETED, BLOCKED, FAILED, CANCELLED |
| Aprobación | APPROVED, DENIED, EXPIRED, REVOKED, CONSUMED |
| Evaluación | PASS, FAIL, INCONCLUSIVE, INVALID, NOT_RUN |
| Mensaje | PENDING, ACCEPTED, REJECTED, DUPLICATE |

`COMPLETED` en ejecución indica cierre observado, incluso si una prueba falla. `COMPLETED` de workflow indica cierre de proceso sin fallo del control plane. El veredicto se consulta por separado. `SKIPPED` es omisión declarada y `NOT_RUN` ausencia de ejecución. La reconciliación clasifica efectos inciertos antes de derivar un resultado.

## Evidencia multi-stack

```mermaid
flowchart LR
  Existing["Seis productores CI vigentes"] --> Pack["Evidence Pack v2"]
  Pack --> Allure["Allure y Pages verificadas"]
  Runners["Runners y evaluadores futuros"] --> Receipts["Recibos versionados separados"]
  Receipts --> Check["Validación y reconciliación"]
  Check --> Ledger["Proyección con procedencia"]
  Ledger --> Dashboard["Dashboard futuro"]
  Pack -->|solo lectura| Dashboard
```

| Productores previstos | Fuentes a normalizar |
| --- | --- |
| Playwright, Cypress, WebdriverIO | Reporte estructurado o JUnit y trazas/capturas vinculadas. |
| Java/JUnit, Selenium, REST Assured | XML JUnit y metadatos del adaptador JVM. |
| Postman/Newman | JSON/JUnit del CLI, salida y versión de la colección. |
| Python/Pytest, Appium | JUnit Pytest y datos de entorno/emulador autorizados. |
| k6, JMeter, Lighthouse | Resumen JSON k6, JTL JMeter y JSON Lighthouse con perfil y contexto. |
| Pact y Vitest | Resultado de verificación del proveedor y reporte Vitest estructurado. |
| Evaluadores de agentes | Evaluation Result, recibo asociado, dataset y versión del oráculo. |

El registro coteja productor, invocation ID, commit, entorno, intentos, hashes y estados. Una entrega repetida idéntica se deduplica. Identidad repetida con carga distinta, firma de esquema desconocida o falta de archivo se pone en cuarentena con razón. Un recibo esperado ausente deja el resultado incompleto. Una fase futura podrá aprobar un puente explícito. Hoy v2 conserva sus seis fuentes y el pipeline vigente.

Las métricas conservan dimensiones de validación de producto, laboratorio y evaluación agéntica. Cobertura funcional cuenta IDs lógicos distintos dentro del catálogo aplicable. Casos ejecutados deduplican por run, tecnología y test ID. Intentos distinguen cada invocation ID y estado. Un segundo runner incrementa ejecuciones por tecnología sin sumar cobertura lógica. Un reintento exitoso conserva el fallo previo y se clasifica flaky cuando el mismo caso verificado cambió de resultado en condiciones equivalentes. Los simulados se muestran con población separada de ejecución real. Los estados y métricas de v2 se leen con su semántica original. [Gobernanza](QUALITY_POLICY.md) · [Dashboard](DASHBOARD_SPECIFICATION.md)

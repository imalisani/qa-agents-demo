# Workflow and Routing

```mermaid
flowchart TD
  A[QA Orchestrator] --> B[Requirements]
  B --> C[Risk]
  C --> D[Test Design]
  D --> E[Policy]
  E --> F[LangGraph interrupt and local approval]
  F --> G[Prepare execution]
  G --> H[Execute fixed Foundation tool]
  H --> I[Reconcile local SQLite effect]
  I --> J[Terminate]
  B -. Ambiguity or provider failure .-> J
  C -. Contract or budget failure .-> J
  D -. Invalid proposal or route .-> J
  E -. Policy denial .-> J
  F -. Rejection or invalid approval .-> J
  G -. Missing authority .-> J
  H -. Failure or uncertain effect .-> J
```

Requirements separa el incremento confirmado del plazo ambiguo de reembolsos. Risk consume los IDs de esos requisitos y basa el riesgo en el incremento confirmado. Test Design consume ese riesgo y propone un caso y una herramienta concreta. El auditor contrasta los hashes del contexto recibido y la cadena de mensajes. El harness valida mensajes y estado interoperable con los contratos de Foundation. Los roles reciben subconjuntos del contexto y proponen valores. Los grafos y el plano de control aplican las transiciones autorizadas.

El cierre máximo de la PoC utiliza 14 pasos de control, cinco llamadas simuladas, una invocación, un reintento por fallo transitorio, 15 segundos de presupuesto activo y 4 KiB de contexto por rol. La aprobación usa una vigencia separada de cinco minutos. Existe un estado de rechazo, bloqueo, fallo, cancelación, presupuesto agotado y efecto incierto. Se conserva el diagnóstico hasta terminar.

El perfil de Lab QA lee las trazas y consulta una copia privada del checkpoint con el driver de su runtime. Verifica el thread, los padres, la revisión, la versión y el hash del estado. También consulta el ledger de efectos y coteja recibos de Foundation y bytes de los artefactos. [Oráculo versionado](../../harness-poc/fixtures/oracle.v1.json)

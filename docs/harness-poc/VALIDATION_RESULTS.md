# Validation Results

La [corrida de cierre de Entrega 05](https://github.com/imalisani/qa-agents-demo/actions/runs/48206399339) verificó los seis jobs de `main`, la publicación y el smoke de despliegue en `52514c073cf7dde26ddee6ed282694e497fb266d`. La PoC se desarrolla en un worktree separado desde ese SHA.

Los informes verificables se publican por plataforma y por corrida. El job LangGraph Harness PoC preserva `harness-poc-<platform>-<run>-<attempt>` con snapshots, recibos, resultados del corpus y SQLite. El perfil independiente produce `lab-harness-audit-<platform>-<run>-<attempt>` con casos, hallazgos, mutaciones y muestras. Los artefactos de producto, Lab QA y Foundation conservan sus namespaces.

El corpus de ambas variantes usa 28 casos que cubren handoffs, ambigüedad, propuestas no autorizadas, aprobación y replay, errores y presupuestos, interrupciones y checkpoints. El perfil muta ocho observaciones, incluidas omisión de handoff, transición indebida, acción sin aprobación, duplicación de efecto, incompatibilidad de checkpoint, recibo falso, evidencia incompleta y veredicto incoherente. El auditor devuelve `NO-GO` ante un caso obligatorio, evidencia o mutación sin comprobar.

Una ejecución manual de TypeScript quedó interrumpida en `WAITING_APPROVAL`. Tras la aceptación explícita de la propietaria, un nuevo proceso reanudó la solicitud para el mismo fingerprint y registró `MANUAL_LOCAL`, `COMPLETED`, suma 6 y un recibo. La evidencia de CI usa aprobaciones identificadas como fixtures.

Limitaciones del alcance: recibos sin firma, stores locales confiables, cuenta local compartida por quien inicia y aprueba, y efecto idempotente limitado a una fila sintética. La recuperación post efecto se valida para esta operación y este almacenamiento. Las respuestas del proveedor son simuladas y el contador es sintético.

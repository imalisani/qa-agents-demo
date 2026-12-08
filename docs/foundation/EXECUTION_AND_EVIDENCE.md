# Execution & Evidence

## Capacidad y límites

El registro expone `read-registry-summary` y `controlled-increment`. La primera lee un archivo fijo del repositorio y la segunda prueba operación determinista y fallos controlados. Ambas usan un worker versionado sin subprocessors o red. El gateway autoriza por capacidad, entorno, permiso e intento. Una entrada nueva que exija un control de host no implementado se deniega. Las capacidades operan con stdin JSON tipado, respuesta validada, proceso Node fijo sin shell y un directorio descartable bajo el worktree. Se limitan bytes de entrada, bytes acumulados de stdout y stderr, plazo y ordinal de intento. Se prueba cancelación y terminación del proceso directo. Una terminación no confirmada registra `EFFECT_UNKNOWN`.

El entorno del worker solo conserva la variable de sistema necesaria de Windows. La ejecución de runtimes Python y Java es una operación fija del operador y usa PATH para resolver binarios locales cuando no se indica uno absoluto. No hay comandos, rutas ni destinos elegidos por agentes. El host todavía carece de sandbox obligatorio para filesystem, red, cuotas de memoria/CPU o árboles de procesos arbitrarios. Los workers controlados son código de confianza sin procesos hijos. El ordinal de intento proviene del contexto del control plane y se valida en el gateway. El control durable de despachos y la reconciliación de efectos quedan pendientes. [ADR-007](../architecture/adr/ADR-007.md)

## Recibos

La corrida almacena recibos y artefactos en una carpeta aislada. La escritura comprueba contrato, autoridad de ejecución, identidad y SHA-256 de bytes observados. IDs de archivo acotados y creación exclusiva evitan reemplazar un archivo existente. Un recibo idéntico en la misma instancia espera a que se confirme la escritura previa y se deduplica. Una identidad repetida con cambios o una segunda identidad para una invocación ya registrada se rechaza. Este control es por instancia y carece de recuperación transaccional entre procesos.

La prueba ejecutada dentro de un proceso puede fallar y seguir produciendo evidencia válida. Un timeout, cancelación, fallo de infraestructura o efecto incierto carece de un resumen de éxito. Un rechazo registra `DENIED`/`NOT_DISPATCHED`, sin exit code ni timestamps de proceso. Un proceso que no pudo iniciar corresponde a `NOT_RUN`. La data sintética sigue siendo sintética aun cuando el proceso haya corrido realmente. El contexto del runner fija clase, modalidad y productor. Los artefactos se revisan contra el manifiesto al emitir el recibo.

El escritor local asume un worktree, un directorio descartable y productores confiables. No acredita aislamiento de otros procesos del usuario con permisos equivalentes. State Store, Clock, IDs, contrato, adaptadores, política y evidencia exponen interfaces mínimas. State Store carece de implementación durable. La comprobación de grants valida invariantes locales y queda separada de autenticar al aprobador, decidir concurrencia y persistir consumo.

## Integración con producto

Los recibos se conservan en `test-results/lab-foundation/`, con artefactos de CI independientes. El job de producto utiliza el agregador vigente y sus seis fuentes. Sus diagnósticos siguen disponibles aunque falle el laboratorio. Desplegar a Pages requiere el producto y la matriz del laboratorio aprobados. [Evidence Pack v2](../../evidence/README.md) · [Workflow](../../.github/workflows/publish-allure.yml)

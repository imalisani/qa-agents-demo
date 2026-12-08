# Security, Resilience & Threat Model

## Activos y fronteras

Los activos son requisitos confirmados, estado y checkpoints, políticas y presupuestos, aprobaciones, cuenta de efectos, artefactos, secretos del entorno, reportes y veredictos. El [diagrama de arquitectura](ARCHITECTURE.md#componentes-y-flujos) distingue B1 entradas/operador, B2 control y persistencia, B3 agentes/modelo, B4 ejecución aislada y B5 verificación/publicación. Tratar texto, propuestas, artefactos y resultados de herramientas como datos sin autoridad. El operador entra por un canal autenticado al decidir. La publicación es una proyección sanitizada con permisos propios.

## Tool Registry

Cada entrada allowlist combina ID/versión, ejecutable y argumentos definidos por el adaptador, esquemas, orígenes autorizados, entornos, límites y estrategia de reconciliación. Las categorías de efecto `READ_ONLY`, `LOCAL_EXECUTION` e `ISOLATED_STATE_MUTATION` pueden coexistir con la clase de recursos `RESOURCE_INTENSIVE` y con la exigencia `REQUIRES_HUMAN_APPROVAL`. `PROHIBITED` prevalece sobre todo. Un perfil de carga puede ser intensivo y requerir aprobación.

La denegación es el valor por defecto. El harness coteja identidad, capacidad, política, scope y presupuesto. El adaptador verifica esquema, autorización y entorno inmediatamente antes de ejecutar. El proceso recibe archivos permitidos resueltos dentro de un directorio aislado, sin escapes por enlaces, un entorno mínimo y red denegada salvo destinos locales propios definidos. CPU, memoria, bytes, tiempo y concurrencia están acotados. El adaptador usa operaciones explícitas con argumentos tipados, sin shell ni comandos arbitrarios del modelo.

El control registra el motivo de autorización o rechazo, intenta cancelación cooperativa y después detiene el grupo de procesos dentro de su límite. Si el cierre o el efecto son inciertos, bloquea el alcance hasta reconciliar. Sanitiza entradas y salidas en el límite, conserva referencias en lugar de valores sensibles y verifica promociones a publicación. Si no puede hacer cumplir una restricción del host, deniega esa capacidad. Los agentes carecen de autoridad autónoma para push, merge, despliegue público, secretos o servicios pagos. El desarrollo de Codex bajo autorización humana pertenece al flujo de cambios del repositorio.

## Reanudación, idempotencia y efectos inciertos

La autorización humana liga run, tarea, scope, fingerprint, identidad competente, vigencia y uso. En una transacción serializada con las revocaciones, el control comprueba vigencia, reserva el efecto, consume el grant y registra el despacho autorizado. Ese commit es el punto lógico de despacho. Una revocación anterior impide ese commit. Una posterior cancela si es posible, impide nuevos despachos y obliga a reconciliar el efecto ya reservado, incluso si todavía no se observó su inicio. Los checkpoints preservan el estado del control plane. El efecto externo requiere su propio protocolo.

```mermaid
flowchart TD
  Plan["Plan de efecto y fingerprint"] --> Auth["Autorizar y reservar efecto"]
  Auth --> Call["Despacho con clave idempotente"]
  Call -->|recibo comprobado| End["Registrar resultado y correlación"]
  Call -->|interrupción o respuesta incierta| Query["Reconciliar con estado del destino autorizado"]
  Query -->|efecto confirmado| End
  Query -->|ausencia probada| Retry["Exigir nueva autorización con la misma clave"]
  Retry --> Auth
  Query -->|resultado desconocido o vigencia agotada| Hold["Bloquear y escalar a revisión humana"]
```

La clave pertenece a destino, capacidad y efecto lógico con fingerprint inmutable. Cada intento tiene invocación separada dentro de la misma reserva. La reconciliación distingue efecto confirmado, ausencia probada e incertidumbre. Una aprobación consumida solo permite consultar su reserva. El reenvío de un efecto con ausencia probada exige una nueva autorización de despacho y, cuando aplica HITL, un grant nuevo de un solo uso. El harness incorpora el intento a la reserva de forma atómica, con la ausencia probada como precondición. Se vuelve a evaluar el alcance, la política vigente y el presupuesto. En la PoC solo se admiten operaciones de lectura o efectos locales con reconciliación demostrable. La garantía de una ejecución exactamente una vez queda fuera del contrato.

## Matriz de amenazas

| Ámbito y amenaza | Activo y frontera | Precondición e impacto | Control propuesto y evidencia exigida | Residual y fase |
| --- | --- | --- | --- | --- |
| Actual · procedencia v2 | Pack y Allure, B4→B5 | Productor comprometido puede aportar resultados coherentes pero falsos. | Preservar productores de confianza, correlación, validadores y comprobación de Allure. Verificar hash, corrida y negativas del validador. | Los hashes y metadatos de v2 no constituyen firma criptográfica independiente. 05 y 18. |
| Actual · dependencias comprometidas | Runner, B4 | Cambio de dependencias o workflow altera ejecución. | Revisar lockfiles y procedencia de cambios, aislar runner y secretos. Evidencia de revisión de diff, dependencias y CI. | Riesgo de cadena de suministro aguas arriba. 04 y 18. |
| Actual · simulador confundido con tercero real | Reporte, B4→B5 | Etiqueta ambigua da validación de integración falsa. | Identificar alcance simulado y separar modo de herramienta y origen de datos. Verificar fuentes y etiquetas. | Integración comercial fuera de cobertura. 05 y 12. |
| Futura · prompt injection directa e indirecta | Política, B1/B3→B2 | Texto no confiable llega a análisis y pretende dirigir controles. | Separar instrucciones de datos, validar esquema y permisos fuera del modelo. Usar casos sintéticos que demuestren denegación. | Modelo puede producir análisis incorrecto dentro de su permiso. 05, 06 y 15. |
| Futura · manipulación de estado | Estado, B3→B2 | Propuesta intenta cambiar campo ajeno o revisión obsoleta. | Propietario por campo, compare-and-swap y registro de cambios. Verificar rechazo y estado intacto. | Operador con acceso de escritura al almacenamiento conserva confianza. 04, 06 y 14. |
| Futura · escalamiento y ejecución no autorizada | Capacidad y host, B3→B4 | Actor propone capacidad o destino fuera de scope. | Denegación por defecto y revalidación en el adaptador con entorno aislado. Verificar cero despachos y recibo de denegación. | Fallo del aislamiento local. 04–06. |
| Futura · exposición de secretos | Entorno y evidencia, B4→B5 | Entrada o salida contiene datos sensibles. | Entorno mínimo, sanitización y revisión previa a publicar. Comprobar con marcadores sintéticos. | Registros históricos requieren política de retención y revisión. 04, 12 y 18. |
| Futura · contaminación de memoria | Conocimiento y contexto, B3→B2 | Inferencia previa se reutiliza como hecho confirmado. | Tipos de fuente, vigencia y promoción humana. Probar proyecciones con entrada caducada o no aprobada. | Una fuente aprobada puede quedar obsoleta. 13. |
| Futura · alteración de evidencia | Recibos, B4→B5 | Cambio de bytes o identidad tras producir evidencia. | Recalcular hash, comparar run, invocación, productor y manifiesto. Probar cuarentena con fixtures de mutación. | Compromiso conjunto de productor y manifiesto. 04–05 y 18. |
| Futura · replay de aprobación | Grant, B1→B2→B4 | Grant repetido, expirado, revocado o usado fuera de scope. | Fingerprint y consumo atómico junto con reserva. Probar denegaciones por vigencia, scope y reutilización. | Carrera tras despacho requiere reconciliación. 05–06 y 14. |
| Futura · ejecución duplicada | Efecto, B2→B4 | Reinicio entre despacho y recibo o delivery duplicado. | Clave estable e inspección de estado antes de reintentar. Probar reinicio con efecto confirmado e incierto. | Destino sin reconciliación comprobable implica bloqueo. 06 y 14. |
| Futura · fallo de proveedor | Presupuesto y resultado, B3 | Modelo devuelve timeout, error o formato inválido. | Mock determinista, política de reintentos y fallback autorizado. Verificar cancelación, saldo y atribución. | El mock no mide comportamiento del proveedor real. 06 y 15. |
| Futura · almacenamiento indisponible | Checkpoint y permisos, B2 | Persistencia falla antes o después del despacho. | Confirmar reserva durable antes de efectos y recuperar por reconciliación. Verificar reinicio y ausencia de despacho nuevo. | Pérdida de registro requiere intervención. 06 y 14. |
| Futura · timeout y consumo descontrolado | CPU, memoria y tiempo, B2→B4 | Proceso se cuelga o trabajo supera presupuesto. | Reserva, deadline, límites de host y cancelación del grupo. Acreditar teardown, saldo y causa. | El efecto en curso puede requerir verificación adicional. 06 y 16. |
| Futura · conflicto entre agentes | Decisión y cobertura, B3→B2 | Propuestas incompatibles o cambios en paralelo. | Merge por propietario y revisión, oráculo para hechos y escalamiento humano para reglas. Verificar ambos aportes y bloqueo si falta decisión. | Dependencia del tiempo de respuesta humano. 06 y 14. |

Los controles futuros se validan en entornos propios y descartables con artefactos sintéticos identificados. Los casos deberán demostrar rechazo y recuperación sin convertir datos de prueba en evidencia de capacidad real externa.

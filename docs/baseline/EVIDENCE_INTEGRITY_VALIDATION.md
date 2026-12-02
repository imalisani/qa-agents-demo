# Validación de integridad de evidencia

## Reproducción en 01A

Se ejecutó una copia intacta del agregador de `97b81fb09fef9c8f0ab19cf43a89ce0a998bea98` en una carpeta descartable. El fixture sintético tenía una suite funcional obligatoria presente, cero pruebas, cero fallos y cero errores globales. El programa marcó la suite `passed`, emitió un pack `partial` y terminó con código **0**. La causa era decidir el estado de la suite únicamente por su número de resultados fallidos. El caso equivalente en v2 persiste `INVALID_EVIDENCE`, falla el pack y termina con código **1**.

## Contrato y política del gate

| Estado | Interpretación y gate |
| --- | --- |
| `PASSED` | Todas las pruebas de la suite cumplen su expectativa con un resultado aprobatorio real. Se requiere evidencia de las seis capas para aprobación completa. |
| `FAILED` | Fallo de caso o umbral. Bloquea el gate. |
| `SKIPPED` | Omisión registrada. Bloquea una suite obligatoria. Una suite opcional con omisiones expresamente justificadas puede formar parte de un pack parcial. |
| `FLAKY` | La prueba produjo resultados incompatibles entre intentos. Bloquea el gate y conserva su conteo. |
| `NOT_RUN` | Fuente ausente o caso sin ejecución. La ausencia de una fuente opcional permite parcial cuando hay evidencia aprobada. Un caso descubierto sin ejecutar en una fuente presente bloquea el gate. |
| `INVALID_EVIDENCE` | Estructura, consistencia, identidad o datos insuficientes. Bloquea el gate. |
| `BLOCKED` | Error global, proceso interrumpido o fallo del runner. El gate queda bloqueado incluso si hay casos individuales aprobados. |

Los estados específicos están en `gates.*.state` y `qualityGate.state`. El contrato v2 mantiene las claves consumidas por el smoke histórico. `status: partial` lleva `qualityGate.complete: false`. Una prueba omitida autorizada conserva su explicación mediante `qa-evidence-skip`. Los reintentos pertenecen a un caso; los proyectos y repeticiones configuradas cuentan individualmente. El agregador compara los resultados con las estadísticas del productor y evita duplicados dentro de la corrida.

El token, SHA, estado del árbol, run y attempt correlacionan las entradas. Playwright y k6 emiten su metadata, y el texto de Node se vincula al recibo con SHA-256. Los tokens detectan mezcla accidental de corridas bajo productores confiables. Los archivos del runner no constituyen una firma ni una defensa contra un productor comprometido con control de sus entradas. Un pack local de un worktree modificado conserva su condición `workingTreeDirty: true`.

## Regresión automatizada del agregador

Los fixtures son sintéticos y viven fuera de la evidencia real. Las expectativas se expresan como valores explícitos en las pruebas. En cada fila de esta tabla la prueba compara el estado esperado con el observado. Los casos de función pura comprueban el gate y no tienen código de proceso propio. [Pruebas y fixtures](../../evidence-tests/)

| Entrada | Estado esperado y observado | Gate esperado y observado |
| --- | --- | --- |
| Seis fuentes válidas, 6 casos sintéticos y 15 solicitudes | PASSED | `passed`, completa |
| Suite obligatoria ausente | NOT_RUN | `failed` |
| Suite presente sin pruebas | INVALID_EVIDENCE | `failed` |
| Archivo vacío | INVALID_EVIDENCE | `failed` |
| JSON inválido | INVALID_EVIDENCE | `failed` |
| Raíz JSON inesperada | INVALID_EVIDENCE | `failed` |
| Error global sin casos | BLOCKED | `failed` |
| Error global con caso aprobado | BLOCKED | `failed` |
| Todas las pruebas omitidas | SKIPPED | `failed` |
| Estado de prueba desconocido | INVALID_EVIDENCE | `failed` |
| Aserción fallida | FAILED | `failed` |
| Fallo seguido de aprobación | FLAKY | `failed` |
| Caso descubierto sin intentos | NOT_RUN | `failed` |
| Estadísticas Playwright contradicen casos | INVALID_EVIDENCE | `failed` |
| Casos contradicen intentos | INVALID_EVIDENCE | `failed` |
| Spec duplicada | INVALID_EVIDENCE | `failed` |
| Caso repetido fuera de la cuota del proyecto | INVALID_EVIDENCE | `failed` |
| Test duplicado entre suites | INVALID_EVIDENCE | `failed` |
| Cobertura ausente | INVALID_EVIDENCE | `failed` |
| Cobertura 89,99% y Node sale con 1 | FAILED | `failed` |
| Node sale con 1 aunque los asserts pasen | BLOCKED | `failed` |
| Stdout unitario no coincide con el hash | INVALID_EVIDENCE | `failed` |
| Conteos unitarios incompatibles | INVALID_EVIDENCE | `failed` |
| Cero solicitudes k6 | INVALID_EVIDENCE | `failed` |
| Métrica p95 ausente | INVALID_EVIDENCE | `failed` |
| Umbral esperado ausente | INVALID_EVIDENCE | `failed` |
| p95 de 500 ms con umbral incumplido | FAILED | `failed` |
| Tasa medida contradice el indicador del umbral | INVALID_EVIDENCE | `failed` |
| Conteos k6 contradicen el total de solicitudes | INVALID_EVIDENCE | `failed` |
| Reporte con token de otra corrida | INVALID_EVIDENCE | `failed` |
| Reporte anterior al comienzo de la corrida | INVALID_EVIDENCE | `failed` |
| Fuente etiquetada como sintética | INVALID_EVIDENCE | `failed` |
| Attempt de la corrida y scope distintos | INVALID_EVIDENCE | `failed` |
| Configuración requiere una suite desconocida | INVALID_EVIDENCE | `failed` |
| Perfil load para un quality gate que exige smoke | INVALID_EVIDENCE | `failed` |
| Corrida válida de memoria sin datos ni k6 | NOT_RUN en las capas ausentes | `partial` |
| Omisión autorizada, primero opcional y luego requerida | SKIPPED, con motivo retenido | `partial` si opcional; `failed` si requerida |
| Chromium repetido dentro de su cuota y Firefox independiente | PASSED | `passed` |
| Cobertura exactamente al mínimo de 90% con k6 válido | PASSED | `passed` |
| CLI con pack parcial válido y luego suite vacía | NOT_RUN para las fuentes opcionales; INVALID_EVIDENCE con suite vacía | Código 0 parcial; código 1 con JSON de diagnóstico |
| Allure con mismo total y un fallo, seguido de un intento incorrecto y de uno válido | Ambos inválidos sin procedencia; el caso válido conserva el attempt | Código 1, código 1 y código 0, respectivamente |

## Regresión y publicación

- `npm ci`, lint y typecheck finalizaron con código 0. El agregador pasó 41 de 41 casos. El gate de aplicación local pasó 59 de 59 (8 Node, 33 funcionales, 6 de integración simulada, 7 de seguridad y 5 PostgreSQL), sin fallos ni omisiones. El smoke de k6, en una imagen cacheada contra el servidor local, completó 5 iteraciones y 15 solicitudes con 0% de errores HTTP y 25 de 25 checks. La cobertura de ramas del 100% corresponde a los dos módulos incluidos en el runner unitario.
- El QA Evidence Pack usa las seis fuentes válidas. La preparación de Allure contrasta todos los estados del widget antes de escribir procedencia. La diferencia entre 51 casos de Allure y 59 del pack corresponde a las ocho pruebas Node.
- Actions ejecuta los fixtures sintéticos y exige los seis inputs reales. Un fallo conserva los diagnósticos disponibles mediante el upload posterior al gate. El upload de Pages se condiciona al resultado exitoso y a `main`. El artefacto de Pages identifica el intento de calidad y el smoke verifica ese mismo intento, incluso si los jobs posteriores se reejecutan. [Workflow](../../.github/workflows/publish-allure.yml) · [Smoke](../../deployment-tests/report.spec.ts)
- El smoke de despliegue aprobó un caso al servir el Allure v2 real por loopback. El showcase mantuvo su única falla intencional y su Allure separado. La ruta de bloqueo de publicación se verificó con fixtures aislados. Los logs y raw locales se conservan bajo rutas ignoradas y el histórico de 01A mantiene su contrato y procedencia.

# Lab Quality Assurance

Lab QA comprueba una corrida explícita de Foundation. Contrasta los resultados de TypeScript, Python y Java, sus recibos y los artefactos de infraestructura de Windows y Ubuntu. El auditor ejecuta comprobaciones deterministas sin depender del QA Orchestrator.

| Componente | Evidencia y comprobación |
| --- | --- |
| Contract Verification | Registry y schemas v1, resultados esperados por caso, resultados brutos, comparación de etapas, códigos y digests y recálculo de resúmenes. |
| Evidence Verification | Archivos acotados, procedencia, SHA-256 de bytes, versiones de productor, identidad de recibos, timestamps y conteos. |
| Policy Verification | Salidas de las capacidades permitidas, alcance, rechazo por defecto y ausencia de datos de despacho ante denegaciones. |
| Reliability Verification | Diagnóstico de timeout, cancelación, salida inválida con exit 0, fallo de proceso y límites de input y output. |

GitHub Actions entrega ambas descargas de Foundation del mismo intento. El gate ejecuta pruebas y el dataset antes de autorizar la dependencia de publicación en main. El artefacto `lab-qa-<run>-<attempt>` conserva el informe y el resultado del dataset, incluidos diagnósticos de fallos. Los artefactos de Foundation conservan su propio namespace. Evidence Pack v2 y Allure conservan sus consumidores y formatos.

El checkout del job usa lectura y desactiva la persistencia de credenciales. El auditor lee los archivos de entrada, conserva sus bytes y escribe exclusivamente en su directorio de resultados. Carece de capacidades para despachar herramientas, alterar permisos, aprobar, publicar o desplegar.

## Interfaz para una futura PoC

La función pura `runGate(scope, platforms, auditedAt)` y la CLI permiten invocación bajo cualquier runtime que pueda entregar el mismo contrato de entrada. El caller autentica la fuente, define alcance, permisos y presupuesto, conserva el identificador de auditoría para checkpoints idempotentes y enruta `NO-GO` a diagnóstico o recuperación. Un nuevo intento exige su propio scope y ambas evidencias. La decisión humana queda pendiente en el reporte y puede conservarse externamente con referencia al audit ID. El contrato de entrada, código de salida y limitaciones están en [Audit Contract](AUDIT_CONTRACT.md).

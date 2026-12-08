# Canonical Contract Registry

Cada entrada de [registry.json](../../foundation/contracts/registry.json) enlaza una fuente canónica JSON Schema Draft 7. En v1 se rechazan versiones desconocidas, claves extra y nulos fuera de los campos autorizados. Los payloads opacos son datos de propuesta con límites de transporte. El registry aplica a la invocación el esquema específico de capacidad. La única extensión inicial de agente es `extensions.lab.note`, informativa. Los cambios de significado, estados y campos obligatorios requieren una versión nueva y corpus propio.

| Contrato | Invariantes validados después del esquema |
| --- | --- |
| Workflow State | Run y tarea del contexto, referencias de requisito/riesgo/decisión/aprobación/checkpoint y presupuesto disponible. |
| Agent Message | Productor y estado de validación confiables, causa resoluble del handoff, timestamp y digest de un ID ya visto. |
| Tool Invocation | Referencia de autorización tipada, corrida, tarea, correlación y fingerprint de la acción. |
| Execution Receipt | Identidad de invocación e intento, productor, entorno, SHA y árbol sucio, modalidad y clase de datos, cronología, conteos, denegaciones y estados de proceso. |
| Human Approval | Identidades, fingerprint y alcance concordantes con la autorización ya verificada, orden temporal, vencimiento y log de uso o revocación. |
| Evaluation Result | Referencias resolubles, evidencia para decisiones y score decimal dentro de la escala. |

El estado confiable se suministra por el caller autorizado, por separado del documento. El validador no autentica personas, no prueba por sí solo que el actor aplicó la política y no implementa vinculación durable de estado, replay ni reconciliación transaccional. Flujos y límites no implementados se documentan en [Execution & Evidence](EXECUTION_AND_EVIDENCE.md).

## Canonicalización y fingerprints

Se evaluó JCS y se adoptó un **subconjunto de RFC 8785**, identificado como `jcs-integer-v1`. Se ordenan propiedades por unidades UTF-16, se preservan el orden del array y la secuencia Unicode sin normalización, se aplican escapes JCS y se emite UTF-8 sin BOM. Se rechazan claves duplicadas después de decodificar escapes, sustitutos Unicode aislados, JSON no válido y cuerpos de más de 256 KiB o 32 niveles. Solo se admiten tokens de enteros entre ±(2^53−1). Cero negativo representa cero. Fracciones y exponentes se rechazan. Las métricas decimales usan texto limitado. Un campo ausente se omite y un null explícito permanece en el contenido canónico cuando es admisible.

El fingerprint de acción calcula SHA-256 sobre `{algorithm, toolId, toolVersion, capability, scope, input}`. IDs de corrida, autorizaciones, tiempos e intento quedan fuera de esta proyección. El comparador de mensajes usa digest de contenido canónico. El digest de artefacto corresponde a los bytes observados, sin canonicalizar. Los hashes verifican igualdad dentro de un modelo de productores de confianza y carecen de la autoridad de una firma digital. [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785.html) · [ADR-010](../architecture/adr/ADR-010.md)

Wire, estructura y semántica tienen códigos separados. Para un defecto aislado se exige coincidencia del código de corpus. Un documento con varios defectos puede encontrar el primero en distinto orden según el parser.

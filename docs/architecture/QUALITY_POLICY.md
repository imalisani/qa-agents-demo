# Quality Governance

## Autoridades y validación independiente

El QA Orchestrator propone un plan y sintetiza resultados. El harness aplica política determinista. El Lab Quality Auditor, propuesto para fase 05, revisa el laboratorio desde una función separada, de solo lectura sobre ejecuciones y políticas. Su salida incluye alcance, evidencia, veredicto, incertidumbre, hallazgos y limitaciones. El auditor carece de permisos para cambiar criterios, aprobar sus correcciones o reemplazar resultados. Una persona responsable y el proceso de aprobación del repositorio controlan excepciones, aceptación y publicación.

| Control independiente | Oráculo y evidencia |
| --- | --- |
| Contrato, identidad y enrutamiento | Corpus dorado con casos válidos e inválidos, propietario lógico, ruta permitida y decisiones esperadas. Comparar contra estados y eventos observados. |
| Integridad y adaptación | Comprobar versiones, archivos, hashes, ámbito, casos e intentos contados. Fixtures con suite vacía, artefacto ausente, runner equivocado, duplicado y metadatos incompatibles. |
| Permisos y recuperación | Casos con efecto permitido, denegado e incierto. Comparar side effects y eventos con la expectativa fuera del runtime. |
| Evaluación agéntica | Oráculos deterministas de estructura, referencia, permisos, estado y resultado. Validar lenguaje con evidencia y juicio semántico solo bajo protocolo calibrado. |
| Dashboard y documentación | Recalcular agregados de fuentes con denominador conocido. Verificar filtros, contextualización, links y estados. Cotejar afirmaciones con la matriz de capacidades. |
| Reproducibilidad y riesgos | Repetir una muestra desde commit, configuración y datasets fijados. Registrar divergencias y el riesgo residual. |

**LAB-001** es la referencia histórica de Meta Quality Engineering. Una suite vacía podía originar aprobación incorrecta. El baseline la cubre con la negativa `EMPTY_PLAYWRIGHT_SUITE`. El oráculo exige evidencia válida y población no vacía para un gate obligatorio. Las pruebas del validador también deben verificar que un caso negativo efectivamente se ejecutó y que un control defectuoso lleva a un veredicto adverso. [Validación de fase 01B](../baseline/EVIDENCE_INTEGRITY_VALIDATION.md) · [Casos de evidencia](../../evidence-tests/evidence-validation.test.mjs)

Para validar al auditor se versionan expectativas revisadas por una persona independiente. El corpus incluye una aprobación falsa, un rechazo falso, evidencia parcial y desacuerdo. Un control externo determinista compara veredictos y procedencia con ese corpus. Correcciones del auditor requieren revisión externa y repetición. La cadena concluye en controles versionados y responsable humano, sin otro nivel recursivo de agentes.

En fase 15, un evaluador semántico podrá registrar calidad explicativa, incertidumbre, versión de rúbrica y desacuerdos. Requiere casos etiquetados por humanos, acuerdo medido sobre conjunto separado, resultados repetidos y fuentes de error. Promptfoo es candidato para una comparación declarativa. El gate crítico usa criterios deterministas. Métricas de inferencia real requieren una corrida real identificada. [Evaluation Result](CONTRACT_SPECIFICATIONS.md#evaluation-result)

## Definition of Done

| Entrega documental | Entrega ejecutable |
| --- | --- |
| Alcance y baseline comprobados, propuesta separada de capacidad actual, links/diagramas legibles y dependencias acíclicas. | Ejecución reproducible, tests positivos, negativos y de límites, contratos validados y manejo de errores. |
| Decisiones y alternativas, riesgos, costos e incertidumbre documentados. | Evidencia real correlacionada, fuente para cada métrica y regresión de capacidades vigentes. |
| Revisión independiente y cierre explícito de hallazgos bloqueantes. | Revisión independiente, responsabilidades medibles y permisos probados. |
| Diff autorizado, commit, PR y CI verificables. | Git, CI, documentación y autorizaciones humanas verificables. |

**GO** indica que los criterios obligatorios, la evidencia y las aprobaciones se cumplen. **GO WITH LIMITATIONS** permite cerrar alcance opcional con limitación, responsable y condición de resolución. **NO-GO** aplica ante fallo obligatorio, autorización ausente, evidencia no confiable o riesgo crítico abierto. Un límite opcional nunca transforma un gate requerido fallido en aprobación.

| Bloqueo | Condición y efecto |
| --- | --- |
| Herramienta | Capacidad fuera de allowlist, input inválido o aislamiento insuficiente. Denegar el despacho. |
| Ejecución | Cancelación incompleta, efecto desconocido, evidencia necesaria ausente o presupuesto agotado. Bloquear la corrida afectada y conservar diagnóstico. |
| Entrega | Regresión, criterio requerido fallido, revisión ausente o veredicto incompatible con evidencia. Bloquear aceptación y publicación. |
| Publicación | Origen distinto, alcance privado, secretos, falta de aprobación o estado parcial. Mantener artefactos internos para diagnóstico. |
| Fase siguiente | Prerrequisito incompleto, contratos sin acuerdo o riesgo crítico pendiente. Registrar brecha y responsable. |

Triage identifica fallos del producto, prueba, datos, entorno, infraestructura, evidencia o requisito. Se reporta defecto de producto solo con comportamiento esperado confirmado y evidencia de la desviación. Documentos y reportes preservan hechos observados, inferencias y propuestas por separado. [Amenazas](SECURITY_AND_THREAT_MODEL.md) · [Roadmap](ROADMAP.md)

## Revisión de seguridad de entregas

Registrar revisión de código sobre el SHA definitivo. Usar Codex Code Review cuando esté disponible. Exigir revisión especializada para cambios cuyo alcance lo amerite, incluidos ejecución, permisos, fronteras de confianza e integridad de evidencia. Si el servicio de revisión especializada elegido no está disponible, realizar una revisión alternativa independiente, con evidencia reproducible, alcance, controles ejecutados, herramientas, hallazgos, limitaciones y riesgos residuales. Registrar el mecanismo que efectivamente se ejecutó y vincular sus resultados al SHA aprobado.

Un control obligatorio pendiente o un hallazgo crítico o alto abierto bloquea la integración. Documentar el cierre o tratamiento de hallazgos medios y bajos. La aceptación humana queda registrada para riesgos residuales y decisiones críticas. Los cambios posteriores deben revisarse sobre el nuevo SHA y los controles obligatorios requieren una resolución explícita antes de continuar.

# Entrega 13 · Context & Memory Engineering

El laboratorio ejecuta un workflow acotado de reembolsos en LangGraph.js y TypeScript. El harness fija el rol y la capacidad en cada nodo. El proveedor es un fixture determinista y trabaja con datos sintéticos.

## Capas y límites

| Capa | Implementación | Retención y acceso |
| --- | --- | --- |
| Working Memory | Fila SQLite por corrida y checkpoint separado de LangGraph. La proyección de Requirements admite `objective` y `storyRef`. Risk recibe `requirementIds`. Design recibe `requirementIds` y `riskIds`. | La proyección tiene un máximo de 640 bytes. Se controla el run, la versión y la ventana de 120 segundos. El grafo reanuda después de una decisión explícita del operador del fixture. |
| Episodic Memory | Eventos de handoff, aprobación, rechazo, resultado y evidencia con referencias sintéticas. | El rol de auditoría puede consultar 300 segundos de historial. Los episodios caducados se eliminan lógicamente y dejan marcas sin contenido. Una aprobación histórica carece de autoridad sobre una nueva ejecución. |
| Knowledge Base | Catálogo local versionado con autor, fuente, clasificación, aprobación, período y referencias. | Recuperación exacta y determinista. Un hecho confirmado requiere aprobación de la autoridad de producto. Una inferencia puede usarse como inferencia. Las propuestas sin aprobar, los registros reemplazados y las fuentes incompatibles se rechazan. |
| Evidence Store | Referencias a artefactos verificados por el almacén de Foundation. | Acceso separado para Design y auditoría. Validez de 180 segundos en la prueba. La expiración bloquea disponibilidad aunque se conserve la referencia histórica. |

Se reutiliza SQLite de Node y el checkpointer existente. La base de la prueba limita páginas y registros. El reloj controlado se fija en el lanzador local sintético. SQLite conserva el máximo observado y vincula la sesión de forma inmutable con la corrida, el commit y la política. Cada escritura comprueba el estado vigente con un único instante dentro de su transacción. Evidence Store revalida disponibilidad después de comprobar los bytes. El borrado elimina filas consultables y conserva marcas que bloquean resurrecciones. Las marcas de trabajo, conocimiento y evidencia se conservan durante el ciclo de vida del directorio aislado. Las marcas de episodios tienen una ventana adicional de 600 segundos. Los directorios de ensayo se gestionan como recursos descartables. Los controles cubren borrado lógico en esta interfaz y reinicio del proceso. Los respaldos, archivos auxiliares y páginas físicas de SQLite quedan fuera de esa garantía.

## Validación reproducible

```sh
npm ci --ignore-scripts
npm ci --prefix harness-poc --ignore-scripts
npm audit --prefix harness-poc --package-lock-only --audit-level=high --include=dev
npx --no-install tsc -p harness-poc/context-memory/tsconfig.json
node --no-warnings harness-poc/context-memory/experiment.ts --approve-local
python -B lab-quality/context_memory_audit.py <invocation-id-emitido>
```

El corpus v1 contiene 40 casos. El auditor contrasta la proyección por rol, secuencias y procesos, ámbito, veredictos y artefactos. Consulta SQLite en modo lectura para verificar el resultado duradero de eliminación. Los 19 negativos de auditoría alteran copias de datos y recibos. El pipeline conserva solamente agregados, pruebas sanitizadas y recibos. Los checkpoints, bases internas y contenidos del catálogo recuperado se quedan en el entorno de ejecución.

El dashboard incorpora métricas observadas por plataforma dentro del mismo SHA, run e intento, con vínculos a los recibos y al artefacto auditado. La portada de memoria conserva estados vacíos cuando no existe una fuente admisible. Una mutación adicional del auditor del dashboard verifica el rechazo de agregados de memoria alterados.

## Recomendación de decisión

Proponer la aceptación humana de ADR-006 para el alcance demostrado de catálogo local, proyecciones explícitas y almacenamiento SQLite separado por corrida. Mantener `PROPOSED` hasta esa decisión. La recomendación depende de los controles de CI y revisión sobre el SHA definitivo. El operador y el checkout son de confianza. La prueba cubre un productor por corrida, reloj de fixture, recibos sin firma y almacenamiento local descartable. Reconsiderar para múltiples productores, políticas de recuperación distintas o una garantía de borrado físico.

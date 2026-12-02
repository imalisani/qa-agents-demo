# Entrega 01B — Baseline Hardening

Punto de partida `97b81fb09fef9c8f0ab19cf43a89ce0a998bea98`, auditado en 01A. El tag original `baseline-v1-pre-harness` conserva el objeto y el commit registrados al inicio. Los seis documentos de 01A se conservan como registro histórico. Esta entrega describe los cambios posteriores en el generador de evidencia, el lockfile y el quality gate. [Auditoría 01A](BASELINE_AUDIT.md) · [Manifiesto histórico](baseline-manifest.json)

| Ticket | Estado técnico | Evidencia |
| --- | --- | --- |
| LAB-001 · Integridad de evidencia | Implementado y validado | Contrato v2, estados separados, correlación por corrida, validación defensiva de Playwright, Node y k6. [Validación](EVIDENCE_INTEGRITY_VALIDATION.md) |
| LAB-002 · Dependencias | Corregido y validado | `cross-spawn` 7.1.2, correcciones transitivas de desarrollo y auditorías final y de producción con cero hallazgos. [Revisión de dependencias](DEPENDENCY_SECURITY_REVIEW.md) |
| LAB-003 · Aislamiento | Verificado localmente | Worktree desde el SHA original, inventario privado y cotejo de hashes del árbol anterior. |
| LAB-004 · Quality gate y publicación | Validado localmente | Pruebas del agregador en CI, checks de preparación de Allure y smoke de despliegue. La validación remota depende de la rama de esta entrega. [Workflow](../../.github/workflows/publish-allure.yml) |
| LAB-005 · Revisión independiente | Aprobado | Un revisor separado del autor inspeccionó el diff, los fixtures y los resultados en modo solo lectura. Solicitó reconciliar todos los resultados de Allure y comprobar el intento del workflow. Verificó ambas correcciones y dio GO a la implementación y a su flujo de publicación. |

La numeración LAB-004 y LAB-005 identifica CI/publicación y revisión independiente, respectivamente. El brief definió explícitamente los nombres de LAB-001 a LAB-003.

## Preservación y alcance

El worktree de 01B partió del SHA auditado en una rama local independiente. El árbol original tenía siete cambios de archivos versionados, 58 archivos anteriores sin seguimiento y los seis entregables de 01A. El inventario privado registra estados y hashes de esos archivos. Los artefactos ignorados, incluidos resultados, binarios, evidencias históricas locales y dependencias, se registraron por ruta de categoría sin publicar sus datos. Las copias históricas de 01A en este worktree se limitan a los seis documentos auditados.

Los cambios ejecutables afectan productores y consumidores de evidencia, configuraciones de pruebas, scripts y workflow. La aplicación, sus reglas de negocio, las suites originales, los workloads y los thresholds permanecen versionados en el alcance original. La regresión del agregador usa fixtures separados del árbol de evidencia real.

## Criterio de publicación

La aceptación requiere veredicto independiente, regresiones de aplicación y del agregador aprobadas, disposición de riesgos altos y críticos, pack completo para la corrida y comprobación de procedencia. El revisor observó la corrida previa a los commits, identificada como árbol modificado. La publicación requiere además validar el SHA limpio y verificar GitHub Actions. Un diagnóstico fallido puede generar Allure y artefactos de Actions. La promoción a Pages exige un gate exitoso en `main`. La publicación histórica de 01A conserva su propia procedencia.

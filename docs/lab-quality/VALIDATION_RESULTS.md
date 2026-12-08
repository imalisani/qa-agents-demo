# Validation Results

## Replay del cierre de Foundation

Se descargaron las evidencias de Windows y Ubuntu del [pipeline de main 48186498974](https://github.com/imalisani/qa-agents-demo/actions/runs/48186498974), intento 1, SHA `1e7e00906ddd803e38635882f827928aaa0e5d20`. Las tres ejecuciones de conformidad por plataforma informaron 96 casos aprobados cada una. El job de producto, Allure, Evidence Pack v2, GitHub Pages y deployment smoke completaron correctamente. Evidence Pack v2 publicado registró 59 pruebas de producto aprobadas. [Informe publicado](https://imalisani.github.io/qa-agents-demo/)

El replay del auditor contra esos artefactos produjo `GO WITH LIMITATIONS`, con 1.000 controles ejecutados y aprobados, 22/22 payloads verificados y cero hallazgos de auditoría. El dataset detectó 21/21 mutaciones y registró cero discrepancias en 22 comparaciones de veredicto. El audit ID fue `b460d448edb1e0c7593eab66298fca326efef51a514fdfa7db3a300c4b8925c3`. El resultado cubre las dos plataformas y los seis informes brutos. La aceptación del auditor permanece separada del resultado técnico.

## Regresión y aceptación

La regresión local durante la implementación aprobó las 41 pruebas históricas de integridad de evidencia, 59 de producto, el smoke de k6 y la generación de Evidence Pack v2 y Allure. El checkout local estaba en edición. La corrida del PR es la fuente de resultados vinculados al SHA que se revisa.

El workflow publica la evidencia de Lab QA en el artefacto `lab-qa-<run>-<attempt>` de la corrida que corresponda al SHA revisado. Para aceptar una entrega, cotejar los checks del PR y este artefacto con los criterios de [Quality Policy](../architecture/QUALITY_POLICY.md).

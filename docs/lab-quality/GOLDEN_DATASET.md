# Golden Dataset v1

[`golden.v1.json`](../../lab-quality/golden.v1.json) declara 22 escenarios y sus resultados esperados, con ID, componente, objetivo, riesgo, evidencia y justificación. El caso sin alteración valida evidencia de ejecución real con datos sintéticos. Los 21 casos restantes operan sobre copias en memoria de entradas o reportes y comparan veredicto y código de hallazgo. Los cambios a resultados de casos actualizan el hash del payload para aislar la comprobación semántica.

LAB-001 incluye el falso verde que conserva `PASS` con resultados divergentes, el rechazo falso que declara `FAIL` pese a evidencia completa, una corrida sin reporte, evidencia sin respaldo y un reporte de auditoría cuyo veredicto contradice sus hallazgos. El dataset también incluye duplicados, hashes, origen, versiones, artefactos, datos sintéticos, denegación, timeout, salida inválida, expiración y omisión de limitaciones.

Lab QA declara un oráculo propio por ID, etapa y código, con SHA-256 calculado sobre representaciones canónicas explícitas. Comprueba el catálogo declarado de Foundation contra ese oráculo y verifica por separado los resultados de cada lenguaje. El dataset de auditoría define sus expectativas fuera de ambos ejecutores. La lectura acotada usa el parser de transporte de Foundation, cuyo único rol aquí es identificar JSON compatible.

El mismo replay registra mutaciones detectadas, ejecutadas, no ejecutadas y discrepancias. Si la entrada base resulta incompleta, la comprobación de esa entrada se conserva y el gate se bloquea. Las mutaciones sin una base apta conservan su estado de no ejecutadas.

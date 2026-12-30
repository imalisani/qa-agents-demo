# Performance Engineering

La Entrega 10 parte de `98795971c61ca13e3b31fd2f7d0fdcbf9d4ecddb`. El pipeline posterior al merge de la Entrega 09 aprobó los 15 jobs, incluida la publicación en Pages y el deployment smoke. Allure registró 51/51 y Evidence Pack v2 59/59 para ese SHA. [CI de integración de Entrega 09](https://github.com/imalisani/qa-agents-demo/actions/runs/52654122683)

## Ejecución en Ubuntu

Se requiere Node 24.22.3, Python 3.14.10, Temurin 17, GNU time y k6 2.4.0 en PATH. La exploración usa Lighthouse 13.9.1 y Chromium con la revisión fijada por el Playwright del repositorio. La preparación instala JMeter 5.6.3 con un runtime acotado para su plan HTTP. Desde la raíz:

```bash
npm ci --ignore-scripts
npm ci --prefix performance/experiment --ignore-scripts
npm audit --prefix performance/experiment --audit-level=high
npx playwright install --with-deps chromium
export LAB_JMETER_HOME="$(python -B performance/experiment/install_jmeter.py)"
python -B performance/experiment/audit_jmeter.py
python -B performance/experiment/run_lab.py --approve-local
python -B lab-quality/performance_profile.py
```

El lanzador encadena k6, JMeter, tres sesiones Lighthouse y un control negativo real de k6. Las repeticiones se ejecutan en serie con una instancia local nueva. El experimento requiere patrón de loopback, run explícito, un checkout de confianza y un operador autorizado. JMeter usa el JMX versionado, modo no gráfico, conexiones HTTP sin redirects y puerto de control deshabilitado. Chromium usa un perfil nuevo por prueba, bloquea la resolución DNS de destinos externos y queda en el grupo de procesos del adaptador. Cuando Ubuntu restringe los espacios de nombres, CI carga un perfil AppArmor temporal para el ejecutable exacto de Chromium fijado por Playwright y mantiene activo el sandbox del navegador. La excepción de AppArmor se vincula a esa ruta. La caché del navegador y el runner descartable forman parte del entorno de confianza. [Documentación de Chromium](https://chromium.googlesource.com/chromium/src/+/main/docs/security/apparmor-userns-restrictions.md)

## Evidencia y validación

El productor conserva el NDJSON original de k6, el JTL de JMeter y el JSON original de Lighthouse. Se archivan bajo `test-results/performance-experiment/<invocation>` junto al resumen, el consumo, el contexto y el recibo Foundation. El auditor recalcula latencias, errores y throughput desde los resultados originales, compara identidades, verifica hashes y comprueba el inventario de dos usuarios y sus solicitudes en cada caso. Las ventanas medidas deben superponerse al menos en el 70 % de la ventana más corta. Este margen admite diferencias de arranque del runner y rechaza ejecuciones seriales. El control negativo debe completar el workload y fallar la condición intencional. Se conserva como fallo en el recibo. El gate exige detectar el fallo y las mutaciones para aprobar el conjunto.

La comparación usa percentiles por rango más cercano. `throughputMilliRps / 1000` expresa solicitudes por segundo. Las tasas de error se guardan en partes por millón. Lighthouse conserva el valor original de cada auditoría y guarda sus valores derivados multiplicados por 1000 para evitar ambigüedades en los resúmenes. Para LCP, FCP, Speed Index y TBT, el valor original está en ms. CLS es adimensional. Se registra el navegador real y el throttling simulado. Cualquier comparación entre generadores describe las muestras de este protocolo. No hay SLO de producción.

Los procesos tienen grupos separados, límite de salida y plazo. Un cierre que no pueda confirmarse emite `EFFECT_UNKNOWN` y falla el gate. La CPU y memoria incluyen arranque y calentamiento. GNU time mide el pico RSS de los procesos observados. La evidencia local sin firma presupone un operador y checkout de confianza. El runner descarta el entorno al terminar. Foundation se valida directamente y el experimento permanece fuera del grafo agéntico.

## Seguridad de dependencias

El instalador verifica el SHA-512 de la distribución oficial de Apache. Sustituye versiones de bibliotecas por artefactos de Maven Central fijados por SHA-256. Se retiran componentes opcionales de PDF, SVG, DNS personalizado, HTTP/2, generación HTML y clientes auxiliares del runtime acotado. El plan usa solo el cliente HTTP clásico, assertions y CSV. El catálogo de JAR sin metadatos Maven se obtuvo de las coordenadas del BOM y sus dependencias, cotejando los bytes por checksum de Maven Central. OSV exige clasificación de todos los JAR activos y bloquea coincidencias altas y críticas. El flujo de CI incluye además npm audit del entorno Lighthouse. [JMeter](https://jmeter.apache.org/download_jmeter.cgi) · [Seguridad de JMeter](https://jmeter.apache.org/security.html) · [OSV](https://google.github.io/osv-scanner/usage/) · [Lighthouse](https://github.com/GoogleChrome/lighthouse/releases) · [k6](https://grafana.com/docs/k6/latest/using-k6/scenarios/)

[Protocolo experimental](EXPERIMENT.md)

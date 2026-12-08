# Interoperability Validation

Desde un checkout propio x64 con Node 24.22.3, CPython 3.14.10, JDK 17 y Maven 3.9.13 en PATH:

```text
npm ci
python -m pip install --only-binary=:all: --require-hashes --requirement foundation/python/requirements.txt
mvn -B -ntp -f foundation/java/pom.xml clean compile dependency:copy-dependencies
npm run typecheck:foundation
npm run test:foundation
npm run conformance:foundation
```

Para una instalación local sin configuración global, use un venv de Python y ejecute `python -m pip` con su intérprete. `FOUNDATION_PYTHON` y `FOUNDATION_JAVA` pueden apuntar a binarios absolutos elegidos por el operador. El script [install-maven.ps1](../../foundation/install-maven.ps1) recibe una ubicación dentro del workspace para preparar Maven. CI aplica el mismo flujo en Windows y Linux.

El [corpus versionado](../../foundation/contracts/conformance.v1.json) identifica contrato, versión, entrada textual, etapa y código esperados, categoría y motivo. Los ejemplos de hashes contienen las representaciones canónicas esperadas declaradas a mano. Un cambio de clave, ámbito, clasificación de datos o timestamp comprueba el rechazo por su causa. Se incluyen JSON inválido, doble propiedad, límites de enteros, reordenamiento, Unicode y presencia de null.

El programa de comparación verifica los casos previstos contra filas observadas identificadas, duplicados, faltantes, discrepancias entre los tres lenguajes y digests. No interpreta una salida 0 como conformidad. El control LAB-001 inyecta un reporte vacío, uno sin caso negativo y otro que acepta deliberadamente un inválido. Los tres producen un fallo de comparación. [Negativas automatizadas](../../foundation/typescript/infrastructure.test.ts)

El informe estructurado de cada corrida y sus recibos quedan en `test-results/lab-foundation/conformance-*/`. Cada recibo liga bytes, identidad, timestamps, estado de proceso y el conteo observado. Los artefactos subidos por CI respaldan el SHA y el sistema operativo reales. Un checkout local con cambios queda identificado como sucio.

# JavaScript Automation Ecosystem

Playwright permanece como CORE. Cypress y Postman/Newman son capacidades APPLIED para escenarios seleccionados de reembolsos. WebdriverIO queda como EXPLORATION con un recorrido de navegador y un control diagnóstico propios.

## Arquitectura

Los tres runners tienen dependencias y lockfiles independientes. `automation/javascript/run.py` expone tres capacidades fijas al operador del checkout. Crea una instancia del servidor original con puerto efímero en loopback y persistencia en memoria. Tras comprobar el mensaje de arranque del proceso propio y su salud, ejecuta el runner con parámetros fijos y un límite de cuatro minutos y 1 MiB para su salida de consola. Cada invocación se ejecuta contra una instancia independiente. Los tests Cypress y WebdriverIO restablecen la orden antes y después de cada caso. La colección Newman comprueba preparación y limpieza.

El usuario local autoriza la capacidad con `--approve-local`. El ejecutable, sus argumentos, el directorio y el código del checkout son de confianza. El adaptador aplica los contratos de recibos de Foundation desde la entrada fija de operador. Su invocación queda fuera del registry y del grafo LangGraph. En Linux se solicita la terminación del grupo. En Windows, taskkill pide la terminación del árbol cuando el proceso sigue vivo. Un descendiente desvinculado puede sobrevivir a su padre. La salida abierta o terminación sin confirmar produce `EFFECT_UNKNOWN`. El runner descartable es el límite final de aislamiento en CI.

## Ejecución

Se requiere Node compatible con 24.22.3 y Python 3.10 o posterior. CI utiliza Python 3.14.10 y Chromium incluido en Cypress. WebdriverIO usa Chrome headless y su driver compatible.

Desde la raíz, instalar cada módulo con `npm ci --ignore-scripts` y preparar la caché Cypress en `automation/cypress/node_modules/.cache/Cypress`. Los pasos del workflow documentan la instalación del binario y la validación del esquema oficial de Postman v2.1 por SHA-256.

```text
python -B automation/javascript/test_evidence.py
python -B automation/javascript/run.py cypress functional --approve-local
python -B automation/javascript/run.py newman functional --approve-local
python -B automation/javascript/run.py webdriverio functional --approve-local
python -B automation/javascript/gate.py
```

Los modos `newman negative` y `webdriverio negative` devuelven un código distinto de cero: una aserción deliberada deja evidencia de fallo separada del resultado funcional. El gate comprueba esa salida junto al fallo esperado y exige éxito en las tres capacidades funcionales.

La colección y el entorno son importables sin workspace comercial. El orden de los requests forma parte de la comprobación API. La orden inicial y su campo de pago usan un JSON Schema derivado de la respuesta de la implementación. La clave idempotente se genera en el script local y permanece estable durante el reintento.

## Reportes

Los XML y JSON nativos quedan disponibles localmente bajo `test-results/javascript-automation/<invocation>/`. La CI publica únicamente casos, JUnit sanitizado, recibos y diagnósticos de captura encapsulados como PNG base64 en JSON. La normalización retira rutas, depuradores, cuerpos de solicitudes y trazas de error originales. Los recibos conservan procedencia, estado del proceso y hashes. Un runner que completó el reporte puede contener pruebas fallidas. El auditor contrasta el inventario, la procedencia, resultados y clasificación en un perfil independiente y muta copias de la evidencia. Los artefactos JavaScript tienen namespace propio. Evidence Pack v2 y los perfiles previos se preservan.

## Dependencias

Cypress 16.5.1 y WebdriverIO 10.2.0 se distribuyen bajo MIT. Newman 6.2.3 se distribuye bajo Apache-2.0. Los reportes usan JUnit de los propios runners. Se fijan versiones y lockfiles y el gate exige cero hallazgos altos o críticos de npm para los módulos nuevos.

Se actualizaron seis transitivas fijadas de Newman mediante overrides. El SDK de Postman aún intenta cargar la API de Faker 5, incompatible con la versión corregida. La entrada de Newman del laboratorio deshabilita exclusivamente la integración de variables dinámicas del SDK al cargarla. Las variables normales de colección y entorno siguen disponibles. La validación previa rechaza tokens dinámicos en la colección. La CLI usa el mismo motor, assertions y reporters de Newman. La dependencia parcheada permanece en el árbol instalado. Las dependencias moderadas restantes se inspeccionan con `npm audit`. La entrada usa una colección versionada, JSON de loopback, rutas fijas, redirecciones deshabilitadas y un runner descartable. No se ejercitan CSV, autenticación externa ni schemas remotos desde la colección.

[Selenium y Playwright](FRAMEWORK_COMPARISON.md) · [Cypress](https://docs.cypress.io/app/get-started/install-cypress) · [Newman](https://learning.postman.com/docs/reference/newman-cli/command-line-integration-with-newman/) · [WebdriverIO](https://webdriver.io/docs/gettingstarted/) · [Aviso de Faker](https://github.com/advisories/GHSA-qxc2-j82w-r537)

### Revalidación de dependencias

Newman usa `node-forge@1.6.0`. WebdriverIO conserva la versión 10.2.0 y los overrides fijan `domutils@4.1.2` y `parse5@8.1.1`. El lanzador de WebdriverIO aplica un adaptador acotado para que los selectores de Cheerio encuentren `isTag` en Domhandler. CI comprueba tanto la selección sobre HTML sintético como el recorrido real y su control diagnóstico. El umbral histórico de dependencias altas y críticas sigue vigente.

# Java Automation

El módulo ejecuta solicitudes y operaciones de navegador contra una instancia dedicada de la aplicación de reembolsos, con persistencia en memoria. El puerto de loopback 4287 es fijo. Cada prueba restablece la orden de 12 000 centavos antes y después de ejecutarse. Las pruebas corren en serie porque la aplicación comparte una sola orden.

| Escenario lógico | Evidencia de negocio |
|---|---|
| RF-T04 | Un reintento devuelve el mismo reembolso de 4 000 centavos. El historial conserva una fila y quedan 8 000 centavos. |
| RF-T13 | Los importes cero y negativo devuelven 400. La consulta posterior comprueba el saldo y el historial. |
| RF-T16 | El límite de 12 000 centavos devuelve 201, distribuye 9 000 a la tarjeta y 3 000 al crédito, y agota el saldo. |
| RF-T20 | La UI rechaza 120,01, conserva el saldo visible y el historial vacío. |
| RF-T22 | Tras un reembolso de 40, la recarga conserva los totales visibles y la asignación registrada. |

## Ejecución

Desde la raíz de un checkout confiable, con Node, Python, Chrome, JDK 21 y Maven 3.9.13 en PATH, ejecutar:

```
python -B automation/java/test_evidence.py
python -B automation/java/run_suite.py run-refund-java all --approve-local
```

Los perfiles permitidos son `all`, `api` y `ui`. El operador autoriza el uso de la instancia local con el argumento explícito de aprobación. El script inicia la aplicación, comprueba que su propio proceso abrió el puerto, comprueba el modo de persistencia, ejecuta el objetivo fijo y finaliza la aplicación. El perfil completo se audita contra un inventario independiente.

Para desarrollo sobre una instancia dedicada ya iniciada, Maven admite `mvn -f automation/java/pom.xml test`, `-Papi`, `-Pui` y `-Dtest=RefundUiTest#reload`. El control de Foundation expone únicamente sus perfiles fijos. La ejecución directa de Maven genera XML para diagnóstico.

## Arquitectura y comparación

`RefundClient` centraliza la especificación HTTP y el mapeo de la orden. Los tests comparan el resultado contra las reglas del plan de reembolsos. `RefundPage` representa el formulario y espera cambios visibles mediante WebDriverWait. Ambos recorridos Selenium reutilizan identidades de Playwright. RF-T20 comprueba rechazo y ausencia de mutación. RF-T22 comprueba persistencia después de recargar. Las dos herramientas ejercitan cinco requisitos lógicos en conjunto con la API Java de esta entrega, con dos ejecuciones parametrizadas de RF-T13.

Playwright usa localizadores por rol, etiqueta o test ID con assertions que reintentan. Selenium usa IDs de formulario y atributos estables con esperas explícitas. Playwright reinicia por fixture y Selenium por lifecycle de JUnit. Selenium añade el manejo explícito de ChromeDriver, capturas y logs. Ambos comprueban el estado posterior por API. Los XML de Surefire y los reportes del runner de Playwright conservan sus respectivas identidades de ejecución.

## Evidencia y permisos

Cada invocación escribe su recibo, casos normalizados e informes XML bajo `test-results/java-automation/<invocation>/`. La copia publicable conserva identificadores de procedencia y resultados. Las propiedades de la JVM y las salidas de sistema permanecen en los XML locales de diagnóstico. Este backend identifica los XML mediante nombres de archivo. El backend binario LocalEvidence de Foundation usa su propio almacenamiento con IDs opacos y archivos .data. El gate valida la interoperabilidad contractual mediante el validador semántico de Foundation, el contexto del runner y el esquema canónico y el perfil independiente reconcilia identidades, contadores, hashes, procedencia y seis mutaciones.

El adaptador requiere un checkout y un operador de confianza. El permiso se limita a ejecutar las pruebas declaradas desde la raíz del checkout. Maven, sus plugins y el navegador ejecutan código bajo la cuenta del runner. La ejecución usa un proceso dedicado y un timeout de ocho minutos. En Linux se termina el grupo y en Windows se solicita la terminación del árbol mediante taskkill. Un proceso desvinculado puede sobrevivir a su padre. La destrucción del runner efímero es el límite final de aislamiento en CI. Los recibos locales se producen sobre el estado real del worktree y carecen de firma criptográfica.

## Dependencias

Maven 3.9.13 reutiliza el instalador de Foundation y su SHA-512. El gate fija Temurin 21, compila con release 17 y conserva el caché Maven asociado al POM. Selenium 4.54.0, REST Assured 6.0.0, Jackson 2.22.4 y Maven usan Apache-2.0. JUnit Jupiter 5.14.5 usa EPL-2.0. El adaptador Python usa la biblioteca estándar. El gate reutiliza jsonschema de Foundation con hashes fijados. Los navegadores de los runners pueden recibir actualizaciones, por lo que la ejecución registra la versión efectiva. [Selenium](https://www.selenium.dev/documentation/webdriver/waits/) · [REST Assured](https://rest-assured.io/) · [JUnit](https://junit.org/junit5/) · [Surefire](https://maven.apache.org/surefire/maven-surefire-plugin/)

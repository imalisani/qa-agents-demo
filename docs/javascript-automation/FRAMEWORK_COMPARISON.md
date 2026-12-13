# Comparación semántica

| Escenario | Datos y resultado comprobado | Runners |
|---|---|---|
| RF-T20 · límite superior de saldo | 120,01 sobre 120,00. Rechazo visible y saldo e historial sin cambios. | Playwright, Selenium, Cypress con observación del 409 real, y WebdriverIO. |
| RF-T22 · persistencia tras recargar | 40,00 de reembolso. La recarga muestra 80,00 restantes y conserva historial y asignación. | Playwright, Selenium y Cypress. |
| JS-S01 · fallo controlado y recuperación | Cypress sustituye el primer POST por un 503 JSON. El saldo y el historial permanecen intactos. El siguiente POST llega al servidor y registra un reembolso. | Cypress. Caso de resiliencia simulada con comprobación posterior real. |
| RF-T02 · reembolso parcial | 4.000 centavos. Asignación proporcional de 3.000 a tarjeta y 1.000 a crédito. | Playwright UI con comprobación posterior por API y Newman. La suite Java ejercita la misma regla como parte de RF-T04. |
| RF-T04 · replay idempotente | Misma clave y cantidad devuelven el mismo resultado. El historial conserva una fila y el saldo queda en 8.000. | Playwright API, REST Assured y Newman. |
| RF-T13 · representación inválida | Playwright prueba una matriz de entradas. REST Assured prueba cero y negativo. Newman prueba un importe fraccionario. Todas verifican efectos por medio del estado posterior. | Playwright API, REST Assured y Newman. |
| RF-T18 · orden inicial | Newman comprueba la porción API de la consulta de orden. Playwright verifica resumen e historial visibles. | Newman y Playwright, con distinto alcance. |

Playwright usa fixtures y localizadores por rol con autoespera. Selenium usa lifecycle JUnit, un Page Object y esperas explícitas para estados visibles. Cypress usa fixtures, aliases de interceptación y assertions reintentables. WebdriverIO administra la sesión con su runner local y emplea expectativas reintentables sobre elementos. La exploración conserva un spec y un hook de captura ante fallos.

Playwright API utiliza el contexto de Playwright, REST Assured centraliza la especificación en un cliente Java y Newman utiliza variables y requests ordenados importables a Postman. Las pruebas Newman distinguen el transporte real de la aserción ejecutada. Los dos controles negativos por diseño se excluyen de la cobertura funcional. Hay seis escenarios lógicos reales ejercitados por los runners nuevos, si se cuenta la consulta parcial RF-T18, más un escenario de resiliencia simulada. Los IDs compartidos cuentan una sola vez y los pasos de preparación y limpieza quedan fuera del conteo funcional.

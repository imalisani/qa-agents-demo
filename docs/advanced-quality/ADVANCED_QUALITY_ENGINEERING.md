# Entrega 11 · Advanced Quality Engineering

La suite usa la aplicación de reembolsos del repositorio y datos sintéticos. Las cuatro capacidades se ejecutan desde una entrada fija de operador y emiten recibos Foundation v1. El workflow conserva Evidence Pack v2 y publica los resultados de laboratorio en un artefacto separado.

## Qué verifica cada perfil

| Perfil | Identidad | Comprobación | Control negativo |
| --- | --- | --- | --- |
| Contract | AQ-C01 | El consumidor lee el saldo en centavos desde un mock Pact y genera un contrato que el verificador ejecuta contra la Refund API real. Un provider state restablece la orden. | Un proxy en loopback delega el GET real y cambia el entero a texto. La verificación debe rechazar el tipo en `$.refundableRemaining`. |
| Integration | AQ-I01 | Testcontainers inicia PostgreSQL 17, verifica el digest, confirma readiness por SQL y usa la aplicación real para registrar un reembolso. Comprueba el historial por API y filas SQL, reinicia la aplicación y abre una base separada. | La segunda base arranca vacía mientras la primera conserva el reembolso. |
| Accessibility | AQ-A01 | Playwright comprueba región principal, encabezado, nombre y descripción del campo, orden de teclado, foco y anuncio del rechazo 409. Conserva la salida axe con reglas, elementos, resultados e incompletos, incluido contraste. | Página aislada en memoria con un botón sin nombre accesible. axe debe informar `button-name` y su elemento. |
| Resilience | AQ-R01 | El simulador devuelve 504 y 503 antes de persistir. El driver permite un reintento y comprueba un solo efecto. Después se detiene el contenedor real, se comprueba que la app no logra arrancar y se restaura el mismo contenedor y volumen. | El arranque durante la caída debe terminar con `ECONNREFUSED`. Volver a enviar la operación tras restaurar devuelve el registro original y conserva una sola fila. |

El contrato local versionado está en `automation/advanced-quality/refund-order.contract.json`. La verificación positiva comprueba la expectativa concreta de este consumidor. La validación de esquema comprueba la estructura de documentos. La prueba de integración comprueba el recorrido a través de la aplicación y la base de datos en ejecución. Se utiliza un matcher entero para permitir cualquier saldo válido en centavos. El estado de prueba conserva una orden fija de 12 000 centavos.

## Ejecución y evidencia

Usar un checkout limpio en Ubuntu con Node 24.22.3, Python 3.14.10, Docker Engine local y un Chromium instalado desde el lockfile raíz. La cuenta operadora necesita acceso al socket Docker del runner descartable.

```sh
npm audit --package-lock-only --audit-level=high --json --include=dev > /tmp/qa-root-audit.json
node scripts/validate-root-npm-audit.mjs /tmp/qa-root-audit.json
npm audit --prefix automation/advanced-quality --package-lock-only --audit-level=high --include=dev
npm ci --ignore-scripts
npm ci --prefix automation/advanced-quality --ignore-scripts
npx --no-install playwright install --with-deps chromium
```

En un runner limpio, los controles de autorización, ejecución y auditoría comparten la procedencia de la corrida. Fuera de GitHub Actions se pueden fijar estas variables para la nueva corrida local:

```sh
export GITHUB_RUN_ID="local-advanced-$(date +%s)"
export GITHUB_RUN_ATTEMPT=1
python -B automation/advanced-quality/run_lab.py --profile contract
# Código de salida esperado del control de denegación: 1.
python -B automation/advanced-quality/run_lab.py --approve-local
python -B lab-quality/advanced_profile.py
```

El auditor de CI requiere exactamente un despacho aprobado completo y una denegación en `test-results/advanced-quality/`. Para ejecuciones nuevas, usar otro checkout descartable o archivar previamente las corridas. El comando con `--profile` y aprobación también permite investigar un solo perfil. Las salidas incluyen evidencias nativas, observaciones, recibos, hashes y contexto de corrida. `audit.json` registra los recibos aceptados y la detección de once mutaciones en memoria. Los artefactos se conservan incluso si falla una comprobación.

## Versiones y decisiones

- Pact JS 17.1.6 (MIT) genera y verifica archivos locales con el proveedor real, sin Broker ni publicación externa. [Consumer](https://docs.pact.io/implementation_guides/javascript/docs/consumer) · [Provider verifier](https://docs.pact.io/implementation_guides/javascript/docs/provider) · [Matchers](https://docs.pact.io/implementation_guides/javascript/docs/matching)
- Testcontainers PostgreSQL 12.2.4 (MIT) reutiliza Node, el cliente pg y el esquema del producto. PostgreSQL 17 y el recolector Ryuk se resuelven por digest. El gate usa paquetes fijados, recursos acotados y un puerto efímero de loopback. El contenedor y su volumen se comprueban después de la limpieza. [Módulo PostgreSQL](https://node.testcontainers.org/modules/postgresql/) · [Gestión de contenedores](https://node.testcontainers.org/features/containers/)
- Playwright y axe-core se reutilizan desde el lockfile raíz. Chromium se ejecuta con sandbox y el workflow permite los namespaces únicamente para el binario fijado cuando AppArmor lo requiere. [axe-core para Playwright](https://github.com/dequelabs/axe-core-npm/tree/develop/packages/playwright)
- El auditor contrasta los resultados con un inventario separado de los productores y valida el contrato canónico de recibos con el verificador de Foundation. Las mutaciones prueban omisiones, contradicciones, mezcla de corridas, identidades, hashes y resultados incompletos.

## Alcance y riesgos residuales

Los recibos carecen de firma y dependen de un checkout y runner de confianza. El socket Docker sigue siendo una capacidad privilegiada del runner descartable. Un timeout que impide confirmar la limpieza se clasifica como `EFFECT_UNKNOWN`. La caída real evalúa el arranque mientras falta PostgreSQL y el restablecimiento sobre el mismo volumen. El 503 y el 504 dependen del simulador local y el reintento es del driver de prueba. La comprobación de idempotencia se limita a la clave y secuencia ejecutadas. El alcance de accesibilidad es la superficie y el estado ensayados por teclado y axe. La ejecución se activa desde el operador y CI, fuera del grafo LangGraph.

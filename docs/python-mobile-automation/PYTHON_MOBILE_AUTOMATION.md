# Python & Mobile Automation

La Entrega 09 parte del merge `375dcbd82b832d9cf152620399292d66eda791d5`. La Entrega 08 cerró con doce jobs aprobados, publicación en Pages y procedencia reconciliada de Allure y Evidence Pack v2. [Pipeline de integración](https://github.com/imalisani/qa-agents-demo/actions/runs/52578286015)

## Arquitectura

Python y Pytest implementan una capacidad APPLIED. La suite API levanta una instancia de reembolsos efímera con persistencia en memoria y desactiva proxies para el cliente loopback. Restablece la orden antes y después de cada caso. RF-T02 cubre tres bordes de redondeo y conservación de centavos. RF-T13 comprueba cero, negativo y fracción sin cambios en el historial. Son dos identidades compartidas con otras suites, con seis ejecuciones parametrizadas.

Appium Python Client y UiAutomator2 son APPLIED en Android. La APK contiene un formulario nativo acotado al reembolso de una orden sintética. El estado persistido es local al dispositivo emulado y el APK carece de permiso de red. MOB01 verifica estado inicial y confirmación. MOB02 verifica rechazo y corrección del importe. MOB03 fuerza la terminación de la app, reabre el borrador, confirma, limpia y comprueba el estado inicial tras un segundo arranque. MOB-C01 verifica una falla deliberada y su diagnóstico. El flujo Android no tiene backend ni efecto financiero. El dispositivo es la infraestructura de pruebas.

Playwright + TypeScript y LangGraph.js conservan la clasificación CORE. La Entrega 09 agrega una entrada fija de operador y valida recibos contra Foundation. La capacidad queda fuera del registro de herramientas agénticas. [Radar tecnológico](../market-intelligence/TECHNOLOGY_RADAR.md) · [Portafolio](../market-intelligence/PORTFOLIO_STACK_PROPOSAL.md)

```mermaid
flowchart LR
  A["Operador o job autorizado"] --> B["Perfil fijo Pytest"]
  B --> C["API loopback o emulador Appium"]
  C --> D["JUnit con identificador de invocación"]
  D --> E["Recibo y hashes de artefactos"]
  E --> F["Validador Foundation"]
  D --> G["Auditor independiente"]
  E --> G
  G --> H["Oráculo y mutaciones sobre copias"]
```

## Toolchain

CI fija CPython 3.14.10, Pytest 9.2.0, Node 24.22.3, Appium Server 4.2.0, Appium Python Client 6.8.3, Selenium 4.55.0 y UiAutomator2 10.13.2. Los requisitos PyPI incluyen hashes y el módulo Appium tiene lockfile npm. El APK se compila con JDK Temurin 17, Android Platform 35 y Build Tools 37.0.0. El job usa Ubuntu 24.04, AVD Pixel 2 API 35 x86_64 AOSP y Android Emulator 36.1.9 build 13823996. Se registra el SHA-256 del APK firmado con una clave efímera de laboratorio. [Instalación de Appium](https://appium.io/docs/en/latest/quickstart/install/) · [UiAutomator2](https://appium.github.io/appium-uiautomator2-driver/v10/getting-started/)

## Ejecución

Instalar los requisitos en un entorno virtual y ejecutar desde la raíz del checkout. Node debe resolver las dependencias fijadas de Foundation.

```text
npm ci --ignore-scripts
python -m pip install --require-hashes --only-binary=:all: -r automation/python-mobile/requirements.txt
python -B automation/python-mobile/test_policy.py
python -B automation/python-mobile/gate.py python --approve-local
```

En Ubuntu con SDK y JDK, instalar `platforms;android-35`, `build-tools;37.0.0` y `system-images;android-35;default;x86_64`. Levantar un emulador nuevo y descartable en el puerto 5554. El script del gate exige que corresponda a un emulador API 35 x86_64 iniciado. El workflow de CI fija los parámetros de arranque, instala las dependencias y termina el emulador al finalizar.

```text
npm ci --prefix automation/python-mobile/appium --ignore-scripts
python -m pip install --require-hashes --only-binary=:all: -r automation/python-mobile/requirements-android.txt
bash automation/python-mobile/android/build.sh
python -B automation/python-mobile/gate.py android --approve-local
```

Los recibos, JUnit, capturas PNG encapsuladas y logs se conservan bajo `test-results/python-mobile/<invocation>`. El ejecutor limita tiempo y salida, pone Appium en loopback y valida el dispositivo y la APK antes de comenzar. Si el cierre del árbol de procesos no se confirma, registra `EFFECT_UNKNOWN` y falla el gate. El control de timeout de infraestructura usa un hijo local inerte. Los controles de clasificación de error de terminación usan inyección determinista. Estos controles quedan fuera de los conteos funcionales.

El auditor verifica la procedencia del JUnit contra una identidad externa, cruza los resultados con el inventario de casos y valida los hashes. La captura y los logs se exigen en el control Android. El gate registra la denegación por falta de permiso y las mutaciones detectadas. Los recibos son evidencia sin firma bajo el modelo de operador confiable. El runner es descartable y las revisiones de plataforma siguen la ejecución real disponible. La publicación mantiene namespaces separados y conserva Evidence Pack v2.

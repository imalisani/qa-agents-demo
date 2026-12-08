# Multi-stack Foundation

Fase 04 materializa los seis contratos de arquitectura y verifica la interoperabilidad de sus consumidores. El [registry canónico](../../foundation/contracts/registry.json) apunta a los esquemas. Los tres runners consumen el mismo [corpus](../../foundation/contracts/conformance.v1.json). Los puertos TypeScript, el Tool Registry y la capa de recibos se mantienen separados de la aplicación de reembolsos.

| Componente | Estado y uso |
| --- | --- |
| Contratos, validadores y canonicalización | Ejecutables en TypeScript, Python y Java. Las expectativas del corpus se declaran aparte de los validadores. |
| Herramientas iniciales | Lectura fija del catálogo y un cálculo determinista en un worker Node hijo. El proceso de conformidad ejecuta los tres runners como herramientas del operador de CI. |
| Control y evidencia | Política de allowlist, validación, límites de proceso y recibos de una corrida local. State Store es un puerto. La persistencia durable, las aprobaciones humanas operativas y la recuperación transaccional quedan para fases posteriores. |
| Baseline | Las seis fuentes, el contrato de Evidence Pack v2, el pipeline de producto y los thresholds conservan su semántica. Pages exige ambos jobs de Foundation además de Quality gate. |

## Versiones reproducibles

| Pieza | Versión y motivo |
| --- | --- |
| Node y TypeScript | Node 24.22.3 LTS ejecuta TypeScript con borrado nativo de tipos. TypeScript 5.9.3 ya está fijado por `package-lock.json`. `typecheck:foundation` controla los tipos por separado. Node y TypeScript son MIT. [Node](https://nodejs.org/en/blog/release/v24.22.3/) · [Soporte TypeScript](https://nodejs.org/download/release/latest-v24.x/docs/api/typescript.html) |
| Ajv | 8.18.0, MIT. Draft 7 y metaesquema. La versión incorpora la corrección de CVE-2025-69873. Se conserva el Ajv transitivo de ESLint como dependencia del baseline. [Release](https://github.com/ajv-validator/ajv/releases/tag/v8.18.0) |
| CPython y jsonschema | CPython 3.14.10, licencia PSF, y jsonschema 4.26.0, MIT. Versiones y hashes SHA-256 de los wheels x64 de Windows y Linux fijados en `requirements.txt`. [CPython](https://www.python.org/downloads/release/python-31410/) · [jsonschema](https://pypi.org/project/jsonschema/4.26.0/) |
| Java y Maven | JDK 17 LTS coincide en versión mayor con el baseline. CI fija Temurin 17.0.21.1+2, GPLv2 con Classpath Exception, y Maven 3.9.13, Apache-2.0. El instalador valida Maven contra un SHA-512 versionado. [Temurin](https://github.com/adoptium/temurin17-binaries/releases/tag/jdk-17.0.21.1%2B2) · [Maven](https://maven.apache.org/docs/history.html) |
| NetworkNT y Jackson | NetworkNT 2.0.8 y BOM Jackson 2.22.4, Apache-2.0. Draft 7 y lectura JSON estricta sin deserialización tipada de objetos de aplicación. Maven fija biblioteca, BOM y plugins del runner. [NetworkNT](https://github.com/networknt/json-schema-validator/releases/tag/2.0.8) · [Jackson](https://github.com/FasterXML/jackson-databind/blob/3.x/release-notes/VERSION-2.x) |

El workflow ejecuta la matriz Windows y Ubuntu 24.04 con toolchains fijados y caché de dependencias. La imagen Linux se fija para disponer del binario CPython seleccionado. Los artefactos se publican como `lab-foundation-<os>-<run>-<attempt>`, separados de los resultados de producto. [Reglas de ejecución](EXECUTION_AND_EVIDENCE.md) · [Cómo reproducir](INTEROPERABILITY_VALIDATION.md)

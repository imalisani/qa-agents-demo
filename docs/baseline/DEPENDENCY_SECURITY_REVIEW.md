# Revisión de seguridad de dependencias

El lockfile del SHA auditado resolvía `cross-spawn` **7.0.6**, afectado por **CVE-2026-137199**. La primera versión corregida en 7.x es **7.1.0**. El lockfile actualizado resuelve **7.1.2**. Los rangos `^7.0.6` de `cross-env` 10.1.0 y ESLint 9.39.5 admitieron esa resolución compartida sin overrides ni cambio mayor. [Advisory de cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m)

## Exposición observada

`npm explain cross-spawn` y `npm ls cross-spawn --all` mostraron una versión transitiva compartida por dos herramientas de desarrollo. El advisory requiere Windows, una invocación que cruza un shell de comandos y argumentos controlados por una fuente no confiable. Los scripts npm revisados pasan comandos y argumentos definidos en el repositorio. El runner unitario invoca el ejecutable Node con rutas de archivos de prueba descubiertos localmente. No se identificó un trayecto de entradas HTTP o contenido crudo de evidencia hacia argumentos de `cross-spawn` en el código versionado. La revisión no cubre invocaciones manuales con argumentos externos ni scripts ajenos. CI ejecuta en Ubuntu y el desarrollo local incluye Windows. No se ejecutaron exploits. [Scripts npm](../../package.json) · [Workflow](../../.github/workflows/publish-allure.yml)

## Hallazgos de npm audit

| Entrada | Severidad antes | Antes → después | Exposición y tratamiento |
| --- | --- | --- | --- |
| `cross-spawn` | Crítica | 7.0.6 → 7.1.2 | CLI de desarrollo en Windows. Resolución parcheada bajo ambos consumidores directos. |
| `brace-expansion` | Alta (incluía avisos moderados) | 1.1.18 → 1.1.22 y 5.0.9 → 5.1.2 | Expansión de patrones en ESLint y tooling TypeScript. Se actualizaron las dos ramas compatibles. [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr) · [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7) · [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p) |
| `minimatch` | Moderada | 10.2.6 → 11.0.10 en `typescript-estree` | Interpretación y costo de globs en lint. La actualización compatible del consumidor incorpora la rama corregida. La copia 3.1.5 de ESLint queda fuera de los rangos de estos avisos. [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) · [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) |
| `@typescript-eslint/typescript-estree` | Moderada transitiva | 8.68.0 → 8.74.0 | Consumidor de minimatch. Se actualizó en conjunto con la familia de lint. |
| `@typescript-eslint/parser` | Moderada transitiva | 8.68.0 → 8.74.0 | Propagación desde typescript-estree en lint. |
| `@typescript-eslint/type-utils` | Moderada transitiva | 8.68.0 → 8.74.0 | Propagación desde typescript-estree y utils en lint. |
| `@typescript-eslint/utils` | Moderada transitiva | 8.68.0 → 8.74.0 | Propagación desde typescript-estree en lint. |
| `@typescript-eslint/eslint-plugin` | Moderada transitiva | 8.68.0 → 8.74.0 | Propagación desde type-utils y utils en lint. |
| `typescript-eslint` | Moderada transitiva | 8.68.0 → 8.74.0 | Dependencia directa de desarrollo que fija las versiones de esa familia. |

## Verificación y riesgo residual

El 2 de diciembre de 2026, `npm audit` pasó de 9 entradas (1 crítica, 1 alta, 7 moderadas) a **0**. `npm audit --omit=dev` devolvió **0**. `npm ci` instaló 141 paquetes desde el lockfile. Lint, typecheck, los tests de evidencia y las suites originales ejercitaron ESLint, TypeScript, cross-env, Playwright y la cadena de reporting. El registro npm advierte que ESLint 9.39.5 está deprecado. Una migración de versión mayor requiere evaluación aparte. [Validación de 01B](EVIDENCE_INTEGRITY_VALIDATION.md)

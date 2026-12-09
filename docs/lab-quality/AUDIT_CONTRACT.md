# Audit Contract v1

La unidad auditada es una corrida Foundation en dos plataformas. El caller entrega el SHA de 40 caracteres, ID numérico de GitHub Actions, número de intento, estado confirmado de Foundation y raíz de artefactos. Cada carpeta de plataforma usa `lab-foundation-<platform>-<run-id>-<attempt>`, con el reporte de comparación y los recibos y payloads emitidos por Foundation. La correlación de los UUID internos y la del run e intento de GitHub se comprueban en sus respectivos ámbitos.

```bash
npm run audit:lab-quality -- --input test-results/lab-audit-input --commit "$SHA" --run-id "$RUN" --attempt "$ATTEMPT" --foundation-status success
```

Descargar ambas plataformas desde la misma corrida e intento antes de ejecutar localmente. CI deriva el estado del resultado del job y de la descarga verificada. Se puede fijar `--at` al repetir una auditoría para reproducir el timestamp. La auditoría genera dos JSON en `test-results/lab-quality/audit-*/`. Devuelve 1 ante `NO-GO` o cuando no pudo producir evidencia válida.

- `audit-report.json` contiene versiones, alcance, fuentes, audit ID determinista, timestamp, huella de las entradas, resultados por componente, controles, hallazgos, métricas, incertidumbre, limitaciones y estado de aceptación humana. Cada control informa código, esperado, observado, referencia, carácter obligatorio y estado `PASSED`, `FAILED` o `BLOCKED`. Los hallazgos incluyen severidad, referencia y estado. La aceptación comienza como `PENDING_HUMAN_DECISION`.
- `golden-report.json` usa el mismo audit ID y agrega el resultado de cada escenario, conteo de mutaciones ejecutadas y detectadas y discrepancias entre veredictos. Ambos archivos registran el veredicto del gate final. El informe principal también conserva el veredicto de Foundation. El informe del dataset enlaza los bytes exactos de su informe de auditoría mediante SHA-256.
- Los informes son complementarios a Evaluation Result v1. Un control del laboratorio puede abarcar múltiples recibos, un caso sintético, metadatos del productor o la ausencia de evidencia. Emitir un Evaluation Result por control requeriría inventar la correlación de invocación y los recibos esperados en ese contrato.

| Veredicto | Decisión |
| --- | --- |
| `GO` | Controles requeridos aprobados y sin limitaciones conocidas. |
| `GO WITH LIMITATIONS` | Controles requeridos aprobados con limitaciones explícitas o con un control opcional pendiente. |
| `NO-GO` | Control obligatorio fallido o bloqueado, evidencia contradictoria, auditoría inconsistente o veredicto del dataset inesperado. |

Las métricas indican el numerador y su denominador. Por ejemplo, mutaciones ejecutadas sobre un input apto y comparaciones de veredicto realmente efectuadas. Un denominador cero indica ausencia de observaciones. Los conteos de controles corresponden a comprobaciones, y los conteos de casos de Foundation a filas de conformidad por lenguaje y plataforma.

## Fronteras de confianza

La identidad del intento depende de la descarga de artefactos de GitHub Actions y su verificación de digest. La auditoría comprueba los bytes y correlaciones internas de recibos sin firma. Un productor autorizado puede emitir declaraciones coordinadas, y esta revisión no equivale a una atestación del runner. Los recibos de las dos denegaciones INPUT_INVALID carecen de identidad de escenario que permita distinguirlas individualmente. La expiración de una aprobación se verifica mediante el caso local `grant-expiry`. El diagnóstico de timeout y cancelación aporta evidencia del comportamiento observado por Foundation, con comprobaciones de sistema operativo fuera de este alcance. La evidencia tiene límites por archivo y por plataforma; se rechazan enlaces y entradas inesperadas. [Acción de descarga fijada en CI](https://github.com/actions/download-artifact/blob/70fc10c6e5e1ce46ad2ea6f2b72d43f7d47b13c3/action.yml)

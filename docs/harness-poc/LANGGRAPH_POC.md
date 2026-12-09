# LangGraph Harness · Proof of Concept

Las dos variantes ejecutan el mismo workflow sintético de revisión de un contador de reembolsos. La aplicación de reembolsos sigue su pipeline de producto. Requirements, Risk y Test Design usan respuestas versionadas de un proveedor simulado, y los dos grafos llaman a los controles compartidos.

La operación aprobable es `controlled-increment` de Foundation. El child process devuelve la suma del contador sintético y el harness confirma un único efecto en la tabla SQLite de la PoC. Se registra hora, scope, invocación y recibo real del worker. La escritura es local y el proveedor simulado carece de red y de autoridad para despachar.

## Ejecutar localmente

Requisitos de CI: Node 24.22.3 y CPython 3.14.10. Los comandos funcionan desde la raíz del checkout. Activar un entorno virtual de Python creado para la PoC o indicar su ejecutable con `HARNESS_PYTHON` para el corpus y el auditor.

```bash
npm ci --ignore-scripts
npm ci --prefix harness-poc --ignore-scripts
python -m pip install --only-binary=:all: --require-hashes -r harness-poc/requirements.txt
npx --no-install tsc -p harness-poc/tsconfig.json
node --no-warnings harness-poc/corpus.mjs typescript
node --no-warnings harness-poc/corpus.mjs python
node --no-warnings lab-quality/harness-audit.mjs
```

## Handoff y aprobación local

Generar un ID nuevo de 32 dígitos hexadecimales. El mismo ID identifica el thread a través de procesos. La variante Python admite los mismos argumentos usando `python -B harness-poc/python.py` como prefijo.

```bash
RUN=$(node -p "require('node:crypto').randomBytes(16).toString('hex')")
node --no-warnings harness-poc/run-node.mjs start --run "$RUN" --case happy
node --no-warnings harness-poc/run-node.mjs inspect --run "$RUN"
node --no-warnings harness-poc/run-node.mjs resume --run "$RUN" \
  --decision approve --actor local-owner --request "$REQUEST_ID" --fingerprint "$FINGERPRINT" --input 5
```

Leer `REQUEST_ID` y `FINGERPRINT` del resultado de `start` o `inspect`. Para rechazar, usar `--decision reject`. La primera llamada se interrumpe mediante LangGraph y devuelve el checkpoint de espera. La falta de decisión conserva la espera. Para una interrupción del proceso después de aprobar, usar `recover --run "$RUN"`. El corpus ejercita los puntos de interrupción deterministas bajo `--fixture`.

`local-owner` es la etiqueta de rol. El harness verifica el principal de la cuenta local que creó la corrida y el binding con request, acción, input, fingerprint, scope, tarea, corrida y vigencia. El experimento usa una cuenta local y trata como confiables el checkout y la cuenta que lo opera. Las decisiones del corpus se identifican como `FIXTURE`. La demostración manual se efectuó fuera de CI mediante aceptación humana explícita del check 5 → 6.

[Routing implementado](WORKFLOW_AND_ROUTING.md) · [Persistencia y recuperación](PERSISTENCE_AND_RECOVERY.md) · [Validación](VALIDATION_RESULTS.md)

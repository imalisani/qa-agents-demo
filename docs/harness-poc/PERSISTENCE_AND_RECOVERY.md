# Persistence and Recovery

Cada runtime usa su checkpointer SQLite de LangGraph con persistencia síncrona. TypeScript conecta el saver oficial al SQLite integrado en Node mediante una adaptación de statements y transacciones. Python usa el saver oficial con `sqlite3`. Los formatos internos del checkpoint se mantienen por runtime. El estado contractual, los eventos públicos y los casos de evaluación son comparables.

Por corrida hay dos stores. `checkpoints.sqlite` guarda el snapshot del grafo. `run.sqlite` conserva propiedad del proceso, transiciones autorizadas, grants, intenciones y efectos. Una transición vincula la revisión y el hash del estado de entrada a su salida persistida. El puente Python coteja el PID padre a nivel de proceso y la propiedad de la corrida. El plano de control reconoce solo nodos registrados, valida la decisión contra el comando local y consulta la aprobación persistida antes del efecto. El claim impide comandos concurrentes sobre el mismo run. La cuenta local del creador configura la frontera de confianza.

El harness persiste una intención que vincula clave, fingerprint, grant, invocación y hora de consumo. Luego despacha el tool fijo y registra el efecto de prueba en una tabla con clave única. Si encuentra el efecto persistido tras reiniciar, lo reconcilia y conserva el recibo. Si encuentra solo la intención, termina en `UNCERTAIN_EFFECT`. Una segunda respuesta a una aprobación consumida se rechaza. La protección demostrada se limita a la fila SQLite sintética.

| Interrupción controlada | Observación esperada tras reiniciar |
| --- | --- |
| Antes de la acción | El checkpoint tiene autorización y todavía carece de intención. Un nuevo proceso puede ejecutar. |
| Tras registrar intención | Se conserva la intención, con cero efectos. Debe terminar en estado incierto. |
| Tras producir efecto | Se observa una fila de efecto. Un nuevo proceso reconcilia la misma fila y recibo. |
| Tras reconciliar con el nodo de cierre pendiente | El proceso nuevo reanuda los nodos pendientes y registra la terminación. La fila y el recibo siguen siendo los mismos. |
| Tras registrar resultado | El nuevo proceso lee el estado completo y la fila permanece única. |

Los casos de reinicio terminan el proceso con código 86 y registran su PID. El corpus crea un proceso nuevo y el auditor verifica el checkpoint, la marca de interrupción y el conteo independiente de efectos. El fixture también comprueba la denegación ante una versión de checkpoint incompatible. Los stores permanecen locales con nombres generados y rutas fijas. Solo se publican artefactos sintéticos de CI.

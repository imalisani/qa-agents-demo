# Runtime Comparison

| Criterio | LangGraph.js 1.7.7 | LangGraph Python 1.3.0 |
| --- | --- | --- |
| API de grafo | StateGraph, Annotation, interrupt y Command | StateGraph, TypedDict, interrupt y Command |
| Foundation | Invocación directa al control compartido | Puente Node de proceso fijo, con límite y entorno filtrado |
| SQLite | Saver 1.1.1 con adaptación al SQLite incluido en Node | Saver 3.1.3 y sqlite3 de CPython |
| Contratos, proveedor y ledger | Misma implementación de control y fixture | Misma implementación de control y fixture |
| Auditoría | Oráculo común y decodificador de una copia SQLite | Oráculo común y un pequeño lector Python para la copia SQLite |
| Reproducibilidad | Lock npm, instalación con lifecycle desactivado | Lock con hashes e instalación con wheels |
| Punto de mantenimiento | Adaptación acotada del driver SQLite | Un intérprete adicional y un protocolo de proceso para integrar Foundation |

Ambos proyectos declaran licencia MIT. Las versiones fijadas usan Node 24 y CPython 3.14, que son los runtimes del pipeline. La instalación de npm mantiene la capa JavaScript del checkpointer y usa SQLite de Node. Los flags de tracing se desactivan para el proceso y el proveedor fixture carece de clientes de red. [LangGraph.js en npm](https://www.npmjs.com/package/@langchain/langgraph) · [LangGraph Python en PyPI](https://pypi.org/project/langgraph/1.3.0/) · [Persistencia JavaScript](https://docs.langchain.com/oss/javascript/langgraph/persistence) · [Persistencia Python](https://docs.langchain.com/oss/python/langgraph/persistence)

Cada job de la matriz ejecuta ambas variantes en el mismo runner y registra tres muestras de la ruta exitosa por runtime. Se registra latencia de arranque y reanudación de procesos, CPU del proceso principal y RSS cuando el runtime lo expone. El costo del puente queda incluido en la latencia de extremo a extremo. La CPU y RSS del proceso principal dejan fuera a sus hijos y el RSS de Python en Windows se registra como ausente. Estas medidas describen esta PoC y su infraestructura.

**Recomendación condicionada a los gates de ambos sistemas:** preferir TypeScript como runtime principal por la integración directa con Foundation y la eliminación del puente de ejecución durante el workflow. Python conserva su evidencia y demuestra integración mediante un adaptador. La recomendación queda en ADR-011 como `PROPOSED`, sujeta a aceptación humana. [ADR-011](../architecture/adr/ADR-011.md)

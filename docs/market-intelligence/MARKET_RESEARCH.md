# Investigación de mercado laboral

Consulta del **3 de diciembre de 2026** sobre el baseline `a31234a2559c65310b433d9d51ae6eea375cd2b2`. La muestra dirigida incluye **41 vacantes únicas de 33 empleadores o publicadores**. Hay 23 avisos fechados dentro de la ventana preferida, 7 anteriores todavía listados y 11 sin fecha verificable. [Datos por vacante](market-sample.json)

## Método y fuentes

1. Se buscaron títulos y variantes de QA, SDET, Performance, AI Testing, LLM Evaluation, agentic, harness y reliability junto con Argentina, países de LATAM, región y remoto mundial. Consultas reproducibles incluyen `"QA Automation Engineer" "Latin America" site:jobs.ashbyhq.com`, `"SDET" Mexico site:job-boards.greenhouse.io` y `"Performance Test Engineer" JMeter Argentina Mexico careers`. Se amplió con búsquedas por empleador.
2. Se cotejaron avisos indexados con las fichas originales y, cuando estaban disponibles, sus listados públicos en Greenhouse, Ashby y Lever. Para Zillow se consultó el detalle público de Workday. Se descartaron avisos redirigidos o ausentes en el ATS, bancos de talento, geografía no verificable y fichas sin detalle suficiente. DaCodes, Encora y varios resultados Ashby se descartaron en esa comprobación. Ruzora quedó fuera porque la asignación para un cliente específico no pudo confirmarse.
3. Se deduplicó por URL canónica, requisición y equivalencia de empleador, título y objetivo en variantes regionales. Caylent quedó en una sola fila para tres variantes por país. Sift Stack conserva dos requisiciones con objetivos diferentes. Tether conserva una ficha mundial. Las ubicaciones elegibles figuran en cada registro.
4. `publishedAt` usa la fecha del aviso o `first_published`, `publishedAt` o `startDate` del ATS. `null` significa que falta una fecha verificable. La fecha de indexación se descartó como sustituto. La ventana preferida comienza el 4 de septiembre y termina el 3 de diciembre, inclusive.
5. Se resumen tareas y se seleccionan menciones técnicas relevantes. `required` indica una exigencia individual, `requiredAlternatives` guarda opciones o ejemplos de una capacidad exigida, `preferred` el deseable y `roleContext` el stack o herramientas descritas en tareas. Familia, algunas etiquetas de seniority y los códigos de competencias se derivan del texto y están separados de los requisitos de herramientas.

Casos útiles para cotejo. [GlobalLogic · QA Automation Lead](https://careers.hitachi.com/qa-automation-lead-playwright-ai/job/IRC307024) · [Clara · SDET](https://job-boards.greenhouse.io/clara/jobs/5257408007) · [Capgemini · Performance](https://careers.capgemini.com/job/Aguascalientes-Performance-Test-Engineer/1445029033/) · [NTT DATA · AI Testing](https://job-boards.greenhouse.io/nttdatausa/jobs/8857428002) · [Tether · Harness](https://tether.recruitee.com/o/ai-harness-engineer-100-remote-worldwide-4)

## Composición

| Familia | Vacantes | % de 41 |
| --- | ---: | ---: |
| Quality Engineering | 8 | 19,5% |
| QA Automation | 11 | 26,8% |
| Agentic Engineering | 6 | 14,6% |
| AI Evaluation & Quality | 4 | 9,8% |
| SDET / Test Platform | 3 | 7,3% |
| Harness / AI Reliability | 5 | 12,2% |
| Performance Engineering | 4 | 9,8% |

| Estrato geográfico excluyente | Vacantes | % de 41 |
| --- | ---: | ---: |
| LATAM regional | 15 | 36,6% |
| LATAM multinacional | 6 | 14,6% |
| LATAM país | 7 | 17,1% |
| Argentina | 10 | 24,4% |
| LATAM internacional | 2 | 4,9% |
| Internacional mundial | 1 | 2,4% |

Argentina agrupa avisos exclusivos del país. LATAM país agrupa otro país latinoamericano. LATAM multinacional enumera varios países de la región. LATAM regional indica convocatoria regional. LATAM internacional incluye regiones adicionales y elegibilidad latinoamericana explícita. Internacional mundial declara alcance mundial. Hay 28 remotas, 2 remote-first con encuentros, 4 híbridas, 2 presenciales y 5 sin modalidad inequívoca. QA/SDET concentra 22/41 puestos, las tres familias de IA/harness suman 15/41 y performance dedicado suma 4/41.

## Frecuencias y combinaciones

La frecuencia total cuenta cada vacante una vez por tecnología en la unión de los cuatro tipos. Las columnas O, A, D y C pueden solaparse. A incluye opciones de una condición requerida. Java, JavaScript, Playwright API, Grafana, k6, Azure DevOps, Azure, Postman, Newman, LangChain y LangGraph conservan códigos distintos. [Matriz completa](technology-matrix.json)

| Tecnología | Avisos | % de 41 | O individual | A alternativa | D deseable | C contexto |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Playwright | 20 | 48,8% | 6 | 14 | 2 | 0 |
| TypeScript | 18 | 43,9% | 6 | 9 | 3 | 0 |
| Python | 17 | 41,5% | 7 | 6 | 4 | 0 |
| Selenium | 15 | 36,6% | 3 | 12 | 0 | 0 |
| Cypress | 13 | 31,7% | 1 | 12 | 0 | 0 |
| Postman | 13 | 31,7% | 1 | 8 | 3 | 1 |
| SQL | 12 | 29,3% | 10 | 0 | 1 | 2 |
| AWS | 11 | 26,8% | 3 | 3 | 5 | 0 |
| JavaScript | 11 | 26,8% | 1 | 10 | 0 | 0 |
| GitHub Actions | 10 | 24,4% | 1 | 4 | 4 | 2 |
| JMeter | 10 | 24,4% | 2 | 3 | 5 | 0 |
| Java | 8 | 19,5% | 1 | 5 | 1 | 1 |
| REST Assured | 8 | 19,5% | 0 | 4 | 3 | 1 |
| Appium | 7 | 17,1% | 2 | 2 | 3 | 0 |
| Docker | 6 | 14,6% | 3 | 1 | 1 | 2 |
| Claude Code | 5 | 12,2% | 0 | 4 | 0 | 1 |

| Combinación de menciones | Avisos de 41 | Avisos de 23 recientes |
| --- | ---: | ---: |
| Playwright + TypeScript | 11 | 7 |
| Playwright + Selenium | 11 | 6 |
| Selenium + Java | 5 | 1 |
| Playwright + JavaScript | 7 | 3 |
| Python + LangGraph | 2 | 1 |
| k6 + JMeter | 4 | 2 |
| Playwright + Postman | 9 | 5 |
| Appium + Python | 3 | 2 |
| Java + REST Assured | 5 | 1 |
| Java + JUnit | 2 | 1 |

Playwright y Selenium suelen compartir un conjunto de alternativas. En los 23 avisos con fecha reciente se observaron Playwright 13/23, TypeScript 11/23, Python 10/23, Selenium 7/23, Cypress 6/23, Java 3/23, JMeter 3/23, k6 2/23, LangGraph 2/23. La base de performance dedicado es pequeña. Las cifras favorecen Playwright/TS y justifican un caso acotado en Java, Python y JMeter, con los costos y oportunidades de reutilización explicados en la propuesta.

## Segmentación de Entrega 02B

Se reutilizó el dataset cerrado, con el mismo corte y las mismas codificaciones. Los grupos por familia son excluyentes y suman 41. La ventana reciente es un subconjunto transversal de 23 avisos fechados. Las celdas muestran **T/O/A/D/C**: menciones únicas totales, requisito individual, alternativa, deseable y contexto. Cada columna usa el denominador de su encabezado. T es la unión y las categorías pueden solaparse.

| Tecnología | Total (41) | 90 días (23) | QA/SDET (22) | IA/eval/harness (15) | Performance (4) |
| --- | --- | --- | --- | --- | --- |
| Playwright | 20/6/14/2/0 | 13/5/8/2/0 | 18/6/12/2/0 | 2/0/2/0/0 | 0/0/0/0/0 |
| TypeScript | 18/6/9/3/0 | 11/4/4/3/0 | 12/4/7/1/0 | 6/2/2/2/0 | 0/0/0/0/0 |
| JavaScript | 11/1/10/0/0 | 4/0/4/0/0 | 8/0/8/0/0 | 3/1/2/0/0 | 0/0/0/0/0 |
| Playwright API | 3/0/1/0/2 | 3/0/1/0/2 | 2/0/0/0/2 | 1/0/1/0/0 | 0/0/0/0/0 |
| Selenium | 15/3/12/0/0 | 7/2/5/0/0 | 12/2/10/0/0 | 1/0/1/0/0 | 2/1/1/0/0 |
| Cypress | 13/1/12/0/0 | 6/0/6/0/0 | 11/1/10/0/0 | 2/0/2/0/0 | 0/0/0/0/0 |
| WebdriverIO | 2/0/2/0/0 | 2/0/2/0/0 | 2/0/2/0/0 | 0/0/0/0/0 | 0/0/0/0/0 |
| Postman | 13/1/8/3/1 | 5/0/3/2/0 | 11/1/7/3/0 | 0/0/0/0/0 | 2/0/1/0/1 |
| Newman | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 |
| Java | 8/1/5/1/1 | 3/0/1/1/1 | 6/1/4/0/1 | 2/0/1/1/0 | 0/0/0/0/0 |
| Maven | 1/0/0/0/1 | 0/0/0/0/0 | 1/0/0/0/1 | 0/0/0/0/0 | 0/0/0/0/0 |
| JUnit | 2/0/1/1/0 | 1/0/0/1/0 | 2/0/1/1/0 | 0/0/0/0/0 | 0/0/0/0/0 |
| REST Assured | 8/0/4/3/1 | 3/0/1/2/0 | 8/0/4/3/1 | 0/0/0/0/0 | 0/0/0/0/0 |
| Python | 17/7/6/4/0 | 10/5/2/3/0 | 7/2/4/1/0 | 9/5/2/2/0 | 1/0/0/1/0 |
| Pytest | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 |
| Appium | 7/2/2/3/0 | 6/2/1/3/0 | 7/2/2/3/0 | 0/0/0/0/0 | 0/0/0/0/0 |
| SQL | 12/10/0/1/2 | 6/6/0/0/1 | 9/7/0/1/2 | 1/1/0/0/0 | 2/2/0/0/0 |
| PostgreSQL | 4/0/2/0/2 | 3/0/1/0/2 | 2/0/0/0/2 | 2/0/2/0/0 | 0/0/0/0/0 |
| JMeter | 10/2/3/5/0 | 3/0/1/2/0 | 6/1/0/5/0 | 0/0/0/0/0 | 4/1/3/0/0 |
| k6 | 4/0/0/4/0 | 2/0/0/2/0 | 4/0/0/4/0 | 0/0/0/0/0 | 0/0/0/0/0 |
| Docker | 6/3/1/1/2 | 3/1/1/1/0 | 3/2/0/1/1 | 3/1/1/0/1 | 0/0/0/0/0 |
| GitHub Actions | 10/1/4/4/2 | 8/1/3/3/2 | 9/1/3/4/2 | 1/0/1/0/0 | 0/0/0/0/0 |
| Pact | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 |
| Testcontainers | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 |
| LangGraph | 4/0/3/1/0 | 2/0/2/0/0 | 0/0/0/0/0 | 4/0/3/1/0 | 0/0/0/0/0 |
| Promptfoo | 2/0/1/2/0 | 2/0/1/2/0 | 0/0/0/0/0 | 2/0/1/2/0 | 0/0/0/0/0 |
| Vitest | 2/0/1/0/2 | 2/0/1/0/2 | 2/0/1/0/2 | 0/0/0/0/0 | 0/0/0/0/0 |
| Lighthouse | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 | 0/0/0/0/0 |

La matriz JSON incluye el detalle y porcentajes por grupo de todas las tecnologías codificadas y de los candidatos evaluados. El denominador reciente excluye 7 avisos anteriores y 11 sin fecha verificable. Performance tiene solo cuatro casos. JMeter figura en los cuatro, con una exigencia individual y tres alternativas. k6 aparece como deseable en cuatro avisos de QA/SDET. WebdriverIO figura en dos avisos, ambos como alternativa en QA/SDET. La aplicación técnica de Newman conserva cero menciones propias. Las co-menciones de un aviso pueden reflejar opciones dentro del mismo requisito. [Segmentos completos](technology-matrix.json)

## Reproducción y límites

`any(t) = Σ 1[t ∈ required ∪ flatten(requiredAlternatives) ∪ preferred ∪ roleContext]`. La frecuencia relativa es `any(t) / N × 100`. O, A, D y C se calculan sobre sus columnas por separado. Una co-mención cuenta si la unión contiene ambos términos. Para sensibilidad se filtran las fechas verificadas dentro de la ventana. Los denominadores son 41 y 23.

La muestra favorece ATS indexables, roles explícitos y empleadores que contratan en remoto. Varias requisiciones pertenecen al mismo empleador. Títulos de nicho se incluyen por función cuando el texto lo sostiene. Esta captura prioriza casos de portafolio y carece de base para inferir prevalencia poblacional o crecimiento histórico. La demanda de una herramienta poco visible en la muestra queda abierta.

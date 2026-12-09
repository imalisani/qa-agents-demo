// Set process-local controls before loading LangChain or LangGraph.
process.env.LANGCHAIN_TRACING = 'false';
process.env.LANGCHAIN_TRACING_V2 = 'false';
process.env.LANGSMITH_TRACING = 'false';
process.env.LANGSMITH_TRACING_V2 = 'false';
process.env.LANGSMITH_OTEL_ENABLED = 'false';
for (const name of ['LANGSMITH_API_KEY', 'LANGCHAIN_API_KEY', 'LANGGRAPH_API_KEY']) delete process.env[name];
try {
  await import('./typescript.ts');
} catch (error) {
  const code = error instanceof Error && /^[A-Z_]{3,50}$/.test(error.message) ? error.message : 'HARNESS_RUNTIME';
  console.log(JSON.stringify({ code }));
  process.exitCode = code === 'INCOMPATIBLE_CHECKPOINT' ? 4 : 2;
}

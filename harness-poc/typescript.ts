import { Annotation, Command, END, interrupt, START, StateGraph } from '@langchain/langgraph';
import { nodeCheckpointer } from './checkpoints.mjs';
import { statuses, approvalRequest } from './protocol.mjs';
import { closeSession, commandArgs, createSession, createState, ensureRunState, evaluateCommand,
  invokeNode, marker, publicSnapshot, readSessionMeta, saveSessionMeta } from './commands.mjs';

type RecordState = ReturnType<typeof createState> & {
  proposal?: object; request?: { id: string }; fingerprint?: string; crash?: boolean;
};
type Decision = ReturnType<typeof commandArgs>['decision'];
const shape = Annotation.Root({ record: Annotation<RecordState>() });
type Shared = typeof shape.State;
const go = (normal: string) => (state: Shared) => statuses.has(state.record.status) ? 'terminate' : normal;

const options = commandArgs(process.argv.slice(2));
const runtime = 'typescript';
const session = createSession(runtime, options, process.pid);
const configRun = { configurable: { thread_id: options.runId }, recursionLimit: 20, durability: 'sync' as const };
const checkpointer = nodeCheckpointer(session.checkpointFile);
try {
  if (options.command === 'start') saveSessionMeta(session, options.fixtureMode);
  const identity = readSessionMeta(session.env.path);
  session.env.interaction = identity.fixtureMode ? 'FIXTURE' : 'MANUAL_LOCAL';
  const run = (node: string) => async ({ record }: Shared) => {
    const response = node === 'approval' ? interrupt<ReturnType<typeof approvalRequest>, Decision>(approvalRequest(record)) : null;
    const next = await invokeNode(session, node, record, response);
    if (next.crash) process.exit(86);
    return { record: next as RecordState };
  };
  const graph = new StateGraph(shape)
    .addNode('init', run('init')).addNode('requirements', run('requirements')).addNode('risk', run('risk'))
    .addNode('design', run('design')).addNode('policy', run('policy')).addNode('approval', run('approval'))
    .addNode('prepare', run('prepare')).addNode('effect', run('effect')).addNode('reconcile', run('reconcile'))
    .addNode('terminate', run('terminate'))
    .addEdge(START, 'init')
    .addConditionalEdges('init', go('requirements'), ['requirements', 'terminate'])
    .addConditionalEdges('requirements', go('risk'), ['risk', 'terminate'])
    .addConditionalEdges('risk', go('design'), ['design', 'terminate'])
    .addConditionalEdges('design', go('policy'), ['policy', 'terminate'])
    .addConditionalEdges('policy', go('approval'), ['approval', 'terminate'])
    .addConditionalEdges('approval', go('prepare'), ['prepare', 'terminate'])
    .addConditionalEdges('prepare', go('effect'), ['effect', 'terminate'])
    .addConditionalEdges('effect', go('reconcile'), ['reconcile', 'terminate'])
    .addEdge('reconcile', 'terminate').addEdge('terminate', END).compile({ checkpointer });
  const before = await graph.getState(configRun);
  if (options.command !== 'start') ensureRunState(before.values.record, options.runId, identity.fixtureMode);
  const waiting = before.tasks.some(task => task.interrupts.length > 0);
  const choice = evaluateCommand(options, before.values.record, waiting, before.next);
  if (choice === 'refuse') {
    console.log(JSON.stringify({ code: 'NO_PENDING_APPROVAL', runId: options.runId }));
    process.exitCode = 3;
  } else {
    if (choice === 'start') await graph.invoke({ record: createState(session.env) }, configRun);
    if (choice === 'resume') await graph.invoke(new Command({ resume: options.decision }), configRun);
    if (choice === 'recover') await graph.invoke(null, configRun);
    const current = await graph.getState(configRun);
    if (['start', 'resume', 'recover'].includes(choice) && marker(session, current.values.record)) process.exit(86);
    const pending = current.tasks.some(task => task.interrupts.length > 0);
    const history = [];
    for await (const item of graph.getStateHistory(configRun, { limit: 30 })) {
      history.push({ id: item.config.configurable?.checkpoint_id, next: item.next, revision: item.values.record?.revision ?? null });
    }
    console.log(JSON.stringify(publicSnapshot(current.values.record, pending, current.next,
      current.config.configurable?.checkpoint_id, history, options, process.pid, runtime, identity.fixtureMode)));
  }
} finally {
  checkpointer.db.close();
  closeSession(session);
}

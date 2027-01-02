import { randomUUID } from 'node:crypto';
import { Annotation, Command, END, interrupt, START, StateGraph } from '@langchain/langgraph';
import { LocalEvidence } from '../../foundation/typescript/evidence.ts';
import { nodeCheckpointer } from '../checkpoints.mjs';
import { checkedFile } from '../storage.mjs';
import { Memory, marker } from './memory.ts';
import { rootFor } from './paths.ts';

const [run, commit, command, artifactId] = process.argv.slice(2);
if (process.argv.length < 5 || process.argv.length > 6 || !['start','resume','reject','late','inspect'].includes(command)) {
  throw new Error('OPERATOR_COMMAND');
}
const root = rootFor(run, command === 'start');
const clock = () => command === 'late' ? 121001 : command === 'inspect' ? 310000 : command === 'start' ? 1000 : 1050;
const store = new Memory(root, run, commit, clock, new LocalEvidence(root, { next: randomUUID }));
const shape = Annotation.Root({ decision: Annotation<'WAITING' | 'APPROVED' | 'DENIED'>() });
const scope = { configurable: { thread_id: run }, recursionLimit: 12, durability: 'sync' as const };
const visits: { role: string; fields: string[]; bytes: number; mock: string }[] = [];
const report = (status: string, more = {}) => console.log(JSON.stringify({ run, pid: process.pid,
  runtime: 'LangGraph.js', provider: 'SIMULATED', status, visits, ...more }));

if (command === 'inspect') {
  try {
    let working = 'UNEXPECTED';
    try { store.check(run); }
    catch (error) { working = (error as Error).message; }
    const history = store.history(run, 'audit').length;
    const ref = await store.evidence(run, 'design', artifactId);
    let knowledge = 'UNEXPECTED';
    try { store.knowledge(run, 'requirements', 'refund-confirmed', true); }
    catch (error) { knowledge = (error as Error).message; }
    report('INSPECTED', { working, history, evidence: ref.reason, knowledge });
  } finally { store.close(); }
} else {
  const checkpoints = nodeCheckpointer(checkedFile(root, 'checkpoints.sqlite'));
  try {
    if (command === 'start') {
      store.open({ objective: 'Verify a replayed refund', storyRef: 'RF-STORY-13',
        requirementIds: [], riskIds: [], restrictedNote: marker });
    } else {
      try { store.check(run); }
      catch (error) { report((error as Error).message); process.exitCode = 0; }
    }
    if (process.exitCode === undefined) {
      const visit = (role: 'requirements' | 'risk' | 'design', mock: string) => {
        const { output, fields, bytes } = store.project(run, role);
        visits.push({ role, fields, bytes, mock });
        return output;
      };
      const graph = new StateGraph(shape)
        .addNode('requirements', () => {
          const context = visit('requirements', 'REQUIREMENTS_FIXTURE');
          if (context.storyRef !== 'RF-STORY-13' || typeof context.objective !== 'string' || !context.objective.includes('replay')) {
            throw new Error('MOCK_CONTEXT');
          }
          const fact = store.knowledge(run, 'requirements', 'refund-confirmed', true);
          store.advance('requirements', fact.refs);
          store.append('HANDOFF', 'requirements-risk');
          return {};
        })
        .addNode('risk', () => {
          const context = visit('risk', 'RISK_FIXTURE');
          if (!Array.isArray(context.requirementIds) || !context.requirementIds.includes('RF-T04')) throw new Error('MOCK_CONTEXT');
          store.advance('risk', ['DUPLICATE-REFUND']);
          store.append('HANDOFF', 'risk-design');
          return {};
        })
        .addNode('approval', () => {
          const response = interrupt<{ run: string; capability: string }, string>({ run, capability: 'READ_ONLY' });
          if (response !== 'approve-fixture' && response !== 'reject-fixture') throw new Error('DECISION_INVALID');
          store.append(response === 'approve-fixture' ? 'APPROVED' : 'REJECTED', 'fixture-decision');
          return { decision: (response === 'approve-fixture' ? 'APPROVED' : 'DENIED') as 'APPROVED' | 'DENIED' };
        })
        .addNode('design', () => {
          const context = visit('design', 'DESIGN_FIXTURE');
          if (!Array.isArray(context.riskIds) || !context.riskIds.includes('DUPLICATE-REFUND')
            || !Array.isArray(context.requirementIds) || !context.requirementIds.includes('RF-T04')) throw new Error('MOCK_CONTEXT');
          store.append('RESULT', 'synthetic-checklist');
          return {};
        })
        .addEdge(START, 'requirements').addEdge('requirements', 'risk').addEdge('risk', 'approval')
        .addConditionalEdges('approval', state => state.decision === 'APPROVED' ? 'design' : END, ['design', END])
        .addEdge('design', END).compile({ checkpointer: checkpoints });
      const current = await graph.getState(scope);
      const waiting = current.tasks.some(task => task.interrupts.length > 0);
      if (command === 'start') {
        await graph.invoke({ decision: 'WAITING' }, scope);
        const queued = await graph.getState(scope);
        if (!queued.tasks.some(task => task.interrupts.length > 0)) throw new Error('NO_INTERRUPT');
        report('WAITING');
      } else if (!waiting) {
        report('NO_PENDING_APPROVAL');
      } else {
        await graph.invoke(new Command({ resume: command === 'reject' ? 'reject-fixture' : 'approve-fixture' }), scope);
        const ended = await graph.getState(scope);
        report(ended.values.decision === 'APPROVED' ? 'COMPLETED' : 'DENIED',
          { episodes: store.history(run, 'audit').map(row => row.kind) });
      }
    }
  } finally {
    checkpoints.db.close();
    store.close();
  }
}

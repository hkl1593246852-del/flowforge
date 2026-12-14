import test from 'node:test';
import assert from 'node:assert/strict';
import type { NodeDefinition, WorkflowGraph } from '@wf/shared';
import { hasErrors, topologicalSort, validateGraph } from './index.js';

const defs: NodeDefinition[] = [
  {
    id: 'input.text',
    kind: 'builtin',
    category: 'input',
    title: '文本输入',
    version: '1.0.0',
    inputs: [],
    outputs: [{ name: 'text', type: 'text' }],
    params: [{ key: 'value', label: '文本', type: 'textarea' }],
  },
  {
    id: 'llm.chat',
    kind: 'builtin',
    category: 'llm',
    title: 'LLM 对话',
    version: '1.0.0',
    inputs: [{ name: 'prompt', type: 'text', required: true }],
    outputs: [{ name: 'text', type: 'text' }],
    params: [{ key: 'model', label: '模型', type: 'string', required: true }],
  },
  {
    id: 'output.show',
    kind: 'builtin',
    category: 'output',
    title: '输出展示',
    version: '1.0.0',
    inputs: [{ name: 'value', type: 'any', required: true }],
    outputs: [{ name: 'value', type: 'any' }],
    params: [],
  },
];

function graph(
  nodes: WorkflowGraph['nodes'],
  edges: WorkflowGraph['edges'],
): WorkflowGraph {
  return { nodes, edges };
}

test('accepts a valid linear graph', () => {
  const g = graph(
    [
      { id: 'a', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: 'hi' } },
      { id: 'b', definitionId: 'llm.chat', position: { x: 0, y: 0 }, params: { model: 'm' } },
      { id: 'c', definitionId: 'output.show', position: { x: 0, y: 0 }, params: {} },
    ],
    [
      { id: 'e1', source: 'a', sourceHandle: 'text', target: 'b', targetHandle: 'prompt' },
      { id: 'e2', source: 'b', sourceHandle: 'text', target: 'c', targetHandle: 'value' },
    ],
  );
  assert.deepEqual(validateGraph(g, defs), []);
});

test('detects unknown port and missing required input/param', () => {
  const g = graph(
    [
      { id: 'a', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: 'hi' } },
      { id: 'c', definitionId: 'output.show', position: { x: 0, y: 0 }, params: {} },
      { id: 'd', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: 'x' } },
      { id: 'b', definitionId: 'llm.chat', position: { x: 0, y: 0 }, params: {} },
    ],
    [{ id: 'e1', source: 'a', sourceHandle: 'text', target: 'd', targetHandle: 'nope' }],
  );
  const issues = validateGraph(g, defs);
  assert.ok(issues.some((i) => i.code === 'EDGE_UNKNOWN_TARGET_PORT'));
  assert.ok(issues.some((i) => i.code === 'MISSING_REQUIRED_INPUT' && i.nodeId === 'c'));
  assert.ok(issues.some((i) => i.code === 'MISSING_REQUIRED_PARAM' && i.nodeId === 'b'));
  assert.equal(hasErrors(issues), true);
});

test('detects type mismatch', () => {
  const localDefs: NodeDefinition[] = [
    ...defs,
    {
      id: 'img',
      kind: 'builtin',
      category: 'image',
      title: 'image',
      version: '1.0.0',
      inputs: [{ name: 'image', type: 'image', required: true }],
      outputs: [{ name: 'image', type: 'image' }],
      params: [],
    },
  ];
  const g = graph(
    [
      { id: 'a', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: 'x' } },
      { id: 'i', definitionId: 'img', position: { x: 0, y: 0 }, params: {} },
    ],
    [{ id: 'e1', source: 'a', sourceHandle: 'text', target: 'i', targetHandle: 'image' }],
  );
  assert.ok(validateGraph(g, localDefs).some((i) => i.code === 'EDGE_TYPE_MISMATCH'));
});

test('detects cycles', () => {
  const cyclic: NodeDefinition[] = [
    {
      id: 'echo',
      kind: 'builtin',
      category: 'transform',
      title: 'echo',
      version: '1.0.0',
      inputs: [{ name: 'in', type: 'any', required: true }],
      outputs: [{ name: 'out', type: 'any' }],
      params: [],
    },
  ];
  const g = graph(
    [
      { id: 'a', definitionId: 'echo', position: { x: 0, y: 0 }, params: {} },
      { id: 'b', definitionId: 'echo', position: { x: 0, y: 0 }, params: {} },
    ],
    [
      { id: 'e1', source: 'a', sourceHandle: 'out', target: 'b', targetHandle: 'in' },
      { id: 'e2', source: 'b', sourceHandle: 'out', target: 'a', targetHandle: 'in' },
    ],
  );
  assert.ok(validateGraph(g, cyclic).some((i) => i.code === 'CYCLE_DETECTED'));
  assert.ok(topologicalSort(g).issues.some((i) => i.code === 'CYCLE_DETECTED'));
});

test('topological sort orders dependencies first', () => {
  const g = graph(
    [
      { id: 'a', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: 'hi' } },
      { id: 'b', definitionId: 'llm.chat', position: { x: 0, y: 0 }, params: { model: 'm' } },
      { id: 'c', definitionId: 'output.show', position: { x: 0, y: 0 }, params: {} },
    ],
    [
      { id: 'e1', source: 'a', sourceHandle: 'text', target: 'b', targetHandle: 'prompt' },
      { id: 'e2', source: 'b', sourceHandle: 'text', target: 'c', targetHandle: 'value' },
    ],
  );
  const result = topologicalSort(g);
  assert.deepEqual(result.issues, []);
  assert.ok(result.order.indexOf('a') < result.order.indexOf('b'));
  assert.ok(result.order.indexOf('b') < result.order.indexOf('c'));
});

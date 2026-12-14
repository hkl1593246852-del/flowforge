// End-to-end smoke test for the M0/M1 API.
// Prerequisites: API running on :3000 in dev/memory mode with OPENROUTER_BASE_URL pointing to mock.
// Usage: node scripts/e2e.mjs
import assert from 'node:assert/strict';

const BASE = process.env.API_BASE ?? 'http://localhost:3000/api';
const authHeaders = {
  'x-dev-user-id': 'dev_e2e_user',
  'x-dev-user-email': 'e2e@dev.local',
  'content-type': 'application/json',
};

async function api(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { ...authHeaders, ...(options.headers ?? {}) },
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function streamEvents(runId, onEvent) {
  const res = await fetch(`${BASE}/runs/${runId}/events`, { headers: authHeaders });
  assert.equal(res.status, 200, 'SSE endpoint should return 200');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  const events = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep;
    while ((sep = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const dataLines = chunk
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim());
      if (dataLines.length) {
        const event = JSON.parse(dataLines.join('\n'));
        events.push(event);
        if (onEvent) await onEvent(event, events);
      }
    }
  }
  return events;
}

async function collectRunEvents(runId) {
  return streamEvents(runId);
}

const demoGraph = {
  nodes: [
    {
      id: 'n_input',
      definitionId: 'input.text',
      position: { x: 60, y: 120 },
      params: { value: '你好，工作流！' },
    },
    {
      id: 'n_llm',
      definitionId: 'llm.chat',
      position: { x: 360, y: 120 },
      params: { model: 'mock/model', system_prompt: 'mock system', temperature: 0.2 },
    },
    {
      id: 'n_out',
      definitionId: 'output.show',
      position: { x: 660, y: 120 },
      params: { label: '回复' },
    },
  ],
  edges: [
    { id: 'e1', source: 'n_input', sourceHandle: 'text', target: 'n_llm', targetHandle: 'prompt' },
    { id: 'e2', source: 'n_llm', sourceHandle: 'text', target: 'n_out', targetHandle: 'value' },
  ],
};

async function main() {
  console.log('1) health');
  const health = await api('/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.authMode, 'dev');

  console.log('2) auth guard + /me');
  const unauth = await fetch(`${BASE}/me`);
  assert.equal(unauth.status, 401);
  const me = await api('/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.profile.id, 'dev_e2e_user');

  console.log('3) node catalog');
  const nodes = await api('/nodes');
  assert.equal(nodes.status, 200);
  const ids = nodes.data.nodes.map((n) => n.id);
  assert.ok(ids.includes('input.text'));
  assert.ok(ids.includes('input.image'));
  assert.ok(ids.includes('llm.chat'));
  assert.ok(ids.includes('image.generate'));
  assert.ok(ids.includes('video.generate'));
  assert.ok(ids.includes('transform.concat'));
  assert.ok(ids.includes('output.show'));

  console.log('4) workflow CRUD + validate + run (success path)');
  const created = await api('/workflows', {
    method: 'POST',
    body: JSON.stringify({ title: 'E2E 示例' }),
  });
  assert.equal(created.status, 201);
  const wfId = created.data.id;

  const updated = await api(`/workflows/${wfId}`, {
    method: 'PATCH',
    body: JSON.stringify({ graph: demoGraph, description: 'e2e demo' }),
  });
  assert.equal(updated.status, 200);

  const validation = await api(`/workflows/${wfId}/validate`, { method: 'POST' });
  assert.equal(validation.status, 201);
  assert.equal(validation.data.valid, true, JSON.stringify(validation.data.issues));

  const runRes = await api(`/workflows/${wfId}/runs`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  assert.equal(runRes.status, 201);
  const runId = runRes.data.id;

  const events = await collectRunEvents(runId);
  const types = events.map((e) => e.type);
  assert.ok(types.includes('run.started'));
  assert.ok(types.includes('node.started'));
  assert.ok(types.includes('node.succeeded'));
  assert.equal(types[types.length - 1], 'run.succeeded', `events: ${types.join(', ')}`);

  const detail = await api(`/runs/${runId}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.data.status, 'succeeded');
  assert.equal(detail.data.nodeExecutions.length, 3);
  assert.ok(detail.data.nodeExecutions.every((e) => e.status === 'succeeded'));
  assert.match(detail.data.outputs.results[0].value, /\[mock\] 你好，工作流！/);
  assert.equal(detail.data.outputs.results[0].label, '回复');

  console.log('5) validation rejects broken graph');
  const badWf = await api('/workflows', { method: 'POST', body: JSON.stringify({ title: 'Bad' }) });
  const badGraph = {
    nodes: [
      { id: 'a', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: 'x' } },
      { id: 'out', definitionId: 'output.show', position: { x: 0, y: 0 }, params: {} },
    ],
    edges: [],
  };
  await api(`/workflows/${badWf.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ graph: badGraph }),
  });
  const badValidate = await api(`/workflows/${badWf.data.id}/validate`, { method: 'POST' });
  assert.equal(badValidate.data.valid, false);
  assert.ok(badValidate.data.issues.some((i) => i.code === 'MISSING_REQUIRED_INPUT'));
  const badRun = await api(`/workflows/${badWf.data.id}/runs`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  assert.equal(badRun.status, 400);
  assert.equal(badRun.data.code, 'INVALID_WORKFLOW');

  console.log('6) node failure propagates failure + downstream skipped');
  const failWf = await api('/workflows', { method: 'POST', body: JSON.stringify({ title: 'Fail' }) });
  const failGraph = structuredClone(demoGraph);
  failGraph.nodes[1].params.model = 'fail/model';
  await api(`/workflows/${failWf.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ graph: failGraph }),
  });
  const failRun = await api(`/workflows/${failWf.data.id}/runs`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  const failEvents = await collectRunEvents(failRun.data.id);
  assert.equal(failEvents[failEvents.length - 1].type, 'run.failed');
  const failDetail = await api(`/runs/${failRun.data.id}`);
  const byNode = Object.fromEntries(failDetail.data.nodeExecutions.map((e) => [e.nodeId, e.status]));
  assert.equal(byNode.n_input, 'succeeded');
  assert.equal(byNode.n_llm, 'failed');
  assert.equal(byNode.n_out, 'skipped');

  console.log('6.5) multi-branch DAG merge (concat node)');
  const concatWf = await api('/workflows', {
    method: 'POST',
    body: JSON.stringify({ title: 'Concat' }),
  });
  const concatGraph = {
    nodes: [
      { id: 'a', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: 'Hello' } },
      { id: 'b', definitionId: 'input.text', position: { x: 0, y: 100 }, params: { value: 'World' } },
      { id: 'c', definitionId: 'transform.concat', position: { x: 200, y: 50 }, params: { separator: ' | ' } },
      { id: 'o', definitionId: 'output.show', position: { x: 400, y: 50 }, params: { label: '合并' } },
    ],
    edges: [
      { id: 'e1', source: 'a', sourceHandle: 'text', target: 'c', targetHandle: 'text_a' },
      { id: 'e2', source: 'b', sourceHandle: 'text', target: 'c', targetHandle: 'text_b' },
      { id: 'e3', source: 'c', sourceHandle: 'text', target: 'o', targetHandle: 'value' },
    ],
  };
  await api(`/workflows/${concatWf.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ graph: concatGraph }),
  });
  const concatRun = await api(`/workflows/${concatWf.data.id}/runs`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  await collectRunEvents(concatRun.data.id);
  const concatDetail = await api(`/runs/${concatRun.data.id}`);
  assert.equal(concatDetail.data.status, 'succeeded');
  assert.equal(concatDetail.data.outputs.results[0].value, 'Hello | World');

  console.log('6.6) cancel running workflow');
  const slowWf = await api('/workflows', { method: 'POST', body: JSON.stringify({ title: 'Slow' }) });
  const slowGraph = structuredClone(demoGraph);
  slowGraph.nodes[1].params.model = 'slow/model';
  await api(`/workflows/${slowWf.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ graph: slowGraph }),
  });
  const slowRun = await api(`/workflows/${slowWf.data.id}/runs`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  let cancelRequested = false;
  const slowEvents = await streamEvents(slowRun.data.id, async (event) => {
    if (!cancelRequested && event.type === 'node.started' && event.nodeId === 'n_llm') {
      cancelRequested = true;
      await api(`/runs/${slowRun.data.id}/cancel`, { method: 'POST' });
    }
  });
  assert.ok(cancelRequested, 'should have seen llm node start');
  assert.equal(slowEvents[slowEvents.length - 1].type, 'run.canceled');
  const slowDetail = await api(`/runs/${slowRun.data.id}`);
  assert.equal(slowDetail.data.status, 'canceled');

  console.log('7) ownership isolation');
  const otherMe = await api(`/workflows/${wfId}`, {
    headers: { 'x-dev-user-id': 'dev_other_user', 'x-dev-user-email': 'other@dev.local' },
  });
  assert.equal(otherMe.status, 403);

  console.log('8) delete workflow');
  const del = await api(`/workflows/${wfId}`, { method: 'DELETE' });
  assert.equal(del.status, 200);
  const gone = await api(`/workflows/${wfId}`);
  assert.equal(gone.status, 404);

  // ================= M2 =================
  console.log('9) M2 image generation node');
  const imgWf = await api('/workflows', { method: 'POST', body: JSON.stringify({ title: 'Image' }) });
  const imgGraph = {
    nodes: [
      { id: 'in', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: '一只赛博朋克猫' } },
      { id: 'gen', definitionId: 'image.generate', position: { x: 0, y: 0 }, params: { model: 'mock/image-model', aspect_ratio: '1:1' } },
      { id: 'out', definitionId: 'output.show', position: { x: 0, y: 0 }, params: { label: '图片' } },
    ],
    edges: [
      { id: 'e1', source: 'in', sourceHandle: 'text', target: 'gen', targetHandle: 'prompt' },
      { id: 'e2', source: 'gen', sourceHandle: 'image', target: 'out', targetHandle: 'value' },
    ],
  };
  await api(`/workflows/${imgWf.data.id}`, { method: 'PATCH', body: JSON.stringify({ graph: imgGraph }) });
  const imgVal = await api(`/workflows/${imgWf.data.id}/validate`, { method: 'POST' });
  assert.equal(imgVal.data.valid, true, JSON.stringify(imgVal.data.issues));
  const imgRun = await api(`/workflows/${imgWf.data.id}/runs`, { method: 'POST', body: JSON.stringify({}) });
  await collectRunEvents(imgRun.data.id);
  const imgDetail = await api(`/runs/${imgRun.data.id}`);
  assert.equal(imgDetail.data.status, 'succeeded');
  assert.match(imgDetail.data.outputs.results[0].value, /^data:image\/png;base64,/);

  console.log('10) M2 video generation node (async submit + poll)');
  const vidWf = await api('/workflows', { method: 'POST', body: JSON.stringify({ title: 'Video' }) });
  const vidGraph = {
    nodes: [
      { id: 'in', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: '海边日落延时摄影' } },
      { id: 'gen', definitionId: 'video.generate', position: { x: 0, y: 0 }, params: { duration: 3, aspect_ratio: '16:9' } },
      { id: 'out', definitionId: 'output.show', position: { x: 0, y: 0 }, params: { label: '视频' } },
    ],
    edges: [
      { id: 'e1', source: 'in', sourceHandle: 'text', target: 'gen', targetHandle: 'prompt' },
      { id: 'e2', source: 'gen', sourceHandle: 'video', target: 'out', targetHandle: 'value' },
    ],
  };
  await api(`/workflows/${vidWf.data.id}`, { method: 'PATCH', body: JSON.stringify({ graph: vidGraph }) });
  const vidRun = await api(`/workflows/${vidWf.data.id}/runs`, { method: 'POST', body: JSON.stringify({}) });
  const vidEvents = await collectRunEvents(vidRun.data.id);
  assert.ok(vidEvents.some((e) => e.type === 'node.progress' && e.nodeId === 'gen'));
  const vidDetail = await api(`/runs/${vidRun.data.id}`);
  assert.equal(vidDetail.data.status, 'succeeded');
  assert.match(vidDetail.data.outputs.results[0].value, /\/media\/mock-video\.mp4$/);

  console.log('11) M2 declarative custom HTTP node package');
  const pkgRes = await api('/node-packages', {
    method: 'POST',
    body: JSON.stringify({
      name: 'e2e-tools',
      version: '1.0.0',
      description: 'e2e custom node',
      nodes: [
        {
          id: 'echo',
          title: 'Echo 节点',
          category: 'transform',
          inputs: [{ name: 'text', type: 'text', title: '输入', required: true }],
          outputs: [{ name: 'text', type: 'text', title: '输出' }],
          params: [],
          runtime: {
            type: 'http',
            url: 'http://127.0.0.1:4010/custom/echo',
            method: 'POST',
            bodyTemplate: { text: '{{inputs.text}}' },
            responseMap: { text: 'result' },
          },
        },
      ],
    }),
  });
  assert.equal(pkgRes.status, 201, JSON.stringify(pkgRes.data));
  const customDefId = pkgRes.data.definitions[0].id;
  assert.equal(customDefId, 'custom:e2e-tools:echo');
  const nodesBeforePublish = await api('/nodes');
  assert.ok(!nodesBeforePublish.data.nodes.some((n) => n.id === customDefId), 'draft package should not be in node catalog');
  const pubRes = await api(`/node-packages/${pkgRes.data.package.id}/publish`, { method: 'POST' });
  assert.equal(pubRes.status, 201);
  const nodesAfterPublish = await api('/nodes');
  assert.ok(nodesAfterPublish.data.nodes.some((n) => n.id === customDefId), 'published custom node should be in catalog');

  const customWf = await api('/workflows', { method: 'POST', body: JSON.stringify({ title: 'Custom' }) });
  const customGraph = {
    nodes: [
      { id: 'in', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: '来自自定义节点' } },
      { id: 'c', definitionId: customDefId, position: { x: 0, y: 0 }, params: {} },
      { id: 'out', definitionId: 'output.show', position: { x: 0, y: 0 }, params: { label: '自定义结果' } },
    ],
    edges: [
      { id: 'e1', source: 'in', sourceHandle: 'text', target: 'c', targetHandle: 'text' },
      { id: 'e2', source: 'c', sourceHandle: 'text', target: 'out', targetHandle: 'value' },
    ],
  };
  await api(`/workflows/${customWf.data.id}`, { method: 'PATCH', body: JSON.stringify({ graph: customGraph }) });
  const customValidate = await api(`/workflows/${customWf.data.id}/validate`, { method: 'POST' });
  assert.equal(customValidate.data.valid, true, JSON.stringify(customValidate.data.issues));
  const customRun = await api(`/workflows/${customWf.data.id}/runs`, { method: 'POST', body: JSON.stringify({}) });
  await collectRunEvents(customRun.data.id);
  const customDetail = await api(`/runs/${customRun.data.id}`);
  assert.equal(customDetail.data.status, 'succeeded');
  assert.equal(customDetail.data.outputs.results[0].value, '[custom] 来自自定义节点');

  await api(`/node-packages/${pkgRes.data.package.id}/disable`, { method: 'POST' });
  const nodesAfterDisable = await api('/nodes');
  assert.ok(!nodesAfterDisable.data.nodes.some((n) => n.id === customDefId), 'disabled custom node should be removed');
  await api(`/node-packages/${pkgRes.data.package.id}`, { method: 'DELETE' });

  // ================= M3 =================
  console.log('12) M3 AI Agent workflow orchestration');
  const sessionRes = await api('/agent/sessions', { method: 'POST', body: JSON.stringify({}) });
  assert.equal(sessionRes.status, 201);
  const agentSessionId = sessionRes.data.session.id;
  const agentRes = await api(`/agent/sessions/${agentSessionId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ content: '做一个宣传文案助手' }),
  });
  assert.equal(agentRes.status, 201, JSON.stringify(agentRes.data));
  assert.equal(agentRes.data.valid, true, JSON.stringify(agentRes.data.issues));
  assert.ok(agentRes.data.graph.nodes.length >= 3);
  assert.ok(agentRes.data.graph.nodes.some((n) => n.definitionId === 'llm.chat'));
  const agentSession = await api(`/agent/sessions/${agentSessionId}`);
  assert.equal(agentSession.data.session.messages.length, 2);
  assert.ok(agentSession.data.session.lastPlan);
  const agentImgRes = await api(`/agent/sessions/${agentSessionId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ content: '生成一张图片并展示' }),
  });
  assert.equal(agentImgRes.data.valid, true);
  assert.ok(agentImgRes.data.graph.nodes.some((n) => n.definitionId === 'image.generate'));
  const otherAgent = await api(`/agent/sessions/${agentSessionId}`, {
    headers: { 'x-dev-user-id': 'dev_other_user', 'x-dev-user-email': 'other@dev.local' },
  });
  assert.equal(otherAgent.status, 403);

  // ================= M4 =================
  console.log('13) M4 publish app -> market -> run -> remix -> unpublish');
  const appWf = await api('/workflows', { method: 'POST', body: JSON.stringify({ title: '文案生成器' }) });
  const appGraph = {
    nodes: [
      { id: 'topic', definitionId: 'input.text', position: { x: 0, y: 0 }, params: { value: '新品咖啡' } },
      { id: 'llm', definitionId: 'llm.chat', position: { x: 0, y: 0 }, params: { model: 'mock/model' } },
      { id: 'out', definitionId: 'output.show', position: { x: 0, y: 0 }, params: { label: '宣传文案' } },
    ],
    edges: [
      { id: 'e1', source: 'topic', sourceHandle: 'text', target: 'llm', targetHandle: 'prompt' },
      { id: 'e2', source: 'llm', sourceHandle: 'text', target: 'out', targetHandle: 'value' },
    ],
  };
  await api(`/workflows/${appWf.data.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ graph: appGraph, description: '输入主题生成宣传文案' }),
  });
  const createAppRes = await api('/apps', {
    method: 'POST',
    body: JSON.stringify({
      workflowId: appWf.data.id,
      title: 'E2E 文案生成器',
      description: '输入主题生成宣传文案',
      category: '文本',
      slug: 'e2e-copywriter',
    }),
  });
  assert.equal(createAppRes.status, 201, JSON.stringify(createAppRes.data));
  const createdApp = createAppRes.data;
  assert.equal(createdApp.status, 'draft');
  assert.equal(createdApp.inputSchema.fields.length, 1);
  assert.equal(createdApp.inputSchema.fields[0].key, 'topic');
  assert.equal(createdApp.inputSchema.fields[0].label, '文本输入');

  const marketBefore = await api('/apps');
  assert.ok(!marketBefore.data.apps.some((a) => a.slug === 'e2e-copywriter'));

  const publishAppRes = await api(`/apps/${createdApp.id}/publish`, { method: 'POST' });
  assert.equal(publishAppRes.status, 201);
  assert.equal(publishAppRes.data.status, 'published');

  const marketAfter = await api('/apps');
  assert.ok(marketAfter.data.apps.some((a) => a.slug === 'e2e-copywriter'));
  const searchMarket = await api('/apps?q=文案&category=文本');
  assert.ok(searchMarket.data.apps.some((a) => a.slug === 'e2e-copywriter'));

  const appDetail = await api('/apps/e2e-copywriter');
  assert.equal(appDetail.status, 200);
  assert.equal(appDetail.data.title, 'E2E 文案生成器');

  const missingInput = await api('/apps/e2e-copywriter/runs', {
    method: 'POST',
    body: JSON.stringify({ inputs: {} }),
  });
  assert.equal(missingInput.status, 400);
  assert.equal(missingInput.data.code, 'MISSING_APP_INPUT');

  const appRunRes = await api('/apps/e2e-copywriter/runs', {
    method: 'POST',
    body: JSON.stringify({ inputs: { topic: '来自应用层的问候' } }),
  });
  assert.equal(appRunRes.status, 201, JSON.stringify(appRunRes.data));
  await collectRunEvents(appRunRes.data.run.id);
  const appRunDetail = await api(`/runs/${appRunRes.data.run.id}`);
  assert.equal(appRunDetail.data.status, 'succeeded');
  assert.match(appRunDetail.data.outputs.results[0].value, /\[mock\] 来自应用层的问候/);
  await new Promise((r) => setTimeout(r, 80));
  const myAppRuns = await api('/apps/e2e-copywriter/runs');
  assert.equal(myAppRuns.data.runs.length, 1);
  assert.equal(myAppRuns.data.runs[0].status, 'succeeded');

  const remixRes = await api('/apps/e2e-copywriter/remix', { method: 'POST' });
  assert.equal(remixRes.status, 201);
  assert.equal(remixRes.data.graph.nodes.length, 3);
  assert.match(remixRes.data.title, /副本/);

  const unpubRes = await api(`/apps/${createdApp.id}/unpublish`, { method: 'POST' });
  assert.equal(unpubRes.status, 201);
  const marketUnpublished = await api('/apps');
  assert.ok(!marketUnpublished.data.apps.some((a) => a.slug === 'e2e-copywriter'));
  const otherApp = await api('/apps/e2e-copywriter', {
    headers: { 'x-dev-user-id': 'dev_other_user', 'x-dev-user-email': 'other@dev.local' },
  });
  assert.equal(otherApp.status, 404);

  console.log('\n✅ All e2e checks passed');
}

main().catch((err) => {
  console.error('❌ E2E failed:', err);
  process.exit(1);
});

// Lightweight mock of OpenRouter + video provider + custom HTTP target for local e2e testing.
// Usage: node scripts/mock-openrouter.mjs [port]
import http from 'node:http';
import { randomUUID } from 'node:crypto';

const port = Number(process.argv[2] ?? 4010);
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const videoTasks = new Map();

function readBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => resolve(body));
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function agentGraph(userContent) {
  const wantsImage = /图片|图像|海报|image/i.test(userContent);
  if (wantsImage) {
    return {
      nodes: [
        {
          id: 'n_input',
          definitionId: 'input.text',
          position: { x: 60, y: 140 },
          params: { value: '一张科幻城市海报，霓虹灯，电影感' },
        },
        {
          id: 'n_img',
          definitionId: 'image.generate',
          position: { x: 340, y: 120 },
          params: { model: 'mock/image-model', aspect_ratio: '16:9' },
        },
        {
          id: 'n_out',
          definitionId: 'output.show',
          position: { x: 640, y: 140 },
          params: { label: '生成图片' },
        },
      ],
      edges: [
        { id: 'e1', source: 'n_input', sourceHandle: 'text', target: 'n_img', targetHandle: 'prompt' },
        { id: 'e2', source: 'n_img', sourceHandle: 'image', target: 'n_out', targetHandle: 'value' },
      ],
    };
  }
  const demand = /用户需求：([^\n]+)/.exec(userContent)?.[1] ?? 'AI 工作流';
  return {
    nodes: [
      {
        id: 'n_input',
        definitionId: 'input.text',
        position: { x: 60, y: 140 },
        params: { value: demand.slice(0, 100) },
      },
      {
        id: 'n_llm',
        definitionId: 'llm.chat',
        position: { x: 340, y: 120 },
        params: { model: 'mock/model', system_prompt: '你是一个简洁的中文助手。' },
      },
      {
        id: 'n_out',
        definitionId: 'output.show',
        position: { x: 640, y: 140 },
        params: { label: 'AI 回复' },
      },
    ],
    edges: [
      { id: 'e1', source: 'n_input', sourceHandle: 'text', target: 'n_llm', targetHandle: 'prompt' },
      { id: 'e2', source: 'n_llm', sourceHandle: 'text', target: 'n_out', targetHandle: 'value' },
    ],
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);

  // ============ Custom HTTP node target ============
  if (req.method === 'POST' && url.pathname === '/custom/echo') {
    const raw = await readBody(req);
    let parsed = {};
    try {
      parsed = raw ? JSON.parse(raw) : {};
    } catch {
      parsed = {};
    }
    sendJson(res, 200, { result: `[custom] ${parsed.text ?? ''}`, received: parsed });
    return;
  }

  // ============ Video provider mock ============
  if (req.method === 'POST' && url.pathname === '/video/submit') {
    const raw = await readBody(req);
    let body = {};
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      body = {};
    }
    const taskId = randomUUID();
    videoTasks.set(taskId, { polls: 0, prompt: body.prompt });
    sendJson(res, 200, { taskId });
    return;
  }
  if (req.method === 'GET' && url.pathname.startsWith('/video/status/')) {
    const taskId = decodeURIComponent(url.pathname.slice('/video/status/'.length));
    const task = videoTasks.get(taskId);
    if (!task) {
      sendJson(res, 404, { error: 'task not found' });
      return;
    }
    task.polls += 1;
    if (task.polls < 2) {
      sendJson(res, 200, { status: 'running', progress: 40 });
    } else {
      sendJson(res, 200, {
        status: 'succeeded',
        videoUrl: `http://127.0.0.1:${port}/media/mock-video.mp4`,
      });
    }
    return;
  }
  if (req.method === 'GET' && url.pathname === '/media/mock-video.mp4') {
    res.writeHead(200, { 'Content-Type': 'video/mp4' });
    res.end(Buffer.from('mock-mp4-bytes'));
    return;
  }

  // ============ OpenRouter chat/completions mock ============
  if (req.method === 'POST' && url.pathname.startsWith('/v1/chat/completions')) {
    const raw = await readBody(req);
    let payload = {};
    try {
      payload = JSON.parse(raw);
    } catch {
      sendJson(res, 400, { error: { message: 'invalid json' } });
      return;
    }
    const model = payload.model ?? 'mock';
    const messages = payload.messages ?? [];
    const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
    const lastUser =
      typeof lastUserMsg?.content === 'string'
        ? lastUserMsg.content
        : Array.isArray(lastUserMsg?.content)
          ? lastUserMsg.content.map((part) => part?.text ?? '').join(' ')
          : '';
    const systemText = messages
      .filter((m) => m.role === 'system')
      .map((m) => String(m.content ?? ''))
      .join('\n');

    const isImageRequest =
      Array.isArray(payload.modalities) && payload.modalities.includes('image');
    const isAgentRequest = systemText.includes('FlowForge 的工作流编排 Agent');

    const delay = model === 'slow/model' ? 2500 : 100;
    setTimeout(() => {
      if (model === 'fail/model' || String(lastUser).includes('[FAIL]')) {
        sendJson(res, 500, { error: { message: 'mock upstream failure' } });
        return;
      }
      if (isImageRequest) {
        sendJson(res, 200, {
          id: 'mock-image',
          model,
          choices: [
            {
              index: 0,
              message: {
                role: 'assistant',
                content: '',
                images: [{ type: 'image_url', image_url: { url: TINY_PNG } }],
              },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 },
        });
        return;
      }
      if (isAgentRequest) {
        const graph = agentGraph(lastUser);
        sendJson(res, 200, {
          id: 'mock-agent',
          model,
          choices: [
            {
              index: 0,
              message: {
                role: 'assistant',
                content: JSON.stringify({ reply: '已根据需求生成工作流草稿，请应用到画布。', graph }),
              },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 20, completion_tokens: 40, total_tokens: 60 },
        });
        return;
      }
      sendJson(res, 200, {
        id: 'mock-completion',
        model,
        choices: [
          {
            index: 0,
            message: { role: 'assistant', content: `[mock] ${lastUser}` },
            finish_reason: 'stop',
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 12, total_tokens: 22 },
      });
    }, delay);
    return;
  }

  sendJson(res, 404, { error: 'not found' });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Mock OpenRouter listening on http://127.0.0.1:${port}`);
});

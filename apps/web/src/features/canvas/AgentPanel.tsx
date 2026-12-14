import { useRef, useState } from 'react';
import type { WorkflowGraph } from '@wf/shared';
import type { ValidationIssue } from '@wf/graph-validator';
import { api, ApiError } from '../../lib/api';

interface Props {
  workflowId: string;
  graph: WorkflowGraph;
  onApply: (graph: WorkflowGraph) => void;
  onClose: () => void;
}

interface ChatItem {
  role: 'user' | 'assistant';
  content: string;
  graph?: WorkflowGraph | null;
  issues?: ValidationIssue[];
  valid?: boolean;
}

const EXAMPLES = [
  '做一个文案助手：用户输入主题，LLM 生成一段宣传文案并展示结果',
  '把两个文本输入拼接起来，交给 LLM 改写后输出',
  '生成一张 16:9 的科幻城市海报，并展示图片',
];

export default function AgentPanel({ workflowId, graph, onApply, onClose }: Props) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  function scrollToBottom() {
    window.setTimeout(() => {
      if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    }, 30);
  }

  async function send(contentOverride?: string) {
    const content = (contentOverride ?? input).trim();
    if (!content || loading) return;
    setError(null);
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content }]);
    setLoading(true);
    scrollToBottom();
    try {
      let sid = sessionId;
      if (!sid) {
        const res = await api.createAgentSession({ workflowId });
        sid = res.session.id;
        setSessionId(sid);
      }
      const result = await api.sendAgentMessage(sid, {
        content,
        currentGraph: graph,
        workflowId,
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: result.reply || (result.valid ? '已生成工作流。' : '生成结果未通过校验。'),
          graph: result.graph,
          issues: result.issues,
          valid: result.valid,
        },
      ]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Agent 请求失败');
    } finally {
      setLoading(false);
      scrollToBottom();
    }
  }

  return (
    <aside className="agent-drawer">
      <div className="agent-head">
        <div>
          <div className="panel-title">✨ AI 编排助手</div>
          <div className="hint small">用自然语言生成或修改工作流</div>
        </div>
        <button className="btn ghost small" onClick={onClose}>
          关闭
        </button>
      </div>

      <div className="agent-messages" ref={listRef}>
        {messages.length === 0 && (
          <div className="agent-welcome">
            <p className="hint">
              描述你的需求，Agent 会根据平台节点目录自动编排节点图；生成后可预览校验结果并一键应用到画布。
            </p>
            <div className="agent-examples">
              {EXAMPLES.map((ex, idx) => (
                <button
                  key={idx}
                  className="agent-example"
                  disabled={loading}
                  onClick={() => void send(ex)}
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((msg, idx) => (
          <div key={idx} className={`agent-msg ${msg.role}`}>
            <div className="agent-msg-role">{msg.role === 'user' ? '你' : 'AI 编排助手'}</div>
            <div className="agent-msg-content">{msg.content}</div>
            {msg.role === 'assistant' && msg.graph && (
              <div className="agent-graph-card">
                <div className="agent-graph-meta">
                  {msg.graph.nodes.length} 个节点 · {msg.graph.edges.length} 条连线
                  {msg.valid ? (
                    <span className="badge ok">校验通过</span>
                  ) : (
                    <span className="badge bad">校验未通过</span>
                  )}
                </div>
                <div className="agent-graph-nodes">
                  {msg.graph.nodes.map((n) => (
                    <span key={n.id} className="agent-node-chip">
                      {n.label || n.definitionId}
                    </span>
                  ))}
                </div>
                {msg.issues && msg.issues.length > 0 && (
                  <div className="issues">
                    {msg.issues.map((issue, i) => (
                      <div className={`issue ${issue.severity}`} key={i}>
                        <span>{issue.message}</span>
                      </div>
                    ))}
                  </div>
                )}
                {msg.valid && (
                  <button className="btn primary small block" onClick={() => onApply(msg.graph!)}>
                    应用到画布
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="agent-msg assistant">
            <div className="agent-msg-role">AI 编排助手</div>
            <div className="agent-msg-content muted">正在分析节点并编排工作流…</div>
          </div>
        )}
        {error && <div className="form-error">{error}</div>}
      </div>

      <div className="agent-input">
        <textarea
          rows={3}
          value={input}
          placeholder="例如：做一个把主题生成宣传文案并输出结果的工作流"
          disabled={loading}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button
          className="btn primary small"
          disabled={loading || !input.trim()}
          onClick={() => void send()}
        >
          {loading ? '生成中…' : '发送'}
        </button>
      </div>
    </aside>
  );
}

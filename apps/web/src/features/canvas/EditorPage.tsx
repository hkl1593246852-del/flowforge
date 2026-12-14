import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  addEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type NodeChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { portsCompatible } from '@wf/graph-validator';
import type { NodeDefinition, WorkflowGraph } from '@wf/shared';
import { api, ApiError, streamRunEvents } from '../../lib/api';
import { useEditorStore } from '../../lib/editorStore';
import NodeCard, { makeDefaultParams, type WFNode } from './NodeCard';
import Palette from './Palette';
import PropertiesPanel from './PropertiesPanel';
import RunPanel from './RunPanel';
import AgentPanel from './AgentPanel';
import PublishDialog from './PublishDialog';

const nodeTypes = { wfNode: NodeCard };

function newId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function toRfNodes(graph: WorkflowGraph): WFNode[] {
  return (graph.nodes ?? []).map((node) => ({
    id: node.id,
    type: 'wfNode',
    position: node.position ?? { x: 0, y: 0 },
    data: {
      definitionId: node.definitionId,
      params: { ...(node.params ?? {}) },
      label: node.label,
    },
  }));
}

function toRfEdges(graph: WorkflowGraph): Edge[] {
  return (graph.edges ?? []).map((edge) => ({
    id: edge.id || newId('e'),
    source: edge.source,
    sourceHandle: edge.sourceHandle,
    target: edge.target,
    targetHandle: edge.targetHandle,
  }));
}

function buildGraph(
  nodes: WFNode[],
  edges: Edge[],
  viewport?: { x: number; y: number; zoom: number },
): WorkflowGraph {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      definitionId: n.data.definitionId,
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      params: n.data.params,
      ...(n.data.label ? { label: n.data.label } : {}),
    })),
    edges: edges
      .filter((e) => e.sourceHandle && e.targetHandle)
      .map((e) => ({
        id: e.id,
        source: e.source,
        sourceHandle: e.sourceHandle as string,
        target: e.target,
        targetHandle: e.targetHandle as string,
      })),
    ...(viewport ? { viewport } : {}),
  };
}

function EditorInner() {
  const { id: workflowId } = useParams<{ id: string }>();
  const rf = useReactFlow<WFNode, Edge>();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const initializedRef = useRef(false);

  const [nodes, setNodes, onNodesChange] = useNodesState<WFNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showRunPanel, setShowRunPanel] = useState(false);
  const [showAgent, setShowAgent] = useState(false);
  const [showPublish, setShowPublish] = useState(false);

  const definitions = useEditorStore((s) => s.definitions);
  const setDefinitions = useEditorStore((s) => s.setDefinitions);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const selectNode = useEditorStore((s) => s.selectNode);
  const setIssues = useEditorStore((s) => s.setIssues);
  const clearRun = useEditorStore((s) => s.clearRun);
  const beginRun = useEditorStore((s) => s.beginRun);
  const applyEvent = useEditorStore((s) => s.applyEvent);
  const setRunError = useEditorStore((s) => s.setRunError);
  const runId = useEditorStore((s) => s.runId);
  const runStatus = useEditorStore((s) => s.runStatus);

  const definitionMap = useMemo(() => new Map(definitions.map((d) => [d.id, d])), [definitions]);
  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!workflowId) return;
      setLoading(true);
      setError(null);
      clearRun();
      selectNode(null);
      setIssues([]);
      try {
        const [nodesRes, wf] = await Promise.all([api.listNodes(), api.getWorkflow(workflowId)]);
        if (cancelled) return;
        setDefinitions(nodesRes.nodes);
        setTitle(wf.title);
        setDescription(wf.description ?? '');
        setNodes(toRfNodes(wf.graph));
        setEdges(toRfEdges(wf.graph));
        setDirty(false);
        initializedRef.current = true;
        setTimeout(() => {
          try {
            rf.fitView({ padding: 0.25, duration: 200 });
          } catch {
            // fitView before nodes measured is safe to ignore
          }
        }, 80);
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : '加载工作流失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workflowId]);

  const notify = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => {
      setNotice((cur) => (cur === message ? null : cur));
    }, 4000);
  }, []);

  const handleNodesChange = useCallback(
    (changes: NodeChange<WFNode>[]) => {
      onNodesChange(changes);
      if (
        initializedRef.current &&
        changes.some((c) => c.type === 'position' || c.type === 'remove' || c.type === 'add')
      ) {
        setDirty(true);
      }
    },
    [onNodesChange],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange<Edge>[]) => {
      onEdgesChange(changes);
      if (initializedRef.current && changes.some((c) => c.type !== 'select')) {
        setDirty(true);
      }
    },
    [onEdgesChange],
  );

  const checkConnection = useCallback(
    (conn: Connection | Edge): string | null => {
      if (!conn.source || !conn.target) return '连线不完整';
      if (conn.source === conn.target) return '不能将节点连接到自身';
      const sourceNode = nodes.find((n) => n.id === conn.source);
      const targetNode = nodes.find((n) => n.id === conn.target);
      if (!sourceNode || !targetNode) return '节点不存在';
      const sourceDef = definitionMap.get(sourceNode.data.definitionId);
      const targetDef = definitionMap.get(targetNode.data.definitionId);
      if (!sourceDef || !targetDef) return '节点定义不存在';
      const outPort = sourceDef.outputs.find((p) => p.name === conn.sourceHandle);
      const inPort = targetDef.inputs.find((p) => p.name === conn.targetHandle);
      if (!outPort) return '输出端口不存在';
      if (!inPort) return '输入端口不存在';
      if (!portsCompatible(outPort.type, inPort.type)) {
        return `端口类型不兼容：${outPort.type} → ${inPort.type}`;
      }
      const occupied = edges.some(
        (e) => e.target === conn.target && e.targetHandle === conn.targetHandle,
      );
      if (occupied) return '该输入端口已被占用，请先删除原连线';
      // Cycle check: if target can reach source, adding source -> target creates a cycle
      const adjacency = new Map<string, string[]>();
      for (const e of edges) {
        const list = adjacency.get(e.source) ?? [];
        list.push(e.target);
        adjacency.set(e.source, list);
      }
      const stack = [conn.target];
      const seen = new Set<string>();
      while (stack.length) {
        const cur = stack.pop()!;
        if (cur === conn.source) return '不能形成循环依赖';
        if (seen.has(cur)) continue;
        seen.add(cur);
        for (const next of adjacency.get(cur) ?? []) stack.push(next);
      }
      return null;
    },
    [nodes, edges, definitionMap],
  );

  const isValidConnection = useCallback(
    (conn: Connection | Edge) => checkConnection(conn) === null,
    [checkConnection],
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      const reason = checkConnection(connection);
      if (reason) {
        notify(reason);
        return;
      }
      setEdges((els) =>
        addEdge({ ...connection, id: newId('e') }, els),
      );
      setDirty(true);
    },
    [checkConnection, notify, setEdges],
  );

  const addNode = useCallback(
    (def: NodeDefinition, position?: { x: number; y: number }) => {
      let pos = position;
      if (!pos) {
        const rect = wrapperRef.current?.getBoundingClientRect();
        if (rect) {
          const center = rf.screenToFlowPosition({
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          });
          pos = {
            x: center.x - 115 + Math.round((Math.random() - 0.5) * 60),
            y: center.y - 50 + Math.round((Math.random() - 0.5) * 60),
          };
        } else {
          pos = { x: 120, y: 120 };
        }
      }
      const node: WFNode = {
        id: newId('n'),
        type: 'wfNode',
        position: pos,
        data: {
          definitionId: def.id,
          params: makeDefaultParams(def),
        },
      };
      setNodes((nds) => [...nds, node]);
      selectNode(node.id);
      setDirty(true);
    },
    [rf, setNodes, selectNode],
  );

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const defId = e.dataTransfer.getData('application/wf-node-def');
      if (!defId) return;
      const def = definitionMap.get(defId);
      if (!def) return;
      const position = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNode(def, { x: position.x - 115, y: position.y - 30 });
    },
    [rf, definitionMap, addNode],
  );

  const updateNodeParams = useCallback(
    (nodeId: string, key: string, value: unknown) => {
      setNodes((nds) =>
        nds.map((n) =>
          n.id === nodeId ? { ...n, data: { ...n.data, params: { ...n.data.params, [key]: value } } } : n,
        ),
      );
      setDirty(true);
    },
    [setNodes],
  );

  const updateNodeLabel = useCallback(
    (nodeId: string, label: string) => {
      setNodes((nds) =>
        nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, label } } : n)),
      );
      setDirty(true);
    },
    [setNodes],
  );

  const deleteNode = useCallback(
    (nodeId: string) => {
      setNodes((nds) => nds.filter((n) => n.id !== nodeId));
      setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
      selectNode(null);
      setDirty(true);
    },
    [setNodes, setEdges, selectNode],
  );

  const save = useCallback(async (): Promise<boolean> => {
    if (!workflowId) return false;
    setSaving(true);
    setError(null);
    try {
      const graph = buildGraph(nodes, edges, rf.getViewport());
      setTitle((t) => t.trim() || '未命名工作流');
      const updated = await api.updateWorkflow(workflowId, {
        title: title.trim() || '未命名工作流',
        description,
        graph,
      });
      setTitle(updated.title);
      setDirty(false);
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '保存失败');
      return false;
    } finally {
      setSaving(false);
    }
  }, [workflowId, nodes, edges, title, description, rf]);

  const handleSave = useCallback(async () => {
    const ok = await save();
    if (ok) notify('已保存 ✓');
  }, [save, notify]);

  const handleValidate = useCallback(async () => {
    if (!workflowId) return;
    setIssues([]);
    const ok = await save();
    if (!ok) return;
    try {
      const res = await api.validateWorkflow(workflowId);
      setIssues(res.issues);
      const errors = res.issues.filter((i) => i.severity === 'error').length;
      notify(res.valid ? '校验通过，可以运行 ✓' : `校验发现 ${errors} 个错误`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '校验失败');
    }
  }, [workflowId, save, setIssues, notify]);

  const handleRun = useCallback(async () => {
    if (!workflowId) return;
    if (nodes.length === 0) {
      notify('请先添加节点');
      return;
    }
    setIssues([]);
    const ok = await save();
    if (!ok) return;
    clearRun();
    setShowRunPanel(true);
    try {
      const run = await api.createRun(workflowId, {});
      beginRun(run.id);
      abortRef.current?.abort();
      const ac = new AbortController();
      abortRef.current = ac;
      void streamRunEvents(run.id, (event) => applyEvent(event), ac.signal).catch((err: any) => {
        if (err?.name === 'AbortError') return;
        if (String(err?.message).toLowerCase().includes('abort')) return;
        setRunError(err instanceof Error ? err.message : '订阅运行事件失败');
      });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.issues) setIssues(err.issues);
        setRunError(err.message);
      } else {
        setRunError('创建运行失败');
      }
      setShowRunPanel(true);
    }
  }, [workflowId, nodes.length, save, clearRun, beginRun, applyEvent, setIssues, setRunError, notify]);

  const handleCancel = useCallback(async () => {
    if (!runId) return;
    try {
      await api.cancelRun(runId);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : '取消失败');
    }
  }, [runId, notify]);

  const loadDemo = useCallback(() => {
    if (nodes.length > 0 && !window.confirm('示例将替换当前画布内容，确定继续？')) return;
    const inputDef = definitionMap.get('input.text');
    const llmDef = definitionMap.get('llm.chat');
    const outputDef = definitionMap.get('output.show');
    if (!inputDef || !llmDef || !outputDef) {
      notify('内置节点尚未加载完成');
      return;
    }
    const inputNode: WFNode = {
      id: newId('n'),
      type: 'wfNode',
      position: { x: 60, y: 160 },
      data: {
        definitionId: 'input.text',
        params: { ...makeDefaultParams(inputDef), value: '用一句话介绍 AI 工作流节点平台' },
      },
    };
    const llmNode: WFNode = {
      id: newId('n'),
      type: 'wfNode',
      position: { x: 380, y: 140 },
      data: {
        definitionId: 'llm.chat',
        params: {
          ...makeDefaultParams(llmDef),
          system_prompt: '你是一个简洁专业的中文 AI 助手。',
        },
      },
    };
    const outputNode: WFNode = {
      id: newId('n'),
      type: 'wfNode',
      position: { x: 700, y: 160 },
      data: {
        definitionId: 'output.show',
        params: { ...makeDefaultParams(outputDef), label: 'AI 回复' },
      },
    };
    setNodes([inputNode, llmNode, outputNode]);
    setEdges([
      {
        id: newId('e'),
        source: inputNode.id,
        sourceHandle: 'text',
        target: llmNode.id,
        targetHandle: 'prompt',
      },
      {
        id: newId('e'),
        source: llmNode.id,
        sourceHandle: 'text',
        target: outputNode.id,
        targetHandle: 'value',
      },
    ]);
    setDirty(true);
    selectNode(null);
    setIssues([]);
    setTimeout(() => rf.fitView({ padding: 0.3, duration: 250 }), 80);
    notify('已载入示例：文本输入 → LLM 对话 → 输出展示');
  }, [nodes.length, definitionMap, setNodes, setEdges, selectNode, setIssues, rf, notify]);

  const openPublish = useCallback(async () => {
    const ok = await save();
    if (ok) {
      setIssues([]);
      setShowPublish(true);
    }
  }, [save, setIssues]);

  const applyAgentGraph = useCallback(
    (graph: WorkflowGraph) => {
      setNodes(toRfNodes(graph));
      setEdges(toRfEdges(graph));
      selectNode(null);
      setDirty(true);
      setIssues([]);
      window.setTimeout(() => {
        try {
          rf.fitView({ padding: 0.25, duration: 250 });
        } catch {
          // ignore
        }
      }, 90);
      notify('已将 Agent 生成的工作流应用到画布，请检查后保存/运行');
    },
    [setNodes, setEdges, selectNode, setIssues, rf, notify],
  );

  const currentGraph = useMemo(() => buildGraph(nodes, edges), [nodes, edges]);

  const running = runStatus === 'running' || runStatus === 'queued';

  if (loading) {
    return (
      <div className="center-screen">
        <div className="spinner" />
      </div>
    );
  }

  if (error && !dirty && nodes.length === 0) {
    return (
      <div className="center-screen column">
        <div className="form-error">{error}</div>
        <Link to="/" className="btn primary">
          返回工作流列表
        </Link>
      </div>
    );
  }

  return (
    <div className="editor-page">
      <header className="ed-topbar">
        <div className="ed-topbar-left">
          <Link to="/" className="btn ghost small">
            ← 返回
          </Link>
          <input
            className="title-input"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
            placeholder="工作流标题"
          />
          {dirty && <span className="dirty-dot" title="有未保存的修改" />}
        </div>
        <div className="ed-topbar-right">
          {notice && <span className="notice">{notice}</span>}
          {error && <span className="notice error">{error}</span>}
          <button className="btn ghost small" onClick={loadDemo} disabled={saving}>
            载入示例
          </button>
          <button
            className="btn secondary small accent"
            onClick={() => setShowAgent((v) => !v)}
          >
            ✨ AI 编排
          </button>
          <button className="btn secondary small" onClick={() => void handleValidate()} disabled={saving}>
            校验
          </button>
          <button className="btn secondary small" onClick={() => void handleSave()} disabled={saving}>
            {saving ? '保存中…' : '保存'}
          </button>
          <button className="btn secondary small" onClick={() => void openPublish()} disabled={saving}>
            发布为应用
          </button>
          <button className="btn primary small" onClick={() => void handleRun()} disabled={running || saving}>
            {running ? '运行中…' : '▶ 运行'}
          </button>
        </div>
      </header>

      <div className="editor-main">
        <Palette definitions={definitions} onAdd={(def) => addNode(def)} />
        <div className="canvas-wrapper" ref={wrapperRef} onDrop={onDrop} onDragOver={onDragOver}>
          <ReactFlow<WFNode, Edge>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={handleNodesChange}
            onEdgesChange={handleEdgesChange}
            onConnect={handleConnect}
            isValidConnection={isValidConnection}
            onNodeClick={(_e, node) => selectNode(node.id)}
            onPaneClick={() => selectNode(null)}
            onNodesDelete={(deleted) => {
              if (deleted.some((n) => n.id === selectedNodeId)) selectNode(null);
            }}
            fitView
            fitViewOptions={{ padding: 0.25 }}
            minZoom={0.3}
            maxZoom={1.8}
            deleteKeyCode={['Backspace', 'Delete']}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="#334155" />
            <Controls position="bottom-left" />
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              maskColor="rgba(2, 6, 23, 0.7)"
              nodeColor="#475569"
              style={{ background: '#0f172a' }}
            />
          </ReactFlow>
          {nodes.length === 0 && (
            <div className="canvas-empty">
              <div className="empty-icon">🖱️</div>
              <h3>画布为空</h3>
              <p className="muted">从左侧「节点库」点击或拖拽节点到画布，或先载入示例工作流。</p>
              <button className="btn primary small" onClick={loadDemo}>
                载入示例工作流
              </button>
            </div>
          )}
        </div>
        <PropertiesPanel
          selectedNode={selectedNode}
          workflowTitle={title}
          workflowDescription={description}
          dirty={dirty}
          onTitleChange={(v) => {
            setTitle(v);
            setDirty(true);
          }}
          onDescriptionChange={(v) => {
            setDescription(v);
            setDirty(true);
          }}
          onParamChange={updateNodeParams}
          onLabelChange={updateNodeLabel}
          onDeleteNode={deleteNode}
        />
      </div>

      {showRunPanel && (
        <RunPanel onCancel={() => void handleCancel()} onClose={() => setShowRunPanel(false)} />
      )}

      {showAgent && workflowId && (
        <AgentPanel
          workflowId={workflowId}
          graph={currentGraph}
          onApply={applyAgentGraph}
          onClose={() => setShowAgent(false)}
        />
      )}

      {showPublish && workflowId && (
        <PublishDialog
          workflowId={workflowId}
          defaultTitle={title}
          defaultDescription={description}
          onClose={() => setShowPublish(false)}
          onPublished={(app) => {
            notify(`发布成功：/apps/${app.slug}`);
          }}
        />
      )}
    </div>
  );
}

export default function EditorPage(_props: { user: unknown }) {
  return (
    <ReactFlowProvider>
      <EditorInner />
    </ReactFlowProvider>
  );
}

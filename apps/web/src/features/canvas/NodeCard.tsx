import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { NodeCategory, NodeDefinition } from '@wf/shared';
import { useEditorStore } from '../../lib/editorStore';

export type WFNodeData = {
  definitionId: string;
  params: Record<string, unknown>;
  label?: string;
};
export type WFNode = Node<WFNodeData, 'wfNode'>;

export const CATEGORY_COLORS: Record<NodeCategory, string> = {
  input: '#38bdf8',
  llm: '#a78bfa',
  image: '#f472b6',
  video: '#fb923c',
  transform: '#34d399',
  output: '#facc15',
};

export const CATEGORY_LABELS: Record<NodeCategory, string> = {
  input: '输入',
  llm: 'LLM',
  image: '图片',
  video: '视频',
  transform: '转换',
  output: '输出',
};

const STATUS_LABELS: Record<string, string> = {
  pending: '等待',
  running: '运行中',
  succeeded: '成功',
  failed: '失败',
  skipped: '跳过',
  canceled: '已取消',
};

const BODY_PADDING = 8;
const ROW_HEIGHT = 24;
const NODE_WIDTH = 230;

// Handles are absolutely positioned inside .wf-node-body (position: relative)
export function portTop(index: number): number {
  return BODY_PADDING + index * ROW_HEIGHT + ROW_HEIGHT / 2;
}

export default function NodeCard({ id, data, selected }: NodeProps<WFNode>) {
  const definition = useEditorStore((s) => s.definitions.find((d) => d.id === data.definitionId));
  const status = useEditorStore((s) => s.nodeStatus[id]);
  const error = useEditorStore((s) => s.nodeErrors[id]);
  const progress = useEditorStore((s) => s.nodeProgress[id]);

  if (!definition) {
    return (
      <div className={`wf-node invalid ${selected ? 'selected' : ''}`} style={{ width: NODE_WIDTH }}>
        <div className="wf-node-header" style={{ background: '#7f1d1d' }}>
          <span>未知节点</span>
        </div>
        <div className="wf-node-body">
          <div className="wf-node-unknown">节点定义不存在：{data.definitionId}</div>
        </div>
      </div>
    );
  }

  const color = CATEGORY_COLORS[definition.category] ?? '#94a3b8';
  const title = data.label || definition.title;
  const rowCount = Math.max(definition.inputs.length, definition.outputs.length, 1);
  const bodyHeight = BODY_PADDING * 2 + rowCount * ROW_HEIGHT;

  return (
    <div
      className={`wf-node ${selected ? 'selected' : ''} ${status ? `status-${status}` : ''}`}
      style={{ width: NODE_WIDTH }}
    >
      <div className="wf-node-header" style={{ borderTopColor: color }}>
        <span className="wf-node-dot" style={{ background: color }} />
        <span className="wf-node-title" title={title}>
          {title}
        </span>
        {status && (
          <span className={`wf-status-pill status-${status}`}>
            {status === 'running' && progress?.percent
              ? `${Math.round(progress.percent)}%`
              : STATUS_LABELS[status] ?? status}
          </span>
        )}
      </div>
      <div className="wf-node-body" style={{ height: bodyHeight }}>
        <div className="wf-node-col left">
          {definition.inputs.map((port) => (
            <div className="wf-port-row" key={port.name}>
              <span className="wf-port-label">
                {port.title ?? port.name}
                {port.required ? ' *' : ''}
              </span>
            </div>
          ))}
        </div>
        <div className="wf-node-col right">
          {definition.outputs.map((port) => (
            <div className="wf-port-row right" key={port.name}>
              <span className="wf-port-label">{port.title ?? port.name}</span>
            </div>
          ))}
        </div>
        {definition.inputs.map((port, i) => (
          <Handle
            key={`in-${port.name}`}
            id={port.name}
            type="target"
            position={Position.Left}
            className="wf-handle"
            style={{ top: portTop(i) }}
          />
        ))}
        {definition.outputs.map((port, i) => (
          <Handle
            key={`out-${port.name}`}
            id={port.name}
            type="source"
            position={Position.Right}
            className="wf-handle"
            style={{ top: portTop(i) }}
          />
        ))}
      </div>
      {error && (
        <div className="wf-node-error" title={error}>
          {error}
        </div>
      )}
      {definition.description && !error && (
        <div className="wf-node-desc" title={definition.description}>
          {definition.description}
        </div>
      )}
    </div>
  );
}

export function makeDefaultParams(def: NodeDefinition): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const p of def.params) {
    if (p.default !== undefined) params[p.key] = p.default;
  }
  return params;
}

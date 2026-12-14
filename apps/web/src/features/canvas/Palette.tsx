import type { NodeCategory, NodeDefinition } from '@wf/shared';
import { CATEGORY_COLORS, CATEGORY_LABELS } from './NodeCard';

interface Props {
  definitions: NodeDefinition[];
  onAdd: (def: NodeDefinition) => void;
}

const CATEGORY_ORDER: NodeCategory[] = ['input', 'llm', 'image', 'video', 'transform', 'output'];

export default function Palette({ definitions, onAdd }: Props) {
  const grouped = new Map<NodeCategory, NodeDefinition[]>();
  for (const def of definitions) {
    const list = grouped.get(def.category) ?? [];
    list.push(def);
    grouped.set(def.category, list);
  }

  return (
    <aside className="palette">
      <div className="panel-title">节点库</div>
      <p className="hint small">点击添加节点，或拖拽到画布。</p>
      {CATEGORY_ORDER.filter((c) => grouped.has(c)).map((category) => (
        <div className="palette-group" key={category}>
          <div className="palette-group-title" style={{ color: CATEGORY_COLORS[category] }}>
            {CATEGORY_LABELS[category]}
          </div>
          {grouped.get(category)!.map((def) => (
            <div
              key={def.id}
              className="palette-item"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/wf-node-def', def.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onClick={() => onAdd(def)}
              title={def.description}
            >
              <span className="palette-dot" style={{ background: CATEGORY_COLORS[category] }} />
              <div className="palette-item-text">
                <div className="palette-item-title">{def.title}</div>
                <div className="palette-item-sub">
                  {def.inputs.length} 入 / {def.outputs.length} 出
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}
      <div className="palette-note">
        <div className="palette-group-title" style={{ color: '#64748b' }}>
          自定义节点
        </div>
        <p className="hint small">
          在「自定义节点」页发布声明式 HTTP 节点包后，对应节点会自动出现在此节点库中。
        </p>
      </div>
    </aside>
  );
}

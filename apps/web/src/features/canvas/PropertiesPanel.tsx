import type { ParamDef } from '@wf/shared';
import { useEditorStore } from '../../lib/editorStore';
import type { WFNode } from './NodeCard';
import { CATEGORY_LABELS } from './NodeCard';

interface Props {
  selectedNode: WFNode | null;
  workflowTitle: string;
  workflowDescription: string;
  dirty: boolean;
  onTitleChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onParamChange: (nodeId: string, key: string, value: unknown) => void;
  onLabelChange: (nodeId: string, label: string) => void;
  onDeleteNode: (nodeId: string) => void;
}

function ParamField({
  param,
  value,
  onChange,
}: {
  param: ParamDef;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  if (param.type === 'textarea') {
    return (
      <textarea
        rows={4}
        value={typeof value === 'string' ? value : ''}
        placeholder={param.description}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  if (param.type === 'enum') {
    return (
      <select value={typeof value === 'string' ? value : ''} onChange={(e) => onChange(e.target.value)}>
        {(param.options ?? []).map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    );
  }
  if (param.type === 'boolean') {
    return (
      <label className="checkbox-row">
        <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
        <span>{param.description ?? '启用'}</span>
      </label>
    );
  }
  if (param.type === 'number' || param.type === 'integer') {
    return (
      <input
        type="number"
        step={param.type === 'integer' ? 1 : 'any'}
        value={value === undefined || value === null || value === '' ? '' : Number(value)}
        onChange={(e) => {
          if (e.target.value === '') onChange(undefined);
          else onChange(param.type === 'integer' ? parseInt(e.target.value, 10) : Number(e.target.value));
        }}
      />
    );
  }
  return (
    <input
      type="text"
      value={typeof value === 'string' ? value : value == null ? '' : String(value)}
      placeholder={param.description}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export default function PropertiesPanel({
  selectedNode,
  workflowTitle,
  workflowDescription,
  dirty,
  onTitleChange,
  onDescriptionChange,
  onParamChange,
  onLabelChange,
  onDeleteNode,
}: Props) {
  const definitions = useEditorStore((s) => s.definitions);
  const issues = useEditorStore((s) => s.issues);

  const def = selectedNode
    ? definitions.find((d) => d.id === selectedNode.data.definitionId)
    : undefined;

  return (
    <aside className="properties">
      {selectedNode && def ? (
        <>
          <div className="panel-title">节点属性</div>
          <div className="prop-badge" style={{ color: '#cbd5e1' }}>
            {CATEGORY_LABELS[def.category]} · {def.id}
          </div>
          {def.description && <p className="hint small">{def.description}</p>}

          <label className="field">
            <span>显示名称</span>
            <input
              value={selectedNode.data.label ?? ''}
              placeholder={def.title}
              onChange={(e) => onLabelChange(selectedNode.id, e.target.value)}
            />
          </label>

          {def.inputs.length > 0 && (
            <div className="prop-section">
              <div className="prop-section-title">输入端口</div>
              {def.inputs.map((port) => (
                <div className="port-info" key={port.name}>
                  <span className={`port-type type-${port.type}`}>{port.type}</span>
                  <span>
                    {port.title ?? port.name}
                    {port.required ? ' *' : ''}
                  </span>
                </div>
              ))}
            </div>
          )}

          {def.params.length > 0 && (
            <div className="prop-section">
              <div className="prop-section-title">参数</div>
              {def.params.map((param) => (
                <label className="field" key={param.key}>
                  <span>
                    {param.label}
                    {param.required ? ' *' : ''}
                  </span>
                  <ParamField
                    param={param}
                    value={selectedNode.data.params[param.key]}
                    onChange={(value) => onParamChange(selectedNode.id, param.key, value)}
                  />
                </label>
              ))}
            </div>
          )}

          <div className="prop-section">
            <div className="prop-section-title">输出端口</div>
            {def.outputs.map((port) => (
              <div className="port-info" key={port.name}>
                <span className={`port-type type-${port.type}`}>{port.type}</span>
                <span>{port.title ?? port.name}</span>
              </div>
            ))}
          </div>

          <button className="btn danger block" onClick={() => onDeleteNode(selectedNode.id)}>
            删除该节点
          </button>
        </>
      ) : (
        <>
          <div className="panel-title">工作流设置</div>
          <label className="field">
            <span>标题</span>
            <input
              value={workflowTitle}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="工作流标题"
            />
          </label>
          <label className="field">
            <span>描述</span>
            <textarea
              rows={3}
              value={workflowDescription}
              onChange={(e) => onDescriptionChange(e.target.value)}
              placeholder="这个工作流用来做什么？"
            />
          </label>
          <p className="hint small">
            选中画布中的节点可编辑参数；从节点右侧圆点拖到另一节点左侧圆点即可连线。
            {dirty ? ' 当前有未保存的修改。' : ''}
          </p>
        </>
      )}

      {issues.length > 0 && (
        <div className="prop-section issues">
          <div className="prop-section-title">校验问题（{issues.length}）</div>
          {issues.map((issue, idx) => (
            <div className={`issue ${issue.severity}`} key={idx}>
              <strong>{issue.severity === 'error' ? '错误' : '提示'}</strong>
              <span>{issue.message}</span>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}

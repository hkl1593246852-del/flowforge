import { useEditorStore } from '../../lib/editorStore';
import RenderValue from '../../lib/RenderValue';

interface Props {
  onCancel: () => void;
  onClose: () => void;
}

const RUN_STATUS_LABELS: Record<string, string> = {
  queued: '排队中',
  running: '运行中',
  succeeded: '运行成功',
  failed: '运行失败',
  canceled: '已取消',
};

export default function RunPanel({ onCancel, onClose }: Props) {
  const runId = useEditorStore((s) => s.runId);
  const runStatus = useEditorStore((s) => s.runStatus);
  const runError = useEditorStore((s) => s.runError);
  const results = useEditorStore((s) => s.results);
  const events = useEditorStore((s) => s.events);
  const nodeErrors = useEditorStore((s) => s.nodeErrors);
  const nodeOutputs = useEditorStore((s) => s.nodeOutputs);
  const definitions = useEditorStore((s) => s.definitions);

  const running = runStatus === 'running' || runStatus === 'queued';
  const failedOutputs = Object.entries(nodeOutputs).filter(([nodeId]) => nodeErrors[nodeId]);

  return (
    <section className="run-panel">
      <div className="run-panel-head">
        <div className="run-status-wrap">
          <span className={`run-status-pill status-${runStatus ?? 'idle'}`}>
            {runStatus ? RUN_STATUS_LABELS[runStatus] ?? runStatus : '未运行'}
          </span>
          {runId && <span className="run-id">run {runId.slice(0, 8)}</span>}
          {runError && runStatus === 'failed' && <span className="run-error-text">{runError}</span>}
        </div>
        <div className="run-panel-actions">
          {running && (
            <button className="btn danger small" onClick={onCancel}>
              取消运行
            </button>
          )}
          <button className="btn ghost small" onClick={onClose}>
            收起
          </button>
        </div>
      </div>

      <div className="run-panel-body">
        <div className="run-results">
          <div className="run-section-title">运行结果</div>
          {results.length === 0 && !runError && (
            <p className="hint small">
              {runStatus === 'succeeded'
                ? '运行成功，但没有标记为「输出展示」的节点结果。'
                : running
                  ? '正在执行工作流，结果将实时显示…'
                  : '点击工具栏「运行」执行工作流，结果会显示在这里。'}
            </p>
          )}
          {results.map((item) => (
            <div className="result-card" key={item.nodeId}>
              <div className="result-card-head">
                <span>{item.label}</span>
                <span className="run-id">{item.nodeId}</span>
              </div>
              <div className="result-card-body">
                <RenderValue value={item.value} />
              </div>
            </div>
          ))}
          {runError && runStatus !== 'failed' && <div className="form-error">{runError}</div>}
          {runStatus === 'failed' &&
            Object.entries(nodeErrors).map(([nodeId, message]) => {
              const def = definitions.find(
                (d) => d.id === events.find((e) => e.nodeId === nodeId)?.data?.definitionId,
              );
              return (
                <div className="result-card error" key={nodeId}>
                  <div className="result-card-head">
                    <span>{def?.title ?? '节点'} 失败</span>
                    <span className="run-id">{nodeId}</span>
                  </div>
                  <div className="result-card-body form-error">{message}</div>
                </div>
              );
            })}
          {failedOutputs.length > 0 && runStatus === 'succeeded' && null}
        </div>

        <div className="run-events">
          <div className="run-section-title">事件日志（{events.length}）</div>
          <div className="event-list">
            {events.length === 0 && <span className="hint small">暂无事件</span>}
            {events.map((ev) => (
              <div className="event-row" key={`${ev.seq}-${ev.timestamp}`}>
                <span className="event-seq">#{ev.seq}</span>
                <span className={`event-type ev-${ev.type}`}>{ev.type}</span>
                {ev.nodeId ? <span className="event-node">node {ev.nodeId}</span> : null}
                {ev.type === 'node.progress' && ev.data?.message ? (
                  <span className="event-msg">{String(ev.data.message)}</span>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

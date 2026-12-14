import type {
  GraphEdge,
  GraphNode,
  NodeDefinition,
  PortDef,
  PortType,
  WorkflowGraph,
} from '@wf/shared';

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  nodeId?: string;
  edgeId?: string;
  port?: string;
}

export function getNodeDefMap(defs: NodeDefinition[]): Map<string, NodeDefinition> {
  return new Map(defs.map((d) => [d.id, d]));
}

export function portsCompatible(sourceType: PortType, targetType: PortType): boolean {
  if (sourceType === 'any' || targetType === 'any') return true;
  return sourceType === targetType;
}

function findPort(ports: PortDef[], name: string): PortDef | undefined {
  return ports.find((p) => p.name === name);
}

export function validateGraph(
  graph: WorkflowGraph,
  defs: NodeDefinition[] | Map<string, NodeDefinition>,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const defMap = defs instanceof Map ? defs : getNodeDefMap(defs);

  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
    return [
      {
        severity: 'error',
        code: 'GRAPH_INVALID',
        message: '工作流图结构无效，必须包含 nodes 与 edges 数组',
      },
    ];
  }

  const nodeById = new Map<string, GraphNode>();
  for (const node of graph.nodes) {
    if (!node.id) {
      issues.push({ severity: 'error', code: 'NODE_NO_ID', message: '存在缺少 id 的节点' });
      continue;
    }
    if (nodeById.has(node.id)) {
      issues.push({
        severity: 'error',
        code: 'DUPLICATE_NODE_ID',
        message: `节点 id 重复：${node.id}`,
        nodeId: node.id,
      });
    }
    nodeById.set(node.id, node);
    if (!defMap.has(node.definitionId)) {
      issues.push({
        severity: 'error',
        code: 'UNKNOWN_NODE_DEFINITION',
        message: `节点 ${node.id} 引用了不存在的节点定义：${node.definitionId}`,
        nodeId: node.id,
      });
    }
  }

  const incomingByInput = new Map<string, GraphEdge>();
  const adjacency = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const node of nodeById.values()) {
    adjacency.set(node.id, []);
    indegree.set(node.id, 0);
  }

  for (const edge of graph.edges) {
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source) {
      issues.push({
        severity: 'error',
        code: 'EDGE_UNKNOWN_SOURCE',
        message: `连线 ${edge.id} 的起点节点不存在：${edge.source}`,
        edgeId: edge.id,
      });
      continue;
    }
    if (!target) {
      issues.push({
        severity: 'error',
        code: 'EDGE_UNKNOWN_TARGET',
        message: `连线 ${edge.id} 的终点节点不存在：${edge.target}`,
        edgeId: edge.id,
      });
      continue;
    }
    const sourceDef = defMap.get(source.definitionId);
    const targetDef = defMap.get(target.definitionId);
    if (!sourceDef || !targetDef) continue;

    const outPort = findPort(sourceDef.outputs, edge.sourceHandle);
    const inPort = findPort(targetDef.inputs, edge.targetHandle);
    if (!outPort) {
      issues.push({
        severity: 'error',
        code: 'EDGE_UNKNOWN_SOURCE_PORT',
        message: `节点「${sourceDef.title}」不存在输出端口：${edge.sourceHandle}`,
        edgeId: edge.id,
        nodeId: source.id,
        port: edge.sourceHandle,
      });
    }
    if (!inPort) {
      issues.push({
        severity: 'error',
        code: 'EDGE_UNKNOWN_TARGET_PORT',
        message: `节点「${targetDef.title}」不存在输入端口：${edge.targetHandle}`,
        edgeId: edge.id,
        nodeId: target.id,
        port: edge.targetHandle,
      });
    }
    if (outPort && inPort && !portsCompatible(outPort.type, inPort.type)) {
      issues.push({
        severity: 'error',
        code: 'EDGE_TYPE_MISMATCH',
        message: `端口类型不匹配：${outPort.type} → ${inPort.type}`,
        edgeId: edge.id,
        nodeId: target.id,
        port: edge.targetHandle,
      });
    }

    const inputKey = `${target.id}:${edge.targetHandle}`;
    if (incomingByInput.has(inputKey)) {
      issues.push({
        severity: 'error',
        code: 'INPUT_ALREADY_CONNECTED',
        message: `节点「${targetDef.title}」的输入端口 ${edge.targetHandle} 已被其他连线占用`,
        edgeId: edge.id,
        nodeId: target.id,
        port: edge.targetHandle,
      });
    }
    incomingByInput.set(inputKey, edge);

    adjacency.get(edge.source)!.push(edge.target);
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
  }

  // Required ports & params
  for (const node of nodeById.values()) {
    const def = defMap.get(node.definitionId);
    if (!def) continue;
    for (const port of def.inputs) {
      if (!port.required) continue;
      if (!incomingByInput.has(`${node.id}:${port.name}`)) {
        const hasParamFallback = port.name in node.params;
        if (!hasParamFallback) {
          issues.push({
            severity: 'error',
            code: 'MISSING_REQUIRED_INPUT',
            message: `节点「${def.title}」的必填输入端口 ${port.title ?? port.name} 未连接`,
            nodeId: node.id,
            port: port.name,
          });
        }
      }
    }
    for (const param of def.params) {
      if (!param.required) continue;
      const value = node.params?.[param.key];
      if (value === undefined || value === null || value === '') {
        issues.push({
          severity: 'error',
          code: 'MISSING_REQUIRED_PARAM',
          message: `节点「${def.title}」缺少必填参数：${param.label}`,
          nodeId: node.id,
          port: param.key,
        });
      }
    }
  }

  // Cycle detection (Kahn)
  const queue: string[] = [];
  for (const [id, deg] of indegree) if (deg === 0) queue.push(id);
  let visited = 0;
  while (queue.length) {
    const id = queue.shift()!;
    visited++;
    for (const next of adjacency.get(id) ?? []) {
      const deg = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }
  if (visited !== nodeById.size) {
    issues.push({
      severity: 'error',
      code: 'CYCLE_DETECTED',
      message: '工作流中存在循环依赖，节点图必须是 DAG',
    });
  }

  return issues;
}

export interface TopoResult {
  order: string[];
  issues: ValidationIssue[];
}

export function topologicalSort(
  graph: WorkflowGraph,
  defs?: NodeDefinition[] | Map<string, NodeDefinition>,
): TopoResult {
  const issues: ValidationIssue[] = [];
  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  const adjacency = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  for (const id of nodeIds) {
    adjacency.set(id, []);
    indegree.set(id, 0);
  }
  for (const edge of graph.edges) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    adjacency.get(edge.source)!.push(edge.target);
    indegree.set(edge.target, (indegree.get(edge.target) ?? 0) + 1);
  }
  const queue: string[] = [];
  for (const [id, deg] of indegree) if (deg === 0) queue.push(id);
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const next of adjacency.get(id) ?? []) {
      const deg = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }
  if (order.length !== nodeIds.size) {
    issues.push({
      severity: 'error',
      code: 'CYCLE_DETECTED',
      message: '工作流中存在循环依赖，无法拓扑排序',
    });
  }
  return { order, issues };
}

export function hasErrors(issues: ValidationIssue[]): boolean {
  return issues.some((i) => i.severity === 'error');
}

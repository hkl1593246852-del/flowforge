import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateNodePackageDto, NodeCategory, NodeDefinition } from '@wf/shared';
import { NodeRegistryService } from '../nodes/node-registry.service';
import { STORE, type Store } from '../store/store.types';

const CATEGORIES: NodeCategory[] = ['input', 'llm', 'image', 'video', 'transform', 'output'];

@Injectable()
export class NodePackagesService {
  constructor(
    @Inject(STORE) private readonly store: Store,
    private readonly registry: NodeRegistryService,
  ) {}

  async listMine(ownerId: string) {
    const packages = await this.store.listNodePackages(ownerId);
    return packages;
  }

  async create(ownerId: string, dto: CreateNodePackageDto) {
    if (!dto || typeof dto.name !== 'string' || !dto.name.trim()) {
      throw new BadRequestException({ code: 'INVALID_PACKAGE', message: '节点包名称不能为空' });
    }
    if (!Array.isArray(dto.nodes) || dto.nodes.length === 0) {
      throw new BadRequestException({ code: 'INVALID_PACKAGE', message: '至少需要一个自定义节点' });
    }
    const name = dto.name.trim();
    const version = (dto.version ?? '1.0.0').trim() || '1.0.0';

    const definitions: NodeDefinition[] = dto.nodes.map((node, idx) => {
      if (!node || typeof node.id !== 'string' || !node.id.trim()) {
        throw new BadRequestException({
          code: 'INVALID_NODE',
          message: `第 ${idx + 1} 个节点缺少 id`,
        });
      }
      if (typeof node.title !== 'string' || !node.title.trim()) {
        throw new BadRequestException({
          code: 'INVALID_NODE',
          message: `节点 ${node.id} 缺少 title`,
        });
      }
      if (!CATEGORIES.includes(node.category)) {
        throw new BadRequestException({
          code: 'INVALID_NODE',
          message: `节点 ${node.id} 的 category 无效，可选值：${CATEGORIES.join(', ')}`,
        });
      }
      if (!node.runtime || node.runtime.type !== 'http' || typeof node.runtime.url !== 'string') {
        throw new BadRequestException({
          code: 'INVALID_NODE',
          message: `节点 ${node.id} 缺少 runtime（type 必须为 http 且包含 url）`,
        });
      }
      if (!/^https?:\/\//i.test(node.runtime.url)) {
        throw new BadRequestException({
          code: 'INVALID_NODE',
          message: `节点 ${node.id} 的 runtime.url 必须以 http:// 或 https:// 开头`,
        });
      }
      if (!Array.isArray(node.inputs) || !Array.isArray(node.outputs)) {
        throw new BadRequestException({
          code: 'INVALID_NODE',
          message: `节点 ${node.id} 必须包含 inputs 与 outputs 数组`,
        });
      }
      const definitionId = `custom:${name}:${node.id.trim()}`;
      const existing = this.registry.find(definitionId);
      if (existing && existing.kind === 'custom_http') {
        throw new BadRequestException({
          code: 'DUPLICATE_NODE_ID',
          message: `节点标识已存在：${definitionId}`,
        });
      }
      return {
        id: definitionId,
        kind: 'custom_http',
        category: node.category,
        title: node.title.trim(),
        description: node.description,
        icon: 'plug',
        version,
        inputs: node.inputs ?? [],
        outputs: node.outputs ?? [],
        params: node.params ?? [],
        runtime: {
          ...node.runtime,
          method: node.runtime.method ?? 'POST',
          headers: node.runtime.headers ?? {},
          timeoutMs: node.runtime.timeoutMs ?? 30_000,
        },
      };
    });

    const pkg = await this.store.createNodePackage({
      ownerId,
      name,
      version,
      description: dto.description ?? null,
      status: 'draft',
      manifest: { name, version, nodeCount: definitions.length },
    });
    const createdDefs = await this.store.createNodeDefinitions(pkg.id, definitions);
    return { package: pkg, definitions: createdDefs };
  }

  private async getOwned(id: string, ownerId: string) {
    const pkg = await this.store.getNodePackage(id);
    if (!pkg) {
      throw new NotFoundException({ code: 'PACKAGE_NOT_FOUND', message: '节点包不存在' });
    }
    if (pkg.ownerId !== ownerId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: '无权操作该节点包' });
    }
    return pkg;
  }

  async publish(id: string, ownerId: string) {
    await this.getOwned(id, ownerId);
    const updated = await this.store.updateNodePackageStatus(id, 'published');
    await this.registry.refreshCustomNodes();
    return updated;
  }

  async disable(id: string, ownerId: string) {
    await this.getOwned(id, ownerId);
    const updated = await this.store.updateNodePackageStatus(id, 'disabled');
    await this.registry.refreshCustomNodes();
    return updated;
  }

  async remove(id: string, ownerId: string) {
    await this.getOwned(id, ownerId);
    await this.store.deleteNodePackage(id);
    await this.registry.refreshCustomNodes();
    return { ok: true as const };
  }
}

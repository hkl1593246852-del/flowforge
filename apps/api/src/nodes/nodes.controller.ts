import { Controller, Get, Param } from '@nestjs/common';
import { NodeRegistryService } from './node-registry.service';

@Controller('nodes')
export class NodesController {
  constructor(private readonly registry: NodeRegistryService) {}

  @Get()
  list() {
    return { nodes: this.registry.list() };
  }

  @Get('categories')
  categories() {
    return { categories: this.registry.categories() };
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return { node: this.registry.get(id) };
  }
}

import { Module } from '@nestjs/common';
import { ProvidersModule } from '../providers/providers.module';
import { NodeRegistryService } from './node-registry.service';
import { NodesController } from './nodes.controller';

@Module({
  imports: [ProvidersModule],
  controllers: [NodesController],
  providers: [NodeRegistryService],
  exports: [NodeRegistryService],
})
export class NodesModule {}

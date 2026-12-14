import { Module } from '@nestjs/common';
import { NodesModule } from '../nodes/nodes.module';
import { ProvidersModule } from '../providers/providers.module';
import { AgentController } from './agent.controller';
import { AgentService } from './agent.service';

@Module({
  imports: [ProvidersModule, NodesModule],
  controllers: [AgentController],
  providers: [AgentService],
})
export class AgentModule {}

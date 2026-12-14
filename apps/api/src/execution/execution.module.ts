import { Module } from '@nestjs/common';
import { NodesModule } from '../nodes/nodes.module';
import { EventBusService } from './event-bus.service';
import { ExecutionService } from './execution.service';

@Module({
  imports: [NodesModule],
  providers: [EventBusService, ExecutionService],
  exports: [EventBusService, ExecutionService],
})
export class ExecutionModule {}

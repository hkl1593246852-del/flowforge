import { Module } from '@nestjs/common';
import { ExecutionModule } from '../execution/execution.module';
import { NodesModule } from '../nodes/nodes.module';
import { RunsController, WorkflowsController } from './workflows.controller';
import { WorkflowsService } from './workflows.service';

@Module({
  imports: [NodesModule, ExecutionModule],
  controllers: [WorkflowsController, RunsController],
  providers: [WorkflowsService],
})
export class WorkflowsModule {}

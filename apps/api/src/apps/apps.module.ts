import { Module } from '@nestjs/common';
import { ExecutionModule } from '../execution/execution.module';
import { NodesModule } from '../nodes/nodes.module';
import { AppsController } from './apps.controller';
import { AppsService } from './apps.service';

@Module({
  imports: [NodesModule, ExecutionModule],
  controllers: [AppsController],
  providers: [AppsService],
})
export class AppsModule {}

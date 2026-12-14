import { Module } from '@nestjs/common';
import { AgentModule } from './agent/agent.module';
import { AppsModule } from './apps/apps.module';
import { AuthModule } from './auth/auth.module';
import { ConfigModule } from './common/config.module';
import { ExecutionModule } from './execution/execution.module';
import { HealthController } from './health.controller';
import { NodePackagesModule } from './node-packages/node-packages.module';
import { NodesModule } from './nodes/nodes.module';
import { StoreModule } from './store/store.module';
import { WorkflowsModule } from './workflows/workflows.module';

@Module({
  imports: [
    ConfigModule,
    StoreModule,
    AuthModule,
    NodesModule,
    ExecutionModule,
    WorkflowsModule,
    NodePackagesModule,
    AgentModule,
    AppsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}

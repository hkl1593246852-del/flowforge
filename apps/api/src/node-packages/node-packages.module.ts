import { Module } from '@nestjs/common';
import { NodesModule } from '../nodes/nodes.module';
import { NodePackagesController } from './node-packages.controller';
import { NodePackagesService } from './node-packages.service';

@Module({
  imports: [NodesModule],
  controllers: [NodePackagesController],
  providers: [NodePackagesService],
})
export class NodePackagesModule {}

import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { NodePackagesService } from './node-packages.service';

@Controller('node-packages')
export class NodePackagesController {
  constructor(private readonly nodePackages: NodePackagesService) {}

  @Get('mine')
  async listMine(@CurrentUser() user: AuthenticatedUser) {
    return { packages: await this.nodePackages.listMine(user.id) };
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: any) {
    return this.nodePackages.create(user.id, body);
  }

  @Post(':id/publish')
  publish(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.nodePackages.publish(id, user.id);
  }

  @Post(':id/disable')
  disable(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.nodePackages.disable(id, user.id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.nodePackages.remove(id, user.id);
  }
}

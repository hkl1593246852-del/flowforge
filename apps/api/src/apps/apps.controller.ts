import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { AppsService } from './apps.service';

@Controller('apps')
export class AppsController {
  constructor(private readonly apps: AppsService) {}

  @Get()
  async list(@Query('q') q?: string, @Query('category') category?: string) {
    return { apps: await this.apps.listPublic({ query: q, category }) };
  }

  @Get('mine')
  async mine(@CurrentUser() user: AuthenticatedUser) {
    return { apps: await this.apps.listMine(user.id) };
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: any) {
    return this.apps.create(user.id, body ?? {});
  }

  @Get(':slug')
  get(@CurrentUser() user: AuthenticatedUser, @Param('slug') slug: string) {
    return this.apps.getAccessibleBySlug(slug, user.id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.apps.update(id, user.id, body ?? {});
  }

  @Post(':id/publish')
  publish(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.apps.publish(id, user.id);
  }

  @Post(':id/unpublish')
  unpublish(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.apps.unpublish(id, user.id);
  }

  @Post(':slug/runs')
  run(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
    @Body() body: any,
  ) {
    return this.apps.runApp(slug, user.id, body?.inputs ?? {});
  }

  @Get(':slug/runs')
  async runs(@CurrentUser() user: AuthenticatedUser, @Param('slug') slug: string) {
    return { runs: await this.apps.listRuns(slug, user.id) };
  }

  @Post(':slug/remix')
  remix(@CurrentUser() user: AuthenticatedUser, @Param('slug') slug: string) {
    return this.apps.remix(slug, user.id);
  }
}

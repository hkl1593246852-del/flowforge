import { Body, Controller, Get, Inject, Patch } from '@nestjs/common';
import { STORE, type Store } from '../store/store.types';
import { CurrentUser } from './current-user.decorator';
import type { AuthenticatedUser } from './auth.guard';

@Controller()
export class AuthController {
  constructor(@Inject(STORE) private readonly store: Store) {}

  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser) {
    const profile = await this.store.getProfile(user.id);
    return { profile };
  }

  @Patch('me')
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: { displayName?: string; username?: string; avatarUrl?: string },
  ) {
    const patch: { displayName?: string; username?: string; avatarUrl?: string } = {};
    if (typeof body?.displayName === 'string') patch.displayName = body.displayName.slice(0, 80);
    if (typeof body?.username === 'string') patch.username = body.username.slice(0, 40);
    if (typeof body?.avatarUrl === 'string') patch.avatarUrl = body.avatarUrl;
    const profile = await this.store.updateProfile(user.id, patch);
    return { profile };
  }
}

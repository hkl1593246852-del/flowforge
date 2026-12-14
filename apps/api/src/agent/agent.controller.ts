import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.guard';
import { AgentService } from './agent.service';

@Controller('agent')
export class AgentController {
  constructor(private readonly agent: AgentService) {}

  @Post('sessions')
  async createSession(@CurrentUser() user: AuthenticatedUser, @Body() body: any) {
    const session = await this.agent.createSession(user.id, body ?? {});
    return { session };
  }

  @Get('sessions/:id')
  async getSession(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    const session = await this.agent.getOwnedSession(id, user.id);
    return { session };
  }

  @Post('sessions/:id/messages')
  sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.agent.sendMessage(id, user.id, body ?? {});
  }
}

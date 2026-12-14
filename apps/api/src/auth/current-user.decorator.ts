import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedUser, AuthedRequest } from './auth.guard';

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  return req.user as AuthenticatedUser;
});

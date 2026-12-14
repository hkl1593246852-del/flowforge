import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Request } from 'express';
import { APP_CONFIG, type AppConfig } from '../config';
import { STORE, type Store } from '../store/store.types';

export interface AuthenticatedUser {
  id: string;
  email?: string | null;
  displayName?: string | null;
}

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

@Injectable()
export class AuthGuard implements CanActivate {
  private supabaseAuth?: SupabaseClient;

  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(STORE) private readonly store: Store,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context.switchToHttp().getRequest<AuthedRequest>();

    if (this.config.authMode === 'dev') {
      const devId = req.header('x-dev-user-id');
      if (!devId) {
        if (isPublic) return true;
        throw new UnauthorizedException({
          code: 'AUTH_REQUIRED',
          message: '开发模式需要请求头 x-dev-user-id（启动 API 时 AUTH_MODE=dev）',
        });
      }
      const user: AuthenticatedUser = {
        id: devId,
        email: req.header('x-dev-user-email') ?? `${devId}@dev.local`,
        displayName: req.header('x-dev-user-name') ?? undefined,
      };
      await this.store.ensureProfile({
        id: user.id,
        email: user.email,
        displayName: user.displayName,
      });
      req.user = user;
      return true;
    }

    const authHeader = req.header('authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: '缺少访问令牌' });
    }
    if (!this.supabaseAuth) {
      this.supabaseAuth = createClient(this.config.supabaseUrl, this.config.supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    const { data, error } = await this.supabaseAuth.auth.getUser(token);
    if (error || !data.user) {
      if (isPublic) return true;
      throw new UnauthorizedException({ code: 'INVALID_TOKEN', message: '访问令牌无效或已过期' });
    }
    const su = data.user;
    const user: AuthenticatedUser = {
      id: su.id,
      email: su.email,
      displayName: (su.user_metadata?.full_name as string | undefined) ?? undefined,
    };
    await this.store.ensureProfile({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      avatarUrl: (su.user_metadata?.avatar_url as string | undefined) ?? undefined,
    });
    req.user = user;
    return true;
  }
}

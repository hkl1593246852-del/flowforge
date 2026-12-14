import { Controller, Get, Inject } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from './config';
import { Public } from './auth/auth.guard';

@Controller('health')
export class HealthController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Public()
  @Get()
  health() {
    return {
      ok: true,
      authMode: this.config.authMode,
      storeMode: this.config.storeMode,
      openrouterConfigured: Boolean(this.config.openrouterApiKey),
      timestamp: new Date().toISOString(),
    };
  }
}

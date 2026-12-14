import { Module } from '@nestjs/common';
import { OpenRouterClient } from './openrouter.client';
import { VideoProviderService } from './video-provider.service';

@Module({
  providers: [OpenRouterClient, VideoProviderService],
  exports: [OpenRouterClient, VideoProviderService],
})
export class ProvidersModule {}

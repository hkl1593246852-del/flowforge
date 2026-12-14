import { Global, Inject, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config';
import { MemoryStore } from './memory.store';
import { STORE } from './store.types';
import { SupabaseStore } from './supabase.store';

@Global()
@Module({
  providers: [
    {
      provide: STORE,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => {
        if (config.storeMode === 'supabase') {
          return new SupabaseStore(config.supabaseUrl, config.supabaseServiceRoleKey);
        }
        return new MemoryStore();
      },
    },
  ],
  exports: [STORE],
})
export class StoreModule {}

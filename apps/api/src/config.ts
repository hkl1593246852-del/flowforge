export interface AppConfig {
  port: number;
  authMode: 'dev' | 'supabase';
  storeMode: 'memory' | 'supabase';
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  openrouterApiKey: string;
  openrouterBaseUrl: string;
  openrouterDefaultModel: string;
  openrouterImageModel: string;
  videoProviderBaseUrl: string;
  videoProviderApiKey: string;
  allowPrivateNodeUrls: boolean;
}

export function loadConfig(): AppConfig {
  const authMode = (process.env.AUTH_MODE === 'supabase' ? 'supabase' : 'dev') as
    | 'dev'
    | 'supabase';
  const supabaseUrl = process.env.SUPABASE_URL ?? '';
  const storeMode = (
    process.env.STORE === 'supabase' || (process.env.STORE !== 'memory' && authMode === 'supabase')
      ? 'supabase'
      : 'memory'
  ) as 'memory' | 'supabase';

  return {
    port: Number(process.env.PORT ?? 3000),
    authMode,
    storeMode,
    supabaseUrl,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY ?? '',
    supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
    openrouterApiKey: process.env.OPENROUTER_API_KEY ?? '',
    openrouterBaseUrl: (process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1').replace(
      /\/$/,
      '',
    ),
    openrouterDefaultModel: process.env.OPENROUTER_DEFAULT_MODEL ?? 'openai/gpt-4o-mini',
    openrouterImageModel:
      process.env.OPENROUTER_IMAGE_MODEL ?? 'google/gemini-2.5-flash-image-preview',
    videoProviderBaseUrl: (process.env.VIDEO_PROVIDER_BASE_URL ?? '').replace(/\/$/, ''),
    videoProviderApiKey: process.env.VIDEO_PROVIDER_API_KEY ?? '',
    allowPrivateNodeUrls:
      process.env.ALLOW_PRIVATE_NODE_URLS === 'true' ||
      (process.env.ALLOW_PRIVATE_NODE_URLS !== 'false' && process.env.NODE_ENV !== 'production'),
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');

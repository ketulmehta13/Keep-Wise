import 'dotenv/config';
import { z } from 'zod';

const boolString = z
  .enum(['true', 'false', ''])
  .optional()
  .transform((v) => (v === undefined || v === '' ? undefined : v === 'true'));

const optionalString = z
  .string()
  .optional()
  .transform((v) => (v ? v : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  SERVER_URL: z.string().url().default('http://localhost:4000'),
  CLIENT_URL: z.string().url().default('http://localhost:5173'),
  CORS_ORIGINS: optionalString,

  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  /** 32-byte key (base64 or hex) for encrypting private notes. Required in production. */
  DATA_ENCRYPTION_KEY: optionalString,
  /** Link-health checks + weekly digests in the worker process (default on). */
  SCHEDULER_ENABLED: boolString,
  /** Production: ping our own public URL every 10 min so free hosting doesn't sleep (default on). */
  KEEP_ALIVE: boolString,
  KEEP_ALIVE_URL: optionalString,
  ACCESS_TOKEN_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),

  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  COOKIE_SECURE: boolString,
  COOKIE_DOMAIN: optionalString,

  GOOGLE_CLIENT_ID: optionalString,
  GOOGLE_CLIENT_SECRET: optionalString,
  GOOGLE_CALLBACK_URL: optionalString,

  STORAGE_DRIVER: z.enum(['local', 'cloudinary']).default('local'),
  UPLOAD_DIR: optionalString,
  MAX_UPLOAD_MB: z.coerce.number().int().positive().max(100).default(15),
  CLOUDINARY_CLOUD_NAME: optionalString,
  CLOUDINARY_API_KEY: optionalString,
  CLOUDINARY_API_SECRET: optionalString,

  // Background jobs
  REDIS_URL: optionalString,
  QUEUE_DRIVER: z.enum(['auto', 'bullmq', 'inline']).default('auto'),
  RUN_WORKER_IN_PROCESS: boolString,
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(3),

  // Processing
  SCRAPER_BROWSER: z.enum(['off', 'auto']).default('auto'),
  SCRAPER_TIMEOUT_MS: z.coerce.number().int().min(2000).max(60_000).default(15_000),
  PUPPETEER_NO_SANDBOX: boolString,
  OCR_LANG: z.string().regex(/^[a-z_+]+$/).default('eng'),
  OCR_CACHE_DIR: optionalString,

  // AI — summaries, categories, tags, image understanding and Ask My Library.
  // auto = Gemini when GEMINI_API_KEY is set, else Claude when ANTHROPIC_API_KEY is set, else off.
  AI_PROVIDER: z.enum(['auto', 'gemini', 'anthropic', 'none']).default('auto'),
  GEMINI_API_KEY: optionalString,
  ANTHROPIC_API_KEY: optionalString,
  /** Model name, passed to the provider as-is. Default: gemini-flash-latest (Gemini) / claude-opus-5-5 (Claude). */
  AI_MODEL: optionalString,
  AI_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('low'),
  AI_REFUSAL_FALLBACK: z.enum(['default', 'off']).default('default'),
  AI_MAX_INPUT_CHARS: z.coerce.number().int().min(2000).max(400_000).default(24_000),
  // Daily limits (0 = no limit). Per user, counted in the user's time zone; the global cap
  // (all users, UTC day) protects the provider's free quota.
  AI_DAILY_ENRICH_LIMIT: z.coerce.number().int().min(0).default(50),
  AI_DAILY_ASK_LIMIT: z.coerce.number().int().min(0).default(20),
  AI_GLOBAL_DAILY_LIMIT: z.coerce.number().int().min(0).default(200),

  // Embeddings (Anthropic has no embeddings API) — semantic search
  EMBEDDINGS_PROVIDER: z.enum(['local', 'voyage', 'none']).default('local'),
  EMBEDDINGS_MODEL: optionalString,
  VOYAGE_API_KEY: optionalString,
  EMBEDDINGS_CACHE_DIR: optionalString,
  VECTOR_SEARCH: z.enum(['auto', 'atlas', 'memory']).default('auto'),

  // Email (invites, weekly digest). Without SMTP, emails are logged instead of sent.
  SMTP_HOST: optionalString,
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: boolString,
  SMTP_USER: optionalString,
  SMTP_PASS: optionalString,
  EMAIL_FROM: z.string().default('KeepWise <no-reply@keepwise.app>'),

  // Error monitoring (Sentry free plan). Off unless SENTRY_DSN is set.
  SENTRY_DSN: optionalString,
  SENTRY_ENVIRONMENT: optionalString,
  SENTRY_RELEASE: optionalString,
  /** Share of requests traced for performance; keep low to stay inside the free quota. */
  SENTRY_TRACES_SAMPLE_RATE: z.coerce.number().min(0).max(1).default(0.1),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  // Logger depends on env, so use console here.
  console.error(`Invalid environment configuration:\n${issues}`);
  process.exit(1);
}

const raw = parsed.data;

if (raw.NODE_ENV === 'production' && !raw.DATA_ENCRYPTION_KEY) {
  console.error('DATA_ENCRYPTION_KEY is required in production (generate one with: openssl rand -base64 32).');
  process.exit(1);
}

if (raw.NODE_ENV === 'production' && raw.JWT_ACCESS_SECRET === raw.JWT_REFRESH_SECRET) {
  console.error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ in production.');
  process.exit(1);
}

if (
  raw.STORAGE_DRIVER === 'cloudinary' &&
  !(raw.CLOUDINARY_CLOUD_NAME && raw.CLOUDINARY_API_KEY && raw.CLOUDINARY_API_SECRET)
) {
  console.error('STORAGE_DRIVER=cloudinary requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.');
  process.exit(1);
}

if (raw.AI_PROVIDER === 'gemini' && !raw.GEMINI_API_KEY) {
  console.error('AI_PROVIDER=gemini requires GEMINI_API_KEY (free key: https://aistudio.google.com/apikey).');
  process.exit(1);
}

if (raw.EMBEDDINGS_PROVIDER === 'voyage' && !raw.VOYAGE_API_KEY) {
  console.error('EMBEDDINGS_PROVIDER=voyage requires VOYAGE_API_KEY.');
  process.exit(1);
}

const queueDriver = raw.QUEUE_DRIVER === 'auto' ? (raw.REDIS_URL ? 'bullmq' : 'inline') : raw.QUEUE_DRIVER;
if (queueDriver === 'bullmq' && !raw.REDIS_URL) {
  console.error('QUEUE_DRIVER=bullmq requires REDIS_URL.');
  process.exit(1);
}

const aiProvider: 'gemini' | 'anthropic' | null =
  raw.AI_PROVIDER === 'gemini' || raw.AI_PROVIDER === 'anthropic'
    ? raw.AI_PROVIDER
    : raw.AI_PROVIDER === 'auto'
      ? raw.GEMINI_API_KEY
        ? 'gemini'
        : raw.ANTHROPIC_API_KEY
          ? 'anthropic'
          : null
      : null;

export const env = {
  ...raw,
  /** bullmq when Redis is configured; otherwise an in-process queue (dev / single instance). */
  queueDriver: queueDriver as 'bullmq' | 'inline',
  /** Whether the API process also runs job workers (default yes; set false when running `npm run worker` separately). */
  runWorkerInProcess: raw.RUN_WORKER_IN_PROCESS ?? true,
  SCHEDULER_ENABLED: raw.SCHEDULER_ENABLED ?? true,
  KEEP_ALIVE: raw.KEEP_ALIVE ?? true,
  /** Which text model backs AI features, or null when AI is off. */
  aiProvider,
  aiEnabled: aiProvider !== null,
  /** The model name, only ever from config (AI_MODEL) or the provider's default. */
  aiModel: raw.AI_MODEL ?? (aiProvider === 'anthropic' ? 'claude-opus-5-5' : 'gemini-flash-latest'),
  isProd: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  // SameSite=None requires Secure; default Secure on in production.
  COOKIE_SECURE: raw.COOKIE_SECURE ?? (raw.NODE_ENV === 'production' || raw.COOKIE_SAMESITE === 'none'),
  corsOrigins: [
    raw.CLIENT_URL,
    ...(raw.CORS_ORIGINS ?? '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
  ],
  googleEnabled: Boolean(raw.GOOGLE_CLIENT_ID && raw.GOOGLE_CLIENT_SECRET),
  googleCallbackUrl: raw.GOOGLE_CALLBACK_URL ?? `${raw.SERVER_URL}/api/auth/google/callback`,
} as const;

export type Env = typeof env;

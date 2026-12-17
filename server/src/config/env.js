import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(5000),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    JWT_ACCESS_SECRET: z
      .string()
      .min(16, 'JWT_ACCESS_SECRET must be at least 16 characters long'),
    JWT_REFRESH_SECRET: z
      .string()
      .min(16, 'JWT_REFRESH_SECRET must be at least 16 characters long'),
    CLIENT_URL: z.string().url('CLIENT_URL must be a valid URL').default('http://localhost:5173'),
    YJS_MAX_DOC_BYTES: z.coerce.number().int().positive().default(2 * 1024 * 1024),
    YJS_SAVE_DEBOUNCE_MS: z.coerce.number().int().positive().default(2000),
    YJS_SAVE_MAX_WAIT_MS: z.coerce.number().int().positive().default(10000),
    RUN_MAX_RUNTIME_MS: z.coerce.number().int().positive().default(10000),
    EMBEDDING_PROVIDER: z.preprocess(
      (val) => (typeof val === 'string' && val.trim() === '' ? 'none' : val),
      z.enum(['none', 'openai', 'ollama', 'gemini']).default('none')
    ),
    OPENAI_API_KEY: z.string().optional().default(''),
    OPENAI_EMBED_MODEL: z.string().default('text-embedding-3-small'),
    OLLAMA_URL: z.string().url('OLLAMA_URL must be a valid URL').default('http://127.0.0.1:11434'),
    OLLAMA_EMBED_MODEL: z.string().default('nomic-embed-text'),
    GEMINI_API_KEY: z.string().optional().default(''),
    GEMINI_EMBED_MODEL: z.string().default('gemini-embedding-001'),
    GEMINI_EMBED_DIMENSIONS: z.coerce.number().int().positive().default(768),
    RAG_CHUNK_LINES: z.coerce.number().int().positive().default(60),
    RAG_CHUNK_OVERLAP: z.coerce.number().int().nonnegative().default(10),
    RAG_TOP_K: z.coerce.number().int().positive().default(8),
    RAG_INDEX_DEBOUNCE_MS: z.coerce.number().int().positive().default(5000),
    RAG_MAX_FILE_BYTES: z.coerce.number().int().positive().default(200000),
    LLM_PROVIDER: z.enum(['anthropic', 'openai', 'ollama', 'gemini']).default('ollama'),
    LLM_MODEL: z.string().default(''),
    ANTHROPIC_API_KEY: z.string().optional().default(''),
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().positive().default(2000),
    AI_MAX_CONTEXT_CHARS: z.coerce.number().int().positive().default(40000),
    AI_MAX_HISTORY_TURNS: z.coerce.number().int().positive().default(10),
    AI_MAX_TOOL_ROUNDS: z.coerce.number().int().positive().default(4),
    AI_REQUESTS_PER_MINUTE: z.coerce.number().int().positive().default(8),
    AI_REQUESTS_PER_DAY_PER_USER: z.coerce.number().int().positive().default(100),
    AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
    DEBUG_MAX_STEPS: z.coerce.number().int().positive().default(2000),
    DEBUG_MAX_TRACE_BYTES_GZ: z.coerce.number().int().positive().default(2 * 1024 * 1024),
    DEBUG_SESSION_TTL_MS: z.coerce.number().int().positive().default(30 * 60 * 1000),
    DEBUG_CONTROLLER_GRACE_MS: z.coerce.number().int().positive().default(60 * 1000),
    SNAPSHOT_MAX_BYTES: z.coerce.number().int().positive().default(1024 * 1024),
    SNAPSHOT_MAX_PER_ROOM: z.coerce.number().int().positive().default(30),
    SNAPSHOT_AUTO_INTERVAL_MIN: z.coerce.number().int().positive().default(15),
    ACTIVITY_TTL_DAYS: z.coerce.number().int().positive().default(30),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    SERVE_CLIENT: z.preprocess(
      (v) => v === 'true' || v === true,
      z.boolean().default(false)
    ),
    COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    COOKIE_DOMAIN: z.string().trim().optional().default(''),
    ACCESS_TOKEN_TTL: z.string().trim().min(1).default('15m'),
    REFRESH_TOKEN_TTL: z.string().trim().min(1).default('7d'),
    REFRESH_GRACE_WINDOW_MS: z.coerce.number().int().nonnegative().default(10000),
    ALLOW_INSECURE: z.preprocess(
      (v) => v === 'true' || v === true,
      z.boolean().default(false)
    ),
    E2E_FAKE_LLM: z.preprocess(
      (v) => v === 'true' || v === true,
      z.boolean().default(false)
    ),
    E2E_FAKE_EMBEDDER: z.preprocess(
      (v) => v === 'true' || v === true,
      z.boolean().default(false)
    ),
    DEMO_MODE: z.preprocess(
      (v) => v === 'true' || v === true,
      z.boolean().default(false)
    ),
  })
  .refine((data) => data.JWT_ACCESS_SECRET !== data.JWT_REFRESH_SECRET, {
    message: 'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different',
    path: ['JWT_REFRESH_SECRET'],
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const data = parsed.data;

if (data.NODE_ENV === 'production') {
  if (data.JWT_ACCESS_SECRET.length < 32 || data.JWT_REFRESH_SECRET.length < 32) {
    console.error(
      'Production security error: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be at least 32 characters in production.'
    );
    process.exit(1);
  }
  if (!data.CLIENT_URL.startsWith('https://') && !data.ALLOW_INSECURE) {
    console.error(
      'Production security error: CLIENT_URL must use https:// in production (or set ALLOW_INSECURE=true for local testing).'
    );
    process.exit(1);
  }
  if (data.E2E_FAKE_LLM || data.E2E_FAKE_EMBEDDER) {
    console.error(
      'Production security error: E2E_FAKE_LLM and E2E_FAKE_EMBEDDER cannot be enabled in production.'
    );
    process.exit(1);
  }
}

export const env = Object.freeze(data);


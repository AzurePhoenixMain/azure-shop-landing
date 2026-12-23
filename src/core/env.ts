import { z } from 'zod';

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    if (!val) return false;
    return val.toLowerCase() === 'true' || val === '1';
  });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_MODE: z.enum(['edu', 'prod']).default('edu'),
    HOST: z.string().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    PUBLIC_BASE_URL: z
      .string()
      .url('PUBLIC_BASE_URL должен быть валидным URL')
      .default('http://localhost:3000'),
    DATABASE_URL: z
      .string()
      .min(1, 'DATABASE_URL обязателен')
      .refine(
        (v) => v.startsWith('postgres://') || v.startsWith('postgresql://'),
        'DATABASE_URL должен начинаться с postgresql://',
      ),
    UPLOAD_DIR: z.string().min(1).default('./uploads'),
    SESSION_SECRET: z.string().min(32, 'SESSION_SECRET должен быть не короче 32 символов'),
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(24),
    ADMIN_LOGIN: z.string().min(3).max(64).default('admin'),
    ADMIN_BOOTSTRAP_PASSWORD: z.string().optional().default(''),
    AUTO_MIGRATE: booleanFromEnv,
    SEED_ON_BOOT: booleanFromEnv,
    CONSENT_POLICY_VERSION: z.string().min(1).max(32).default('2026-12-v1'),
    TELEGRAM_BOT_TOKEN: z.string().optional().default(''),
    TELEGRAM_CHAT_ID: z.string().optional().default(''),
    YANDEX_METRIKA_ID: z
      .string()
      .optional()
      .default('')
      .refine((v) => v === '' || /^\d{5,12}$/.test(v), 'YANDEX_METRIKA_ID должен состоять из цифр'),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (data.SESSION_SECRET.startsWith('dev-only')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SESSION_SECRET'],
          message: 'В production запрещено использовать дефолтный SESSION_SECRET',
        });
      }
      if (data.ADMIN_BOOTSTRAP_PASSWORD && data.ADMIN_BOOTSTRAP_PASSWORD.length < 12) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['ADMIN_BOOTSTRAP_PASSWORD'],
          message: 'В production ADMIN_BOOTSTRAP_PASSWORD должен быть не короче 12 символов',
        });
      }
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): AppEnv {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Ошибка конфигурации окружения: ${details}`);
  }
  return {
    ...result.data,
    PUBLIC_BASE_URL: result.data.PUBLIC_BASE_URL.replace(/\/+$/, ''),
  };
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

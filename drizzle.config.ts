import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://twa_landing:twa_landing_dev_password@127.0.0.1:5433/twa_landing',
  },
  strict: true,
  verbose: true,
});

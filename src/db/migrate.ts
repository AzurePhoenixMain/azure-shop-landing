import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { getEnv } from '../core/env.js';
import { createDbContext, type AppDb } from './client.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MIGRATIONS_FOLDER = path.resolve(__dirname, '../../drizzle');

export async function runMigrations(db: AppDb): Promise<void> {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const env = getEnv();
  const ctx = createDbContext(env.DATABASE_URL);
  runMigrations(ctx.db)
    .then(() => {
      console.log('Migrations applied successfully.');
    })
    .catch((err: unknown) => {
      console.error('Migration failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await ctx.close();
    });
}

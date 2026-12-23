import http from 'node:http';
import { createApp } from './app.js';
import { getEnv } from './core/env.js';
import { createLogger } from './core/logger.js';
import { createDbContext } from './db/client.js';
import { runMigrations } from './db/migrate.js';
import { runSeed } from './db/seed.js';

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const logger = createLogger(env.NODE_ENV);
  const dbCtx = createDbContext(env.DATABASE_URL);

  try {
    if (env.AUTO_MIGRATE) {
      logger.info('Running database migrations...');
      await runMigrations(dbCtx.db);
    }
    if (env.SEED_ON_BOOT) {
      logger.info('Running idempotent seed...');
      await runSeed(dbCtx.db, env);
    }
  } catch (err) {
    logger.error({ err }, 'Startup DB initialization failed');
    await dbCtx.close();
    process.exit(1);
  }

  const app = createApp({ db: dbCtx.db, env, logger });
  const server = http.createServer(app);

  server.listen(env.PORT, env.HOST, () => {
    logger.info(
      { host: env.HOST, port: env.PORT, appMode: env.APP_MODE, nodeEnv: env.NODE_ENV },
      'Azure Shop landing server started',
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Graceful shutdown started');

    const forceTimer = setTimeout(() => {
      logger.error('Graceful shutdown timeout reached, forcing exit');
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    server.close(async () => {
      try {
        await dbCtx.close();
        logger.info('HTTP server and PostgreSQL pool closed cleanly');
        process.exit(0);
      } catch (err) {
        logger.error({ err }, 'Error closing database pool');
        process.exit(1);
      }
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((err: unknown) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});

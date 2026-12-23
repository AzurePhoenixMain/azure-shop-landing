import { Router } from 'express';
import { sql } from 'drizzle-orm';
import type { AppDb } from '../../db/client.js';

export function createHealthRouter(db: AppDb): Router {
  const router = Router();

  router.get('/healthz', async (_req, res) => {
    try {
      await Promise.race([
        db.execute(sql`SELECT 1`),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('DB healthcheck timeout')), 2000),
        ),
      ]);
      res.status(200).json({ status: 'ok', db: 'up' });
    } catch {
      res.status(503).json({ status: 'error' });
    }
  });

  return router;
}

import { Router, type RequestHandler } from 'express';
import type { AppDb } from '../../db/client.js';
import { updateSectionSchema } from './schemas.js';
import { listSections, updateSection } from './service.js';

export interface ContentRouterDeps {
  db: AppDb;
  requireAdminApi: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createContentRouter(deps: ContentRouterDeps): Router {
  const { db, requireAdminApi, requireCsrf } = deps;
  const router = Router();

  router.get('/api/admin/sections', requireAdminApi, async (_req, res) => {
    const items = await listSections(db);
    res.status(200).json({ items });
  });

  router.patch('/api/admin/sections/:key', requireAdminApi, requireCsrf, async (req, res) => {
    const parsed = updateSectionSchema.parse(req.body);
    const updated = await updateSection(db, String(req.params.key ?? ''), parsed);
    res.status(200).json({ item: updated });
  });

  return router;
}

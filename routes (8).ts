import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDb } from '../../db/client.js';
import { createNewsSchema, updateNewsSchema } from './schemas.js';
import { createNewsPost, deleteNewsPost, listAdminNews, updateNewsPost } from './service.js';

const idParamSchema = z.coerce.number().int().positive('Некорректный ID новости');
const statusQuerySchema = z.enum(['all', 'draft', 'published']).default('all');

export interface NewsRouterDeps {
  db: AppDb;
  requireAdminApi: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createNewsRouter(deps: NewsRouterDeps): Router {
  const { db, requireAdminApi, requireCsrf } = deps;
  const router = Router();

  router.get('/api/admin/news', requireAdminApi, async (req, res) => {
    const status = statusQuerySchema.parse(req.query.status ?? 'all');
    const items = await listAdminNews(db, status);
    res.status(200).json({ items });
  });

  router.post('/api/admin/news', requireAdminApi, requireCsrf, async (req, res) => {
    const parsed = createNewsSchema.parse(req.body);
    const item = await createNewsPost(db, parsed);
    res.status(201).json({ item });
  });

  router.patch('/api/admin/news/:id', requireAdminApi, requireCsrf, async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const parsed = updateNewsSchema.parse(req.body);
    const item = await updateNewsPost(db, id, parsed);
    res.status(200).json({ item });
  });

  router.delete('/api/admin/news/:id', requireAdminApi, requireCsrf, async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    await deleteNewsPost(db, id);
    res.status(204).end();
  });

  return router;
}

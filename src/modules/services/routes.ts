import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDb } from '../../db/client.js';
import { createServiceSchema, updateServiceSchema } from './schemas.js';
import {
  createServiceItem,
  deleteServiceItem,
  listServices,
  updateServiceItem,
} from './service.js';

const idParamSchema = z.coerce.number().int().positive('Некорректный ID услуги');

export interface ServicesRouterDeps {
  db: AppDb;
  requireAdminApi: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createServicesRouter(deps: ServicesRouterDeps): Router {
  const { db, requireAdminApi, requireCsrf } = deps;
  const router = Router();

  router.get('/api/admin/services', requireAdminApi, async (_req, res) => {
    const items = await listServices(db);
    res.status(200).json({ items });
  });

  router.post('/api/admin/services', requireAdminApi, requireCsrf, async (req, res) => {
    const parsed = createServiceSchema.parse(req.body);
    const item = await createServiceItem(db, parsed);
    res.status(201).json({ item });
  });

  router.patch('/api/admin/services/:id', requireAdminApi, requireCsrf, async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const parsed = updateServiceSchema.parse(req.body);
    const item = await updateServiceItem(db, id, parsed);
    res.status(200).json({ item });
  });

  router.delete('/api/admin/services/:id', requireAdminApi, requireCsrf, async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    await deleteServiceItem(db, id);
    res.status(204).end();
  });

  return router;
}

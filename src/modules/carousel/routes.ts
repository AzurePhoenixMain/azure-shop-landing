import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppDb } from '../../db/client.js';
import { createSlideSchema, updateSlideSchema } from './schemas.js';
import { createSlide, deleteSlide, listSlides, updateSlide } from './service.js';

const idParamSchema = z.coerce.number().int().positive('Некорректный ID слайда');

export interface CarouselRouterDeps {
  db: AppDb;
  requireAdminApi: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createCarouselRouter(deps: CarouselRouterDeps): Router {
  const { db, requireAdminApi, requireCsrf } = deps;
  const router = Router();

  router.get('/api/admin/carousel', requireAdminApi, async (_req, res) => {
    const items = await listSlides(db);
    res.status(200).json({ items });
  });

  router.post('/api/admin/carousel', requireAdminApi, requireCsrf, async (req, res) => {
    const parsed = createSlideSchema.parse(req.body);
    const item = await createSlide(db, parsed);
    res.status(201).json({ item });
  });

  router.patch('/api/admin/carousel/:id', requireAdminApi, requireCsrf, async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const parsed = updateSlideSchema.parse(req.body);
    const item = await updateSlide(db, id, parsed);
    res.status(200).json({ item });
  });

  router.delete('/api/admin/carousel/:id', requireAdminApi, requireCsrf, async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    await deleteSlide(db, id);
    res.status(204).end();
  });

  return router;
}

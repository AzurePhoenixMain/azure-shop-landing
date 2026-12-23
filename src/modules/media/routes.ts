import fs from 'node:fs/promises';
import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AppError } from '../../core/errors.js';
import type { AppDb } from '../../db/client.js';
import { deleteMediaFile, listMedia, resolveSafeUploadPath, saveUploadedImage } from './service.js';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const uuidParamSchema = z.string().uuid('Некорректный идентификатор медиафайла');

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

export interface MediaRouterDeps {
  db: AppDb;
  uploadDir: string;
  requireAdminApi: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createMediaRouter(deps: MediaRouterDeps): Router {
  const { db, uploadDir, requireAdminApi, requireCsrf } = deps;
  const router = Router();

  router.get('/uploads/:filename', async (req, res, next) => {
    const safePath = resolveSafeUploadPath(uploadDir, req.params.filename ?? '');
    if (!safePath) {
      res.status(404).type('text/plain; charset=utf-8').send('Not Found');
      return;
    }
    try {
      await fs.access(safePath);
    } catch {
      res.status(404).type('text/plain; charset=utf-8').send('Not Found');
      return;
    }

    res.setHeader('Content-Type', 'image/webp');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.sendFile(safePath, (err) => {
      if (err && !res.headersSent) {
        next(err);
      }
    });
  });

  router.get('/api/admin/media', requireAdminApi, async (_req, res) => {
    const items = await listMedia(db);
    res.status(200).json({ items });
  });

  router.post(
    '/api/admin/media',
    requireAdminApi,
    requireCsrf,
    uploadMiddleware.single('file'),
    async (req, res) => {
      if (!req.file) {
        throw new AppError(400, 'FILE_REQUIRED', 'Выберите файл изображения для загрузки');
      }
      const altText = typeof req.body?.altText === 'string' ? req.body.altText : '';
      const created = await saveUploadedImage(
        db,
        uploadDir,
        req.file.buffer,
        req.file.originalname,
        altText,
      );
      res.status(201).json({ item: created });
    },
  );

  router.delete('/api/admin/media/:id', requireAdminApi, requireCsrf, async (req, res) => {
    const mediaId = uuidParamSchema.parse(req.params.id);
    await deleteMediaFile(db, uploadDir, mediaId);
    res.status(204).end();
  });

  return router;
}

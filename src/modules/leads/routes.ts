import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import type { AppEnv } from '../../core/env.js';
import type { AppLogger } from '../../core/logger.js';
import type { AppDb } from '../../db/client.js';
import { createLeadSchema, LEAD_STATUSES, updateLeadSchema } from './schemas.js';
import { createLead, deleteLead, exportLeadsCsv, listAdminLeads, updateLead } from './service.js';

const idParamSchema = z.coerce.number().int().positive('Некорректный ID заявки');
const statusQuerySchema = z.enum(['all', ...LEAD_STATUSES]).default('all');
const pageQuerySchema = z.coerce.number().int().min(1).default(1);

export interface LeadsRouterDeps {
  db: AppDb;
  env: AppEnv;
  logger: AppLogger;
  leadRateLimiter: RequestHandler;
  requireAdminApi: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createLeadsRouter(deps: LeadsRouterDeps): Router {
  const { db, env, logger, leadRateLimiter, requireAdminApi, requireCsrf } = deps;
  const router = Router();

  router.post('/api/public/leads', leadRateLimiter, async (req, res) => {
    // Honeypot check: silently accept bots without saving to DB or notifying Telegram
    const honeypot = typeof req.body?.website === 'string' ? req.body.website.trim() : '';
    if (honeypot.length > 0) {
      res.status(201).json({ status: 'accepted' });
      return;
    }

    const parsed = createLeadSchema.parse(req.body);
    const created = await createLead(db, env, logger, parsed);
    res.status(201).json(created);
  });

  router.get('/api/admin/leads/export.csv', requireAdminApi, async (_req, res) => {
    const csv = await exportLeadsCsv(db);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="azure-shop-leads.csv"');
    res.status(200).send(csv);
  });

  router.get('/api/admin/leads', requireAdminApi, async (req, res) => {
    const status = statusQuerySchema.parse(req.query.status ?? 'all');
    const page = pageQuerySchema.parse(req.query.page ?? 1);
    const result = await listAdminLeads(db, status, page);
    res.status(200).json(result);
  });

  router.patch('/api/admin/leads/:id', requireAdminApi, requireCsrf, async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    const parsed = updateLeadSchema.parse(req.body);
    const item = await updateLead(db, id, parsed);
    res.status(200).json({ item });
  });

  router.delete('/api/admin/leads/:id', requireAdminApi, requireCsrf, async (req, res) => {
    const id = idParamSchema.parse(req.params.id);
    await deleteLead(db, id);
    res.status(204).end();
  });

  return router;
}

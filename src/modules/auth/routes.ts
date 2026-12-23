import { Router, type RequestHandler } from 'express';
import type { AppEnv } from '../../core/env.js';
import { SESSION_COOKIE_NAME } from '../../core/security.js';
import type { AppDb } from '../../db/client.js';
import { changePasswordSchema, loginSchema } from './schemas.js';
import { changeAdminPassword, loginAdmin, logoutSession } from './service.js';

export interface AuthRouterDeps {
  db: AppDb;
  env: AppEnv;
  loginRateLimiter: RequestHandler;
  requireAdminApi: RequestHandler;
  requireCsrf: RequestHandler;
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const { db, env, loginRateLimiter, requireAdminApi, requireCsrf } = deps;
  const router = Router();

  const cookieOptions = {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: env.NODE_ENV === 'production',
  };

  router.post('/api/auth/login', loginRateLimiter, async (req, res) => {
    const parsed = loginSchema.parse(req.body);
    const { rawToken, session } = await loginAdmin(db, env, parsed.login, parsed.password);

    res.cookie(SESSION_COOKIE_NAME, rawToken, {
      ...cookieOptions,
      maxAge: env.SESSION_TTL_HOURS * 3600 * 1000,
    });

    res.status(200).json({
      user: session.user,
      csrfToken: session.csrfToken,
    });
  });

  router.post('/api/auth/logout', requireAdminApi, requireCsrf, async (req, res) => {
    await logoutSession(db, req.adminSession!.sessionId);
    res.clearCookie(SESSION_COOKIE_NAME, cookieOptions);
    res.status(204).end();
  });

  router.get('/api/auth/me', requireAdminApi, (req, res) => {
    res.status(200).json({
      user: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
    });
  });

  router.post('/api/auth/change-password', requireAdminApi, requireCsrf, async (req, res) => {
    const parsed = changePasswordSchema.parse(req.body);
    await changeAdminPassword(db, req.adminSession!, parsed.currentPassword, parsed.newPassword);
    res.status(200).json({ status: 'ok' });
  });

  return router;
}

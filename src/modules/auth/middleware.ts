import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AppEnv } from '../../core/env.js';
import { AppError } from '../../core/errors.js';
import { safeTimingEqual, SESSION_COOKIE_NAME } from '../../core/security.js';
import type { AppDb } from '../../db/client.js';
import { getSessionByRawToken } from './service.js';

export function createAdminAuthMiddlewares(db: AppDb, env: AppEnv) {
  const allowedOrigin = new URL(env.PUBLIC_BASE_URL).origin;

  const attachSession: RequestHandler = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    const rawToken =
      typeof req.cookies?.[SESSION_COOKIE_NAME] === 'string'
        ? req.cookies[SESSION_COOKIE_NAME]
        : undefined;
    const session = await getSessionByRawToken(db, rawToken);
    if (session) {
      req.adminSession = session;
    }
    next();
  };

  const requireAdminApi: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    if (!req.adminSession) {
      next(new AppError(401, 'UNAUTHORIZED', 'Требуется авторизация администратора'));
      return;
    }
    next();
  };

  const requireAdminPage: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
    if (!req.adminSession) {
      res.redirect(302, '/admin/login');
      return;
    }
    next();
  };

  const requireCsrf: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    if (!req.adminSession) {
      next(new AppError(401, 'UNAUTHORIZED', 'Требуется авторизация администратора'));
      return;
    }

    const headerToken = req.get('x-csrf-token');
    if (!headerToken || !safeTimingEqual(headerToken, req.adminSession.csrfToken)) {
      next(new AppError(403, 'INVALID_CSRF', 'Недействительный CSRF-токен'));
      return;
    }

    const originHeader = req.get('origin');
    const refererHeader = req.get('referer');
    const sourceUrl = originHeader ?? refererHeader;
    if (sourceUrl) {
      try {
        const parsedOrigin = new URL(sourceUrl).origin;
        const hostHeader = req.get('host');
        const requestOrigin = hostHeader ? `${req.protocol}://${hostHeader}` : allowedOrigin;
        if (parsedOrigin !== allowedOrigin && parsedOrigin !== requestOrigin) {
          next(new AppError(403, 'INVALID_ORIGIN', 'Недопустимый источник запроса'));
          return;
        }
      } catch {
        next(new AppError(403, 'INVALID_ORIGIN', 'Недопустимый заголовок Origin/Referer'));
        return;
      }
    }

    next();
  };

  return { attachSession, requireAdminApi, requireAdminPage, requireCsrf };
}

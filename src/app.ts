import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import nunjucks from 'nunjucks';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import type { AppEnv } from './core/env.js';
import { createErrorHandler } from './core/errors.js';
import type { AppLogger } from './core/logger.js';
import { buildOpenApiDocument } from './core/openapi.js';
import {
  createHelmetMiddleware,
  createLeadRateLimiter,
  createLoginRateLimiter,
} from './core/security.js';
import type { AppDb } from './db/client.js';
import { createAdminPagesRouter } from './modules/admin-pages/routes.js';
import { createAdminAuthMiddlewares } from './modules/auth/middleware.js';
import { createAuthRouter } from './modules/auth/routes.js';
import { createCarouselRouter } from './modules/carousel/routes.js';
import { createContentRouter } from './modules/content/routes.js';
import { getSectionsMap } from './modules/content/service.js';
import { createHealthRouter } from './modules/health/routes.js';
import { createLeadsRouter } from './modules/leads/routes.js';
import { createMediaRouter } from './modules/media/routes.js';
import { createNewsRouter } from './modules/news/routes.js';
import { createPublicRouter } from './modules/public/routes.js';
import { createSeoRouter } from './modules/seo/routes.js';
import { createServicesRouter } from './modules/services/routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveProjectDir(subpath: string): string {
  const fromSrc = path.resolve(__dirname, '..', subpath);
  if (fs.existsSync(fromSrc)) return fromSrc;
  return path.resolve(process.cwd(), subpath);
}

export interface CreateAppOptions {
  db: AppDb;
  env: AppEnv;
  logger: AppLogger;
  loginRateLimitMax?: number;
  leadRateLimitMax?: number;
}

export function createApp(options: CreateAppOptions): Express {
  const { db, env, logger } = options;
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  const viewsDir = resolveProjectDir('src/views');
  const publicDir = resolveProjectDir('public');

  nunjucks.configure(viewsDir, {
    autoescape: true,
    express: app,
    noCache: env.NODE_ENV !== 'production',
  });
  app.set('view engine', 'njk');

  app.use(createHelmetMiddleware(env));
  app.use(pinoHttp({ logger, autoLogging: env.NODE_ENV !== 'test' }));
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));

  app.use(
    express.static(publicDir, {
      maxAge: env.NODE_ENV === 'production' ? '7d' : 0,
      etag: true,
    }),
  );

  // OpenAPI & Swagger UI
  const openApiDoc = buildOpenApiDocument(env.PUBLIC_BASE_URL);
  app.get('/api-docs.json', (_req, res) => {
    res.status(200).json(openApiDoc);
  });
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiDoc, { explorer: true }));

  const { attachSession, requireAdminApi, requireAdminPage, requireCsrf } =
    createAdminAuthMiddlewares(db, env);
  app.use(attachSession);

  const loginRateLimiter = createLoginRateLimiter(options.loginRateLimitMax ?? 10);
  const leadRateLimiter = createLeadRateLimiter(options.leadRateLimitMax ?? 5);

  app.use(createHealthRouter(db));
  app.use(createSeoRouter(db, env));
  app.use(createMediaRouter({ db, uploadDir: env.UPLOAD_DIR, requireAdminApi, requireCsrf }));
  app.use(createAuthRouter({ db, env, loginRateLimiter, requireAdminApi, requireCsrf }));
  app.use(createPublicRouter(db, env));
  app.use(createContentRouter({ db, requireAdminApi, requireCsrf }));
  app.use(createCarouselRouter({ db, requireAdminApi, requireCsrf }));
  app.use(createServicesRouter({ db, requireAdminApi, requireCsrf }));
  app.use(createNewsRouter({ db, requireAdminApi, requireCsrf }));
  app.use(createLeadsRouter({ db, env, logger, leadRateLimiter, requireAdminApi, requireCsrf }));
  app.use(createAdminPagesRouter({ db, requireAdminApi, requireAdminPage }));

  // 404 fallback
  app.use(async (req, res) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Эндпоинт не найден' },
      });
      return;
    }

    let sections: Record<string, { value: string }> = {};
    try {
      sections = await getSectionsMap(db);
    } catch {
      sections = {};
    }
    const sec = (key: string, fallback = '') => sections[key]?.value ?? fallback;

    res.status(404).render('public/404.njk', {
      env,
      appMode: env.APP_MODE,
      yandexMetrikaId: '',
      pageTitle: 'Страница не найдена — Azure Shop',
      pageDescription: 'Запрошенная страница не найдена.',
      canonicalUrl: `${env.PUBLIC_BASE_URL}${req.path}`,
      activeNav: '',
      sec,
      demoHandle: sec('contacts.demo_handle', '@AzureDemoShopBot'),
      channelHandle: sec('contacts.channel_handle', '@AzureShopApp'),
      contactHandle: sec('contacts.telegram_handle', '@azurepho'),
      footerLegalNotice: sec('footer.legal_notice', ''),
    });
  });

  app.use(createErrorHandler(logger));

  return app;
}

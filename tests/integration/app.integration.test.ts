import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { parseEnv, type AppEnv } from '../../src/core/env.js';
import { createLogger } from '../../src/core/logger.js';
import { hashPassword } from '../../src/core/security.js';
import { createDbContext, type DbContext } from '../../src/db/client.js';
import { runMigrations } from '../../src/db/migrate.js';
import { adminUsers } from '../../src/db/schema.js';
import { runSeed } from '../../src/db/seed.js';

const TEST_DB_URL =
  process.env.DATABASE_URL ??
  'postgresql://twa_landing:twa_landing_dev_password@127.0.0.1:5433/twa_landing';

const TEST_ADMIN_LOGIN = 'integration_test_admin';
const ADMIN_PASS = 'AdminTestPassword123!';

describe('Integration: Azure Shop Landing & CMS (PostgreSQL 16)', () => {
  let dbCtx: DbContext;
  let uploadDir: string;
  let envEdu: AppEnv;
  let envProd: AppEnv;

  beforeAll(async () => {
    uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'twa-landing-uploads-'));
    envEdu = parseEnv({
      NODE_ENV: 'test',
      APP_MODE: 'edu',
      HOST: '127.0.0.1',
      PORT: '3099',
      PUBLIC_BASE_URL: 'http://localhost:3099',
      DATABASE_URL: TEST_DB_URL,
      UPLOAD_DIR: uploadDir,
      SESSION_SECRET: 'test-session-secret-minimum-thirty-two-chars-0001',
      ADMIN_LOGIN: 'admin',
      ADMIN_BOOTSTRAP_PASSWORD: ADMIN_PASS,
      CONSENT_POLICY_VERSION: '2026-12-v1',
    });
    envProd = { ...envEdu, APP_MODE: 'prod' };

    dbCtx = createDbContext(TEST_DB_URL);
    await runMigrations(dbCtx.db);
    await runSeed(dbCtx.db, envEdu);
    // Verify idempotent second run does not throw
    await runSeed(dbCtx.db, envEdu);

    // Ensure dedicated isolated test admin exists without touching seeded dev admin
    const testHash = await hashPassword(ADMIN_PASS);
    await dbCtx.db.delete(adminUsers).where(eq(adminUsers.login, TEST_ADMIN_LOGIN));
    await dbCtx.db.insert(adminUsers).values({
      login: TEST_ADMIN_LOGIN,
      passwordHash: testHash,
      displayName: 'Integration Test Admin',
    });
  });

  afterAll(async () => {
    await dbCtx.db.delete(adminUsers).where(eq(adminUsers.login, TEST_ADMIN_LOGIN));
    await dbCtx.close();
    await fs.rm(uploadDir, { recursive: true, force: true });
  });

  it('serves /healthz, security headers, Swagger JSON, and all 5 public pages', async () => {
    const app = createApp({ db: dbCtx.db, env: envEdu, logger: createLogger('test') });

    const health = await request(app).get('/healthz');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: 'ok', db: 'up' });
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toBe('DENY');

    const docsJson = await request(app).get('/api-docs.json');
    expect(docsJson.status).toBe(200);
    expect(docsJson.body.openapi).toBe('3.1.0');

    for (const url of ['/', '/services', '/about', '/news', '/contacts', '/privacy', '/offer']) {
      const res = await request(app).get(url);
      expect(res.status).toBe(200);
      expect(res.text).toContain('Azure Shop');
      expect(res.text).toContain('noindex, nofollow');
    }

    const notFound = await request(app).get('/non-existent-route-xyz');
    expect(notFound.status).toBe(404);
    expect(notFound.text).toContain('404');
  });

  it('switches robots.txt and sitemap.xml cleanly between APP_MODE=edu and APP_MODE=prod', async () => {
    const appEdu = createApp({ db: dbCtx.db, env: envEdu, logger: createLogger('test') });
    const eduRobots = await request(appEdu).get('/robots.txt');
    expect(eduRobots.status).toBe(200);
    expect(eduRobots.text).toContain('Disallow: /');
    expect((await request(appEdu).get('/sitemap.xml')).status).toBe(404);

    const appProd = createApp({ db: dbCtx.db, env: envProd, logger: createLogger('test') });
    const prodRobots = await request(appProd).get('/robots.txt');
    expect(prodRobots.status).toBe(200);
    expect(prodRobots.text).toContain('Disallow: /admin');
    expect(prodRobots.text).toContain('Sitemap:');

    const sitemap = await request(appProd).get('/sitemap.xml');
    expect(sitemap.status).toBe(200);
    expect(sitemap.text).toContain('/services');
    expect(sitemap.text).toContain('/news/live-demo-azure-bistro');
  });

  it('enforces 152-FZ consent, honeypot, and saves valid leads + CSV formula escaping', async () => {
    const app = createApp({
      db: dbCtx.db,
      env: envEdu,
      logger: createLogger('test'),
      leadRateLimitMax: 20,
    });

    // Missing consent -> 400
    const noConsent = await request(app).post('/api/public/leads').send({
      name: 'Тест',
      contact: '@testuser',
      message: 'Хочу магазин без галочки',
      consentAccepted: false,
    });
    expect(noConsent.status).toBe(400);

    // Honeypot filled -> 201 accepted without DB write
    const botRes = await request(app).post('/api/public/leads').send({
      name: 'Bot',
      contact: 'bot@spam.test',
      message: 'Spam link',
      consentAccepted: true,
      website: 'https://spam.example',
    });
    expect(botRes.status).toBe(201);
    expect(botRes.body).toEqual({ status: 'accepted' });

    // Valid lead with CSV formula payload in name
    const validRes = await request(app).post('/api/public/leads').send({
      name: '=HYPERLINK("http://evil")',
      contact: '@client_ok',
      niche: 'Кофейня',
      message: 'Нужен магазин под ключ на 40 позиций',
      consentAccepted: true,
    });
    expect(validRes.status).toBe(201);
    expect(validRes.body.id).toBeTypeOf('number');

    // Login as admin & check CSV export escaping + delete test lead
    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/auth/login')
      .send({ login: TEST_ADMIN_LOGIN, password: ADMIN_PASS });
    expect(loginRes.status).toBe(200);
    const csrfToken = loginRes.body.csrfToken as string;

    const csvRes = await agent.get('/api/admin/leads/export.csv');
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain("'=HYPERLINK");

    const delRes = await agent
      .delete(`/api/admin/leads/${validRes.body.id}`)
      .set('X-CSRF-Token', csrfToken);
    expect(delRes.status).toBe(204);
  });

  it('enforces auth, CSRF, rate-limit on 11th failed login, and safe media upload (WebP, no SVG)', async () => {
    const app = createApp({
      db: dbCtx.db,
      env: envEdu,
      logger: createLogger('test'),
      loginRateLimitMax: 10,
    });

    // Unauthenticated access checks
    expect((await request(app).get('/admin')).status).toBe(302);
    expect((await request(app).get('/api/admin/dashboard')).status).toBe(401);

    // 10 failed logins -> 401, 11th -> 429
    for (let i = 0; i < 10; i++) {
      const fail = await request(app)
        .post('/api/auth/login')
        .send({ login: TEST_ADMIN_LOGIN, password: 'wrong-password' });
      expect(fail.status).toBe(401);
    }
    const blocked = await request(app)
      .post('/api/auth/login')
      .send({ login: TEST_ADMIN_LOGIN, password: 'wrong-password' });
    expect(blocked.status).toBe(429);

    // Fresh app instance for authenticated CRUD + media checks
    const app2 = createApp({
      db: dbCtx.db,
      env: envEdu,
      logger: createLogger('test'),
      loginRateLimitMax: 20,
    });
    const agent = request.agent(app2);
    const login = await agent
      .post('/api/auth/login')
      .send({ login: TEST_ADMIN_LOGIN, password: ADMIN_PASS });
    expect(login.status).toBe(200);
    const csrf = login.body.csrfToken as string;

    // Mutation without CSRF -> 403
    const noCsrf = await agent
      .patch('/api/admin/sections/home.hero_title')
      .send({ value: 'Попытка без CSRF' });
    expect(noCsrf.status).toBe(403);

    // Reject SVG upload -> 400
    const svgBuf = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    );
    const svgRes = await agent
      .post('/api/admin/media')
      .set('X-CSRF-Token', csrf)
      .attach('file', svgBuf, 'xss.svg');
    expect(svgRes.status).toBe(400);

    // Upload valid PNG -> converted to WebP -> served via /uploads -> deleted cleanly
    const pngBuf = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 37, g: 99, b: 235 } },
    })
      .png()
      .toBuffer();

    const uploadRes = await agent
      .post('/api/admin/media')
      .set('X-CSRF-Token', csrf)
      .attach('file', pngBuf, 'banner.png')
      .field('altText', 'Тестовый баннер');
    expect(uploadRes.status).toBe(201);
    const uploaded = uploadRes.body.item as { id: string; url: string; mimeType: string };
    expect(uploaded.mimeType).toBe('image/webp');
    expect(uploaded.url.startsWith('/uploads/')).toBe(true);

    const serveRes = await request(app2).get(uploaded.url);
    expect(serveRes.status).toBe(200);
    expect(serveRes.headers['x-content-type-options']).toBe('nosniff');

    // Trying to delete a seed image currently used in carousel -> 409 Conflict
    const inUseDel = await agent
      .delete('/api/admin/media/10000000-0000-4000-8000-000000000001')
      .set('X-CSRF-Token', csrf);
    expect(inUseDel.status).toBe(409);

    // Delete newly uploaded unused image -> 204
    const okDel = await agent.delete(`/api/admin/media/${uploaded.id}`).set('X-CSRF-Token', csrf);
    expect(okDel.status).toBe(204);

    // Draft news hidden on public, visible after publish, deleted cleanly
    const newsCreate = await agent.post('/api/admin/news').set('X-CSRF-Token', csrf).send({
      title: 'Тестовый черновик релиза',
      slug: 'test-draft-release',
      excerpt: 'Краткий анонс тестового черновика',
      body: '## Раздел\n\nТекст новости с <script>alert(1)</script> внутри.',
      status: 'draft',
    });
    expect(newsCreate.status).toBe(201);
    const newsId = newsCreate.body.item.id as number;

    expect((await request(app2).get('/news/test-draft-release')).status).toBe(404);

    const pubRes = await agent
      .patch(`/api/admin/news/${newsId}`)
      .set('X-CSRF-Token', csrf)
      .send({ status: 'published' });
    expect(pubRes.status).toBe(200);

    const pageRes = await request(app2).get('/news/test-draft-release');
    expect(pageRes.status).toBe(200);
    expect(pageRes.text).not.toContain('<script>alert(1)</script>');
    expect(pageRes.text).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    expect((await agent.delete(`/api/admin/news/${newsId}`).set('X-CSRF-Token', csrf)).status).toBe(
      204,
    );
  });
});

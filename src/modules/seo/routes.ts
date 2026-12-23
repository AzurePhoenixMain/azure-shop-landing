import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import type { AppEnv } from '../../core/env.js';
import type { AppDb } from '../../db/client.js';
import { newsPosts } from '../../db/schema.js';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function createSeoRouter(db: AppDb, env: AppEnv): Router {
  const router = Router();

  router.get('/robots.txt', (_req, res) => {
    res.type('text/plain; charset=utf-8');
    if (env.APP_MODE === 'edu') {
      res.send('User-agent: *\nDisallow: /\n');
      return;
    }
    res.send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /api',
        `Sitemap: ${env.PUBLIC_BASE_URL}/sitemap.xml`,
        '',
      ].join('\n'),
    );
  });

  router.get('/sitemap.xml', async (_req, res) => {
    if (env.APP_MODE === 'edu') {
      res.status(404).type('text/plain; charset=utf-8').send('Not Found');
      return;
    }

    const staticPaths = ['/', '/services', '/about', '/news', '/contacts', '/privacy', '/offer'];
    const publishedNews = await db
      .select({ slug: newsPosts.slug, updatedAt: newsPosts.updatedAt })
      .from(newsPosts)
      .where(eq(newsPosts.status, 'published'))
      .orderBy(desc(newsPosts.publishedAt));

    const urls = [
      ...staticPaths.map(
        (p) => `  <url>\n    <loc>${escapeXml(`${env.PUBLIC_BASE_URL}${p}`)}</loc>\n  </url>`,
      ),
      ...publishedNews.map(
        (n) =>
          `  <url>\n    <loc>${escapeXml(`${env.PUBLIC_BASE_URL}/news/${n.slug}`)}</loc>\n    <lastmod>${n.updatedAt.toISOString()}</lastmod>\n  </url>`,
      ),
    ];

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
    res.type('application/xml; charset=utf-8').send(xml);
  });

  return router;
}

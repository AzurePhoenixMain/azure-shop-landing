import { Router } from 'express';
import { z } from 'zod';
import type { AppEnv } from '../../core/env.js';
import { renderStructuredText } from '../../core/render-text.js';
import type { AppDb } from '../../db/client.js';
import { listSlides } from '../carousel/service.js';
import { getSectionsMap } from '../content/service.js';
import { getPublicNewsBySlug, listPublicNews } from '../news/service.js';
import { listServices } from '../services/service.js';

const pageSchema = z.coerce.number().int().min(1).default(1);
const limitSchema = z.coerce.number().int().min(1).max(30).default(9);

function formatRuDate(iso: string | null): string {
  if (!iso) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso));
}

function buildPublicViewLocals(
  env: AppEnv,
  sections: Record<string, { value: string; mediaUrl: string | null; mediaAlt: string | null }>,
  opts: { title: string; description: string; path: string; activeNav: string },
) {
  const sec = (key: string, fallback = '') => sections[key]?.value ?? fallback;
  return {
    env,
    appMode: env.APP_MODE,
    yandexMetrikaId: env.APP_MODE === 'prod' ? env.YANDEX_METRIKA_ID : '',
    pageTitle: opts.title,
    pageDescription: opts.description,
    canonicalUrl: `${env.PUBLIC_BASE_URL}${opts.path}`,
    activeNav: opts.activeNav,
    sections,
    sec,
    demoHandle: sec('contacts.demo_handle', '@AzureDemoShopBot'),
    channelHandle: sec('contacts.channel_handle', '@AzureShopApp'),
    contactHandle: sec('contacts.telegram_handle', '@azurepho'),
    footerLegalNotice: sec('footer.legal_notice', ''),
  };
}

export function createPublicRouter(db: AppDb, env: AppEnv): Router {
  const router = Router();

  // --- Public JSON API ---
  router.get('/api/public/site', async (_req, res) => {
    const [sections, slides] = await Promise.all([getSectionsMap(db), listSlides(db, true)]);
    res.status(200).json({ sections, slides });
  });

  router.get('/api/public/services', async (_req, res) => {
    const items = await listServices(db, true);
    res.status(200).json({ items });
  });

  router.get('/api/public/news', async (req, res) => {
    const page = pageSchema.parse(req.query.page ?? 1);
    const limit = limitSchema.parse(req.query.limit ?? 9);
    const result = await listPublicNews(db, page, limit);
    res.status(200).json(result);
  });

  router.get('/api/public/news/:slug', async (req, res) => {
    const item = await getPublicNewsBySlug(db, String(req.params.slug ?? ''));
    if (!item) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Новость не найдена' },
      });
      return;
    }
    res.status(200).json({ item });
  });

  // --- Public SSR Pages ---
  router.get('/', async (_req, res) => {
    const [sections, slides, latestNews] = await Promise.all([
      getSectionsMap(db),
      listSlides(db, true),
      listPublicNews(db, 1, 3),
    ]);

    const locals = buildPublicViewLocals(env, sections, {
      title: 'Azure Shop — Интернет-магазины в Telegram Mini App под ключ',
      description:
        sections['home.hero_subtitle']?.value ??
        'Собственный интернет-магазин в Telegram за 2–3 дня без комиссии с оборота.',
      path: '/',
      activeNav: 'home',
    });

    res.render('public/home.njk', {
      ...locals,
      slides,
      aboutBodyHtml: renderStructuredText(sections['home.about_body']?.value ?? ''),
      latestNews: latestNews.items.map((n) => ({
        ...n,
        formattedDate: formatRuDate(n.publishedAt),
      })),
    });
  });

  router.get('/services', async (_req, res) => {
    const [sections, items] = await Promise.all([getSectionsMap(db), listServices(db, true)]);
    const locals = buildPublicViewLocals(env, sections, {
      title: 'Услуги — Azure Shop',
      description:
        sections['services.intro_body']?.value ?? 'Услуги запуска и сопровождения Azure Shop.',
      path: '/services',
      activeNav: 'services',
    });

    res.render('public/services.njk', {
      ...locals,
      services: items,
    });
  });

  router.get('/about', async (_req, res) => {
    const sections = await getSectionsMap(db);
    const locals = buildPublicViewLocals(env, sections, {
      title: 'О нас — Azure Shop',
      description: sections['about.lead']?.value ?? 'О команде и подходе платформы Azure Shop.',
      path: '/about',
      activeNav: 'about',
    });

    const teamPhoto = sections['about.team_photo'];
    res.render('public/about.njk', {
      ...locals,
      aboutBodyHtml: renderStructuredText(sections['about.body']?.value ?? ''),
      principlesHtml: renderStructuredText(sections['about.principles_body']?.value ?? ''),
      teamPhotoUrl: teamPhoto?.mediaUrl ?? '/assets/seed/team-photo.webp',
      teamPhotoAlt: teamPhoto?.mediaAlt ?? 'Команда Azure Shop',
    });
  });

  router.get('/news', async (req, res) => {
    const page = pageSchema.parse(req.query.page ?? 1);
    const [sections, newsData] = await Promise.all([
      getSectionsMap(db),
      listPublicNews(db, page, 9),
    ]);

    const locals = buildPublicViewLocals(env, sections, {
      title: 'Новости и статьи — Azure Shop',
      description:
        'Обновления платформы, разборы экономики, СБП, 54-ФЗ и прав доступа в Azure Shop.',
      path: page > 1 ? `/news?page=${page}` : '/news',
      activeNav: 'news',
    });

    res.render('public/news-list.njk', {
      ...locals,
      newsItems: newsData.items.map((n) => ({ ...n, formattedDate: formatRuDate(n.publishedAt) })),
      page: newsData.page,
      totalPages: newsData.totalPages,
      total: newsData.total,
    });
  });

  router.get('/news/:slug', async (req, res) => {
    const [sections, post] = await Promise.all([
      getSectionsMap(db),
      getPublicNewsBySlug(db, String(req.params.slug ?? '')),
    ]);

    if (!post) {
      const notFoundLocals = buildPublicViewLocals(env, sections, {
        title: 'Страница не найдена — Azure Shop',
        description: 'Запрошенная страница не найдена.',
        path: req.path,
        activeNav: 'news',
      });
      res.status(404).render('public/404.njk', notFoundLocals);
      return;
    }

    const locals = buildPublicViewLocals(env, sections, {
      title: `${post.title} — Azure Shop`,
      description: post.excerpt,
      path: `/news/${post.slug}`,
      activeNav: 'news',
    });

    res.render('public/news-detail.njk', {
      ...locals,
      post: {
        ...post,
        formattedDate: formatRuDate(post.publishedAt),
        bodyHtml: renderStructuredText(post.body),
      },
    });
  });

  router.get('/contacts', async (req, res) => {
    const [sections, activeServices] = await Promise.all([
      getSectionsMap(db),
      listServices(db, true),
    ]);
    const requestedSlug = typeof req.query.service === 'string' ? req.query.service.trim() : '';
    const matchedService = activeServices.find((s) => s.slug === requestedSlug);

    const locals = buildPublicViewLocals(env, sections, {
      title: 'Контакты — Azure Shop',
      description:
        sections['contacts.intro']?.value ?? 'Контакты и форма заявки на запуск магазина.',
      path: '/contacts',
      activeNav: 'contacts',
    });

    res.render('public/contacts.njk', {
      ...locals,
      prefillNiche: matchedService ? matchedService.title : '',
    });
  });

  router.get('/privacy', async (_req, res) => {
    const sections = await getSectionsMap(db);
    const locals = buildPublicViewLocals(env, sections, {
      title: 'Политика конфиденциальности — Azure Shop',
      description: 'Порядок обработки персональных данных в соответствии с 152-ФЗ.',
      path: '/privacy',
      activeNav: '',
    });
    res.render('public/legal.njk', {
      ...locals,
      heading: 'Политика конфиденциальности (152-ФЗ)',
      contentHtml: renderStructuredText(sections['legal.privacy_body']?.value ?? ''),
    });
  });

  router.get('/offer', async (_req, res) => {
    const sections = await getSectionsMap(db);
    const locals = buildPublicViewLocals(env, sections, {
      title: 'Правовая информация — Azure Shop',
      description: 'Правовая информация и условия оказания услуг Azure Shop.',
      path: '/offer',
      activeNav: '',
    });
    res.render('public/legal.njk', {
      ...locals,
      heading: 'Правовая информация',
      contentHtml: renderStructuredText(sections['legal.offer_body']?.value ?? ''),
    });
  });

  return router;
}

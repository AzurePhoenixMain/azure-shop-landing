import { Router, type RequestHandler } from 'express';
import { count, desc, eq } from 'drizzle-orm';
import type { AppDb } from '../../db/client.js';
import { leads, mediaFiles, newsPosts, services } from '../../db/schema.js';
import { listSlides } from '../carousel/service.js';
import { listSections } from '../content/service.js';
import { LEAD_STATUSES, type LeadStatus } from '../leads/schemas.js';
import { listAdminLeads } from '../leads/service.js';
import { listMedia } from '../media/service.js';
import { getAdminNewsById, listAdminNews } from '../news/service.js';
import { ALLOWED_ICON_KEYS } from '../services/schemas.js';
import { listServices } from '../services/service.js';

const LEAD_STATUS_LABELS: Record<string, string> = {
  new: 'Новая',
  in_progress: 'В работе',
  done: 'Закрыта',
  archived: 'Архив',
};

const NEWS_STATUS_LABELS: Record<string, string> = {
  published: 'Опубликовано',
  draft: 'Черновик',
};

function formatAdminDateTime(iso: string | Date): string {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

const PAGE_GROUP_LABELS: Record<string, string> = {
  home: 'Главная',
  services: 'Услуги',
  about: 'О нас',
  contacts: 'Контакты',
  footer: 'Подвал',
  legal: 'Правовые (152-ФЗ)',
};

async function getDashboardData(db: AppDb) {
  const [totalLeads, newLeads, publishedNews, activeServices, totalMedia, recentLeads] =
    await Promise.all([
      db.select({ value: count() }).from(leads),
      db.select({ value: count() }).from(leads).where(eq(leads.status, 'new')),
      db.select({ value: count() }).from(newsPosts).where(eq(newsPosts.status, 'published')),
      db.select({ value: count() }).from(services).where(eq(services.isActive, true)),
      db.select({ value: count() }).from(mediaFiles),
      db.select().from(leads).orderBy(desc(leads.createdAt), desc(leads.id)).limit(5),
    ]);

  return {
    counts: {
      totalLeads: totalLeads[0]?.value ?? 0,
      newLeads: newLeads[0]?.value ?? 0,
      publishedNews: publishedNews[0]?.value ?? 0,
      activeServices: activeServices[0]?.value ?? 0,
      totalMedia: totalMedia[0]?.value ?? 0,
    },
    recentLeads: recentLeads.map((l) => ({
      id: l.id,
      name: l.name,
      contact: l.contact,
      niche: l.niche,
      status: l.status,
      statusLabel: LEAD_STATUS_LABELS[l.status] ?? l.status,
      createdAt: formatAdminDateTime(l.createdAt),
    })),
  };
}

export interface AdminPagesRouterDeps {
  db: AppDb;
  requireAdminApi: RequestHandler;
  requireAdminPage: RequestHandler;
}

export function createAdminPagesRouter(deps: AdminPagesRouterDeps): Router {
  const { db, requireAdminApi, requireAdminPage } = deps;
  const router = Router();

  router.get('/api/admin/dashboard', requireAdminApi, async (_req, res) => {
    const data = await getDashboardData(db);
    res.status(200).json(data);
  });

  router.get('/admin/login', (req, res) => {
    if (req.adminSession) {
      res.redirect(302, '/admin');
      return;
    }
    res.render('admin/login.njk', { pageTitle: 'Вход в панель управления — Azure Shop' });
  });

  router.get('/admin', requireAdminPage, async (req, res) => {
    const dashboard = await getDashboardData(db);
    res.render('admin/dashboard.njk', {
      pageTitle: 'Обзор — Админ-панель Azure Shop',
      activeAdminNav: 'dashboard',
      adminUser: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
      dashboard,
    });
  });

  router.get('/admin/content', requireAdminPage, async (req, res) => {
    const [sections, media] = await Promise.all([listSections(db), listMedia(db)]);
    const validGroups = ['home', 'services', 'about', 'contacts', 'footer', 'legal'] as const;
    const grouped: Array<{ group: string; title: string; items: typeof sections }> = [];
    for (const group of validGroups) {
      const items = sections.filter((s) => s.pageGroup === group);
      if (items.length > 0) {
        grouped.push({ group, title: PAGE_GROUP_LABELS[group] ?? group, items });
      }
    }

    const rawTab = typeof req.query.tab === 'string' ? req.query.tab : 'home';
    const activeTab =
      rawTab === 'all' || grouped.some((g) => g.group === rawTab)
        ? rawTab
        : (grouped[0]?.group ?? 'home');

    res.render('admin/content.njk', {
      pageTitle: 'Страницы и тексты — Админ-панель',
      activeAdminNav: 'content',
      adminUser: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
      groupedSections: grouped,
      activeTab,
      mediaList: media,
    });
  });

  router.get('/admin/carousel', requireAdminPage, async (req, res) => {
    const [slides, media] = await Promise.all([listSlides(db, false), listMedia(db)]);
    const activeCount = slides.filter((s) => s.isActive).length;
    res.render('admin/carousel.njk', {
      pageTitle: 'Карусель — Админ-панель',
      activeAdminNav: 'carousel',
      adminUser: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
      slides,
      activeCount,
      mediaList: media,
    });
  });

  router.get('/admin/services', requireAdminPage, async (req, res) => {
    const [items, media] = await Promise.all([listServices(db, false), listMedia(db)]);
    res.render('admin/services.njk', {
      pageTitle: 'Услуги — Админ-панель',
      activeAdminNav: 'services',
      adminUser: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
      services: items,
      mediaList: media,
      iconKeys: ALLOWED_ICON_KEYS,
    });
  });

  router.get('/admin/news', requireAdminPage, async (req, res) => {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'all';
    const statusFilter = rawStatus === 'draft' || rawStatus === 'published' ? rawStatus : 'all';
    const items = await listAdminNews(db, statusFilter);
    res.render('admin/news-list.njk', {
      pageTitle: 'Новости — Админ-панель',
      activeAdminNav: 'news',
      adminUser: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
      newsItems: items.map((n) => ({
        ...n,
        statusLabel: NEWS_STATUS_LABELS[n.status] ?? n.status,
      })),
      statusFilter,
    });
  });

  router.get('/admin/news/new', requireAdminPage, async (req, res) => {
    const media = await listMedia(db);
    res.render('admin/news-edit.njk', {
      pageTitle: 'Новая статья — Админ-панель',
      activeAdminNav: 'news',
      adminUser: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
      post: null,
      mediaList: media,
    });
  });

  router.get('/admin/news/:id', requireAdminPage, async (req, res) => {
    const id = Number(req.params.id);
    const [post, media] = await Promise.all([
      Number.isInteger(id) && id > 0 ? getAdminNewsById(db, id) : Promise.resolve(null),
      listMedia(db),
    ]);
    if (!post) {
      res.redirect(302, '/admin/news');
      return;
    }
    res.render('admin/news-edit.njk', {
      pageTitle: `Редактирование: ${post.title} — Админ-панель`,
      activeAdminNav: 'news',
      adminUser: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
      post,
      mediaList: media,
    });
  });

  router.get('/admin/media', requireAdminPage, async (req, res) => {
    const items = await listMedia(db);
    res.render('admin/media.njk', {
      pageTitle: 'Медиафайлы — Админ-панель',
      activeAdminNav: 'media',
      adminUser: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
      mediaList: items,
    });
  });

  router.get('/admin/leads', requireAdminPage, async (req, res) => {
    const rawStatus = typeof req.query.status === 'string' ? req.query.status : 'all';
    const statusFilter: 'all' | LeadStatus = (LEAD_STATUSES as readonly string[]).includes(
      rawStatus,
    )
      ? (rawStatus as LeadStatus)
      : 'all';
    const page = Math.max(1, Number(req.query.page) || 1);
    const data = await listAdminLeads(db, statusFilter, page, 25);

    res.render('admin/leads.njk', {
      pageTitle: 'Заявки — Админ-панель',
      activeAdminNav: 'leads',
      adminUser: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
      leadsData: {
        ...data,
        items: data.items.map((l) => ({
          ...l,
          statusLabel: LEAD_STATUS_LABELS[l.status] ?? l.status,
          formattedCreatedAt: formatAdminDateTime(l.createdAt),
          formattedConsentAt: formatAdminDateTime(l.consentAt),
        })),
      },
      statusFilter,
    });
  });

  router.get('/admin/security', requireAdminPage, (req, res) => {
    res.render('admin/security.njk', {
      pageTitle: 'Безопасность — Админ-панель',
      activeAdminNav: 'security',
      adminUser: req.adminSession!.user,
      csrfToken: req.adminSession!.csrfToken,
    });
  });

  return router;
}

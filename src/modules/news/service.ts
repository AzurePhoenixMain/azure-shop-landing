import { and, count, desc, eq } from 'drizzle-orm';
import { AppError } from '../../core/errors.js';
import type { AppDb } from '../../db/client.js';
import { mediaFiles, newsPosts } from '../../db/schema.js';
import { mediaUrlFor } from '../media/service.js';
import { slugifyTitle } from './schemas.js';

export interface NewsDto {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  coverMediaId: string | null;
  coverUrl: string | null;
  coverAlt: string | null;
  status: 'draft' | 'published';
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

function mapNewsRow(row: {
  post: typeof newsPosts.$inferSelect;
  media: typeof mediaFiles.$inferSelect | null;
}): NewsDto {
  return {
    id: row.post.id,
    slug: row.post.slug,
    title: row.post.title,
    excerpt: row.post.excerpt,
    body: row.post.body,
    coverMediaId: row.post.coverMediaId,
    coverUrl: row.media ? mediaUrlFor(row.media) : null,
    coverAlt: row.media ? row.media.altText || row.post.title : null,
    status: row.post.status as 'draft' | 'published',
    publishedAt: row.post.publishedAt ? row.post.publishedAt.toISOString() : null,
    createdAt: row.post.createdAt.toISOString(),
    updatedAt: row.post.updatedAt.toISOString(),
  };
}

export async function listPublicNews(
  db: AppDb,
  page = 1,
  limit = 9,
): Promise<{ items: NewsDto[]; total: number; page: number; totalPages: number }> {
  const safePage = Math.max(1, page);
  const safeLimit = Math.min(50, Math.max(1, limit));
  const offset = (safePage - 1) * safeLimit;

  const [totalRow] = await db
    .select({ value: count() })
    .from(newsPosts)
    .where(eq(newsPosts.status, 'published'));
  const total = totalRow?.value ?? 0;

  const rows = await db
    .select({ post: newsPosts, media: mediaFiles })
    .from(newsPosts)
    .leftJoin(mediaFiles, eq(newsPosts.coverMediaId, mediaFiles.id))
    .where(eq(newsPosts.status, 'published'))
    .orderBy(desc(newsPosts.publishedAt), desc(newsPosts.id))
    .limit(safeLimit)
    .offset(offset);

  return {
    items: rows.map(mapNewsRow),
    total,
    page: safePage,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}

export async function getPublicNewsBySlug(db: AppDb, slug: string): Promise<NewsDto | null> {
  const rows = await db
    .select({ post: newsPosts, media: mediaFiles })
    .from(newsPosts)
    .leftJoin(mediaFiles, eq(newsPosts.coverMediaId, mediaFiles.id))
    .where(and(eq(newsPosts.slug, slug), eq(newsPosts.status, 'published')))
    .limit(1);

  return rows[0] ? mapNewsRow(rows[0]) : null;
}

export async function listAdminNews(
  db: AppDb,
  statusFilter: 'all' | 'draft' | 'published' = 'all',
): Promise<NewsDto[]> {
  const baseQuery = db
    .select({ post: newsPosts, media: mediaFiles })
    .from(newsPosts)
    .leftJoin(mediaFiles, eq(newsPosts.coverMediaId, mediaFiles.id));

  const rows =
    statusFilter === 'all'
      ? await baseQuery.orderBy(desc(newsPosts.createdAt), desc(newsPosts.id))
      : await baseQuery
          .where(eq(newsPosts.status, statusFilter))
          .orderBy(desc(newsPosts.createdAt), desc(newsPosts.id));

  return rows.map(mapNewsRow);
}

export async function getAdminNewsById(db: AppDb, id: number): Promise<NewsDto | null> {
  const rows = await db
    .select({ post: newsPosts, media: mediaFiles })
    .from(newsPosts)
    .leftJoin(mediaFiles, eq(newsPosts.coverMediaId, mediaFiles.id))
    .where(eq(newsPosts.id, id))
    .limit(1);
  return rows[0] ? mapNewsRow(rows[0]) : null;
}

async function ensureCoverMedia(db: AppDb, coverMediaId: string | null | undefined): Promise<void> {
  if (!coverMediaId) return;
  const [m] = await db
    .select({ id: mediaFiles.id })
    .from(mediaFiles)
    .where(eq(mediaFiles.id, coverMediaId))
    .limit(1);
  if (!m) throw new AppError(400, 'INVALID_MEDIA', 'Указанный файл обложки не найден');
}

export async function createNewsPost(
  db: AppDb,
  input: {
    title: string;
    slug?: string;
    excerpt: string;
    body: string;
    coverMediaId?: string | null;
    status: 'draft' | 'published';
  },
): Promise<NewsDto> {
  await ensureCoverMedia(db, input.coverMediaId);
  const finalSlug = input.slug && input.slug.length > 0 ? input.slug : slugifyTitle(input.title);
  const now = new Date();
  const [created] = await db
    .insert(newsPosts)
    .values({
      title: input.title,
      slug: finalSlug,
      excerpt: input.excerpt,
      body: input.body,
      coverMediaId: input.coverMediaId ?? null,
      status: input.status,
      publishedAt: input.status === 'published' ? now : null,
    })
    .returning();

  if (!created) throw new AppError(500, 'CREATE_FAILED', 'Не удалось создать новость');
  const dto = await getAdminNewsById(db, created.id);
  if (!dto) throw new AppError(404, 'NOT_FOUND', 'Новость не найдена');
  return dto;
}

export async function updateNewsPost(
  db: AppDb,
  id: number,
  input: Partial<{
    title: string;
    slug: string;
    excerpt: string;
    body: string;
    coverMediaId: string | null;
    status: 'draft' | 'published';
  }>,
): Promise<NewsDto> {
  const [existing] = await db.select().from(newsPosts).where(eq(newsPosts.id, id)).limit(1);
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Новость не найдена');

  await ensureCoverMedia(db, input.coverMediaId);

  const nextStatus = input.status ?? (existing.status as 'draft' | 'published');
  const nextPublishedAt =
    nextStatus === 'published' && !existing.publishedAt ? new Date() : existing.publishedAt;

  const updatePayload: Record<string, unknown> = {
    updatedAt: new Date(),
    publishedAt: nextPublishedAt,
  };
  if (input.title !== undefined) updatePayload.title = input.title;
  if (input.slug !== undefined && input.slug.length > 0) updatePayload.slug = input.slug;
  if (input.excerpt !== undefined) updatePayload.excerpt = input.excerpt;
  if (input.body !== undefined) updatePayload.body = input.body;
  if (input.coverMediaId !== undefined) updatePayload.coverMediaId = input.coverMediaId;
  if (input.status !== undefined) updatePayload.status = input.status;

  await db.update(newsPosts).set(updatePayload).where(eq(newsPosts.id, id));
  const dto = await getAdminNewsById(db, id);
  if (!dto) throw new AppError(404, 'NOT_FOUND', 'Новость не найдена');
  return dto;
}

export async function deleteNewsPost(db: AppDb, id: number): Promise<void> {
  const deleted = await db
    .delete(newsPosts)
    .where(eq(newsPosts.id, id))
    .returning({ id: newsPosts.id });
  if (deleted.length === 0) throw new AppError(404, 'NOT_FOUND', 'Новость не найдена');
}

import { asc, eq } from 'drizzle-orm';
import { AppError } from '../../core/errors.js';
import type { AppDb } from '../../db/client.js';
import { mediaFiles, services } from '../../db/schema.js';
import { mediaUrlFor } from '../media/service.js';

export interface ServiceDto {
  id: number;
  slug: string;
  title: string;
  description: string;
  priceHint: string;
  iconKey: string;
  mediaId: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  updatedAt: string;
}

export async function listServices(db: AppDb, activeOnly = false): Promise<ServiceDto[]> {
  const baseQuery = db
    .select({ service: services, media: mediaFiles })
    .from(services)
    .leftJoin(mediaFiles, eq(services.mediaId, mediaFiles.id));

  const rows = activeOnly
    ? await baseQuery
        .where(eq(services.isActive, true))
        .orderBy(asc(services.sortOrder), asc(services.id))
    : await baseQuery.orderBy(asc(services.sortOrder), asc(services.id));

  return rows.map(({ service, media }) => ({
    id: service.id,
    slug: service.slug,
    title: service.title,
    description: service.description,
    priceHint: service.priceHint,
    iconKey: service.iconKey,
    mediaId: service.mediaId,
    imageUrl: media ? mediaUrlFor(media) : null,
    sortOrder: service.sortOrder,
    isActive: service.isActive,
    updatedAt: service.updatedAt.toISOString(),
  }));
}

async function ensureOptionalMedia(db: AppDb, mediaId: string | null | undefined): Promise<void> {
  if (!mediaId) return;
  const [m] = await db
    .select({ id: mediaFiles.id })
    .from(mediaFiles)
    .where(eq(mediaFiles.id, mediaId))
    .limit(1);
  if (!m) throw new AppError(400, 'INVALID_MEDIA', 'Указанный медиафайл не найден');
}

export async function createServiceItem(
  db: AppDb,
  input: {
    slug: string;
    title: string;
    description: string;
    priceHint: string;
    iconKey: string;
    mediaId?: string | null;
    sortOrder: number;
    isActive: boolean;
  },
): Promise<ServiceDto> {
  await ensureOptionalMedia(db, input.mediaId);
  const [created] = await db
    .insert(services)
    .values({ ...input, mediaId: input.mediaId ?? null })
    .returning();
  if (!created) throw new AppError(500, 'CREATE_FAILED', 'Не удалось создать услугу');
  const dto = (await listServices(db)).find((s) => s.id === created.id);
  if (!dto) throw new AppError(404, 'NOT_FOUND', 'Услуга не найдена');
  return dto;
}

export async function updateServiceItem(
  db: AppDb,
  id: number,
  input: Partial<{
    slug: string;
    title: string;
    description: string;
    priceHint: string;
    iconKey: string;
    mediaId: string | null;
    sortOrder: number;
    isActive: boolean;
  }>,
): Promise<ServiceDto> {
  const [existing] = await db.select().from(services).where(eq(services.id, id)).limit(1);
  if (!existing) throw new AppError(404, 'NOT_FOUND', 'Услуга не найдена');
  await ensureOptionalMedia(db, input.mediaId);

  await db
    .update(services)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(services.id, id));

  const dto = (await listServices(db)).find((s) => s.id === id);
  if (!dto) throw new AppError(404, 'NOT_FOUND', 'Услуга не найдена');
  return dto;
}

export async function deleteServiceItem(db: AppDb, id: number): Promise<void> {
  const deleted = await db
    .delete(services)
    .where(eq(services.id, id))
    .returning({ id: services.id });
  if (deleted.length === 0) throw new AppError(404, 'NOT_FOUND', 'Услуга не найдена');
}

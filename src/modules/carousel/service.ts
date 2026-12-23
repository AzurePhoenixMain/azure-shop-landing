import { asc, eq } from 'drizzle-orm';
import { AppError } from '../../core/errors.js';
import type { AppDb } from '../../db/client.js';
import { carouselSlides, mediaFiles } from '../../db/schema.js';
import { mediaUrlFor } from '../media/service.js';

export interface SlideDto {
  id: number;
  title: string;
  description: string;
  mediaId: string;
  imageUrl: string;
  imageAlt: string;
  sortOrder: number;
  isActive: boolean;
  updatedAt: string;
}

export async function listSlides(db: AppDb, activeOnly = false): Promise<SlideDto[]> {
  const baseQuery = db
    .select({
      slide: carouselSlides,
      media: mediaFiles,
    })
    .from(carouselSlides)
    .innerJoin(mediaFiles, eq(carouselSlides.mediaId, mediaFiles.id));

  const rows = activeOnly
    ? await baseQuery
        .where(eq(carouselSlides.isActive, true))
        .orderBy(asc(carouselSlides.sortOrder), asc(carouselSlides.id))
    : await baseQuery.orderBy(asc(carouselSlides.sortOrder), asc(carouselSlides.id));

  return rows.map(({ slide, media }) => ({
    id: slide.id,
    title: slide.title,
    description: slide.description,
    mediaId: slide.mediaId,
    imageUrl: mediaUrlFor(media),
    imageAlt: media.altText || slide.title,
    sortOrder: slide.sortOrder,
    isActive: slide.isActive,
    updatedAt: slide.updatedAt.toISOString(),
  }));
}

async function ensureMediaExists(db: AppDb, mediaId: string): Promise<void> {
  const [media] = await db
    .select({ id: mediaFiles.id })
    .from(mediaFiles)
    .where(eq(mediaFiles.id, mediaId))
    .limit(1);
  if (!media) {
    throw new AppError(400, 'INVALID_MEDIA', 'Указанный медиафайл не найден');
  }
}

export async function createSlide(
  db: AppDb,
  input: {
    title: string;
    description: string;
    mediaId: string;
    sortOrder: number;
    isActive: boolean;
  },
): Promise<SlideDto> {
  await ensureMediaExists(db, input.mediaId);
  const [created] = await db.insert(carouselSlides).values(input).returning();
  if (!created) {
    throw new AppError(500, 'CREATE_FAILED', 'Не удалось создать слайд');
  }
  const dto = (await listSlides(db)).find((s) => s.id === created.id);
  if (!dto) throw new AppError(404, 'NOT_FOUND', 'Слайд не найден');
  return dto;
}

export async function updateSlide(
  db: AppDb,
  id: number,
  input: Partial<{
    title: string;
    description: string;
    mediaId: string;
    sortOrder: number;
    isActive: boolean;
  }>,
): Promise<SlideDto> {
  const [existing] = await db
    .select()
    .from(carouselSlides)
    .where(eq(carouselSlides.id, id))
    .limit(1);
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Слайд не найден');
  }
  if (input.mediaId) {
    await ensureMediaExists(db, input.mediaId);
  }
  await db
    .update(carouselSlides)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(carouselSlides.id, id));

  const dto = (await listSlides(db)).find((s) => s.id === id);
  if (!dto) throw new AppError(404, 'NOT_FOUND', 'Слайд не найден');
  return dto;
}

export async function deleteSlide(db: AppDb, id: number): Promise<void> {
  const deleted = await db
    .delete(carouselSlides)
    .where(eq(carouselSlides.id, id))
    .returning({ id: carouselSlides.id });
  if (deleted.length === 0) {
    throw new AppError(404, 'NOT_FOUND', 'Слайд не найден');
  }
}

import { asc, eq } from 'drizzle-orm';
import { AppError } from '../../core/errors.js';
import type { AppDb } from '../../db/client.js';
import { mediaFiles, siteSections } from '../../db/schema.js';
import { mediaUrlFor } from '../media/service.js';

export interface SectionDto {
  key: string;
  pageGroup: string;
  label: string;
  fieldType: string;
  value: string;
  mediaId: string | null;
  mediaUrl: string | null;
  mediaAlt: string | null;
  sortOrder: number;
  updatedAt: string;
}

export async function listSections(db: AppDb): Promise<SectionDto[]> {
  const rows = await db
    .select({
      section: siteSections,
      media: mediaFiles,
    })
    .from(siteSections)
    .leftJoin(mediaFiles, eq(siteSections.mediaId, mediaFiles.id))
    .orderBy(asc(siteSections.sortOrder), asc(siteSections.key));

  return rows.map(({ section, media }) => ({
    key: section.key,
    pageGroup: section.pageGroup,
    label: section.label,
    fieldType: section.fieldType,
    value: section.value,
    mediaId: section.mediaId,
    mediaUrl: media ? mediaUrlFor(media) : null,
    mediaAlt: media ? media.altText : null,
    sortOrder: section.sortOrder,
    updatedAt: section.updatedAt.toISOString(),
  }));
}

export async function getSectionsMap(db: AppDb): Promise<Record<string, SectionDto>> {
  const list = await listSections(db);
  const map: Record<string, SectionDto> = {};
  for (const item of list) {
    map[item.key] = item;
  }
  return map;
}

export async function updateSection(
  db: AppDb,
  key: string,
  input: { value?: string; mediaId?: string | null },
): Promise<SectionDto> {
  const [existing] = await db.select().from(siteSections).where(eq(siteSections.key, key)).limit(1);

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Текстовый блок не найден');
  }

  if (input.mediaId) {
    const [media] = await db
      .select({ id: mediaFiles.id })
      .from(mediaFiles)
      .where(eq(mediaFiles.id, input.mediaId))
      .limit(1);
    if (!media) {
      throw new AppError(400, 'INVALID_MEDIA', 'Указанный медиафайл не найден');
    }
  }

  await db
    .update(siteSections)
    .set({
      ...(input.value !== undefined ? { value: input.value.trim() } : {}),
      ...(input.mediaId !== undefined ? { mediaId: input.mediaId } : {}),
      updatedAt: new Date(),
    })
    .where(eq(siteSections.key, key));

  const updated = (await listSections(db)).find((s) => s.key === key);
  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'Текстовый блок не найден');
  }
  return updated;
}

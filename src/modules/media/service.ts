import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { desc, eq } from 'drizzle-orm';
import sharp, { type Metadata } from 'sharp';
import { AppError } from '../../core/errors.js';
import type { AppDb } from '../../db/client.js';
import {
  carouselSlides,
  mediaFiles,
  newsPosts,
  services,
  siteSections,
  type MediaFile,
} from '../../db/schema.js';

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif']);
const UPLOAD_FILENAME_RE = /^[0-9a-f-]{36}\.webp$/i;
const MAX_INPUT_PIXELS = 25_000_000;

export interface MediaDto {
  id: string;
  filename: string;
  url: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  altText: string;
  isSeed: boolean;
  createdAt: string;
}

export function mediaUrlFor(
  file: Pick<MediaFile, 'filename' | 'isSeed'> & { sizeBytes?: number },
): string {
  if (!file.isSeed) {
    return `/uploads/${file.filename}`;
  }
  return file.sizeBytes
    ? `/assets/seed/${file.filename}?v=${file.sizeBytes}`
    : `/assets/seed/${file.filename}`;
}

export function toMediaDto(file: MediaFile): MediaDto {
  return {
    id: file.id,
    filename: file.filename,
    url: mediaUrlFor(file),
    originalName: file.originalName,
    mimeType: file.mimeType,
    sizeBytes: file.sizeBytes,
    width: file.width,
    height: file.height,
    altText: file.altText,
    isSeed: file.isSeed,
    createdAt: file.createdAt.toISOString(),
  };
}

export async function listMedia(db: AppDb): Promise<MediaDto[]> {
  const rows = await db.select().from(mediaFiles).orderBy(desc(mediaFiles.createdAt));
  return rows.map(toMediaDto);
}

export async function saveUploadedImage(
  db: AppDb,
  uploadDir: string,
  fileBuffer: Buffer,
  originalName: string,
  altText: string,
): Promise<MediaDto> {
  // Reject SVG or non-raster formats via sharp magic-bytes inspection
  let meta: Metadata;
  try {
    meta = await sharp(fileBuffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  } catch {
    throw new AppError(
      400,
      'INVALID_IMAGE',
      'Неподдерживаемый формат файла. Разрешены только растровые изображения JPEG, PNG, WebP или GIF.',
    );
  }

  if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) {
    throw new AppError(
      400,
      'UNSUPPORTED_IMAGE_FORMAT',
      'Загрузка данного формата (включая SVG) запрещена. Используйте JPEG, PNG, WebP или GIF.',
    );
  }

  const converted = await sharp(fileBuffer, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 84 })
    .toBuffer({ resolveWithObject: true });

  const id = crypto.randomUUID();
  const filename = `${id}.webp`;
  const resolvedDir = path.resolve(uploadDir);
  await fs.mkdir(resolvedDir, { recursive: true });
  const targetPath = path.resolve(resolvedDir, filename);
  if (!targetPath.startsWith(resolvedDir + path.sep)) {
    throw new AppError(400, 'INVALID_PATH', 'Некорректный путь сохранения файла');
  }

  await fs.writeFile(targetPath, converted.data);

  try {
    const [inserted] = await db
      .insert(mediaFiles)
      .values({
        id,
        filename,
        originalName: originalName.slice(0, 250) || filename,
        mimeType: 'image/webp',
        sizeBytes: converted.info.size,
        width: converted.info.width,
        height: converted.info.height,
        altText: altText.trim().slice(0, 255),
        isSeed: false,
      })
      .returning();

    if (!inserted) {
      throw new AppError(500, 'MEDIA_SAVE_ERROR', 'Не удалось сохранить метаданные изображения');
    }
    return toMediaDto(inserted);
  } catch (err) {
    await fs.unlink(targetPath).catch(() => undefined);
    throw err;
  }
}

export async function deleteMediaFile(
  db: AppDb,
  uploadDir: string,
  mediaId: string,
): Promise<void> {
  const [existing] = await db.select().from(mediaFiles).where(eq(mediaFiles.id, mediaId)).limit(1);

  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Медиафайл не найден');
  }

  // Check active references so we return a clear 409 message explaining where it is used
  const [slideRef, sectionRef, serviceRef, newsRef] = await Promise.all([
    db
      .select({ id: carouselSlides.id })
      .from(carouselSlides)
      .where(eq(carouselSlides.mediaId, mediaId))
      .limit(1),
    db
      .select({ key: siteSections.key })
      .from(siteSections)
      .where(eq(siteSections.mediaId, mediaId))
      .limit(1),
    db.select({ id: services.id }).from(services).where(eq(services.mediaId, mediaId)).limit(1),
    db
      .select({ id: newsPosts.id })
      .from(newsPosts)
      .where(eq(newsPosts.coverMediaId, mediaId))
      .limit(1),
  ]);

  const usedIn: string[] = [];
  if (slideRef.length > 0) usedIn.push('карусели на главной');
  if (sectionRef.length > 0) usedIn.push('блоках страниц');
  if (serviceRef.length > 0) usedIn.push('услугах');
  if (newsRef.length > 0) usedIn.push('новостях');

  if (usedIn.length > 0) {
    throw new AppError(
      409,
      'MEDIA_IN_USE',
      `Нельзя удалить изображение, так как оно используется в: ${usedIn.join(', ')}. Сначала замените его там.`,
    );
  }

  await db.delete(mediaFiles).where(eq(mediaFiles.id, mediaId));

  // Unlink disk file strictly AFTER DB delete succeeds (never delete seed assets)
  if (!existing.isSeed && UPLOAD_FILENAME_RE.test(existing.filename)) {
    const resolvedDir = path.resolve(uploadDir);
    const targetPath = path.resolve(resolvedDir, existing.filename);
    if (targetPath.startsWith(resolvedDir + path.sep)) {
      await fs.unlink(targetPath).catch(() => undefined);
    }
  }
}

export function resolveSafeUploadPath(uploadDir: string, filename: string): string | null {
  if (!UPLOAD_FILENAME_RE.test(filename)) {
    return null;
  }
  const resolvedDir = path.resolve(uploadDir);
  const candidate = path.resolve(resolvedDir, filename);
  if (!candidate.startsWith(resolvedDir + path.sep)) {
    return null;
  }
  return candidate;
}

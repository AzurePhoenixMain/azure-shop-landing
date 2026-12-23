import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { count } from 'drizzle-orm';
import { getEnv, type AppEnv } from '../core/env.js';
import { hashPassword } from '../core/security.js';
import { createDbContext, type AppDb } from './client.js';
import {
  adminUsers,
  carouselSlides,
  mediaFiles,
  newsPosts,
  services,
  siteSections,
} from './schema.js';
import { SEED_MEDIA, SEED_NEWS, SEED_SECTIONS, SEED_SERVICES, SEED_SLIDES } from './seed-data.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SEED_ASSETS_DIR = path.resolve(__dirname, '../../public/assets/seed');

async function getSeedFileSize(filename: string): Promise<number> {
  try {
    const stat = await fs.stat(path.join(SEED_ASSETS_DIR, filename));
    return Math.max(1, stat.size);
  } catch {
    return 1024;
  }
}

export async function runSeed(db: AppDb, env: AppEnv): Promise<void> {
  // 1. Seed media entries (idempotent)
  for (const item of SEED_MEDIA) {
    const sizeBytes = await getSeedFileSize(item.filename);
    await db
      .insert(mediaFiles)
      .values({
        id: item.id,
        filename: item.filename,
        originalName: item.originalName,
        mimeType: 'image/webp',
        sizeBytes,
        width: item.width,
        height: item.height,
        altText: item.altText,
        isSeed: true,
      })
      .onConflictDoNothing();
  }

  // 2. Seed editable site sections (ON CONFLICT DO NOTHING — never overwrites admin edits)
  for (const sec of SEED_SECTIONS) {
    await db
      .insert(siteSections)
      .values({
        key: sec.key,
        pageGroup: sec.pageGroup,
        label: sec.label,
        fieldType: sec.fieldType,
        value: sec.value,
        mediaId: sec.mediaId ?? null,
        sortOrder: sec.sortOrder,
      })
      .onConflictDoNothing({ target: siteSections.key });
  }

  // 3. Seed 3 carousel slides only when table is empty
  const [slidesCount] = await db.select({ value: count() }).from(carouselSlides);
  if ((slidesCount?.value ?? 0) === 0) {
    await db.insert(carouselSlides).values([...SEED_SLIDES]);
  }

  // 4. Seed 6 services (ON CONFLICT DO NOTHING by slug)
  const [servicesCount] = await db.select({ value: count() }).from(services);
  if ((servicesCount?.value ?? 0) === 0) {
    await db
      .insert(services)
      .values([...SEED_SERVICES])
      .onConflictDoNothing({ target: services.slug });
  }

  // 5. Seed 4 news posts only when table is empty
  const [newsCount] = await db.select({ value: count() }).from(newsPosts);
  if ((newsCount?.value ?? 0) === 0) {
    await db
      .insert(newsPosts)
      .values([...SEED_NEWS])
      .onConflictDoNothing({ target: newsPosts.slug });
  }

  // 6. Seed initial admin user only if admin_users is empty
  const [adminsCount] = await db.select({ value: count() }).from(adminUsers);
  if ((adminsCount?.value ?? 0) === 0) {
    const bootstrapPassword =
      env.ADMIN_BOOTSTRAP_PASSWORD || (env.NODE_ENV === 'production' ? '' : 'AdminDevPassword123!');
    if (!bootstrapPassword) {
      throw new Error('ADMIN_BOOTSTRAP_PASSWORD обязателен для первичного создания администратора');
    }
    const passwordHash = await hashPassword(bootstrapPassword);
    await db
      .insert(adminUsers)
      .values({
        login: env.ADMIN_LOGIN,
        passwordHash,
        displayName: 'Администратор Azure Shop',
      })
      .onConflictDoNothing({ target: adminUsers.login });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const env = getEnv();
  const ctx = createDbContext(env.DATABASE_URL);
  runSeed(ctx.db, env)
    .then(() => {
      console.log('Seed completed successfully.');
    })
    .catch((err: unknown) => {
      console.error('Seed failed:', err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await ctx.close();
    });
}

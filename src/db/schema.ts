import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const adminUsers = pgTable('admin_users', {
  id: serial('id').primaryKey(),
  login: varchar('login', { length: 64 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  displayName: varchar('display_name', { length: 120 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const adminSessions = pgTable(
  'admin_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => adminUsers.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    csrfToken: varchar('csrf_token', { length: 64 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_admin_sessions_expires_at').on(table.expiresAt)],
);

export const mediaFiles = pgTable(
  'media_files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    filename: varchar('filename', { length: 255 }).notNull().unique(),
    originalName: varchar('original_name', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 64 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    altText: varchar('alt_text', { length: 255 }).notNull().default(''),
    isSeed: boolean('is_seed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('chk_media_size_positive', sql`${table.sizeBytes} > 0`),
    check('chk_media_width_positive', sql`${table.width} > 0`),
    check('chk_media_height_positive', sql`${table.height} > 0`),
  ],
);

export const siteSections = pgTable(
  'site_sections',
  {
    key: varchar('key', { length: 80 }).primaryKey(),
    pageGroup: varchar('page_group', { length: 40 }).notNull(),
    label: varchar('label', { length: 140 }).notNull(),
    fieldType: varchar('field_type', { length: 20 }).notNull(),
    value: text('value').notNull().default(''),
    mediaId: uuid('media_id').references(() => mediaFiles.id, { onDelete: 'restrict' }),
    sortOrder: integer('sort_order').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'chk_section_field_type',
      sql`${table.fieldType} IN ('single_line', 'multiline', 'image')`,
    ),
  ],
);

export const carouselSlides = pgTable('carousel_slides', {
  id: serial('id').primaryKey(),
  title: varchar('title', { length: 160 }).notNull(),
  description: text('description').notNull(),
  mediaId: uuid('media_id')
    .notNull()
    .references(() => mediaFiles.id, { onDelete: 'restrict' }),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const services = pgTable('services', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 80 }).notNull().unique(),
  title: varchar('title', { length: 140 }).notNull(),
  description: text('description').notNull(),
  priceHint: varchar('price_hint', { length: 80 }).notNull().default(''),
  iconKey: varchar('icon_key', { length: 40 }).notNull().default('store'),
  mediaId: uuid('media_id').references(() => mediaFiles.id, { onDelete: 'restrict' }),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const newsPosts = pgTable(
  'news_posts',
  {
    id: serial('id').primaryKey(),
    slug: varchar('slug', { length: 140 }).notNull().unique(),
    title: varchar('title', { length: 200 }).notNull(),
    excerpt: varchar('excerpt', { length: 450 }).notNull(),
    body: text('body').notNull(),
    coverMediaId: uuid('cover_media_id').references(() => mediaFiles.id, { onDelete: 'restrict' }),
    status: varchar('status', { length: 20 }).notNull().default('draft'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('chk_news_status', sql`${table.status} IN ('draft', 'published')`),
    index('idx_news_posts_status_pub').on(table.status, table.publishedAt),
  ],
);

export const leads = pgTable(
  'leads',
  {
    id: serial('id').primaryKey(),
    name: varchar('name', { length: 120 }).notNull(),
    contact: varchar('contact', { length: 160 }).notNull(),
    niche: varchar('niche', { length: 140 }).notNull().default(''),
    message: text('message').notNull(),
    sourcePage: varchar('source_page', { length: 120 }).notNull().default('/contacts'),
    consentAccepted: boolean('consent_accepted').notNull(),
    consentVersion: varchar('consent_version', { length: 32 }).notNull(),
    consentAt: timestamp('consent_at', { withTimezone: true }).notNull().defaultNow(),
    status: varchar('status', { length: 20 }).notNull().default('new'),
    adminNote: text('admin_note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('chk_leads_consent', sql`${table.consentAccepted} = true`),
    check('chk_leads_status', sql`${table.status} IN ('new', 'in_progress', 'done', 'archived')`),
    index('idx_leads_status_created').on(table.status, table.createdAt),
  ],
);

export type AdminUser = typeof adminUsers.$inferSelect;
export type MediaFile = typeof mediaFiles.$inferSelect;
export type SiteSection = typeof siteSections.$inferSelect;
export type CarouselSlide = typeof carouselSlides.$inferSelect;
export type ServiceRow = typeof services.$inferSelect;
export type NewsPost = typeof newsPosts.$inferSelect;
export type LeadRow = typeof leads.$inferSelect;

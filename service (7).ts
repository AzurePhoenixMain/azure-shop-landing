import { count, desc, eq } from 'drizzle-orm';
import type { AppEnv } from '../../core/env.js';
import { AppError } from '../../core/errors.js';
import type { AppLogger } from '../../core/logger.js';
import { escapeCsvCell } from '../../core/security.js';
import type { AppDb } from '../../db/client.js';
import { leads, type LeadRow } from '../../db/schema.js';
import { notifyTelegramNewLead } from '../notify/telegram.js';
import type { LeadStatus } from './schemas.js';

export interface LeadDto {
  id: number;
  name: string;
  contact: string;
  niche: string;
  message: string;
  sourcePage: string;
  consentAccepted: boolean;
  consentVersion: string;
  consentAt: string;
  status: LeadStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

function toLeadDto(row: LeadRow): LeadDto {
  return {
    id: row.id,
    name: row.name,
    contact: row.contact,
    niche: row.niche,
    message: row.message,
    sourcePage: row.sourcePage,
    consentAccepted: row.consentAccepted,
    consentVersion: row.consentVersion,
    consentAt: row.consentAt.toISOString(),
    status: row.status as LeadStatus,
    adminNote: row.adminNote,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createLead(
  db: AppDb,
  env: AppEnv,
  logger: AppLogger,
  input: {
    name: string;
    contact: string;
    niche: string;
    message: string;
    sourcePage: string;
    consentAccepted: true;
  },
): Promise<{ id: number; status: LeadStatus }> {
  const [created] = await db
    .insert(leads)
    .values({
      name: input.name,
      contact: input.contact,
      niche: input.niche,
      message: input.message,
      sourcePage: input.sourcePage || '/contacts',
      consentAccepted: true,
      consentVersion: env.CONSENT_POLICY_VERSION,
      consentAt: new Date(),
      status: 'new',
    })
    .returning();

  if (!created) {
    throw new AppError(500, 'LEAD_CREATE_FAILED', 'Не удалось сохранить заявку');
  }

  // Non-blocking optional Telegram notification
  void notifyTelegramNewLead(env, logger, {
    id: created.id,
    name: created.name,
    contact: created.contact,
    niche: created.niche,
    message: created.message,
    sourcePage: created.sourcePage,
  });

  return { id: created.id, status: created.status as LeadStatus };
}

export async function listAdminLeads(
  db: AppDb,
  statusFilter: 'all' | LeadStatus = 'all',
  page = 1,
  limit = 25,
): Promise<{ items: LeadDto[]; total: number; page: number; totalPages: number }> {
  const safePage = Math.max(1, page);
  const safeLimit = Math.min(100, Math.max(1, limit));
  const offset = (safePage - 1) * safeLimit;

  const [totalRow] =
    statusFilter === 'all'
      ? await db.select({ value: count() }).from(leads)
      : await db.select({ value: count() }).from(leads).where(eq(leads.status, statusFilter));
  const total = totalRow?.value ?? 0;

  const rows =
    statusFilter === 'all'
      ? await db
          .select()
          .from(leads)
          .orderBy(desc(leads.createdAt), desc(leads.id))
          .limit(safeLimit)
          .offset(offset)
      : await db
          .select()
          .from(leads)
          .where(eq(leads.status, statusFilter))
          .orderBy(desc(leads.createdAt), desc(leads.id))
          .limit(safeLimit)
          .offset(offset);

  return {
    items: rows.map(toLeadDto),
    total,
    page: safePage,
    totalPages: Math.max(1, Math.ceil(total / safeLimit)),
  };
}

export async function updateLead(
  db: AppDb,
  id: number,
  input: { status?: LeadStatus; adminNote?: string },
): Promise<LeadDto> {
  const [updated] = await db
    .update(leads)
    .set({
      ...(input.status !== undefined ? { status: input.status } : {}),
      ...(input.adminNote !== undefined ? { adminNote: input.adminNote } : {}),
      updatedAt: new Date(),
    })
    .where(eq(leads.id, id))
    .returning();

  if (!updated) throw new AppError(404, 'NOT_FOUND', 'Заявка не найдена');
  return toLeadDto(updated);
}

export async function deleteLead(db: AppDb, id: number): Promise<void> {
  const deleted = await db.delete(leads).where(eq(leads.id, id)).returning({ id: leads.id });
  if (deleted.length === 0) throw new AppError(404, 'NOT_FOUND', 'Заявка не найдена');
}

export async function exportLeadsCsv(db: AppDb): Promise<string> {
  const rows = await db.select().from(leads).orderBy(desc(leads.createdAt), desc(leads.id));
  const header = [
    'ID',
    'Дата создания',
    'Имя',
    'Контакт',
    'Ниша / услуга',
    'Сообщение',
    'Статус',
    'Заметка администратора',
    'Версия согласия 152-ФЗ',
    'Дата согласия',
  ];

  const lines = [
    header.map(escapeCsvCell).join(';'),
    ...rows.map((r) =>
      [
        r.id,
        r.createdAt.toISOString(),
        r.name,
        r.contact,
        r.niche,
        r.message,
        r.status,
        r.adminNote,
        r.consentVersion,
        r.consentAt.toISOString(),
      ]
        .map(escapeCsvCell)
        .join(';'),
    ),
  ];

  // UTF-8 BOM for proper Cyrillic opening in Microsoft Excel
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

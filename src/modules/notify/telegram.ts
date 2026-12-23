import type { AppEnv } from '../../core/env.js';
import type { AppLogger } from '../../core/logger.js';

export interface LeadNotificationPayload {
  id: number;
  name: string;
  contact: string;
  niche: string;
  message: string;
  sourcePage: string;
}

export async function notifyTelegramNewLead(
  env: AppEnv,
  logger: AppLogger,
  lead: LeadNotificationPayload,
): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return;
  }

  const lines = [
    `Новая заявка #${lead.id} (Azure Shop)`,
    `Имя: ${lead.name}`,
    `Контакт: ${lead.contact}`,
    lead.niche ? `Ниша / услуга: ${lead.niche}` : null,
    `Страница: ${lead.sourcePage}`,
    `Сообщение: ${lead.message.slice(0, 800)}`,
  ].filter(Boolean);

  try {
    const response = await fetch(
      `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: env.TELEGRAM_CHAT_ID,
          text: lines.join('\n'),
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(5000),
      },
    );

    if (!response.ok) {
      logger.warn({ status: response.status, leadId: lead.id }, 'Telegram notification failed');
    }
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : 'unknown', leadId: lead.id },
      'Telegram notification network/timeout error',
    );
  }
}

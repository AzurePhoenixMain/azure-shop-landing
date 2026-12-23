import { z } from 'zod';

export const LEAD_STATUSES = ['new', 'in_progress', 'done', 'archived'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const createLeadSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Введите имя (минимум 2 символа)')
    .max(100, 'Имя не должно превышать 100 символов'),
  contact: z
    .string()
    .trim()
    .min(3, 'Укажите Telegram @username, телефон или email')
    .max(120, 'Контакт не должен превышать 120 символов'),
  niche: z.string().trim().max(120, 'Не более 120 символов').optional().default(''),
  message: z
    .string()
    .trim()
    .min(5, 'Опишите задачу (минимум 5 символов)')
    .max(2000, 'Сообщение не должно превышать 2000 символов'),
  sourcePage: z.string().trim().max(120).optional().default('/contacts'),
  consentAccepted: z.literal(true, {
    error: 'Необходимо подтвердить согласие на обработку персональных данных',
  }),
  website: z.string().max(200).optional().default(''),
});

export const updateLeadSchema = z
  .object({
    status: z.enum(LEAD_STATUSES).optional(),
    adminNote: z.string().trim().max(2000).optional(),
  })
  .refine((data) => data.status !== undefined || data.adminNote !== undefined, {
    message: 'Передайте статус или заметку для обновления',
  });

import { z } from 'zod';

export const ALLOWED_ICON_KEYS = [
  'store',
  'rocket',
  'layers',
  'credit-card',
  'package',
  'shield',
  'server',
  'sparkles',
] as const;

export const createServiceSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, 'Укажите slug услуги')
    .max(80)
    .regex(/^[a-z0-9-]+$/, 'Slug может содержать только латинские буквы, цифры и дефис'),
  title: z.string().trim().min(2, 'Введите название услуги').max(140),
  description: z.string().trim().min(5, 'Введите описание услуги').max(2000),
  priceHint: z.string().trim().max(80).default(''),
  iconKey: z.enum(ALLOWED_ICON_KEYS).default('store'),
  mediaId: z.string().uuid('Некорректный ID изображения').nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

export const updateServiceSchema = createServiceSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Передайте хотя бы одно поле для обновления',
  });

import { z } from 'zod';

export const createSlideSchema = z.object({
  title: z.string().trim().min(2, 'Введите заголовок слайда').max(160),
  description: z.string().trim().min(5, 'Введите описание слайда').max(1000),
  mediaId: z.string().uuid('Выберите изображение для слайда'),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
});

export const updateSlideSchema = createSlideSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Передайте хотя бы одно поле для обновления',
  });

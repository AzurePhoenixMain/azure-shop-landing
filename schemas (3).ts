import { z } from 'zod';

export const updateSectionSchema = z
  .object({
    value: z.string().max(15000, 'Текст блока слишком длинный').optional(),
    mediaId: z.string().uuid('Некорректный ID изображения').nullable().optional(),
  })
  .refine((data) => data.value !== undefined || data.mediaId !== undefined, {
    message: 'Передайте хотя бы одно поле для обновления',
  });

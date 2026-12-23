import { z } from 'zod';

const CYR_MAP: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

export function slugifyTitle(title: string): string {
  const translit = title
    .toLowerCase()
    .split('')
    .map((ch) => CYR_MAP[ch] ?? ch)
    .join('');

  return (
    translit
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 120) || 'news-item'
  );
}

export const createNewsSchema = z.object({
  title: z.string().trim().min(3, 'Заголовок должен быть не короче 3 символов').max(200),
  slug: z
    .string()
    .trim()
    .max(140)
    .regex(/^[a-z0-9-]*$/, 'Slug может содержать только латинские буквы, цифры и дефис')
    .optional(),
  excerpt: z.string().trim().min(5, 'Укажите краткое описание').max(450),
  body: z.string().trim().min(10, 'Введите текст новости').max(30000),
  coverMediaId: z.string().uuid('Некорректный ID обложки').nullable().optional(),
  status: z.enum(['draft', 'published']).default('draft'),
});

export const updateNewsSchema = createNewsSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Передайте хотя бы одно поле для обновления',
  });

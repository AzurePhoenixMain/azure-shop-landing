import { z } from 'zod';

export const loginSchema = z.object({
  login: z.string().trim().min(1, 'Введите логин').max(64),
  password: z.string().min(1, 'Введите пароль').max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Введите текущий пароль').max(200),
  newPassword: z.string().min(12, 'Новый пароль должен содержать не менее 12 символов').max(200),
});

export const authUserDtoSchema = z.object({
  id: z.number().int(),
  login: z.string(),
  displayName: z.string(),
});

export const authMeResponseSchema = z.object({
  user: authUserDtoSchema,
  csrfToken: z.string(),
});

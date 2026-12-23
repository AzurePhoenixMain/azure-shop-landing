import {
  OpenApiGeneratorV31,
  OpenAPIRegistry,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  authMeResponseSchema,
  changePasswordSchema,
  loginSchema,
} from '../modules/auth/schemas.js';
import { createSlideSchema, updateSlideSchema } from '../modules/carousel/schemas.js';
import { updateSectionSchema } from '../modules/content/schemas.js';
import { createLeadSchema, updateLeadSchema } from '../modules/leads/schemas.js';
import { createNewsSchema, updateNewsSchema } from '../modules/news/schemas.js';
import { createServiceSchema, updateServiceSchema } from '../modules/services/schemas.js';

extendZodWithOpenApi(z);

const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fields: z.record(z.string(), z.string()).optional(),
  }),
});

export function buildOpenApiDocument(publicBaseUrl: string) {
  const registry = new OpenAPIRegistry();

  const cookieAuth = registry.registerComponent('securitySchemes', 'SessionCookie', {
    type: 'apiKey',
    in: 'cookie',
    name: 'azs_sid',
    description: 'HttpOnly cookie серверной сессии администратора',
  });

  const csrfHeader = registry.registerComponent('securitySchemes', 'CsrfToken', {
    type: 'apiKey',
    in: 'header',
    name: 'X-CSRF-Token',
    description: 'CSRF-токен текущей сессии (обязателен на мутациях)',
  });

  const adminReadSecurity = [{ [cookieAuth.name]: [] }];
  const adminWriteSecurity = [{ [cookieAuth.name]: [], [csrfHeader.name]: [] }];

  const jsonError = {
    description: 'Ошибка валидации или доступа',
    content: { 'application/json': { schema: errorResponseSchema } },
  };

  // Health
  registry.registerPath({
    method: 'get',
    path: '/healthz',
    tags: ['System'],
    summary: 'Проверка состояния сервера и PostgreSQL',
    responses: {
      200: {
        description: 'Сервис работает',
        content: {
          'application/json': {
            schema: z.object({ status: z.literal('ok'), db: z.literal('up') }),
          },
        },
      },
      503: { description: 'БД недоступна' },
    },
  });

  // Public API
  registry.registerPath({
    method: 'get',
    path: '/api/public/site',
    tags: ['Public'],
    summary: 'Получить секции сайта и активные слайды карусели',
    responses: { 200: { description: 'Секции и слайды' } },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/public/services',
    tags: ['Public'],
    summary: 'Получить список активных услуг',
    responses: { 200: { description: 'Список услуг' } },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/public/news',
    tags: ['Public'],
    summary: 'Опубликованные новости с пагинацией',
    request: {
      query: z.object({
        page: z.coerce.number().int().min(1).optional(),
        limit: z.coerce.number().int().min(1).max(30).optional(),
      }),
    },
    responses: { 200: { description: 'Список новостей' } },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/public/news/{slug}',
    tags: ['Public'],
    summary: 'Получить опубликованную новость по slug',
    request: { params: z.object({ slug: z.string() }) },
    responses: { 200: { description: 'Новость' }, 404: jsonError },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/public/leads',
    tags: ['Public'],
    summary: 'Отправить заявку с формы обратной связи (152-ФЗ)',
    request: {
      body: { content: { 'application/json': { schema: createLeadSchema } } },
    },
    responses: {
      201: { description: 'Заявка принята' },
      400: jsonError,
      429: jsonError,
    },
  });

  // Auth API
  registry.registerPath({
    method: 'post',
    path: '/api/auth/login',
    tags: ['Auth'],
    summary: 'Вход администратора (устанавливает HttpOnly cookie)',
    request: { body: { content: { 'application/json': { schema: loginSchema } } } },
    responses: {
      200: {
        description: 'Успешный вход',
        content: { 'application/json': { schema: authMeResponseSchema } },
      },
      401: jsonError,
      429: jsonError,
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/auth/logout',
    tags: ['Auth'],
    summary: 'Выход администратора',
    security: adminWriteSecurity,
    responses: { 204: { description: 'Сессия завершена' }, 401: jsonError, 403: jsonError },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/auth/me',
    tags: ['Auth'],
    summary: 'Текущий администратор и CSRF-токен',
    security: adminReadSecurity,
    responses: {
      200: {
        description: 'Текущая сессия',
        content: { 'application/json': { schema: authMeResponseSchema } },
      },
      401: jsonError,
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/auth/change-password',
    tags: ['Auth'],
    summary: 'Смена пароля администратора с отзывом прочих сессий',
    security: adminWriteSecurity,
    request: { body: { content: { 'application/json': { schema: changePasswordSchema } } } },
    responses: {
      200: { description: 'Пароль обновлён' },
      400: jsonError,
      401: jsonError,
      403: jsonError,
    },
  });

  // Admin Dashboard & Content
  registry.registerPath({
    method: 'get',
    path: '/api/admin/dashboard',
    tags: ['Admin'],
    summary: 'Счётчики и 5 последних заявок',
    security: adminReadSecurity,
    responses: { 200: { description: 'Сводка' }, 401: jsonError },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/admin/sections',
    tags: ['Admin: Content'],
    summary: 'Все редактируемые блоки сайта',
    security: adminReadSecurity,
    responses: { 200: { description: 'Список секций' }, 401: jsonError },
  });

  registry.registerPath({
    method: 'patch',
    path: '/api/admin/sections/{key}',
    tags: ['Admin: Content'],
    summary: 'Обновить текстовый или медиа-блок страницы',
    security: adminWriteSecurity,
    request: {
      params: z.object({ key: z.string() }),
      body: { content: { 'application/json': { schema: updateSectionSchema } } },
    },
    responses: { 200: { description: 'Блок обновлён' }, 400: jsonError, 404: jsonError },
  });

  // Admin Carousel
  registry.registerPath({
    method: 'get',
    path: '/api/admin/carousel',
    tags: ['Admin: Carousel'],
    summary: 'Список всех слайдов карусели',
    security: adminReadSecurity,
    responses: { 200: { description: 'Слайды' } },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/admin/carousel',
    tags: ['Admin: Carousel'],
    summary: 'Создать слайд карусели',
    security: adminWriteSecurity,
    request: { body: { content: { 'application/json': { schema: createSlideSchema } } } },
    responses: { 201: { description: 'Слайд создан' }, 400: jsonError },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/admin/carousel/{id}',
    tags: ['Admin: Carousel'],
    summary: 'Обновить слайд карусели',
    security: adminWriteSecurity,
    request: {
      params: z.object({ id: z.coerce.number().int() }),
      body: { content: { 'application/json': { schema: updateSlideSchema } } },
    },
    responses: { 200: { description: 'Слайд обновлён' }, 404: jsonError },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/admin/carousel/{id}',
    tags: ['Admin: Carousel'],
    summary: 'Удалить слайд карусели',
    security: adminWriteSecurity,
    request: { params: z.object({ id: z.coerce.number().int() }) },
    responses: { 204: { description: 'Слайд удалён' }, 404: jsonError },
  });

  // Admin Services
  registry.registerPath({
    method: 'get',
    path: '/api/admin/services',
    tags: ['Admin: Services'],
    summary: 'Список всех услуг',
    security: adminReadSecurity,
    responses: { 200: { description: 'Услуги' } },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/admin/services',
    tags: ['Admin: Services'],
    summary: 'Создать услугу',
    security: adminWriteSecurity,
    request: { body: { content: { 'application/json': { schema: createServiceSchema } } } },
    responses: { 201: { description: 'Услуга создана' }, 400: jsonError, 409: jsonError },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/admin/services/{id}',
    tags: ['Admin: Services'],
    summary: 'Обновить услугу',
    security: adminWriteSecurity,
    request: {
      params: z.object({ id: z.coerce.number().int() }),
      body: { content: { 'application/json': { schema: updateServiceSchema } } },
    },
    responses: { 200: { description: 'Услуга обновлена' }, 404: jsonError },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/admin/services/{id}',
    tags: ['Admin: Services'],
    summary: 'Удалить услугу',
    security: adminWriteSecurity,
    request: { params: z.object({ id: z.coerce.number().int() }) },
    responses: { 204: { description: 'Услуга удалена' }, 404: jsonError },
  });

  // Admin News
  registry.registerPath({
    method: 'get',
    path: '/api/admin/news',
    tags: ['Admin: News'],
    summary: 'Список всех новостей (с фильтром статуса)',
    security: adminReadSecurity,
    responses: { 200: { description: 'Новости' } },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/admin/news',
    tags: ['Admin: News'],
    summary: 'Создать новость',
    security: adminWriteSecurity,
    request: { body: { content: { 'application/json': { schema: createNewsSchema } } } },
    responses: { 201: { description: 'Новость создана' }, 400: jsonError, 409: jsonError },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/admin/news/{id}',
    tags: ['Admin: News'],
    summary: 'Обновить новость',
    security: adminWriteSecurity,
    request: {
      params: z.object({ id: z.coerce.number().int() }),
      body: { content: { 'application/json': { schema: updateNewsSchema } } },
    },
    responses: { 200: { description: 'Новость обновлена' }, 404: jsonError },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/admin/news/{id}',
    tags: ['Admin: News'],
    summary: 'Удалить новость',
    security: adminWriteSecurity,
    request: { params: z.object({ id: z.coerce.number().int() }) },
    responses: { 204: { description: 'Новость удалена' }, 404: jsonError },
  });

  // Admin Media
  registry.registerPath({
    method: 'get',
    path: '/api/admin/media',
    tags: ['Admin: Media'],
    summary: 'Список загруженных и стартовых медиафайлов',
    security: adminReadSecurity,
    responses: { 200: { description: 'Медиабиблиотека' } },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/admin/media',
    tags: ['Admin: Media'],
    summary: 'Загрузить изображение (JPEG/PNG/WebP/GIF <= 5 МБ, конвертация в WebP, SVG запрещён)',
    security: adminWriteSecurity,
    request: {
      body: {
        content: {
          'multipart/form-data': {
            schema: z.object({
              file: z.string().openapi({ format: 'binary' }),
              altText: z.string().optional(),
            }),
          },
        },
      },
    },
    responses: { 201: { description: 'Изображение загружено' }, 400: jsonError, 413: jsonError },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/admin/media/{id}',
    tags: ['Admin: Media'],
    summary: 'Удалить медиафайл (409 если используется на сайте)',
    security: adminWriteSecurity,
    request: { params: z.object({ id: z.string().uuid() }) },
    responses: { 204: { description: 'Удалено' }, 404: jsonError, 409: jsonError },
  });

  // Admin Leads
  registry.registerPath({
    method: 'get',
    path: '/api/admin/leads',
    tags: ['Admin: Leads'],
    summary: 'Список заявок с фильтром и пагинацией',
    security: adminReadSecurity,
    responses: { 200: { description: 'Заявки' } },
  });
  registry.registerPath({
    method: 'patch',
    path: '/api/admin/leads/{id}',
    tags: ['Admin: Leads'],
    summary: 'Обновить статус или заметку по заявке',
    security: adminWriteSecurity,
    request: {
      params: z.object({ id: z.coerce.number().int() }),
      body: { content: { 'application/json': { schema: updateLeadSchema } } },
    },
    responses: { 200: { description: 'Заявка обновлена' }, 404: jsonError },
  });
  registry.registerPath({
    method: 'delete',
    path: '/api/admin/leads/{id}',
    tags: ['Admin: Leads'],
    summary: 'Удалить заявку',
    security: adminWriteSecurity,
    request: { params: z.object({ id: z.coerce.number().int() }) },
    responses: { 204: { description: 'Удалено' }, 404: jsonError },
  });
  registry.registerPath({
    method: 'get',
    path: '/api/admin/leads/export.csv',
    tags: ['Admin: Leads'],
    summary: 'Экспорт заявок в UTF-8 BOM CSV с защитой от CSV-инъекций',
    security: adminReadSecurity,
    responses: { 200: { description: 'CSV-файл' } },
  });

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'Azure Shop Landing & CMS API',
      version: '1.0.0',
      description: 'REST API корпоративного сайта-визитки и CMS-админки Azure Shop',
    },
    servers: [{ url: publicBaseUrl }],
  });
}

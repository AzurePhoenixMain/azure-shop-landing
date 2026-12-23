# 01. Схема базы данных (`PostgreSQL 16`) и контракт REST API

> **Статус:** источник правды для Drizzle-схемы, миграций, сидера и спецификации Swagger (`/api-docs`).

---

## 1. Схема базы данных (`PostgreSQL 16`)

Все временные метки — `timestamptz NOT NULL DEFAULT now()`. Первичные ключи — `serial` (или `uuid` для `media_files` / `admin_sessions`).

### 1.1. `admin_users` — учётные записи администраторов
| Поле | Тип | Ограничения |
|---|---|---|
| `id` | `serial` | `PK` |
| `login` | `varchar(64)` | `NOT NULL UNIQUE` |
| `password_hash` | `text` | `NOT NULL` (формат `scrypt$saltHex$keyHex`) |
| `display_name` | `varchar(120)` | `NOT NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### 1.2. `admin_sessions` — серверные сессии админки
| Поле | Тип | Ограничения |
|---|---|---|
| `id` | `uuid` | `PK DEFAULT gen_random_uuid()` |
| `user_id` | `integer` | `NOT NULL FK -> admin_users(id) ON DELETE CASCADE` |
| `token_hash` | `varchar(64)` | `NOT NULL UNIQUE` (`SHA-256` от случайного cookie-токена) |
| `csrf_token` | `varchar(64)` | `NOT NULL` (привязан к сессии, проверяется на мутациях) |
| `expires_at` | `timestamptz` | `NOT NULL` (TTL по умолчанию 24 часа) |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

Индексы: `idx_admin_sessions_expires_at (expires_at)`. Протухшие сессии очищаются при логине и периодически.

### 1.3. `media_files` — загруженные и стартовые изображения
| Поле | Тип | Ограничения |
|---|---|---|
| `id` | `uuid` | `PK DEFAULT gen_random_uuid()` |
| `filename` | `varchar(255)` | `NOT NULL UNIQUE` (формат `<uuid>.webp` или путь сида) |
| `original_name` | `varchar(255)` | `NOT NULL` |
| `mime_type` | `varchar(64)` | `NOT NULL` (`image/webp`) |
| `size_bytes` | `integer` | `NOT NULL CHECK (size_bytes > 0)` |
| `width` | `integer` | `NOT NULL CHECK (width > 0)` |
| `height` | `integer` | `NOT NULL CHECK (height > 0)` |
| `alt_text` | `varchar(255)` | `NOT NULL DEFAULT ''` |
| `is_seed` | `boolean` | `NOT NULL DEFAULT false` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### 1.4. `site_sections` — редактируемые текстовые и медиа-блоки страниц
| Поле | Тип | Ограничения |
|---|---|---|
| `key` | `varchar(80)` | `PK` (например, `home.hero_title`, `about.body`, `about.team_photo`, `legal.privacy_body`) |
| `page_group` | `varchar(40)` | `NOT NULL` (`home` \| `services` \| `about` \| `contacts` \| `legal` \| `footer`) |
| `label` | `varchar(140)` | `NOT NULL` (человекочитаемое имя в админке) |
| `field_type` | `varchar(20)` | `NOT NULL CHECK (field_type IN ('single_line', 'multiline', 'image'))` |
| `value` | `text` | `NOT NULL DEFAULT ''` |
| `media_id` | `uuid` | `NULL FK -> media_files(id) ON DELETE RESTRICT` |
| `sort_order` | `integer` | `NOT NULL DEFAULT 0` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### 1.5. `carousel_slides` — слайды карусели на главной
| Поле | Тип | Ограничения |
|---|---|---|
| `id` | `serial` | `PK` |
| `title` | `varchar(160)` | `NOT NULL` |
| `description` | `text` | `NOT NULL` |
| `media_id` | `uuid` | `NOT NULL FK -> media_files(id) ON DELETE RESTRICT` |
| `sort_order` | `integer` | `NOT NULL DEFAULT 0` |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### 1.6. `services` — каталог услуг (минимум 5 в сиде)
| Поле | Тип | Ограничения |
|---|---|---|
| `id` | `serial` | `PK` |
| `slug` | `varchar(80)` | `NOT NULL UNIQUE` |
| `title` | `varchar(140)` | `NOT NULL` |
| `description` | `text` | `NOT NULL` |
| `price_hint` | `varchar(80)` | `NOT NULL DEFAULT ''` (например, `от 9 900 ₽`) |
| `icon_key` | `varchar(40)` | `NOT NULL DEFAULT 'store'` (безопасный ключ встроенной SVG-иконки) |
| `media_id` | `uuid` | `NULL FK -> media_files(id) ON DELETE RESTRICT` (если загружена кастомная иконка) |
| `sort_order` | `integer` | `NOT NULL DEFAULT 0` |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

### 1.7. `news_posts` — новости / блог
| Поле | Тип | Ограничения |
|---|---|---|
| `id` | `serial` | `PK` |
| `slug` | `varchar(140)` | `NOT NULL UNIQUE` |
| `title` | `varchar(200)` | `NOT NULL` |
| `excerpt` | `varchar(450)` | `NOT NULL` |
| `body` | `text` | `NOT NULL` |
| `cover_media_id` | `uuid` | `NULL FK -> media_files(id) ON DELETE RESTRICT` |
| `status` | `varchar(20)` | `NOT NULL CHECK (status IN ('draft', 'published')) DEFAULT 'draft'` |
| `published_at` | `timestamptz` | `NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

Индексы: `idx_news_posts_status_pub (status, published_at DESC)`.

### 1.8. `leads` — заявки из формы обратной связи
| Поле | Тип | Ограничения |
|---|---|---|
| `id` | `serial` | `PK` |
| `name` | `varchar(120)` | `NOT NULL` |
| `contact` | `varchar(160)` | `NOT NULL` |
| `niche` | `varchar(140)` | `NOT NULL DEFAULT ''` |
| `message` | `text` | `NOT NULL` |
| `source_page` | `varchar(120)` | `NOT NULL DEFAULT '/contacts'` |
| `consent_accepted` | `boolean` | `NOT NULL CHECK (consent_accepted = true)` |
| `consent_version` | `varchar(32)` | `NOT NULL` (например, `2026-12-v1`) |
| `consent_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `status` | `varchar(20)` | `NOT NULL CHECK (status IN ('new', 'in_progress', 'done', 'archived')) DEFAULT 'new'` |
| `admin_note` | `text` | `NOT NULL DEFAULT ''` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

Индексы: `idx_leads_status_created (status, created_at DESC)`.

---

## 2. Идемпотентность миграций и сидера

- `pnpm db:migrate` применяет все неприменённые SQL-миграции из `drizzle/`.
- `pnpm db:seed`:
  - Создаёт/обновляет стартовые записи `media_files` (ссылающиеся на `public/assets/seed/*.webp` при `is_seed = true`), `site_sections`, `carousel_slides` (3 шт.), `services` (6 шт.) и `news_posts` (4 шт.) **только если соответствующие таблицы пусты** (`ON CONFLICT DO NOTHING` — повторный запуск безопасен и **никогда не перезатирает** правки администратора!).
  - Создаёт учётную запись администратора (`ADMIN_LOGIN` + `ADMIN_BOOTSTRAP_PASSWORD` / `ADMIN_PASSWORD_HASH`) только если `admin_users` пуста.
- При старте контейнера (`src/index.ts`):
  - Если `AUTO_MIGRATE=true` — автоматически применяет миграции до `app.listen()`;
  - Если `SEED_ON_BOOT=true` — вызывает идемпотентный сидер.

---

## 3. Контракт REST API (документирован в `/api-docs`)

Единый формат ошибок JSON:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Проверьте заполнение полей",
    "fields": { "contact": "Укажите контакт для связи" }
  }
}
```

### 3.1. Служебные и SEO-маршруты
| Метод | Путь | Описание |
|---|---|---|
| `GET` | `/healthz` | `200 { "status": "ok", "db": "up" }` или `503 { "status": "error" }` |
| `GET` | `/api-docs` | Swagger UI (интерактивная документация OpenAPI 3.1) |
| `GET` | `/api-docs.json` | Сырая OpenAPI-спецификация |
| `GET` | `/robots.txt` | Зависит от `APP_MODE` (`edu`: `Disallow: /`, `prod`: разрешён публичный обход) |
| `GET` | `/sitemap.xml` | Карта сайта в `APP_MODE=prod` |
| `GET` | `/uploads/:filename` | Раздача загруженных `WebP`-файлов (`Cache-Control: public, max-age=31536000, immutable`, `nosniff`) |

### 3.2. Публичный JSON API (без авторизации)
| Метод | Путь | Описание |
|---|---|---|
| `GET` | `/api/public/site` | Секции публичного сайта + 3 активных слайда карусели |
| `GET` | `/api/public/services` | Список активных услуг (`sort_order ASC`) |
| `GET` | `/api/public/news` | Опубликованные новости с пагинацией (`?page=1&limit=9`) |
| `GET` | `/api/public/news/:slug` | Одна опубликованная новость или `404` |
| `POST` | `/api/public/leads` | Приём заявки (`rate-limit` + honeypot + обязательный `consentAccepted: true`) → `201 { id, status }` |

### 3.3. Аутентификация (`/api/auth/*`)
| Метод | Путь | Защита | Описание |
|---|---|---|---|
| `POST` | `/api/auth/login` | `rate-limit` | Вход по `{ login, password }` → ставит `HttpOnly` cookie, возвращает `{ user, csrfToken }` |
| `POST` | `/api/auth/logout` | Session + CSRF | Удаляет сессию в БД, очищает cookie → `204` |
| `GET` | `/api/auth/me` | Session | Текущий админ + `csrfToken` (или `401`) |
| `POST` | `/api/auth/change-password` | Session + CSRF | Смена пароля `{ currentPassword, newPassword }` → инвалидация других сессий |

### 3.4. Административный JSON API (`/api/admin/*` — строго `Session` + `CSRF` на мутациях)
| Метод | Путь | Описание |
|---|---|---|
| `GET` | `/api/admin/dashboard` | Счётчики (заявки всего/новые, новости, услуги, медиа) + 5 последних заявок |
| `GET` | `/api/admin/sections` | Все редактируемые блоки страниц |
| `PATCH` | `/api/admin/sections/:key` | Обновление `value` и/или `mediaId` блока |
| `GET` | `/api/admin/carousel` | Список слайдов карусели |
| `POST` | `/api/admin/carousel` | Создать слайд |
| `PATCH` | `/api/admin/carousel/:id` | Обновить слайд (`title`, `description`, `mediaId`, `sortOrder`, `isActive`) |
| `DELETE` | `/api/admin/carousel/:id` | Удалить слайд |
| `GET` | `/api/admin/services` | Список всех услуг (включая скрытые) |
| `POST` | `/api/admin/services` | Создать услугу |
| `PATCH` | `/api/admin/services/:id` | Обновить услугу |
| `DELETE` | `/api/admin/services/:id` | Удалить услугу |
| `GET` | `/api/admin/news` | Список всех новостей (`?status=all\|draft\|published`) |
| `POST` | `/api/admin/news` | Создать новость |
| `PATCH` | `/api/admin/news/:id` | Обновить новость (смена статуса `draft -> published` ставит `published_at = now()`, если не задан) |
| `DELETE` | `/api/admin/news/:id` | Удалить новость |
| `GET` | `/api/admin/media` | Список медиафайлов |
| `POST` | `/api/admin/media` | Загрузка изображения (`multipart/form-data`, поле `file` + опц. `altText`) → конвертация в `WebP` → `201` |
| `DELETE` | `/api/admin/media/:id` | Удаление файла (`409 Conflict`, если файл используется; удаление файла с диска только после коммита в БД) |
| `GET` | `/api/admin/leads` | Список заявок (`?status=...&page=...`) |
| `PATCH` | `/api/admin/leads/:id` | Обновление `status` и/или `adminNote` |
| `DELETE` | `/api/admin/leads/:id` | Удаление заявки |
| `GET` | `/api/admin/leads/export.csv` | Выгрузка заявок в UTF-8 BOM CSV с экранированием формул (`=`, `+`, `-`, `@`) |

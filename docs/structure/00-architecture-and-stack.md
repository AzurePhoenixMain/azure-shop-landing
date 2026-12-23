# 00. Архитектура, стек и структура проекта

> **Статус:** единый инженерный дизайн приложения. Приложение собирается в один компактный Docker-образ и работает в двух режимах (`APP_MODE=edu` и `APP_MODE=prod`) исключительно за счёт конфигурации `.env` и данных в БД.

---

## 1. Технологический стек

| Слой | Выбор | Назначение |
|---|---|---|
| **Runtime & Язык** | `Node.js 22 LTS` + `TypeScript 5` + `pnpm` | Строгая типизация, единая экосистема с основной платформой |
| **HTTP & Routing** | `Express 5` (`express`) | Простой и прозрачный стек, нативная обработка async-ошибок, прямое соответствие методичке |
| **SSR-шаблоны** | `Nunjucks` (`autoescape: true`) | Наследование шаблонов, мгновенный SSR и 100% SEO для Яндекса/Google, автоэкранирование от XSS |
| **Валидация** | `Zod 4` | Валидация `.env`, тела запросов, query-параметров и DTO (единый источник схем для OpenAPI) |
| **БД и ORM** | `PostgreSQL 16` + `Drizzle ORM` (`pg`, `drizzle-kit`) | Надёжное хранение контента, новостей, сессий и заявок; версионируемые SQL-миграции |
| **API-документация** | `OpenAPI 3.1` + `@asteasolutions/zod-to-openapi` (`^9`) + `swagger-ui-express` (`/api-docs`) | Автогенерация спецификации из схем `Zod 4` без ручного дублирования |
| **Медиа** | `multer` (memory) + `sharp` | Проверка изображений, конвертация в безопасный `WebP`, ресайз |
| **Безопасность** | `helmet`, `cookie-parser`, `express-rate-limit`, `node:crypto` (`scrypt`) | Защита заголовков, сессий, CSRF, brute-force и спама |
| **Логи** | `pino` + `pino-http` | Структурированные JSON-логи со скрытием `Authorization`, `Cookie` и паролей |
| **Тесты и качество** | `Vitest` + `Supertest`, `ESLint`, `Prettier` | Юнит-тесты + интеграционные тесты с реальной `PostgreSQL 16` |

---

## 2. Архитектурные принципы

1. **Единый монолитный сервис (1 процесс, 1 порт):**
   - Express обслуживает: (а) публичные SSR-страницы, (б) админские SSR-страницы (`/admin/*`), (в) REST JSON API (`/api/*`), (г) раздачу статики (`/assets/*`) и загруженных медиа (`/uploads/*`), (д) Swagger (`/api-docs`) и `/healthz`.
   - Админка рендерит каркас через Nunjucks, а CRUD-операции выполняет аккуратными модульными `fetch`-скриптами против реального REST API (`/api/admin/*`) — без второго бандлера и с 100% честным использованием документированного API.
2. **Слоистость без лишних абстракций:**
   - `routes` (HTTP-разбор, middleware, Zod-валидация, HTTP-коды) → `service` (бизнес-правила, проверка уникальности/использования) → `db` (Drizzle-запросы к PostgreSQL).
3. **Изолированные режимы `APP_MODE=edu | prod`:**
   - `edu` (учебный стенд для команды, QA и защиты):
     - `GET /robots.txt` возвращает `User-agent: *\nDisallow: /`;
     - `<meta name="robots" content="noindex, nofollow">` на всех страницах;
     - `GET /sitemap.xml` возвращает `404` или пустой набор;
     - В подвале отображается нейтральная метка демо-стенда;
     - `TELEGRAM_BOT_TOKEN` и `YANDEX_METRIKA_ID` пустые (отключены).
   - `prod` (боевой корпоративный сайт):
     - `GET /robots.txt` разрешает индексацию публичных страниц, запрещает `/admin` и `/api`;
     - `GET /sitemap.xml` динамически включает 5 основных страниц, `/privacy`, `/offer` и все `published`-новости;
     - Подключаются OpenGraph-метатеги (`og:title`, `og:description`, `og:image`, `canonical` на базе `PUBLIC_BASE_URL`);
     - При заполненных `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` отправляется асинхронное уведомление о новой заявке;
     - При заполненном `YANDEX_METRIKA_ID` подключается счётчик (с учётом CSP).

---

## 3. Структура каталогов репозитория

```text
twa-landing/
├── AGENTS.md
├── LICENSE
├── README.md
├── .gitignore
├── .env.example
├── .prettierrc
├── eslint.config.mjs
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
├── vitest.config.ts
├── drizzle.config.ts
├── Dockerfile
├── .dockerignore
├── docker-compose.yml            # Локальная разработка: postgres:16-alpine + (опц.) app
├── docs/
│   ├── product/                  # Позиционирование, публичка, админка
│   ├── structure/                # Архитектура, БД, REST API
│   ├── edge-cases/               # Безопасность и контейнерный контракт
│   └── coursework/               # Спринты, бэклог, шаблоны Scrum-артефактов
├── drizzle/                      # Сгенерированные SQL-миграции PostgreSQL
├── public/
│   ├── css/
│   │   ├── tokens.css            # Палитра Azure Shop
│   │   ├── public.css            # Стили публичной части
│   │   └── admin.css             # Стили админ-панели
│   ├── js/
│   │   ├── public.js             # Бургер-меню, карусель 3 слайдов, форма обратной связи
│   │   └── admin.js              # Вход, сохранение секций, CRUD услуг/новостей/слайдов, аплоад
│   └── assets/
│       └── seed/                 # Стартовые WebP-иллюстрации (3 слайда, фото команды, иконки)
├── src/
│   ├── index.ts                  # Точка входа: миграции/бутстрап, listen, graceful SIGTERM
│   ├── app.ts                    # Сборка Express-приложения (удобно для Supertest)
│   ├── core/
│   │   ├── env.ts                # Zod-парсинг и валидация переменных окружения
│   │   ├── logger.ts             # Pino с redaction секретов и cookies
│   │   ├── security.ts           # Helmet, rate-limiters, CSRF-middleware, password scrypt
│   │   ├── errors.ts             # AppError и единый errorHandler (без утечки 5xx-деталей)
│   │   ├── render-text.ts        # Безопасный рендер текста (абзацы, ##, -) без raw HTML
│   │   └── openapi.ts            # Автогенерация OpenAPI 3.1 из схем Zod 4 (@asteasolutions/zod-to-openapi)
│   ├── db/
│   │   ├── client.ts             # pg.Pool + drizzle instance + closeDb()
│   │   ├── schema.ts             # Все 8 таблиц PostgreSQL
│   │   ├── migrate.ts            # CLI и программный запуск миграций
│   │   └── seed.ts               # Идемпотентный сид (контент, слайды, услуги, новости, админ)
│   ├── modules/
│   │   ├── health/               # GET /healthz
│   │   ├── seo/                  # GET /robots.txt, GET /sitemap.xml
│   │   ├── auth/                 # login/logout/me/change-password + requireAdmin middleware
│   │   ├── public/               # SSR-маршруты 5 страниц + /privacy, /offer + /api/public/*
│   │   ├── content/              # Редактирование site_sections
│   │   ├── carousel/             # Управление carousel_slides
│   │   ├── services/             # CRUD услуг
│   │   ├── news/                 # CRUD новостей
│   │   ├── media/                # Загрузка (multer + sharp WebP), раздача /uploads, удаление
│   │   ├── leads/                # Приём заявок, список, статусы, заметки, CSV
│   │   ├── admin-pages/          # SSR-маршруты /admin/*
│   │   └── notify/               # Опциональный клиент уведомлений в Telegram Bot API
│   └── views/
│       ├── layouts/              # public.njk, admin.njk
│       ├── partials/             # header.njk, footer.njk, pagination.njk
│       ├── public/               # home, services, about, news-list, news-detail, contacts, legal, 404
│       └── admin/                # login, dashboard, content, carousel, services, news-list, news-edit, media, leads
└── tests/
    ├── unit/                     # render-text, scrypt, csrf, validators, csv-escape
    └── integration/              # Реальная PostgreSQL 16 + Supertest (public, auth, media, leads, news)
```

---

## 4. Локальная разработка (`docker-compose.yml`)

В корне репозитория лежит **учебный/локальный** `docker-compose.yml`, который поднимает `postgres:16-alpine` на `127.0.0.1:5433` (чтобы не конфликтовать с системным Postgres на `5432`) с учётными данными строго из `.env.example` для локальной машины.  
Продакшен-конфигурация, reverse proxy (Caddy), TLS-сертификаты и реальные секреты **не хранятся** в этом репозитории и подключаются извне на этапе развёртывания.

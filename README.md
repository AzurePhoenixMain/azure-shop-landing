# Azure Shop — Корпоративный сайт-визитка с CMS-админкой

Публичный корпоративный сайт-визитка и лёгкая CMS-админка для платформы интернет-магазинов в Telegram Mini App (**Azure Shop**).

Проект спроектирован как production-ready, SEO-ориентированное 12-factor веб-приложение в Docker (единая кодовая база для учебного стенда `APP_MODE=edu` и боевого развёртывания `APP_MODE=prod`).

## Возможности

- **Публичный сайт (SSR):**
  - Главная страница (`/`) с приветственным блоком, каруселью из 3 слайдов и CTA на живое демо `@AzureDemoShopBot`;
  - Услуги (`/services`) — список услуг (от 5 позиций: иконка, название, описание, ориентир условий);
  - О нас (`/about`) — честный рассказ о подходе, команде и визуал;
  - Новости / Блог (`/news`, `/news/:slug`) — лента и детальные страницы статей;
  - Контакты (`/contacts`) — каналы связи и форма обратной связи с обязательным согласием `152-ФЗ`;
  - Правовые страницы (`/privacy`, `/offer`) с редактируемым содержимым.
- **Админ-панель (`/admin`):**
  - Защищённый вход (`/admin/login`, `scrypt` + серверные сессии в PostgreSQL + CSRF + rate-limit);
  - Редактирование текстовых блоков на всех страницах;
  - Управление слайдами карусели, услугами и замена изображений (безопасное перекодирование в `WebP` через `sharp`);
  - CRUD новостей (черновик / опубликовано);
  - Просмотр и обработка заявок из формы обратной связи.
- **API и документация:** REST JSON API (`/api/*`), интерактивный Swagger UI (`/api-docs`), healthcheck (`/healthz`).

## Технологический стек

- **Runtime:** Node.js 22 LTS + TypeScript + `pnpm`
- **Backend & SSR:** Express + Nunjucks (auto-escaping) + Zod 4 + Swagger (`@asteasolutions/zod-to-openapi` + `swagger-ui-express`)
- **Database:** PostgreSQL 16 + Drizzle ORM (`pg`)
- **Media:** `multer` (memory) + `sharp` (magic-bytes проверка + конвертация в `WebP`)
- **Testing & Quality:** Vitest + Supertest (реальная PostgreSQL 16 в интеграционных тестах), ESLint, Prettier
- **Container:** Multi-stage `Dockerfile` (non-root `uid 10001`) + `docker-compose.yml`

## Быстрый старт (локально)

```bash
cp .env.example .env
docker compose up -d db
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

После запуска:

- Публичный сайт: `http://localhost:3000/`
- Админ-панель: `http://localhost:3000/admin/login`
- Swagger API Docs: `http://localhost:3000/api-docs`
- Healthcheck: `http://localhost:3000/healthz`

## Документация проекта

- **Инженерные правила для агентов и разработчиков:** [AGENTS.md](./AGENTS.md)
- **Продукт и дизайн:**
  - [00-positioning-and-scope.md](./docs/product/00-positioning-and-scope.md) — позиционирование, границы, юридические и GTM-гардрейлы
  - [01-public-site-and-content.md](./docs/product/01-public-site-and-content.md) — структура 5 страниц, сид-контент и дизайн-система (`tokens.css`)
  - [02-admin-cms.md](./docs/product/02-admin-cms.md) — функциональная спецификация админ-панели
- **Архитектура и контракты:**
  - [00-architecture-and-stack.md](./docs/structure/00-architecture-and-stack.md) — стек, слои, структура каталогов, `APP_MODE=edu|prod`
  - [01-database-and-api.md](./docs/structure/01-database-and-api.md) — схема PostgreSQL 16 (Drizzle) и контракт REST API
  - [00-security-and-ops-contract.md](./docs/edge-cases/00-security-and-ops-contract.md) — безопасность, контейнерный контракт и `.env`
- **Управление проектом (Scrum / учебные артефакты):**
  - [00-roadmap-and-sprints.md](./docs/coursework/00-roadmap-and-sprints.md) — план 4 спринтов, роли, PR-процесс и артефакты
  - [charter.md](./docs/coursework/charter.md) — черновик Устава проекта
  - [01-backlog-v1.md](./docs/coursework/01-backlog-v1.md) и [backlog-v1.xlsx](./docs/coursework/backlog-v1.xlsx) — полный бэклог `US-01..US-32` (`12` столбцов) с разбивкой по ролям
  - [workshop-protocol.md](./docs/coursework/workshop-protocol.md) — шаблон Протокола воркшопа Спринта 0
  - [sprint-0-meeting-kit.md](./docs/coursework/sprint-0-meeting-kit.md) — шпаргалка к встрече (письма, презентации 9 ролей, опросник Заказчика)

## Лицензия

Проект распространяется под лицензией [MIT](./LICENSE).

# ТЕХНИЧЕСКОЕ ОПИСАНИЕ ПРОЕКТА

**Проект:** Сайт-визитка с админ-панелью «Azure Shop» (Вариант 1, группа К3-77Б)  
**Ответственные:** Team Lead (Копылов К. И.), Документалист (Кочнев Д. А.)

---

## 1. Общая архитектура и стек

Приложение построено как единый серверный веб-сервис на Node.js и TypeScript, который одновременно отдаёт HTML-страницы публичного сайта, страницы админ-панели, JSON REST API и документацию Swagger:

- **Среда и язык:** Node.js 22 LTS, TypeScript 5, менеджер пакетов `pnpm`.
- **Сервер и шаблоны:** Express 5 + Nunjucks (автоэкранирование от XSS).
- **База данных:** PostgreSQL 16 + Drizzle ORM (SQL-миграции в `drizzle/`, идемпотентный сидер).
- **Валидация и Swagger:** Zod 4 + `@asteasolutions/zod-to-openapi` + `swagger-ui-express` (`/api-docs` и `/api-docs.json`).
- **Обработка изображений:** `multer` (в памяти, лимит 5 МБ) + `sharp` (проверка реального формата, конвертация в WebP, запрет SVG).
- **Тестирование и сборка:** Vitest + Supertest (юнит и интеграционные тесты с реальной PostgreSQL 16), ESLint, Prettier, Docker (`node:22-slim`, non-root `uid 10001`).

---

## 2. Структура базы данных (8 таблиц)

1. `admin_users` — учётные записи администраторов (логин, солёный `scrypt`-хэш пароля, имя).
2. `admin_sessions` — серверные сессии админки (SHA-256 хэш токена cookie, CSRF-токен, срок жизни).
3. `media_files` — реестр стартовых и загруженных WebP-изображений (имя файла, размеры, `alt`).
4. `site_sections` — редактируемые текстовые и медиа-блоки всех страниц сайта.
5. `carousel_slides` — слайды карусели на главной странице (заголовок, описание, картинка, порядок, видимость).
6. `services` — каталог услуг (slug, название, описание, ориентир цены, иконка/картинка, порядок).
7. `news_posts` — статьи и новости (`draft` / `published`, обложка, дата публикации).
8. `leads` — заявки из формы обратной связи (контакты, текст, статус, заметка, версия и время согласия `152-ФЗ`).

На все внешние ключи изображений (`media_id`) установлено ограничение `ON DELETE RESTRICT`, защищающее сайт от удаления используемых картинок.

---

## 3. Основные разделы и API

- **Публичные страницы:** `/`, `/services`, `/about`, `/news`, `/news/:slug`, `/contacts`, `/privacy`, `/offer`.
- **Публичный API:** `GET /api/public/site`, `GET /api/public/services`, `GET /api/public/news`, `GET /api/public/news/:slug`, `POST /api/public/leads`.
- **Авторизация:** `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password`.
- **Админский API (требует cookie сессии + `X-CSRF-Token` на изменениях):** `/api/admin/dashboard`, `/api/admin/sections`, `/api/admin/carousel`, `/api/admin/services`, `/api/admin/news`, `/api/admin/media`, `/api/admin/leads`, `/api/admin/leads/export.csv`.
- **Служебные маршруты:** `/healthz` (проверка БД), `/api-docs` (Swagger UI), `/robots.txt`, `/sitemap.xml`.

---

## 4. Локальный запуск и проверка

```bash
cp .env.example .env
docker compose up -d db
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

После запуска локально доступны:
- Сайт: `http://localhost:3000/`
- Админ-панель: `http://localhost:3000/admin/login`
- Swagger UI: `http://localhost:3000/api-docs`
- Проверка доступности: `http://localhost:3000/healthz`

Полный прогон проверок качества:
```bash
pnpm format:check && pnpm lint && pnpm typecheck && pnpm build && pnpm test
```

# AGENTS.md — Инженерная конвенция `twa-landing`

## 1. Источник правды и карта якорения (читай точечно под задачу)

- **Иерархия приоритета:**
  1. Продукт, контент и юридические границы — `docs/product/00..02-*.md`;
  2. Безопасность, edge cases и контейнерный контракт — `docs/edge-cases/00-security-and-ops-contract.md`;
  3. Архитектура, схема БД и REST API — `docs/structure/00..01-*.md`;
  4. Спринты, бэклог и учебные артефакты — `docs/coursework/00..01-*.md`.
- **Карта якорения по задачам (открывай только нужные файлы):**
  - **Инициализация каркаса, сборка, Docker, `.env`, `APP_MODE`:** `docs/structure/00-architecture-and-stack.md`, `docs/edge-cases/00-security-and-ops-contract.md`.
  - **Схема БД, миграции, сидер, REST API, Swagger:** `docs/structure/01-database-and-api.md`, `docs/edge-cases/00-security-and-ops-contract.md`.
  - **Публичные страницы, вёрстка, дизайн-система, тексты, SEO:** `docs/product/00-positioning-and-scope.md`, `docs/product/01-public-site-and-content.md`, `docs/structure/00-architecture-and-stack.md`.
  - **Админ-панель, авторизация, сессии, CSRF, аплоад картинок:** `docs/product/02-admin-cms.md`, `docs/structure/01-database-and-api.md`, `docs/edge-cases/00-security-and-ops-contract.md`.
  - **Форма обратной связи, `152-ФЗ`, опциональные пуши в Telegram:** `docs/product/00-positioning-and-scope.md`, `docs/product/01-public-site-and-content.md`, `docs/edge-cases/00-security-and-ops-contract.md`.
  - **Планирование спринтов, PR-нарезка, бэклог `US-01..US-32`:** `docs/coursework/00-roadmap-and-sprints.md`, `docs/coursework/01-backlog-v1.md`.
- **Запрещённая зона для коммитов и чтения в публичном контуре:** папка `.local/` (в `.gitignore`) предназначена исключительно для приватных заметок владельца/DevOps-куратора. **Никогда** не читай её для генерации публичного кода и **никогда** не прописывай в репозитории реальные IP-адреса серверов, личные ФИО/ИНН/телефоны/реквизиты, пароли и боевые токены.

## 2. Главный принцип: прагматизм и простота (`KISS / YAGNI`)

- **Прямой плоский код без оверинжиниринга:** никаких микросервисов, Redis, очередей сообщений, тяжёлых SPA-фреймворков на публичке, самописных ORM и заделов «на будущее». Используй штатные возможности выбранного стека (`Express`, `Nunjucks`, `Drizzle ORM + pg`, `Zod 4`, `@asteasolutions/zod-to-openapi`, `sharp`, `multer`, `swagger-ui-express`, `Vitest`).
- **Жёсткие рамки скоупа:** не добавляй ЛК клиентов, онлайн-оплату, биллинг, комментарии к новостям, мультиязычность или интеграции с CRM/1С. Всё вне `docs/product/` — строго за пределами проекта.
- **Компактные файлы (`~200–350` строк, потолок `450`):** не делай code-golf и не сжимай имена ради счётчика — выноси связную обязанность в соседний модуль в той же директории.
- **Чистота истории Git:** каждый PR/срез должен быть логически цельным, проходить проверки качества и не содержать закомментированного мусора или секретов.

## 3. Сквозные технические и безопасностные инварианты (нарушать запрещено)

1. **Никакого хардкода паролей и секретов:** пароль админа хранится только как солёный хэш (`crypto.scrypt` + `crypto.timingSafeEqual`). Сессии хранятся в PostgreSQL (`admin_sessions`) с криптостойким токеном (хэш токена в БД), cookie строго `HttpOnly; SameSite=Lax; Path=/` (+ `Secure` в `NODE_ENV=production`).
2. **Защита от веб-атак по умолчанию:**
   - `app.set('trust proxy', 1)` обязательно (приложение работает за reverse proxy с TLS-терминацией);
   - `Nunjucks` настроен с `autoescape: true`; запрещено передавать пользовательский HTML через `| safe` (для текстов и новостей использовать безопасный рендер абзацев или санитайзинг строго по белому списку);
   - CSRF-проверка обязательна для всех мутаций админки (`POST/PUT/PATCH/DELETE /api/admin/*` и `/api/auth/logout`);
   - `rate-limit` обязателен на `POST /api/auth/login` и `POST /api/public/leads` (+ honeypot-поле в форме);
   - `helmet` настроен с `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` и корректной CSP (с учётом `/api-docs` Swagger UI и опциональной Яндекс.Метрики в `prod`).
3. **Безопасная загрузка медиафайлов:**
   - Разрешены только растровые форматы (`JPEG`, `PNG`, `WebP`, `GIF`), лимит `<= 5 МБ`;
   - **Загрузка `SVG` строго запрещена** (Stored XSS);
   - Проверка типа по magic bytes (не доверять `req.file.mimetype` и расширению!), обязательное перекодирование через `sharp` в `WebP` (срезает EXIF и любые встроенные payload'ы), сохранение под UUID-именем внутри `UPLOAD_DIR` с проверкой отсутствия path traversal.
4. **Контейнерный контракт (`12-factor`):**
   - Слушать `HOST` (по умолчанию `0.0.0.0`) и `PORT` (по умолчанию `3000`);
   - Non-root пользователь `uid 10001` в финальном образе `Dockerfile`;
   - `GET /healthz` проверяет `SELECT 1` в PostgreSQL (`200 OK` / `503 Service Unavailable`), без раскрытия деталей ошибок;
   - Graceful shutdown по `SIGTERM`/`SIGINT` (закрытие HTTP-сервера + пула `pg`);
   - Ответы с кодом `>= 500` **никогда** не отдают стек вызовов и внутренние сообщения БД клиенту.
5. **Режимы `APP_MODE=edu|prod` и `152-ФЗ`:**
   - В `APP_MODE=edu`: `robots.txt` отдаёт `Disallow: /`, в `<head>` добавляется `<meta name="robots" content="noindex, nofollow">`, реквизиты в футере/оферте остаются демонстрационными плейсхолдерами;
   - В `APP_MODE=prod`: `robots.txt` разрешает индексацию публичных страниц (скрывая `/admin` и `/api`), генерируется динамический `/sitemap.xml`;
   - Форма обратной связи **обязательно** требует явного согласия (`consentAccepted: true` без предзаполненной галочки!) и сохраняет `consent_version`, `consent_at` в таблице `leads`.
6. **Юридические и продуктовые границы текстов:** никогда не обещай в текстах/сидах то, чего нет в платформе (1С, МойСклад, СДЭК, браузерный вход покупателя, `MAX`, зарубежный эквайринг), и не используй формулировки «услуги хостинга / перепродажа VPS» (соблюдаем `422-ФЗ` и запрет рекламы в Telegram с `01.01.2027` по `docs/product/00-positioning-and-scope.md`).

## 4. Контроль качества на каждом шаге

Перед завершением каждого среза/PR обязательно прогоняй в корне репозитория:

- `pnpm format:check`
- `pnpm lint`
- `pnpm typecheck`
- `pnpm build`
- `pnpm test` (`unit` + интеграционные тесты с реальной `PostgreSQL 16`, без моков БД)
- Сборка `docker build` (проверка, что образ собирается чисто и запускается под `uid 10001`).

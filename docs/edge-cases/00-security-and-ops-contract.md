# 00. Контракт безопасности, edge cases и DevOps-рантайма

> **Статус:** обязательный контракт между командой разработки приложения и DevOps-куратором развёртывания.  
> **Правило:** нарушение любого пункта ниже является блокером деплоя в production.

---

## 1. Контейнерный контракт (`12-factor` + Docker hardening)

1. **Multi-stage `Dockerfile` (`node:22-slim`):**
   - Базовый образ — Debian-based `node:22-slim` (стабильные prebuilt-бинарники `sharp` / `libvips` без сюрпризов `musl`).
   - Stage 1 (`builder`): `pnpm install --frozen-lockfile`, `pnpm build` (`tsc`).
   - Stage 2 (`runner`): только production-зависимости (`pnpm deploy` / `--prod`), `dist/`, `drizzle/`, `src/views/`, `public/`.
   - В финальном образе создаётся непривилегированный пользователь **`uid 10001` (`gid 10001`, `appuser`)**, директория `UPLOAD_DIR=/app/uploads` принадлежит `10001:10001`, в конце файла обязательно `USER 10001:10001`.
   - Никакого `.env`, `.git`, `tests/`, `.local/` внутри образа (проверять через `.dockerignore`).
2. **Сеть и прокси:**
   - Приложение слушает `HOST` (по умолчанию `0.0.0.0`) и `PORT` (по умолчанию `3000`).
   - В `Express` обязательно включено **`app.set('trust proxy', 1)`**, чтобы `req.ip` (для rate-limit) и `req.secure` (для `Secure` cookies) корректно работали за TLS-прокси (Caddy/Nginx).
3. **Жизненный цикл:**
   - `GET /healthz` выполняет `SELECT 1` с таймаутом `<= 2s` и возвращает `200 { "status": "ok" }` или `503 { "status": "error" }` (без деталей исключения).
   - В `Dockerfile` прописан `HEALTHCHECK` на `http://127.0.0.1:3000/healthz` (через `node -e "fetch(...)"`, без установки `curl`).
   - По `SIGTERM` и `SIGINT` сервер перестаёт принимать новые соединения, завершает текущие запросы (таймаут `10s`), закрывает `pg.Pool` и завершается с кодом `0`.

---

## 2. Контракт переменных окружения (`.env.example`)

В репозитории хранится **только** `.env.example` с безопасными локальными заглушками. Реальные пароли, токены и домены подаются исключительно на сервере.

| Переменная | Обязательна | По умолчанию | Описание |
|---|---|---|---|
| `NODE_ENV` | Да | `development` | `development` \| `test` \| `production` |
| `APP_MODE` | Да | `edu` | `edu` (стенд курсача, `noindex`) \| `prod` (боевой сайт, SEO) |
| `HOST` | Нет | `0.0.0.0` | Адрес биндинга HTTP-сервера |
| `PORT` | Нет | `3000` | Порт HTTP-сервера внутри контейнера |
| `PUBLIC_BASE_URL` | Да | `http://localhost:3000` | Базовый URL сайта для `canonical`, OpenGraph и `sitemap.xml` |
| `DATABASE_URL` | Да | — | Строка подключения PostgreSQL (`postgresql://...`) |
| `UPLOAD_DIR` | Нет | `./uploads` | Путь к каталогу загруженных WebP-файлов (в Docker: `/app/uploads`) |
| `SESSION_SECRET` | Да (`>= 32` симв.) | — | Секрет подписи/усиления кук (запрещено использовать дефолт в `production`!) |
| `SESSION_TTL_HOURS` | Нет | `24` | Время жизни админской сессии |
| `ADMIN_LOGIN` | Да (при сиде) | `admin` | Логин первого администратора (создаётся, только если `admin_users` пуста) |
| `ADMIN_BOOTSTRAP_PASSWORD` | При первом сиде | — | Первичный пароль (хэшируется через `scrypt` в БД; в `production` требуется `>= 12` симв.) |
| `AUTO_MIGRATE` | Нет | `false` | При `true` автоматически применяет миграции на старте |
| `SEED_ON_BOOT` | Нет | `false` | При `true` запускает идемпотентный сидер на старте |
| `CONSENT_POLICY_VERSION` | Нет | `2026-12-v1` | Версия политики ПДн, фиксируемая в `leads.consent_version` |
| `TELEGRAM_BOT_TOKEN` | Нет | `""` | Опционально: токен бота для уведомления о новых заявках |
| `TELEGRAM_CHAT_ID` | Нет | `""` | Опционально: ID чата/получателя уведомлений о заявках |
| `YANDEX_METRIKA_ID` | Нет | `""` | Опционально: номер счётчика Яндекс.Метрики (подключается только в `APP_MODE=prod`) |

**Fail-fast на старте (`src/core/env.ts`):** если в `NODE_ENV=production` отсутствует `DATABASE_URL`, `SESSION_SECRET` короче `32` символов или `PUBLIC_BASE_URL` невалиден — приложение обязано упасть с понятным сообщением до открытия порта.

---

## 3. Матрица защиты от угроз и крайних случаев

### 3.1. Аутентификация, сессии и CSRF
- **Хэширование пароля:** `crypto.scrypt` со случайной солью `16` байт и параметрами не ниже `N=16384, r=8, p=1`, сравнение строго через `crypto.timingSafeEqual`.
- **Защита от brute-force:** `POST /api/auth/login` ограничен `express-rate-limit` — максимум **`10` попыток за `15` минут на IP** (в `NODE_ENV=test` лимит конфигурируем/отключаем в тестах). При неверных данных всегда возвращается одинаковая ошибка `401` без раскрытия наличия логина.
- **Кука сессии (`azs_sid`):** `httpOnly: true`, `sameSite: 'lax'`, `path: '/'`, `secure: env.NODE_ENV === 'production'`. В таблице `admin_sessions` хранится **только `SHA-256` от токена** (утечка дампа БД не даёт угнать активную сессию!).
- **CSRF-защита:** при входе генерируется случайный `csrf_token`, привязанный к сессии. Сервер отдаёт его в `<meta name="csrf-token">` в админке и проверяет заголовок `X-CSRF-Token` (через `timingSafeEqual`) на всех не-GET запросах к `/api/admin/*`, `/api/auth/logout` и `/api/auth/change-password`. Дополнительно проверяется совпадение `Origin`/`Referer` с `PUBLIC_BASE_URL`, если заголовок передан.

### 3.2. Безопасная загрузка и раздача изображений (`media`)
- `multer.memoryStorage()` с жёстким лимитом `fileSize: 5 * 1024 * 1024` (`5 МБ`) и `files: 1`.
- **Никакого доверия к расширению и `Content-Type`:** файл передаётся в `sharp(buffer, { limitInputPixels: 25_000_000 })`, читается `.metadata()`, проверяется, что `metadata.format` входит в строгий белый список `['jpeg', 'png', 'webp', 'gif']`.
- **`SVG` строго запрещён** (высокий риск Stored XSS при открытии картинки напрямую).
- Картинка принудительно перекодируется в `WebP` (`.rotate().resize({ width: 1920, height: 1920, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 })`), что автоматически удаляет EXIF/GPS-метаданные и любые скрытые polyglot-скрипты.
- Имя файла генерируется строго как `${randomUUID()}.webp` (пользовательское имя хранится только как метаданные `original_name`, никогда не попадает в путь ФС).
- На `GET /uploads/:filename`: строгая валидация имени по regex `/^[0-9a-f-]{36}\.webp$/i`, `path.resolve` + проверка префикса `UPLOAD_DIR`, заголовки `X-Content-Type-Options: nosniff` и `Content-Disposition: inline`.
- При удалении медиафайла: если на него ссылается активная запись (`ON DELETE RESTRICT` в PostgreSQL), возвращать `409 Conflict` с понятным текстом, без удаления файла с диска. Файл с диска удаляется только **после** успешного `DELETE` в БД.

### 3.3. Защита от XSS, SQLi и инъекций
- Все запросы к БД — исключительно параметризованные через `Drizzle ORM` (никакой конкатенации строк в SQL).
- `Nunjucks` настроен с `autoescape: true`.
- Для многострочных текстов (`news_posts.body`, `site_sections.value`) используется чистый парсер `src/core/render-text.ts`: входной текст **сначала HTML-экранируется**, затем разбивается на безопасные блоки `<p>`, `<h2>` (строки с `## `), `<ul><li>` (строки с `- `). Сырой HTML пользователя никогда не рендерится.
- В CSV-экспорте заявок любая ячейка, начинающаяся с `=`, `+`, `-`, `@`, `\t`, `\r`, экранируется префиксом `'` (защита от Excel Formula Injection).

### 3.4. Форма заявок (`POST /api/public/leads`) и опциональный Telegram-хук
- `rate-limit`: максимум **`5` заявок за `15` минут на IP**.
- Honeypot-поле `website`: если непустое — возвращать `201 { "status": "accepted" }`, но **ничего не писать в БД и не слать в Telegram** (боты не получают обратной связи о блокировке).
- Обязательная проверка `consentAccepted === true` на сервере + запись `consent_version` и `consent_at` (`152-ФЗ`).
- **Отказоустойчивость Telegram-уведомления:**
  - Если `TELEGRAM_BOT_TOKEN` или `TELEGRAM_CHAT_ID` пусты → шаг пропускается.
  - Если заполнены → отправка выполняется **после** сохранения заявки в PostgreSQL с жёстким `AbortSignal.timeout(5000)`, в plain-text (или экранированном виде), без обрыва HTTP-ответа пользователю: даже если Telegram API временно недоступен, заявка сохранена в БД, ошибка пишется в `logger.warn` (без печати токена бота!), а посетитель получает `201`.

### 3.5. Заголовки безопасности и обработка ошибок
- `helmet` включён с:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - Аккуратной `Content-Security-Policy` (`default-src 'self'`; на `/api-docs` разрешить стили/скрипты Swagger UI; в `APP_MODE=prod` при заданном `YANDEX_METRIKA_ID` разрешить `https://mc.yandex.ru`).
- Единый `errorHandler`:
  - `4xx` (`AppError`, `ZodError`, `MulterError`) — структурированный безопасный JSON или аккуратная HTML-страница (`404`);
  - `>= 500` — логируется в `pino` с `reqId`, клиенту отдаётся строго `{ error: { code: 'INTERNAL_ERROR', message: 'Внутренняя ошибка сервера' } }` без стека и SQL-текста.

---

## 4. Чек-лист преддеплойного аудита (проверяет DevOps-куратор перед выкаткой на VPS)

- [ ] `pnpm format:check && pnpm lint && pnpm typecheck && pnpm build && pnpm test` — зелёные.
- [ ] В репозитории (кроме `.local/`) нет IP-адресов, реальных паролей, токенов, личных ИНН/телефонов.
- [ ] `Dockerfile` собирается чисто, работает под `uid 10001`, содержит `HEALTHCHECK`.
- [ ] В `APP_MODE=edu`: `/robots.txt` отдаёт `Disallow: /`, в `<head>` есть `noindex`.
- [ ] Загрузка `.svg` и файла `> 5 МБ` отклоняется (`400`/`413`), загрузка `.jpg`/`.png` сохраняет валидный `.webp` без EXIF.
- [ ] Мутации `/api/admin/*` без cookie → `401`, без `X-CSRF-Token` → `403`.
- [ ] Форма `/api/public/leads` без `consentAccepted: true` → `400`; `11`-й подряд неудачный логин → `429`.
- [ ] По `SIGTERM` контейнер корректно завершает работу за `< 3` сек с кодом `0`.

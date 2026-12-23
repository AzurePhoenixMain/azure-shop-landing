import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/core/env.js';
import { buildOpenApiDocument } from '../../src/core/openapi.js';
import { renderStructuredText } from '../../src/core/render-text.js';
import {
  escapeCsvCell,
  hashPassword,
  safeTimingEqual,
  verifyPassword,
} from '../../src/core/security.js';
import { createLeadSchema } from '../../src/modules/leads/schemas.js';
import { resolveSafeUploadPath } from '../../src/modules/media/service.js';
import { slugifyTitle } from '../../src/modules/news/schemas.js';

describe('renderStructuredText (XSS-safe structured renderer)', () => {
  it('escapes raw HTML tags and scripts while rendering headings, lists, and paragraphs', () => {
    const raw = [
      '## Заголовок <script>alert(1)</script>',
      '',
      'Обычный текст с <b>тегом</b> & "кавычками".',
      '',
      '- Первый пункт',
      '- Второй <img src=x onerror=alert(1)>',
    ].join('\n');

    const html = renderStructuredText(raw);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('<h2>Заголовок &lt;script&gt;alert(1)&lt;/script&gt;</h2>');
    expect(html).toContain(
      '<p>Обычный текст с &lt;b&gt;тегом&lt;/b&gt; &amp; &quot;кавычками&quot;.</p>',
    );
    expect(html).toContain(
      '<ul><li>Первый пункт</li><li>Второй &lt;img src=x onerror=alert(1)&gt;</li></ul>',
    );
  });
});

describe('password hashing & timing-safe comparison', () => {
  it('hashes and verifies scrypt passwords', async () => {
    const hash = await hashPassword('SuperStrongPass123!');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(await verifyPassword('SuperStrongPass123!', hash)).toBe(true);
    expect(await verifyPassword('WrongPass123!', hash)).toBe(false);
    expect(await verifyPassword('anything', 'invalid-format')).toBe(false);
  });

  it('compares tokens safely', () => {
    expect(safeTimingEqual('abc123', 'abc123')).toBe(true);
    expect(safeTimingEqual('abc123', 'abc124')).toBe(false);
    expect(safeTimingEqual('short', 'much-longer')).toBe(false);
  });
});

describe('escapeCsvCell (Excel formula injection protection)', () => {
  it('prefixes cells starting with formula characters', () => {
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('+12345')).toBe("'+12345");
    expect(escapeCsvCell('-2+3')).toBe("'-2+3");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCsvCell('Обычный текст; с точкой')).toBe('"Обычный текст; с точкой"');
  });
});

describe('env validation (fail-fast)', () => {
  const baseEnv = {
    NODE_ENV: 'development',
    APP_MODE: 'edu',
    DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5433/db',
    PUBLIC_BASE_URL: 'http://localhost:3000/',
    SESSION_SECRET: 'dev-only-change-me-session-secret-min-32-chars-0001',
  };

  it('strips trailing slash from PUBLIC_BASE_URL', () => {
    const parsed = parseEnv(baseEnv);
    expect(parsed.PUBLIC_BASE_URL).toBe('http://localhost:3000');
  });

  it('rejects default SESSION_SECRET in production', () => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        NODE_ENV: 'production',
      }),
    ).toThrow(/SESSION_SECRET/);
  });

  it('rejects short SESSION_SECRET', () => {
    expect(() =>
      parseEnv({
        ...baseEnv,
        SESSION_SECRET: 'too-short',
      }),
    ).toThrow(/SESSION_SECRET/);
  });
});

describe('validators, slugify, safe upload path, and OpenAPI', () => {
  it('requires explicit consentAccepted === true on lead schema', () => {
    const bad = createLeadSchema.safeParse({
      name: 'Иван',
      contact: '@ivan',
      message: 'Хочу запустить магазин',
      consentAccepted: false,
    });
    expect(bad.success).toBe(false);

    const ok = createLeadSchema.safeParse({
      name: 'Иван',
      contact: '@ivan',
      message: 'Хочу запустить магазин',
      consentAccepted: true,
    });
    expect(ok.success).toBe(true);
  });

  it('transliterates Russian titles into clean slugs', () => {
    expect(slugifyTitle('Запуск магазина в Telegram за 2 дня!')).toBe(
      'zapusk-magazina-v-telegram-za-2-dnya',
    );
  });

  it('blocks path traversal and non-UUID filenames on uploads', () => {
    const dir = path.resolve('./uploads');
    expect(resolveSafeUploadPath(dir, '../.env')).toBeNull();
    expect(resolveSafeUploadPath(dir, 'shell.svg')).toBeNull();
    const valid = resolveSafeUploadPath(dir, '550e8400-e29b-41d4-a716-446655440000.webp');
    expect(valid).toBe(path.resolve(dir, '550e8400-e29b-41d4-a716-446655440000.webp'));
  });

  it('generates OpenAPI 3.1 document from Zod 4 schemas', () => {
    const doc = buildOpenApiDocument('http://localhost:3000');
    expect(doc.openapi).toBe('3.1.0');
    expect(doc.paths?.['/api/public/leads']).toBeDefined();
    expect(doc.paths?.['/api/admin/media']).toBeDefined();
    expect(doc.paths?.['/api/auth/login']).toBeDefined();
  });
});

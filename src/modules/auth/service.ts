import { and, eq, gt, lt, ne } from 'drizzle-orm';
import type { AppEnv } from '../../core/env.js';
import { AppError } from '../../core/errors.js';
import {
  generateRandomToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../core/security.js';
import type { AppDb } from '../../db/client.js';
import { adminSessions, adminUsers } from '../../db/schema.js';

export interface ActiveSession {
  sessionId: string;
  csrfToken: string;
  user: {
    id: number;
    login: string;
    displayName: string;
  };
}

export async function loginAdmin(
  db: AppDb,
  env: AppEnv,
  login: string,
  password: string,
): Promise<{ rawToken: string; session: ActiveSession }> {
  // Cleanup expired sessions opportunistically
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, new Date()));

  const [user] = await db.select().from(adminUsers).where(eq(adminUsers.login, login)).limit(1);

  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль');
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль');
  }

  const rawToken = generateRandomToken(32);
  const tokenHash = sha256Hex(rawToken);
  const csrfToken = generateRandomToken(32);
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS * 3600 * 1000);

  const [created] = await db
    .insert(adminSessions)
    .values({
      userId: user.id,
      tokenHash,
      csrfToken,
      expiresAt,
    })
    .returning();

  if (!created) {
    throw new AppError(500, 'SESSION_ERROR', 'Не удалось создать сессию');
  }

  return {
    rawToken,
    session: {
      sessionId: created.id,
      csrfToken: created.csrfToken,
      user: {
        id: user.id,
        login: user.login,
        displayName: user.displayName,
      },
    },
  };
}

export async function getSessionByRawToken(
  db: AppDb,
  rawToken: string | undefined,
): Promise<ActiveSession | null> {
  if (!rawToken || rawToken.length < 32) return null;
  const tokenHash = sha256Hex(rawToken);

  const rows = await db
    .select({
      sessionId: adminSessions.id,
      csrfToken: adminSessions.csrfToken,
      userId: adminUsers.id,
      login: adminUsers.login,
      displayName: adminUsers.displayName,
    })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminSessions.userId, adminUsers.id))
    .where(and(eq(adminSessions.tokenHash, tokenHash), gt(adminSessions.expiresAt, new Date())))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  return {
    sessionId: row.sessionId,
    csrfToken: row.csrfToken,
    user: {
      id: row.userId,
      login: row.login,
      displayName: row.displayName,
    },
  };
}

export async function logoutSession(db: AppDb, sessionId: string): Promise<void> {
  await db.delete(adminSessions).where(eq(adminSessions.id, sessionId));
}

export async function changeAdminPassword(
  db: AppDb,
  session: ActiveSession,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const [user] = await db
    .select()
    .from(adminUsers)
    .where(eq(adminUsers.id, session.user.id))
    .limit(1);

  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Требуется авторизация');
  }

  const valid = await verifyPassword(currentPassword, user.passwordHash);
  if (!valid) {
    throw new AppError(400, 'INVALID_PASSWORD', 'Текущий пароль указан неверно', {
      currentPassword: 'Текущий пароль указан неверно',
    });
  }

  const newHash = await hashPassword(newPassword);
  await db
    .update(adminUsers)
    .set({ passwordHash: newHash, updatedAt: new Date() })
    .where(eq(adminUsers.id, user.id));

  // Invalidate all other active sessions for this user
  await db
    .delete(adminSessions)
    .where(and(eq(adminSessions.userId, user.id), ne(adminSessions.id, session.sessionId)));
}

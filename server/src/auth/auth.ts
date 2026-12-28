import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/database.js';
import {
  COOKIE_SECURE_MODE,
  SESSION_COOKIE_NAME,
  SESSION_TTL_DAYS,
} from '../config.js';
import type { LanguageCode, UserProfile, UserRole } from '../../../shared/types.js';

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
  sessionToken?: string;
}

function shouldUseSecureCookie(req?: Request): boolean {
  if (COOKIE_SECURE_MODE === 'true') return true;
  if (COOKIE_SECURE_MODE === 'false') return false;
  if (!req) return false;
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function mapUserRow(row: Record<string, unknown>): UserProfile {
  return {
    id: Number(row.id),
    username: String(row.username),
    displayName: String(row.display_name),
    role: row.role as UserRole,
    defaultPuristLanguage: String(row.default_purist_language || 'EN') as LanguageCode,
    defaultCurrency: String(row.default_currency || 'EUR'),
    createdAt: String(row.created_at),
  };
}

export function createSession(userId: number): { token: string; expiresAt: string } {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const expiresDate = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const expiresAt = expiresDate.toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    expiresAt
  );
  return { token, expiresAt };
}

export function setSessionCookie(res: Response, token: string, req?: Request): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(req),
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response, req?: Request): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: shouldUseSecureCookie(req),
    path: '/',
  });
}

export function getUserFromRequest(req: Request): { user: UserProfile; token: string } | null {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (!token || typeof token !== 'string') return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.display_name, u.role, u.default_purist_language,
              u.default_currency, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as Record<string, unknown> | undefined;

  if (!row) return null;

  if (new Date(String(row.expires_at)).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }

  return { user: mapUserRow(row), token };
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const auth = getUserFromRequest(req);
  if (!auth) {
    res.status(401).json({ error: 'Niet aangemeld. Log eerst in.' });
    return;
  }
  req.user = auth.user;
  req.sessionToken = auth.token;
  next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  requireAuth(req, res, () => {
    if (req.user?.role !== 'admin') {
      res.status(403).json({ error: 'Enkel beheerders hebben toegang tot deze actie.' });
      return;
    }
    next();
  });
}

import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db/database.js';
import {
  hashPassword,
  mapUserRow,
  requireAdmin,
  type AuthenticatedRequest,
} from '../auth/auth.js';

export const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.get('/users', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.*,
        (SELECT COUNT(*) FROM collection_items ci WHERE ci.user_id = u.id AND ci.status = 'owned') as owned_count,
        (SELECT COUNT(*) FROM collection_items ci WHERE ci.user_id = u.id AND ci.status = 'wishlist') as wishlist_count
       FROM users u
       ORDER BY u.id ASC`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    users: rows.map((r) => ({
      ...mapUserRow(r),
      ownedCount: Number(r.owned_count || 0),
      wishlistCount: Number(r.wishlist_count || 0),
    })),
  });
});

adminRouter.post('/users', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const displayName = String(req.body?.displayName || username).trim();
  const password = String(req.body?.password || '');
  const role = req.body?.role === 'admin' ? 'admin' : 'user';

  if (username.length < 2 || username.length > 40 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    res.status(400).json({ error: 'Gebruikersnaam moet 2-40 tekens zijn (letters, cijfers, . _ -).' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Wachtwoord moet minstens 6 tekens bevatten.' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    res.status(409).json({ error: 'Gebruikersnaam bestaat al.' });
    return;
  }

  const result = db
    .prepare(
      `INSERT INTO users (username, display_name, password_hash, role, default_purist_language, default_currency)
       VALUES (?, ?, ?, ?, 'EN', 'EUR')`
    )
    .run(username, displayName || username, hashPassword(password), role);

  const row = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(Number(result.lastInsertRowid)) as Record<string, unknown>;
  res.status(201).json({ user: mapUserRow(row) });
});

adminRouter.post('/users/:id/reset-password', (req, res) => {
  const targetId = Number(req.params.id);
  const newPassword = String(req.body?.newPassword || '');
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'Wachtwoord moet minstens 6 tekens bevatten.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .run(hashPassword(newPassword), targetId);

  if (info.changes === 0) {
    res.status(404).json({ error: 'Gebruiker niet gevonden.' });
    return;
  }
  // Invalidate existing sessions for safety
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
  res.json({ ok: true });
});

adminRouter.delete('/users/:id', (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.user!.id) {
    res.status(400).json({ error: 'Je kunt je eigen admin-account niet verwijderen.' });
    return;
  }

  const db = getDb();
  const info = db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Gebruiker niet gevonden.' });
    return;
  }
  res.json({ ok: true });
});

adminRouter.get('/invites', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT i.*, u.username as used_by_username
       FROM invites i
       LEFT JOIN users u ON u.id = i.used_by
       ORDER BY i.id DESC
       LIMIT 50`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    invites: rows.map((r) => ({
      id: Number(r.id),
      token: String(r.token),
      createdBy: Number(r.created_by),
      usedBy: r.used_by === null ? null : Number(r.used_by),
      usedByUsername: r.used_by_username ? String(r.used_by_username) : null,
      expiresAt: String(r.expires_at),
      createdAt: String(r.created_at),
    })),
  });
});

adminRouter.post('/invites', (req: AuthenticatedRequest, res) => {
  const daysValid = Math.min(30, Math.max(1, Number(req.body?.daysValid || 7)));
  const token = crypto.randomBytes(12).toString('hex');
  const expiresAt = new Date(Date.now() + daysValid * 24 * 60 * 60 * 1000).toISOString();

  const db = getDb();
  const result = db
    .prepare('INSERT INTO invites (token, created_by, expires_at) VALUES (?, ?, ?)')
    .run(token, req.user!.id, expiresAt);

  res.status(201).json({
    invite: {
      id: Number(result.lastInsertRowid),
      token,
      createdBy: req.user!.id,
      usedBy: null,
      usedByUsername: null,
      expiresAt,
      createdAt: new Date().toISOString(),
    },
  });
});

adminRouter.delete('/invites/:id', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM invites WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

function getSetting(key: string): string {
  const db = getDb();
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value || '';
}

function setSetting(key: string, value: string): void {
  const db = getDb();
  if (value === '') {
    db.prepare('DELETE FROM app_settings WHERE key = ?').run(key);
  } else {
    db.prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    ).run(key, value);
  }
}

adminRouter.get('/integrations', (_req, res) => {
  res.json({
    igdbClientId: getSetting('igdb_client_id'),
    igdbClientSecretConfigured: Boolean(getSetting('igdb_client_secret')),
    priceChartingTokenConfigured: Boolean(getSetting('pricecharting_token')),
    theGamesDbApiKeyConfigured: Boolean(getSetting('thegamesdb_api_key')),
  });
});

adminRouter.put('/integrations', (req, res) => {
  const body = req.body || {};
  if (typeof body.igdbClientId === 'string') {
    setSetting('igdb_client_id', body.igdbClientId.trim());
  }
  if (typeof body.igdbClientSecret === 'string' && body.igdbClientSecret !== '••••••••') {
    setSetting('igdb_client_secret', body.igdbClientSecret.trim());
  }
  if (typeof body.priceChartingToken === 'string' && body.priceChartingToken !== '••••••••') {
    setSetting('pricecharting_token', body.priceChartingToken.trim());
  }
  if (typeof body.theGamesDbApiKey === 'string' && body.theGamesDbApiKey !== '••••••••') {
    setSetting('thegamesdb_api_key', body.theGamesDbApiKey.trim());
  }

  res.json({
    igdbClientId: getSetting('igdb_client_id'),
    igdbClientSecretConfigured: Boolean(getSetting('igdb_client_secret')),
    priceChartingTokenConfigured: Boolean(getSetting('pricecharting_token')),
    theGamesDbApiKeyConfigured: Boolean(getSetting('thegamesdb_api_key')),
  });
});

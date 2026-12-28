import { Router } from 'express';
import { getDb } from '../db/database.js';
import {
  clearSessionCookie,
  createSession,
  getUserFromRequest,
  hashPassword,
  mapUserRow,
  requireAuth,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from '../auth/auth.js';

export const authRouter = Router();

authRouter.get('/status', (req, res) => {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  const needsSetup = Number(countRow.cnt) === 0;
  const auth = getUserFromRequest(req);
  res.json({
    needsSetup,
    authenticated: Boolean(auth),
    user: auth?.user ?? null,
  });
});

authRouter.post('/setup', (req, res) => {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (Number(countRow.cnt) > 0) {
    res.status(409).json({ error: 'Setup is al voltooid. Log in of gebruik een uitnodigingslink.' });
    return;
  }

  const username = String(req.body?.username || '').trim();
  const displayName = String(req.body?.displayName || username).trim();
  const password = String(req.body?.password || '');
  const defaultPuristLanguage = String(req.body?.defaultPuristLanguage || 'EN').toUpperCase();

  if (username.length < 2 || username.length > 40 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    res.status(400).json({ error: 'Gebruikersnaam moet 2-40 tekens zijn (letters, cijfers, . _ -).' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Wachtwoord moet minstens 6 tekens bevatten.' });
    return;
  }

  const passwordHash = hashPassword(password);
  const result = db
    .prepare(
      `INSERT INTO users (username, display_name, password_hash, role, default_purist_language, default_currency)
       VALUES (?, ?, ?, 'admin', ?, 'EUR')`
    )
    .run(username, displayName || username, passwordHash, defaultPuristLanguage);

  const userId = Number(result.lastInsertRowid);
  const { token } = createSession(userId);
  setSessionCookie(res, token, req);

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  res.status(201).json({ user: mapUserRow(userRow) });
});

authRouter.post('/login', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  if (!username || !password) {
    res.status(400).json({ error: 'Vul gebruikersnaam en wachtwoord in.' });
    return;
  }

  const db = getDb();
  const userRow = db
    .prepare('SELECT * FROM users WHERE username = ?')
    .get(username) as Record<string, unknown> | undefined;

  if (!userRow || !verifyPassword(password, String(userRow.password_hash))) {
    res.status(401).json({ error: 'Ongeldige gebruikersnaam of wachtwoord.' });
    return;
  }

  const { token } = createSession(Number(userRow.id));
  setSessionCookie(res, token, req);
  res.json({ user: mapUserRow(userRow) });
});

authRouter.post('/register', (req, res) => {
  const inviteToken = String(req.body?.inviteToken || '').trim();
  const username = String(req.body?.username || '').trim();
  const displayName = String(req.body?.displayName || username).trim();
  const password = String(req.body?.password || '');

  if (!inviteToken) {
    res.status(400).json({ error: 'Een geldige uitnodigingscode is vereist.' });
    return;
  }
  if (username.length < 2 || username.length > 40 || !/^[a-zA-Z0-9._-]+$/.test(username)) {
    res.status(400).json({ error: 'Gebruikersnaam moet 2-40 tekens zijn (letters, cijfers, . _ -).' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Wachtwoord moet minstens 6 tekens bevatten.' });
    return;
  }

  const db = getDb();
  const invite = db
    .prepare('SELECT * FROM invites WHERE token = ?')
    .get(inviteToken) as Record<string, unknown> | undefined;

  if (!invite || invite.used_by !== null) {
    res.status(400).json({ error: 'Uitnodigingscode is ongeldig of al gebruikt.' });
    return;
  }
  if (new Date(String(invite.expires_at)).getTime() < Date.now()) {
    res.status(400).json({ error: 'Uitnodigingscode is verlopen.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    res.status(409).json({ error: 'Deze gebruikersnaam bestaat al.' });
    return;
  }

  const passwordHash = hashPassword(password);
  const result = db
    .prepare(
      `INSERT INTO users (username, display_name, password_hash, role, default_purist_language, default_currency)
       VALUES (?, ?, ?, 'user', 'EN', 'EUR')`
    )
    .run(username, displayName || username, passwordHash);

  const userId = Number(result.lastInsertRowid);
  db.prepare('UPDATE invites SET used_by = ? WHERE id = ?').run(userId, Number(invite.id));

  const { token } = createSession(userId);
  setSessionCookie(res, token, req);

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  res.status(201).json({ user: mapUserRow(userRow) });
});

authRouter.post('/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  if (req.sessionToken) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
  }
  clearSessionCookie(res, req);
  res.json({ ok: true });
});

authRouter.patch('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const displayName = String(req.body?.displayName ?? req.user!.displayName).trim();
  const defaultPuristLanguage = String(
    req.body?.defaultPuristLanguage ?? req.user!.defaultPuristLanguage
  ).toUpperCase();
  const defaultCurrency = String(req.body?.defaultCurrency ?? req.user!.defaultCurrency).toUpperCase();

  const db = getDb();
  db.prepare(
    `UPDATE users SET display_name = ?, default_purist_language = ?, default_currency = ? WHERE id = ?`
  ).run(displayName || req.user!.username, defaultPuristLanguage, defaultCurrency, userId);

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  res.json({ user: mapUserRow(userRow) });
});

authRouter.post('/password', requireAuth, (req: AuthenticatedRequest, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'Nieuw wachtwoord moet minstens 6 tekens bevatten.' });
    return;
  }

  const db = getDb();
  const userRow = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(req.user!.id) as Record<string, unknown>;

  if (!verifyPassword(currentPassword, String(userRow.password_hash))) {
    res.status(401).json({ error: 'Huidig wachtwoord is incorrect.' });
    return;
  }

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    req.user!.id
  );
  res.json({ ok: true });
});

import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../auth/auth.js';
import type { ComponentTemplate, Platform, PlatformFamily } from '../../../shared/types.js';

export const platformsRouter = Router();

platformsRouter.use(requireAuth);

export function mapPlatformRow(row: Record<string, unknown>): Platform {
  let defaultComponents: ComponentTemplate[] = [];
  try {
    defaultComponents = JSON.parse(String(row.default_components_json || '[]'));
  } catch {
    defaultComponents = [];
  }
  return {
    id: String(row.id),
    name: String(row.name),
    shortName: String(row.short_name),
    family: String(row.family) as PlatformFamily,
    manufacturer: String(row.manufacturer || ''),
    releaseYear: row.release_year === null ? null : Number(row.release_year),
    defaultComponents,
    isCustom: Boolean(row.is_custom),
  };
}

platformsRouter.get('/', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT * FROM platforms
       ORDER BY
         CASE family
           WHEN 'playstation' THEN 1
           WHEN 'nintendo-home' THEN 2
           WHEN 'nintendo-handheld' THEN 3
           ELSE 4
         END,
         release_year ASC, name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({ platforms: rows.map(mapPlatformRow) });
});

platformsRouter.post('/', (req: AuthenticatedRequest, res) => {
  const name = String(req.body?.name || '').trim();
  const shortName = String(req.body?.shortName || name).trim();
  const family = String(req.body?.family || 'sega-xbox-other') as PlatformFamily;
  const manufacturer = String(req.body?.manufacturer || '').trim();
  const releaseYear = req.body?.releaseYear ? Number(req.body.releaseYear) : null;
  const defaultComponents: ComponentTemplate[] = Array.isArray(req.body?.defaultComponents)
    ? req.body.defaultComponents
    : [
        { name: 'Game Media', category: 'media', requiredForCib: true, languageRelevant: true },
        { name: 'Doos / Case', category: 'case', requiredForCib: true, languageRelevant: false, defaultLanguage: 'NONE' },
        { name: 'Cover Art', category: 'cover', requiredForCib: true, languageRelevant: true },
        { name: 'Handleiding (Manual)', category: 'manual', requiredForCib: true, languageRelevant: true },
      ];

  if (!name) {
    res.status(400).json({ error: 'Platformnaam is verplicht.' });
    return;
  }

  const id =
    String(req.body?.id || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '') ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24);

  const db = getDb();
  const existing = db.prepare('SELECT id FROM platforms WHERE id = ?').get(id);
  if (existing) {
    res.status(409).json({ error: `Platform ID "${id}" bestaat al.` });
    return;
  }

  db.prepare(
    `INSERT INTO platforms (id, name, short_name, family, manufacturer, release_year, default_components_json, is_custom, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(
    id,
    name,
    shortName,
    family,
    manufacturer,
    releaseYear,
    JSON.stringify(defaultComponents),
    req.user!.id
  );

  const row = db.prepare('SELECT * FROM platforms WHERE id = ?').get(id) as Record<string, unknown>;
  res.status(201).json({ platform: mapPlatformRow(row) });
});

platformsRouter.delete('/:id', (req: AuthenticatedRequest, res) => {
  const id = String(req.params.id);
  const db = getDb();
  const row = db.prepare('SELECT * FROM platforms WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Platform niet gevonden.' });
    return;
  }
  if (!row.is_custom) {
    res.status(400).json({ error: 'Standaard platforms kunnen niet verwijderd worden.' });
    return;
  }
  const used = db
    .prepare('SELECT COUNT(*) as cnt FROM collection_items WHERE platform_id = ?')
    .get(id) as { cnt: number };
  if (Number(used.cnt) > 0) {
    res.status(409).json({ error: 'Platform is nog in gebruik door items in een collectie.' });
    return;
  }
  db.prepare('DELETE FROM platforms WHERE id = ?').run(id);
  res.json({ ok: true });
});

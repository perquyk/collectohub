import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { getDb } from '../db/database.js';
import { COVERS_DIR, ensureDataDirectories } from '../config.js';
import { requireAuth, type AuthenticatedRequest } from '../auth/auth.js';
import {
  cacheRemoteCover,
  lookupPriceCharting,
  mapCatalogRow,
  performLookup,
} from '../services/lookupService.js';
import {
  getPreservationSyncStatuses,
  PRESERVATION_SOURCES,
  syncPreservationPlatform,
} from '../services/preservationSync.js';
import { normalizeSerial } from '../services/serialParser.js';

export const lookupRouter = Router();

ensureDataDirectories();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Enkel afbeeldingsbestanden (JPG, PNG, WebP) zijn toegestaan.'));
  },
});

// Public cover serving route (filenames are random hashes)
lookupRouter.get('/covers/:filename', (req, res) => {
  const safeName = path.basename(String(req.params.filename || ''));
  if (!/^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp|gif)$/.test(safeName)) {
    res.status(400).json({ error: 'Ongeldige bestandsnaam.' });
    return;
  }
  const fullPath = path.join(COVERS_DIR, safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'Cover niet gevonden.' });
    return;
  }
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(fullPath);
});

lookupRouter.get('/lookup', requireAuth, async (req: AuthenticatedRequest, res) => {
  const q = String(req.query.q || '').trim();
  const platform = req.query.platform ? String(req.query.platform) : undefined;
  const targetLang = String(
    req.query.targetLang || req.user?.defaultPuristLanguage || 'EN'
  ).toUpperCase();
  if (!q) {
    res.status(400).json({ error: 'Geef een Product ID of speltitel op.' });
    return;
  }
  const result = await performLookup(q, platform, targetLang as any);
  res.json(result);
});

lookupRouter.get('/preservation/status', requireAuth, (_req, res) => {
  const statuses = getPreservationSyncStatuses();
  const totalEntries = statuses.reduce((sum, s) => sum + s.entryCount, 0);
  res.json({ statuses, totalEntries });
});

lookupRouter.post('/preservation/sync', requireAuth, async (req, res) => {
  const preset = req.body?.preset;
  let platformIds: string[] = Array.isArray(req.body?.platformIds)
    ? req.body.platformIds.map((p: unknown) => String(p))
    : [];

  if (platformIds.length === 0) {
    if (preset === 'all') {
      platformIds = PRESERVATION_SOURCES.map((s) => s.platformId);
    } else {
      platformIds = PRESERVATION_SOURCES.filter((s) => s.primaryGroup).map((s) => s.platformId);
    }
  }

  const synced: Array<{ platformId: string; source: string; entryCount: number }> = [];
  const failed: Array<{ platformId: string; error: string }> = [];

  for (const pid of platformIds) {
    try {
      const info = await syncPreservationPlatform(pid);
      synced.push(info);
    } catch (err) {
      failed.push({
        platformId: pid,
        error: err instanceof Error ? err.message : 'Sync mislukt',
      });
    }
  }

  const statuses = getPreservationSyncStatuses();
  const totalEntries = statuses.reduce((sum, s) => sum + s.entryCount, 0);
  res.json({ ok: failed.length === 0, synced, failed, statuses, totalEntries });
});

lookupRouter.get('/lookup/pricecharting', requireAuth, async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    res.status(400).json({ error: 'Geef een zoekterm op.' });
    return;
  }
  const data = await lookupPriceCharting(q);
  if (!data) {
    res.status(404).json({
      error: 'Geen PriceCharting API-resultaat (controleer of een PriceCharting API-token ingesteld is).',
    });
    return;
  }
  res.json(data);
});

lookupRouter.get('/catalog', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim();
  const platformId = String(req.query.platformId || '').trim();
  const db = getDb();

  let sql = 'SELECT * FROM catalog_entries WHERE 1=1';
  const params: Array<string | number> = [];

  if (platformId) {
    sql += ' AND platform_id = ?';
    params.push(platformId);
  }
  if (q) {
    sql += ' AND (title LIKE ? OR product_id LIKE ? OR barcode LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  sql += ' ORDER BY title ASC LIMIT 100';

  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  res.json({ entries: rows.map(mapCatalogRow) });
});

lookupRouter.post('/catalog', requireAuth, (req, res) => {
  const body = req.body || {};
  const productId = normalizeSerial(String(body.productId || ''));
  const barcode = String(body.barcode || '').replace(/[\s-]+/g, '').trim();
  const title = String(body.title || '').trim();
  const platformId = String(body.platformId || '').trim();

  if ((!productId && !barcode) || !title || !platformId) {
    res.status(400).json({ error: 'Product ID (of barcode), titel en platform zijn verplicht.' });
    return;
  }

  const effectiveProductId = productId || `EAN-${barcode}`;

  const db = getDb();
  const region = String(body.region || 'PAL');
  const releaseYear = body.releaseYear ? Number(body.releaseYear) : null;
  const publisher = String(body.publisher || '').trim();
  const developer = String(body.developer || '').trim();
  const genre = String(body.genre || '').trim();
  const discLanguages = Array.isArray(body.discLanguages) ? body.discLanguages : ['EN'];
  const boxLanguage = String(body.boxLanguage || 'EN');
  const manualLanguage = String(body.manualLanguage || 'EN');
  const expectedComponents = Array.isArray(body.expectedComponents)
    ? body.expectedComponents
    : [];
  const coverUrl = String(body.coverUrl || '').trim();
  const estimatedLooseEur =
    body.estimatedLooseEur !== undefined && body.estimatedLooseEur !== ''
      ? Number(body.estimatedLooseEur)
      : null;
  const estimatedCibEur =
    body.estimatedCibEur !== undefined && body.estimatedCibEur !== ''
      ? Number(body.estimatedCibEur)
      : null;
  const estimatedNewEur =
    body.estimatedNewEur !== undefined && body.estimatedNewEur !== ''
      ? Number(body.estimatedNewEur)
      : null;
  const notes = String(body.notes || '');

  db.prepare(
    `INSERT INTO catalog_entries (
      product_id, barcode, title, platform_id, region, release_year, publisher, developer, genre,
      disc_languages_json, box_language, manual_language, expected_components_json,
      cover_url, estimated_loose_eur, estimated_cib_eur, estimated_new_eur,
      price_updated_at, price_source, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), 'Eigen Catalogus', ?)
    ON CONFLICT(product_id) DO UPDATE SET
      barcode = CASE WHEN excluded.barcode != '' THEN excluded.barcode ELSE catalog_entries.barcode END,
      title = excluded.title,
      platform_id = excluded.platform_id,
      region = excluded.region,
      release_year = excluded.release_year,
      publisher = excluded.publisher,
      developer = excluded.developer,
      genre = excluded.genre,
      disc_languages_json = excluded.disc_languages_json,
      box_language = excluded.box_language,
      manual_language = excluded.manual_language,
      expected_components_json = excluded.expected_components_json,
      cover_url = excluded.cover_url,
      estimated_loose_eur = excluded.estimated_loose_eur,
      estimated_cib_eur = excluded.estimated_cib_eur,
      estimated_new_eur = excluded.estimated_new_eur,
      notes = excluded.notes,
      updated_at = datetime('now')`
  ).run(
    effectiveProductId,
    barcode,
    title,
    platformId,
    region,
    releaseYear,
    publisher,
    developer,
    genre,
    JSON.stringify(discLanguages),
    boxLanguage,
    manualLanguage,
    JSON.stringify(expectedComponents),
    coverUrl,
    estimatedLooseEur,
    estimatedCibEur,
    estimatedNewEur,
    notes
  );

  const row = db
    .prepare('SELECT * FROM catalog_entries WHERE UPPER(product_id) = ?')
    .get(effectiveProductId) as Record<string, unknown>;
  res.status(201).json({ entry: mapCatalogRow(row) });
});

lookupRouter.post('/covers/fetch', requireAuth, async (req, res) => {
  const url = String(req.body?.url || '').trim();
  if (!url) {
    res.status(400).json({ error: 'Geef een afbeelding-URL op.' });
    return;
  }
  try {
    const localUrl = await cacheRemoteCover(url);
    res.json({ coverUrl: localUrl });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Kon afbeelding niet ophalen.',
    });
  }
});

lookupRouter.post('/covers/auto', requireAuth, async (req, res) => {
  const title = String(req.body?.title || '').trim();
  const platformId = String(req.body?.platformId || '').trim();
  const productId = String(req.body?.productId || '').trim();
  if (!title && !productId) {
    res.status(400).json({ error: 'Vul eerst een titel of Product ID in.' });
    return;
  }

  try {
    const lookup = await performLookup(productId || title, platformId || undefined);
    const remoteUrl =
      lookup.preservationMatches.find((m) => m.coverUrl)?.coverUrl ||
      lookup.catalogMatches.find((m) => m.coverUrl)?.coverUrl ||
      lookup.onlineCandidates.find((c) => c.coverUrl)?.coverUrl ||
      '';

    if (!remoteUrl) {
      res.status(404).json({ error: 'Geen cover art gevonden voor deze game.' });
      return;
    }

    const localUrl = remoteUrl.startsWith('/api/covers/')
      ? remoteUrl
      : await cacheRemoteCover(remoteUrl);
    res.json({ coverUrl: localUrl });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Kon cover art niet automatisch ophalen.',
    });
  }
});

lookupRouter.post('/covers/upload', requireAuth, upload.single('cover'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'Geen afbeelding ontvangen.' });
    return;
  }
  ensureDataDirectories();
  let ext = '.jpg';
  if (req.file.mimetype.includes('png')) ext = '.png';
  else if (req.file.mimetype.includes('webp')) ext = '.webp';
  else if (req.file.mimetype.includes('gif')) ext = '.gif';

  const hash = crypto.createHash('sha256').update(req.file.buffer).digest('hex').slice(0, 24);
  const filename = `${hash}${ext}`;
  fs.writeFileSync(path.join(COVERS_DIR, filename), req.file.buffer);

  res.json({ coverUrl: `/api/covers/${filename}` });
});

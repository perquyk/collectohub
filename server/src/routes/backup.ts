import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../auth/auth.js';
import { loadUserItems } from './items.js';
import { mapPlatformRow } from './platforms.js';
import type { BackupPayload, ItemComponent } from '../../../shared/types.js';

export const backupRouter = Router();

backupRouter.use(requireAuth);

backupRouter.get('/export', (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const items = loadUserItems(req.user!.id);
  const customPlatformRows = db
    .prepare('SELECT * FROM platforms WHERE is_custom = 1')
    .all() as Array<Record<string, unknown>>;

  const payload: BackupPayload = {
    schemaVersion: 1,
    app: 'CollectoHub',
    exportedAt: new Date().toISOString(),
    user: {
      username: req.user!.username,
      displayName: req.user!.displayName,
      defaultPuristLanguage: req.user!.defaultPuristLanguage,
      defaultCurrency: req.user!.defaultCurrency,
    },
    customPlatforms: customPlatformRows.map(mapPlatformRow),
    items: items.map(({ id: _id, userId: _uid, evaluation: _ev, platformName: _pn, platformShortName: _psn, ...rest }) => ({
      ...rest,
      components: rest.components.map(({ id: _cid, itemId: _iid, ...cRest }) => cRest),
    })),
  };

  const datePart = new Date().toISOString().slice(0, 10);
  const safeUser = req.user!.username.replace(/[^a-zA-Z0-9_-]/g, '_');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="collectohub-backup-${safeUser}-${datePart}.json"`
  );
  res.send(JSON.stringify(payload, null, 2));
});

backupRouter.post('/import', (req: AuthenticatedRequest, res) => {
  const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
  const backup = req.body?.backup as Partial<BackupPayload> | undefined;

  if (!backup || backup.app !== 'CollectoHub' || !Array.isArray(backup.items)) {
    res.status(400).json({
      error: 'Ongeldig backup-bestand. Verwacht een CollectoHub JSON-export.',
    });
    return;
  }

  const db = getDb();
  const userId = req.user!.id;

  let importedCount = 0;
  let skippedCount = 0;

  db.exec('BEGIN');
  try {
    // Ensure custom platforms exist first
    if (Array.isArray(backup.customPlatforms)) {
      const insertPlat = db.prepare(`
        INSERT OR IGNORE INTO platforms (
          id, name, short_name, family, manufacturer, release_year, default_components_json, is_custom, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
      `);
      for (const p of backup.customPlatforms) {
        if (!p?.id || !p?.name) continue;
        insertPlat.run(
          String(p.id),
          String(p.name),
          String(p.shortName || p.name),
          String(p.family || 'sega-xbox-other'),
          String(p.manufacturer || ''),
          p.releaseYear ?? null,
          JSON.stringify(p.defaultComponents || []),
          userId
        );
      }
    }

    if (mode === 'replace') {
      db.prepare('DELETE FROM collection_items WHERE user_id = ?').run(userId);
    }

    const validPlatforms = new Set(
      (db.prepare('SELECT id FROM platforms').all() as Array<{ id: string }>).map((r) => r.id)
    );

    const insertItem = db.prepare(`
      INSERT INTO collection_items (
        user_id, catalog_entry_id, status, title, platform_id, product_id, barcode, region, edition,
        copy_label, is_sealed,
        cover_url, price_paid, purchase_date, purchase_source, target_max_price,
        estimated_value, estimated_loose, estimated_cib, estimated_new, price_updated_at,
        purist_enabled, purist_target_language, purist_require_cib, purist_target_edition,
        wishlist_priority, notes, tags_json
      ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertComp = db.prepare(`
      INSERT INTO item_components (
        item_id, name, category, required_for_cib, status, language,
        languages_included_json, condition, notes, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of backup.items) {
      if (!item?.title || !item?.platformId || !validPlatforms.has(String(item.platformId))) {
        skippedCount++;
        continue;
      }

      const result = insertItem.run(
        userId,
        item.status === 'wishlist' ? 'wishlist' : 'owned',
        String(item.title),
        String(item.platformId),
        String(item.productId || ''),
        String(item.barcode || ''),
        String(item.region || 'PAL'),
        String(item.edition || 'Standard'),
        String(item.copyLabel || ''),
        item.isSealed ? 1 : 0,
        String(item.coverUrl || ''),
        item.pricePaid ?? null,
        item.purchaseDate ?? null,
        String(item.purchaseSource || ''),
        item.targetMaxPrice ?? null,
        item.estimatedValue ?? null,
        item.estimatedLoose ?? null,
        item.estimatedCib ?? null,
        item.estimatedNew ?? null,
        item.priceUpdatedAt ?? null,
        item.puristEnabled === false ? 0 : 1,
        String(item.puristTargetLanguage || 'EN'),
        item.puristRequireCib === false ? 0 : 1,
        String(item.puristTargetEdition || ''),
        [1, 2, 3].includes(Number(item.wishlistPriority)) ? Number(item.wishlistPriority) : 2,
        String(item.notes || ''),
        JSON.stringify(Array.isArray(item.tags) ? item.tags : [])
      );

      const newItemId = Number(result.lastInsertRowid);
      const comps: ItemComponent[] = Array.isArray(item.components) ? item.components : [];
      comps.forEach((c, idx) => {
        insertComp.run(
          newItemId,
          String(c.name || 'Onderdeel'),
          String(c.category || 'other'),
          c.requiredForCib ? 1 : 0,
          String(c.status || 'present'),
          String(c.language || 'EN'),
          JSON.stringify(Array.isArray(c.languagesIncluded) ? c.languagesIncluded : []),
          c.condition || null,
          String(c.notes || ''),
          c.sortOrder ?? idx
        );
      });
      importedCount++;
    }

    db.exec('COMMIT');
    res.json({ ok: true, mode, importedCount, skippedCount });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({
      error: `Import mislukt: ${err instanceof Error ? err.message : 'Onbekende fout'}`,
    });
  }
});

// Simple RFC-4180 CSV line parser
function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === ';') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  return rows;
}

function parsePriceCell(val: string | undefined): number | null {
  if (!val) return null;
  const cleaned = val.replace(/[€$£\s]/g, '').replace(',', '.');
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : null;
}

backupRouter.post('/import-prices-csv', (req: AuthenticatedRequest, res) => {
  const csvText = String(req.body?.csvText || '').trim();
  if (!csvText) {
    res.status(400).json({ error: 'Plak of upload eerst een CSV-bestand.' });
    return;
  }

  const rows = parseCsvLines(csvText);
  if (rows.length < 2) {
    res.status(400).json({ error: 'CSV bevat te weinig rijen (header + minstens 1 datarij vereist).' });
    return;
  }

  const headers = rows[0].map((h) => h.toLowerCase());
  const findCol = (...needles: string[]) =>
    headers.findIndex((h) => needles.some((n) => h.includes(n)));

  const productIdCol = findCol('product-id', 'product_id', 'productid', 'serial', 'sku');
  const titleCol = findCol('product-name', 'title', 'name', 'game');
  const looseCol = findCol('loose-price', 'loose');
  const cibCol = findCol('cib-price', 'cib', 'complete');
  const newCol = findCol('new-price', 'new', 'sealed');

  if (productIdCol === -1 && titleCol === -1) {
    res.status(400).json({
      error: 'Kon geen titel- of product_id-kolom vinden in de CSV-header (verwacht bv. product-name / title / product_id, loose-price, cib-price, new-price).',
    });
    return;
  }

  const db = getDb();
  const userItems = loadUserItems(req.user!.id);
  const byProductId = new Map<string, number[]>();
  const byTitle = new Map<string, number[]>();

  for (const item of userItems) {
    if (item.productId) {
      const key = item.productId.toLowerCase();
      byProductId.set(key, [...(byProductId.get(key) || []), item.id]);
    }
    const tKey = item.title.toLowerCase().replace(/[^a-z0-9]/g, '');
    byTitle.set(tKey, [...(byTitle.get(tKey) || []), item.id]);
  }

  const updateItem = db.prepare(`
    UPDATE collection_items
    SET estimated_loose = COALESCE(?, estimated_loose),
        estimated_cib = COALESCE(?, estimated_cib),
        estimated_new = COALESCE(?, estimated_new),
        price_updated_at = datetime('now'),
        updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `);

  const insertHistory = db.prepare(`
    INSERT INTO price_history (item_id, loose_price, cib_price, new_price, source)
    VALUES (?, ?, ?, ?, 'CSV Import')
  `);

  let updatedItems = 0;
  let unmatchedRows = 0;

  db.exec('BEGIN');
  try {
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const pid = productIdCol >= 0 ? (r[productIdCol] || '').toLowerCase() : '';
      const rawTitle = titleCol >= 0 ? r[titleCol] || '' : '';
      const normTitle = rawTitle.toLowerCase().replace(/[^a-z0-9]/g, '');

      const loose = looseCol >= 0 ? parsePriceCell(r[looseCol]) : null;
      const cib = cibCol >= 0 ? parsePriceCell(r[cibCol]) : null;
      const newP = newCol >= 0 ? parsePriceCell(r[newCol]) : null;
      if (loose === null && cib === null && newP === null) continue;

      const matchedIds =
        (pid && byProductId.get(pid)) || (normTitle && byTitle.get(normTitle)) || [];
      if (matchedIds.length === 0) {
        unmatchedRows++;
        continue;
      }

      for (const id of matchedIds) {
        updateItem.run(loose, cib, newP, id, req.user!.id);
        insertHistory.run(id, loose, cib, newP);
        updatedItems++;
      }
    }
    db.exec('COMMIT');
    res.json({ ok: true, updatedItems, unmatchedRows });
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({
      error: `CSV-import mislukt: ${err instanceof Error ? err.message : 'Onbekende fout'}`,
    });
  }
});

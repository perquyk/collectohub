import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth, type AuthenticatedRequest } from '../auth/auth.js';
import { evaluateItem } from '../../../shared/purist.js';
import type {
  CollectionItem,
  ComponentCategory,
  ComponentCondition,
  ComponentStatus,
  ItemComponent,
  ItemStatus,
  LanguageCode,
  RegionCode,
} from '../../../shared/types.js';

export const itemsRouter = Router();

itemsRouter.use(requireAuth);

function parseNumberOrNull(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function mapComponentRow(row: Record<string, unknown>): ItemComponent {
  let languagesIncluded: LanguageCode[] = [];
  try {
    languagesIncluded = JSON.parse(String(row.languages_included_json || '[]'));
  } catch {
    languagesIncluded = [];
  }
  return {
    id: Number(row.id),
    itemId: Number(row.item_id),
    name: String(row.name),
    category: String(row.category) as ComponentCategory,
    requiredForCib: Boolean(row.required_for_cib),
    status: String(row.status) as ComponentStatus,
    language: String(row.language || 'EN') as LanguageCode,
    languagesIncluded,
    condition: row.condition ? (String(row.condition) as ComponentCondition) : null,
    notes: String(row.notes || ''),
    sortOrder: Number(row.sort_order || 0),
  };
}

export function loadItemWithComponents(
  userId: number,
  itemId: number
): CollectionItem | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT ci.*, p.name as platform_name, p.short_name as platform_short_name
       FROM collection_items ci
       LEFT JOIN platforms p ON p.id = ci.platform_id
       WHERE ci.id = ? AND ci.user_id = ?`
    )
    .get(itemId, userId) as Record<string, unknown> | undefined;

  if (!row) return null;

  const compRows = db
    .prepare('SELECT * FROM item_components WHERE item_id = ? ORDER BY sort_order ASC, id ASC')
    .all(itemId) as Array<Record<string, unknown>>;

  return hydrateItemRow(row, compRows.map(mapComponentRow));
}

export function loadUserItems(userId: number, status?: ItemStatus): CollectionItem[] {
  const db = getDb();
  const query = status
    ? `SELECT ci.*, p.name as platform_name, p.short_name as platform_short_name
       FROM collection_items ci
       LEFT JOIN platforms p ON p.id = ci.platform_id
       WHERE ci.user_id = ? AND ci.status = ?
       ORDER BY ci.updated_at DESC, ci.id DESC`
    : `SELECT ci.*, p.name as platform_name, p.short_name as platform_short_name
       FROM collection_items ci
       LEFT JOIN platforms p ON p.id = ci.platform_id
       WHERE ci.user_id = ?
       ORDER BY ci.updated_at DESC, ci.id DESC`;

  const rows = (status ? db.prepare(query).all(userId, status) : db.prepare(query).all(userId)) as Array<
    Record<string, unknown>
  >;

  if (rows.length === 0) return [];

  const itemIds = rows.map((r) => Number(r.id));
  const placeholders = itemIds.map(() => '?').join(',');
  const compRows = db
    .prepare(
      `SELECT * FROM item_components
       WHERE item_id IN (${placeholders})
       ORDER BY sort_order ASC, id ASC`
    )
    .all(...itemIds) as Array<Record<string, unknown>>;

  const compsByItem = new Map<number, ItemComponent[]>();
  for (const cr of compRows) {
    const id = Number(cr.item_id);
    const list = compsByItem.get(id) || [];
    list.push(mapComponentRow(cr));
    compsByItem.set(id, list);
  }

  return rows.map((r) => hydrateItemRow(r, compsByItem.get(Number(r.id)) || []));
}

function hydrateItemRow(
  row: Record<string, unknown>,
  components: ItemComponent[]
): CollectionItem {
  let tags: string[] = [];
  try {
    tags = JSON.parse(String(row.tags_json || '[]'));
  } catch {
    tags = [];
  }

  const base = {
    id: Number(row.id),
    userId: Number(row.user_id),
    catalogEntryId: row.catalog_entry_id === null ? null : Number(row.catalog_entry_id),
    status: String(row.status) as ItemStatus,
    title: String(row.title),
    platformId: String(row.platform_id),
    platformName: row.platform_name ? String(row.platform_name) : String(row.platform_id),
    platformShortName: row.platform_short_name
      ? String(row.platform_short_name)
      : String(row.platform_id),
    productId: String(row.product_id || ''),
    barcode: String(row.barcode || ''),
    region: String(row.region || 'PAL') as RegionCode,
    edition: String(row.edition || 'Standard'),
    copyLabel: String(row.copy_label || ''),
    isSealed: Boolean(row.is_sealed),
    coverUrl: String(row.cover_url || ''),
    pricePaid: parseNumberOrNull(row.price_paid),
    purchaseDate: row.purchase_date ? String(row.purchase_date) : null,
    purchaseSource: String(row.purchase_source || ''),
    targetMaxPrice: parseNumberOrNull(row.target_max_price),
    estimatedValue: parseNumberOrNull(row.estimated_value),
    estimatedLoose: parseNumberOrNull(row.estimated_loose),
    estimatedCib: parseNumberOrNull(row.estimated_cib),
    estimatedNew: parseNumberOrNull(row.estimated_new),
    priceUpdatedAt: row.price_updated_at ? String(row.price_updated_at) : null,
    puristEnabled: Boolean(row.purist_enabled),
    puristTargetLanguage: String(row.purist_target_language || 'EN') as LanguageCode,
    puristRequireCib: Boolean(row.purist_require_cib),
    puristTargetEdition: String(row.purist_target_edition || ''),
    wishlistPriority: (Number(row.wishlist_priority) || 2) as 1 | 2 | 3,
    notes: String(row.notes || ''),
    tags,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    components,
  };

  return {
    ...base,
    evaluation: evaluateItem(base),
  };
}

function replaceComponents(itemId: number, components: ItemComponent[]): void {
  const db = getDb();
  db.prepare('DELETE FROM item_components WHERE item_id = ?').run(itemId);
  const insert = db.prepare(`
    INSERT INTO item_components (
      item_id, name, category, required_for_cib, status, language,
      languages_included_json, condition, notes, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  components.forEach((comp, index) => {
    insert.run(
      itemId,
      String(comp.name || 'Onderdeel').trim(),
      String(comp.category || 'other'),
      comp.requiredForCib ? 1 : 0,
      String(comp.status || 'present'),
      String(comp.language || 'EN'),
      JSON.stringify(Array.isArray(comp.languagesIncluded) ? comp.languagesIncluded : []),
      comp.condition || null,
      String(comp.notes || ''),
      comp.sortOrder ?? index
    );
  });
}

itemsRouter.get('/', (req: AuthenticatedRequest, res) => {
  const statusParam = req.query.status;
  const status: ItemStatus | undefined =
    statusParam === 'owned' || statusParam === 'wishlist' ? statusParam : undefined;
  const items = loadUserItems(req.user!.id, status);
  res.json({ items });
});

itemsRouter.get('/stats/summary', (req: AuthenticatedRequest, res) => {
  const allItems = loadUserItems(req.user!.id);
  const owned = allItems.filter((i) => i.status === 'owned');
  const wishlist = allItems.filter((i) => i.status === 'wishlist');

  let totalPaid = 0;
  let totalEstimated = 0;
  let sealedCount = 0;
  let cibCount = 0;
  let incompleteCount = 0;
  let looseCount = 0;
  let puristSatisfiedCount = 0;
  let puristUpgradeNeededCount = 0;
  let totalPuristTasks = 0;
  const byPlatform: Record<string, { platformId: string; shortName: string; count: number; value: number }> = {};

  for (const item of owned) {
    if (item.pricePaid !== null) totalPaid += item.pricePaid;
    if (item.evaluation.effectiveEstimatedValue !== null) {
      totalEstimated += item.evaluation.effectiveEstimatedValue;
    }
    if (item.evaluation.completeness === 'Sealed') sealedCount++;
    else if (item.evaluation.completeness === 'CIB') cibCount++;
    else if (item.evaluation.completeness === 'Loose') looseCount++;
    else incompleteCount++;

    if (item.puristEnabled) {
      if (item.evaluation.puristSatisfied) puristSatisfiedCount++;
      else {
        puristUpgradeNeededCount++;
        totalPuristTasks += item.evaluation.puristIssues.length;
      }
    }

    const pKey = item.platformId;
    if (!byPlatform[pKey]) {
      byPlatform[pKey] = {
        platformId: pKey,
        shortName: item.platformShortName || pKey,
        count: 0,
        value: 0,
      };
    }
    byPlatform[pKey].count++;
    byPlatform[pKey].value += item.evaluation.effectiveEstimatedValue || 0;
  }

  const wishlistTotalBudget = wishlist.reduce(
    (sum, item) => sum + (item.targetMaxPrice ?? item.estimatedCib ?? item.estimatedLoose ?? 0),
    0
  );

  res.json({
    ownedCount: owned.length,
    wishlistCount: wishlist.length,
    totalPaid: Math.round(totalPaid * 100) / 100,
    totalEstimated: Math.round(totalEstimated * 100) / 100,
    totalProfitLoss: Math.round((totalEstimated - totalPaid) * 100) / 100,
    sealedCount,
    cibCount,
    incompleteCount,
    looseCount,
    puristSatisfiedCount,
    puristUpgradeNeededCount,
    totalPuristTasks,
    wishlistTotalBudget: Math.round(wishlistTotalBudget * 100) / 100,
    byPlatform: Object.values(byPlatform).sort((a, b) => b.count - a.count),
  });
});

itemsRouter.get('/:id', (req: AuthenticatedRequest, res) => {
  const item = loadItemWithComponents(req.user!.id, Number(req.params.id));
  if (!item) {
    res.status(404).json({ error: 'Item niet gevonden.' });
    return;
  }
  const db = getDb();
  const historyRows = db
    .prepare('SELECT * FROM price_history WHERE item_id = ? ORDER BY recorded_at DESC LIMIT 30')
    .all(item.id) as Array<Record<string, unknown>>;

  res.json({
    item,
    priceHistory: historyRows.map((h) => ({
      id: Number(h.id),
      itemId: Number(h.item_id),
      loosePrice: parseNumberOrNull(h.loose_price),
      cibPrice: parseNumberOrNull(h.cib_price),
      newPrice: parseNumberOrNull(h.new_price),
      source: String(h.source || ''),
      recordedAt: String(h.recorded_at),
    })),
  });
});

itemsRouter.post('/', (req: AuthenticatedRequest, res) => {
  const body = req.body || {};
  const title = String(body.title || '').trim();
  const platformId = String(body.platformId || '').trim();

  if (!title) {
    res.status(400).json({ error: 'Titel is verplicht.' });
    return;
  }
  if (!platformId) {
    res.status(400).json({ error: 'Platform is verplicht.' });
    return;
  }

  const db = getDb();
  const platformRow = db.prepare('SELECT * FROM platforms WHERE id = ?').get(platformId) as
    | Record<string, unknown>
    | undefined;
  if (!platformRow) {
    res.status(400).json({ error: `Onbekend platform: ${platformId}` });
    return;
  }

  const status: ItemStatus = body.status === 'wishlist' ? 'wishlist' : 'owned';
  const region = String(body.region || 'PAL');
  const edition = String(body.edition || 'Black Label / Standard').trim();
  const copyLabel = String(body.copyLabel || '').trim();
  const isSealed = Boolean(body.isSealed);
  const productId = String(body.productId || '').trim().toUpperCase();
  const barcode = String(body.barcode || '').replace(/[\s-]+/g, '').trim();
  const coverUrl = String(body.coverUrl || '').trim();
  const pricePaid = parseNumberOrNull(body.pricePaid);
  const purchaseDate = body.purchaseDate ? String(body.purchaseDate) : null;
  const purchaseSource = String(body.purchaseSource || '').trim();
  const targetMaxPrice = parseNumberOrNull(body.targetMaxPrice);
  const estimatedValue = parseNumberOrNull(body.estimatedValue);
  const estimatedLoose = parseNumberOrNull(body.estimatedLoose);
  const estimatedCib = parseNumberOrNull(body.estimatedCib);
  const estimatedNew = parseNumberOrNull(body.estimatedNew);
  const puristEnabled = body.puristEnabled === undefined ? true : Boolean(body.puristEnabled);
  const puristTargetLanguage = String(
    body.puristTargetLanguage || req.user!.defaultPuristLanguage || 'EN'
  ).toUpperCase();
  const puristRequireCib = body.puristRequireCib === undefined ? true : Boolean(body.puristRequireCib);
  const puristTargetEdition = String(body.puristTargetEdition || '').trim();
  const wishlistPriority = [1, 2, 3].includes(Number(body.wishlistPriority))
    ? Number(body.wishlistPriority)
    : 2;
  const notes = String(body.notes || '');
  const tags = Array.isArray(body.tags)
    ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
    : [];
  const catalogEntryId = body.catalogEntryId ? Number(body.catalogEntryId) : null;
  const hasPrice = estimatedLoose !== null || estimatedCib !== null || estimatedNew !== null;

  const result = db
    .prepare(
      `INSERT INTO collection_items (
        user_id, catalog_entry_id, status, title, platform_id, product_id, barcode, region, edition,
        copy_label, is_sealed,
        cover_url, price_paid, purchase_date, purchase_source, target_max_price,
        estimated_value, estimated_loose, estimated_cib, estimated_new, price_updated_at,
        purist_enabled, purist_target_language, purist_require_cib, purist_target_edition,
        wishlist_priority, notes, tags_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user!.id,
      catalogEntryId,
      status,
      title,
      platformId,
      productId,
      barcode,
      region,
      edition,
      copyLabel,
      isSealed ? 1 : 0,
      coverUrl,
      pricePaid,
      purchaseDate,
      purchaseSource,
      targetMaxPrice,
      estimatedValue,
      estimatedLoose,
      estimatedCib,
      estimatedNew,
      hasPrice ? new Date().toISOString() : null,
      puristEnabled ? 1 : 0,
      puristTargetLanguage,
      puristRequireCib ? 1 : 0,
      puristTargetEdition,
      wishlistPriority,
      notes,
      JSON.stringify(tags)
    );

  const itemId = Number(result.lastInsertRowid);

  let components: ItemComponent[] = Array.isArray(body.components) ? body.components : [];
  if (components.length === 0) {
    try {
      const template = JSON.parse(String(platformRow.default_components_json || '[]')) as Array<{
        name: string;
        category: ComponentCategory;
        requiredForCib: boolean;
        languageRelevant: boolean;
        defaultLanguage?: LanguageCode;
      }>;
      components = template.map((tpl, idx) => ({
        name: tpl.name,
        category: tpl.category,
        requiredForCib: tpl.requiredForCib,
        status: status === 'wishlist' ? 'missing' : 'present',
        language: tpl.languageRelevant
          ? (puristTargetLanguage as LanguageCode)
          : tpl.defaultLanguage || 'NONE',
        languagesIncluded: [],
        condition: status === 'wishlist' ? null : 'good',
        notes: '',
        sortOrder: idx,
      }));
    } catch {
      components = [];
    }
  }

  replaceComponents(itemId, components);

  if (hasPrice) {
    db.prepare(
      `INSERT INTO price_history (item_id, loose_price, cib_price, new_price, source)
       VALUES (?, ?, ?, ?, ?)`
    ).run(itemId, estimatedLoose, estimatedCib, estimatedNew, String(body.priceSource || 'Initieel'));
  }

  const created = loadItemWithComponents(req.user!.id, itemId);
  res.status(201).json({ item: created });
});

itemsRouter.put('/:id', (req: AuthenticatedRequest, res) => {
  const itemId = Number(req.params.id);
  const existing = loadItemWithComponents(req.user!.id, itemId);
  if (!existing) {
    res.status(404).json({ error: 'Item niet gevonden.' });
    return;
  }

  const body = req.body || {};
  const title = String(body.title ?? existing.title).trim();
  const platformId = String(body.platformId ?? existing.platformId).trim();
  if (!title) {
    res.status(400).json({ error: 'Titel mag niet leeg zijn.' });
    return;
  }

  const status: ItemStatus =
    body.status === 'owned' || body.status === 'wishlist' ? body.status : existing.status;
  const productId = String(body.productId ?? existing.productId).trim().toUpperCase();
  const barcode = String(body.barcode ?? existing.barcode).replace(/[\s-]+/g, '').trim();
  const region = String(body.region ?? existing.region);
  const edition = String(body.edition ?? existing.edition).trim();
  const copyLabel = String(body.copyLabel ?? existing.copyLabel).trim();
  const isSealed = body.isSealed !== undefined ? Boolean(body.isSealed) : existing.isSealed;
  const coverUrl = String(body.coverUrl ?? existing.coverUrl).trim();
  const pricePaid =
    body.pricePaid !== undefined ? parseNumberOrNull(body.pricePaid) : existing.pricePaid;
  const purchaseDate =
    body.purchaseDate !== undefined
      ? body.purchaseDate
        ? String(body.purchaseDate)
        : null
      : existing.purchaseDate;
  const purchaseSource = String(body.purchaseSource ?? existing.purchaseSource).trim();
  const targetMaxPrice =
    body.targetMaxPrice !== undefined
      ? parseNumberOrNull(body.targetMaxPrice)
      : existing.targetMaxPrice;
  const estimatedValue =
    body.estimatedValue !== undefined
      ? parseNumberOrNull(body.estimatedValue)
      : existing.estimatedValue;
  const estimatedLoose =
    body.estimatedLoose !== undefined
      ? parseNumberOrNull(body.estimatedLoose)
      : existing.estimatedLoose;
  const estimatedCib =
    body.estimatedCib !== undefined
      ? parseNumberOrNull(body.estimatedCib)
      : existing.estimatedCib;
  const estimatedNew =
    body.estimatedNew !== undefined
      ? parseNumberOrNull(body.estimatedNew)
      : existing.estimatedNew;
  const puristEnabled =
    body.puristEnabled !== undefined ? Boolean(body.puristEnabled) : existing.puristEnabled;
  const puristTargetLanguage = String(
    body.puristTargetLanguage ?? existing.puristTargetLanguage
  ).toUpperCase();
  const puristRequireCib =
    body.puristRequireCib !== undefined
      ? Boolean(body.puristRequireCib)
      : existing.puristRequireCib;
  const puristTargetEdition = String(
    body.puristTargetEdition ?? existing.puristTargetEdition
  ).trim();
  const wishlistPriority =
    body.wishlistPriority !== undefined && [1, 2, 3].includes(Number(body.wishlistPriority))
      ? Number(body.wishlistPriority)
      : existing.wishlistPriority;
  const notes = String(body.notes ?? existing.notes);
  const tags = Array.isArray(body.tags)
    ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
    : existing.tags;

  const pricesChanged =
    estimatedLoose !== existing.estimatedLoose ||
    estimatedCib !== existing.estimatedCib ||
    estimatedNew !== existing.estimatedNew;

  const db = getDb();
  db.prepare(
    `UPDATE collection_items SET
      status = ?, title = ?, platform_id = ?, product_id = ?, barcode = ?, region = ?, edition = ?,
      copy_label = ?, is_sealed = ?,
      cover_url = ?, price_paid = ?, purchase_date = ?, purchase_source = ?, target_max_price = ?,
      estimated_value = ?, estimated_loose = ?, estimated_cib = ?, estimated_new = ?,
      price_updated_at = CASE WHEN ? THEN datetime('now') ELSE price_updated_at END,
      purist_enabled = ?, purist_target_language = ?, purist_require_cib = ?, purist_target_edition = ?,
      wishlist_priority = ?, notes = ?, tags_json = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(
    status,
    title,
    platformId,
    productId,
    barcode,
    region,
    edition,
    copyLabel,
    isSealed ? 1 : 0,
    coverUrl,
    pricePaid,
    purchaseDate,
    purchaseSource,
    targetMaxPrice,
    estimatedValue,
    estimatedLoose,
    estimatedCib,
    estimatedNew,
    pricesChanged ? 1 : 0,
    puristEnabled ? 1 : 0,
    puristTargetLanguage,
    puristRequireCib ? 1 : 0,
    puristTargetEdition,
    wishlistPriority,
    notes,
    JSON.stringify(tags),
    itemId,
    req.user!.id
  );

  if (Array.isArray(body.components)) {
    replaceComponents(itemId, body.components);
  }

  if (pricesChanged && (estimatedLoose !== null || estimatedCib !== null || estimatedNew !== null)) {
    db.prepare(
      `INSERT INTO price_history (item_id, loose_price, cib_price, new_price, source)
       VALUES (?, ?, ?, ?, ?)`
    ).run(itemId, estimatedLoose, estimatedCib, estimatedNew, String(body.priceSource || 'Bijgewerkt'));
  }

  const updated = loadItemWithComponents(req.user!.id, itemId);
  res.json({ item: updated });
});

itemsRouter.post('/:id/duplicate', (req: AuthenticatedRequest, res) => {
  const sourceId = Number(req.params.id);
  const existing = loadItemWithComponents(req.user!.id, sourceId);
  if (!existing) {
    res.status(404).json({ error: 'Origineel item niet gevonden.' });
    return;
  }

  const body = req.body || {};
  const copyLabel = String(body.copyLabel || '2e Exemplaar').trim();
  const isSealed = body.isSealed !== undefined ? Boolean(body.isSealed) : false;
  const pricePaid =
    body.pricePaid !== undefined ? parseNumberOrNull(body.pricePaid) : null;
  const purchaseDate = body.purchaseDate
    ? String(body.purchaseDate)
    : new Date().toISOString().slice(0, 10);
  const purchaseSource = String(body.purchaseSource || '').trim();
  const notes = body.notes !== undefined ? String(body.notes) : '';

  const db = getDb();
  const result = db
    .prepare(
      `INSERT INTO collection_items (
        user_id, catalog_entry_id, status, title, platform_id, product_id, barcode, region, edition,
        copy_label, is_sealed,
        cover_url, price_paid, purchase_date, purchase_source, target_max_price,
        estimated_value, estimated_loose, estimated_cib, estimated_new, price_updated_at,
        purist_enabled, purist_target_language, purist_require_cib, purist_target_edition,
        wishlist_priority, notes, tags_json
      ) VALUES (?, ?, 'owned', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user!.id,
      existing.catalogEntryId,
      existing.title,
      existing.platformId,
      existing.productId,
      existing.barcode,
      existing.region,
      existing.edition,
      copyLabel,
      isSealed ? 1 : 0,
      existing.coverUrl,
      pricePaid,
      purchaseDate,
      purchaseSource,
      existing.estimatedLoose,
      existing.estimatedCib,
      existing.estimatedNew,
      existing.priceUpdatedAt,
      existing.puristEnabled ? 1 : 0,
      existing.puristTargetLanguage,
      existing.puristRequireCib ? 1 : 0,
      existing.puristTargetEdition,
      existing.wishlistPriority,
      notes,
      JSON.stringify(existing.tags)
    );

  const newItemId = Number(result.lastInsertRowid);
  replaceComponents(
    newItemId,
    existing.components.map((c, idx) => ({
      ...c,
      id: undefined,
      itemId: undefined,
      sortOrder: idx,
    }))
  );

  res.status(201).json({ item: loadItemWithComponents(req.user!.id, newItemId) });
});

itemsRouter.post('/:id/swap-component', (req: AuthenticatedRequest, res) => {
  const sourceId = Number(req.params.id);
  const targetItemId = Number(req.body?.targetItemId);
  const sourceCompIndex = Number(req.body?.sourceComponentIndex);

  if (!targetItemId || sourceId === targetItemId) {
    res.status(400).json({ error: 'Kies een ander exemplaar om mee te ruilen.' });
    return;
  }

  const sourceItem = loadItemWithComponents(req.user!.id, sourceId);
  const targetItem = loadItemWithComponents(req.user!.id, targetItemId);
  if (!sourceItem || !targetItem) {
    res.status(404).json({ error: 'Een van beide exemplaren niet gevonden.' });
    return;
  }

  const srcComp = sourceItem.components[sourceCompIndex];
  if (!srcComp || !srcComp.id) {
    res.status(400).json({ error: 'Ongeldig component geselecteerd.' });
    return;
  }

  let targetComp =
    req.body?.targetComponentIndex !== undefined
      ? targetItem.components[Number(req.body.targetComponentIndex)]
      : targetItem.components.find(
          (c) => c.name.toLowerCase() === srcComp.name.toLowerCase()
        ) || targetItem.components.find((c) => c.category === srcComp.category);

  const db = getDb();
  db.exec('BEGIN');
  try {
    if (targetComp && targetComp.id) {
      // Atomic swap of status, language, languages_included, condition, notes
      const updateStmt = db.prepare(`
        UPDATE item_components
        SET status = ?, language = ?, languages_included_json = ?, condition = ?, notes = ?
        WHERE id = ?
      `);
      updateStmt.run(
        targetComp.status,
        targetComp.language,
        JSON.stringify(targetComp.languagesIncluded || []),
        targetComp.condition,
        targetComp.notes,
        srcComp.id
      );
      updateStmt.run(
        srcComp.status,
        srcComp.language,
        JSON.stringify(srcComp.languagesIncluded || []),
        srcComp.condition,
        srcComp.notes,
        targetComp.id
      );
    } else {
      // Target doesn't have a matching slot yet -> clone slot onto target and mark source missing
      db.prepare(`
        INSERT INTO item_components (
          item_id, name, category, required_for_cib, status, language,
          languages_included_json, condition, notes, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        targetItem.id,
        srcComp.name,
        srcComp.category,
        srcComp.requiredForCib ? 1 : 0,
        srcComp.status,
        srcComp.language,
        JSON.stringify(srcComp.languagesIncluded || []),
        srcComp.condition,
        srcComp.notes,
        targetItem.components.length
      );
      db.prepare(`UPDATE item_components SET status = 'missing', condition = NULL WHERE id = ?`).run(
        srcComp.id
      );
    }

    db.prepare(`UPDATE collection_items SET updated_at = datetime('now') WHERE id IN (?, ?)`).run(
      sourceItem.id,
      targetItem.id
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    res.status(500).json({
      error: `Frankenstein-wissel mislukt: ${err instanceof Error ? err.message : 'Onbekende fout'}`,
    });
    return;
  }

  res.json({
    sourceItem: loadItemWithComponents(req.user!.id, sourceItem.id),
    targetItem: loadItemWithComponents(req.user!.id, targetItem.id),
  });
});

itemsRouter.post('/:id/move-to-collection', (req: AuthenticatedRequest, res) => {
  const itemId = Number(req.params.id);
  const existing = loadItemWithComponents(req.user!.id, itemId);
  if (!existing) {
    res.status(404).json({ error: 'Wishlist-item niet gevonden.' });
    return;
  }

  const pricePaid = parseNumberOrNull(req.body?.pricePaid);
  const purchaseDate = req.body?.purchaseDate
    ? String(req.body.purchaseDate)
    : new Date().toISOString().slice(0, 10);
  const purchaseSource = String(req.body?.purchaseSource || '').trim();

  const db = getDb();
  db.prepare(
    `UPDATE collection_items
     SET status = 'owned', price_paid = ?, purchase_date = ?, purchase_source = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(pricePaid, purchaseDate, purchaseSource, itemId, req.user!.id);

  if (Array.isArray(req.body?.components)) {
    replaceComponents(itemId, req.body.components);
  } else {
    const flipped = existing.components.map((c) => ({
      ...c,
      status: c.status === 'missing' ? ('present' as ComponentStatus) : c.status,
      condition: c.condition || ('good' as ComponentCondition),
    }));
    replaceComponents(itemId, flipped);
  }

  res.json({ item: loadItemWithComponents(req.user!.id, itemId) });
});

itemsRouter.delete('/:id', (req: AuthenticatedRequest, res) => {
  const itemId = Number(req.params.id);
  const db = getDb();
  const info = db
    .prepare('DELETE FROM collection_items WHERE id = ? AND user_id = ?')
    .run(itemId, req.user!.id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Item niet gevonden.' });
    return;
  }
  res.json({ ok: true });
});

import { DatabaseSync } from 'node:sqlite';
import { DB_PATH, ensureDataDirectories } from '../config.js';
import { SEED_CATALOG, SEED_PLATFORMS } from './seedData.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!dbInstance) {
    ensureDataDirectories();
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA journal_mode = WAL;');
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    dbInstance.exec('PRAGMA busy_timeout = 5000;');
    initSchema(dbInstance);
    seedDefaults(dbInstance);
  }
  return dbInstance;
}

export function createTestDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedDefaults(db);
  return db;
}

export function setDbForTesting(db: DatabaseSync): void {
  dbInstance = db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
      default_purist_language TEXT NOT NULL DEFAULT 'EN',
      default_currency TEXT NOT NULL DEFAULT 'EUR',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS invites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL UNIQUE,
      created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      used_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS platforms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      family TEXT NOT NULL,
      manufacturer TEXT NOT NULL DEFAULT '',
      release_year INTEGER,
      default_components_json TEXT NOT NULL,
      is_custom INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS catalog_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id TEXT NOT NULL UNIQUE COLLATE NOCASE,
      title TEXT NOT NULL,
      platform_id TEXT NOT NULL REFERENCES platforms(id),
      region TEXT NOT NULL DEFAULT 'PAL',
      release_year INTEGER,
      publisher TEXT NOT NULL DEFAULT '',
      developer TEXT NOT NULL DEFAULT '',
      genre TEXT NOT NULL DEFAULT '',
      disc_languages_json TEXT NOT NULL DEFAULT '["EN"]',
      box_language TEXT NOT NULL DEFAULT 'EN',
      manual_language TEXT NOT NULL DEFAULT 'EN',
      expected_components_json TEXT NOT NULL DEFAULT '[]',
      cover_url TEXT NOT NULL DEFAULT '',
      estimated_loose_eur REAL,
      estimated_cib_eur REAL,
      estimated_new_eur REAL,
      price_updated_at TEXT,
      price_source TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_catalog_title ON catalog_entries(title);
    CREATE INDEX IF NOT EXISTS idx_catalog_platform ON catalog_entries(platform_id);

    CREATE TABLE IF NOT EXISTS collection_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      catalog_entry_id INTEGER REFERENCES catalog_entries(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'owned' CHECK (status IN ('owned', 'wishlist')),
      title TEXT NOT NULL,
      platform_id TEXT NOT NULL REFERENCES platforms(id),
      product_id TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT 'PAL',
      edition TEXT NOT NULL DEFAULT 'Standard',
      cover_url TEXT NOT NULL DEFAULT '',
      price_paid REAL,
      purchase_date TEXT,
      purchase_source TEXT NOT NULL DEFAULT '',
      target_max_price REAL,
      estimated_value REAL,
      estimated_loose REAL,
      estimated_cib REAL,
      estimated_new REAL,
      price_updated_at TEXT,
      purist_enabled INTEGER NOT NULL DEFAULT 1,
      purist_target_language TEXT NOT NULL DEFAULT 'EN',
      purist_require_cib INTEGER NOT NULL DEFAULT 1,
      purist_target_edition TEXT NOT NULL DEFAULT '',
      wishlist_priority INTEGER NOT NULL DEFAULT 2 CHECK (wishlist_priority IN (1, 2, 3)),
      notes TEXT NOT NULL DEFAULT '',
      tags_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_items_user_status ON collection_items(user_id, status);
    CREATE INDEX IF NOT EXISTS idx_items_platform ON collection_items(platform_id);
    CREATE INDEX IF NOT EXISTS idx_items_product_id ON collection_items(product_id);

    CREATE TABLE IF NOT EXISTS item_components (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES collection_items(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'other',
      required_for_cib INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'present' CHECK (status IN ('present', 'missing', 'repro', 'damaged')),
      language TEXT NOT NULL DEFAULT 'EN',
      languages_included_json TEXT NOT NULL DEFAULT '[]',
      condition TEXT,
      notes TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_components_item ON item_components(item_id);

    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES collection_items(id) ON DELETE CASCADE,
      loose_price REAL,
      cib_price REAL,
      new_price REAL,
      source TEXT NOT NULL DEFAULT 'Handmatig',
      recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_price_history_item ON price_history(item_id);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS preservation_releases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      platform_id TEXT NOT NULL,
      serial TEXT NOT NULL DEFAULT '',
      short_code TEXT NOT NULL DEFAULT '',
      full_name TEXT NOT NULL,
      clean_title TEXT NOT NULL,
      region_label TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT 'Unknown',
      languages_json TEXT NOT NULL DEFAULT '[]',
      language_tier TEXT NOT NULL DEFAULT 'unknown',
      disc_number INTEGER,
      is_demo INTEGER NOT NULL DEFAULT 0,
      is_bonus INTEGER NOT NULL DEFAULT 0,
      is_unlicensed INTEGER NOT NULL DEFAULT 0,
      release_year INTEGER,
      publisher TEXT NOT NULL DEFAULT '',
      developer TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_pres_serial ON preservation_releases(serial COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_pres_short_code ON preservation_releases(short_code COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_pres_platform_title ON preservation_releases(platform_id, clean_title COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_pres_clean_title ON preservation_releases(clean_title COLLATE NOCASE);

    CREATE TABLE IF NOT EXISTS preservation_sync_status (
      platform_id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      entry_count INTEGER NOT NULL DEFAULT 0,
      synced_at TEXT NOT NULL
    );
  `);

  // Safe idempotent column migrations for existing SQLite databases
  const ensureColumn = (table: string, col: string, definition: string) => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${definition};`);
    }
  };

  ensureColumn('catalog_entries', 'barcode', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('collection_items', 'barcode', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('collection_items', 'copy_label', "TEXT NOT NULL DEFAULT ''");
  ensureColumn('collection_items', 'is_sealed', 'INTEGER NOT NULL DEFAULT 0');
  db.exec('CREATE INDEX IF NOT EXISTS idx_catalog_barcode ON catalog_entries(barcode);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_items_barcode ON collection_items(barcode);');
}

function seedDefaults(db: DatabaseSync): void {
  const insertPlatform = db.prepare(`
    INSERT OR IGNORE INTO platforms (
      id, name, short_name, family, manufacturer, release_year, default_components_json, is_custom
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
  `);

  for (const p of SEED_PLATFORMS) {
    insertPlatform.run(
      p.id,
      p.name,
      p.shortName,
      p.family,
      p.manufacturer,
      p.releaseYear,
      JSON.stringify(p.defaultComponents)
    );
  }

  const insertCatalog = db.prepare(`
    INSERT OR IGNORE INTO catalog_entries (
      product_id, title, platform_id, region, release_year, publisher, developer, genre,
      disc_languages_json, box_language, manual_language, expected_components_json,
      cover_url, estimated_loose_eur, estimated_cib_eur, estimated_new_eur,
      price_updated_at, price_source, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const c of SEED_CATALOG) {
    insertCatalog.run(
      c.productId,
      c.title,
      c.platformId,
      c.region,
      c.releaseYear,
      c.publisher,
      c.developer,
      c.genre,
      JSON.stringify(c.discLanguages),
      c.boxLanguage,
      c.manualLanguage,
      JSON.stringify(c.expectedComponents),
      c.coverUrl,
      c.estimatedLooseEur,
      c.estimatedCibEur,
      c.estimatedNewEur,
      c.priceUpdatedAt,
      c.priceSource,
      c.notes
    );
  }
}

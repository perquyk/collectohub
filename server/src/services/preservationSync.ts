import { getDb } from '../db/database.js';
import type {
  LanguageCode,
  PreservationRelease,
  PreservationSyncStatus,
  RegionCode,
} from '../../../shared/types.js';

export interface DatSourceConfig {
  platformId: string;
  source: 'Redump' | 'No-Intro' | 'Libretro';
  url: string;
  primaryGroup: boolean; // PlayStation & Nintendo Home primary set
}

const LIBRETRO_RAW = 'https://raw.githubusercontent.com/libretro/libretro-database/master';

export const PRESERVATION_SOURCES: DatSourceConfig[] = [
  // Primary: PlayStation
  { platformId: 'ps1', source: 'Redump', url: `${LIBRETRO_RAW}/metadat/redump/Sony%20-%20PlayStation.dat`, primaryGroup: true },
  { platformId: 'ps2', source: 'Redump', url: `${LIBRETRO_RAW}/metadat/redump/Sony%20-%20PlayStation%202.dat`, primaryGroup: true },
  { platformId: 'ps3', source: 'Redump', url: `${LIBRETRO_RAW}/metadat/redump/Sony%20-%20PlayStation%203.dat`, primaryGroup: true },
  { platformId: 'psp', source: 'Redump', url: `${LIBRETRO_RAW}/metadat/redump/Sony%20-%20PlayStation%20Portable.dat`, primaryGroup: true },

  // Primary: Nintendo Home
  { platformId: 'nes', source: 'No-Intro', url: `${LIBRETRO_RAW}/metadat/no-intro/Nintendo%20-%20Nintendo%20Entertainment%20System.dat`, primaryGroup: true },
  { platformId: 'snes', source: 'No-Intro', url: `${LIBRETRO_RAW}/metadat/no-intro/Nintendo%20-%20Super%20Nintendo%20Entertainment%20System.dat`, primaryGroup: true },
  { platformId: 'n64', source: 'No-Intro', url: `${LIBRETRO_RAW}/metadat/no-intro/Nintendo%20-%20Nintendo%2064.dat`, primaryGroup: true },
  { platformId: 'gc', source: 'Redump', url: `${LIBRETRO_RAW}/metadat/redump/Nintendo%20-%20GameCube.dat`, primaryGroup: true },
  { platformId: 'wii', source: 'Redump', url: `${LIBRETRO_RAW}/metadat/redump/Nintendo%20-%20Wii.dat`, primaryGroup: true },
  { platformId: 'wiiu', source: 'Libretro', url: `${LIBRETRO_RAW}/dat/Nintendo%20-%20Wii%20U.dat`, primaryGroup: true },
  { platformId: 'switch', source: 'Libretro', url: `${LIBRETRO_RAW}/dat/Nintendo%20-%20Nintendo%20Switch.dat`, primaryGroup: true },

  // Secondary: Nintendo Handhelds
  { platformId: 'gb', source: 'No-Intro', url: `${LIBRETRO_RAW}/metadat/no-intro/Nintendo%20-%20Game%20Boy.dat`, primaryGroup: false },
  { platformId: 'gbc', source: 'No-Intro', url: `${LIBRETRO_RAW}/metadat/no-intro/Nintendo%20-%20Game%20Boy%20Color.dat`, primaryGroup: false },
  { platformId: 'gba', source: 'No-Intro', url: `${LIBRETRO_RAW}/metadat/no-intro/Nintendo%20-%20Game%20Boy%20Advance.dat`, primaryGroup: false },
  { platformId: 'nds', source: 'No-Intro', url: `${LIBRETRO_RAW}/metadat/no-intro/Nintendo%20-%20Nintendo%20DS.dat`, primaryGroup: false },
  { platformId: '3ds', source: 'No-Intro', url: `${LIBRETRO_RAW}/metadat/no-intro/Nintendo%20-%20Nintendo%203DS.dat`, primaryGroup: false },

  // Secondary: Sega & Xbox
  { platformId: 'saturn', source: 'Redump', url: `${LIBRETRO_RAW}/metadat/redump/Sega%20-%20Saturn.dat`, primaryGroup: false },
  { platformId: 'dc', source: 'Redump', url: `${LIBRETRO_RAW}/metadat/redump/Sega%20-%20Dreamcast.dat`, primaryGroup: false },
  { platformId: 'xbox', source: 'Redump', url: `${LIBRETRO_RAW}/metadat/redump/Microsoft%20-%20Xbox.dat`, primaryGroup: false },
  { platformId: 'x360', source: 'Redump', url: `${LIBRETRO_RAW}/metadat/redump/Microsoft%20-%20Xbox%20360.dat`, primaryGroup: false },
];

export interface ParsedDatGame {
  serial: string;
  shortCode: string;
  fullName: string;
  cleanTitle: string;
  regionLabel: string;
  region: RegionCode;
  languages: LanguageCode[];
  languageTier: 'multi' | 'single' | 'unknown';
  discNumber: number | null;
  isDemo: boolean;
  isBonus: boolean;
  isUnlicensed: boolean;
  releaseYear: number | null;
  publisher: string;
  developer: string;
}

const LANG_TOKEN_MAP: Record<string, LanguageCode> = {
  en: 'EN',
  english: 'EN',
  nl: 'NL',
  dutch: 'NL',
  fr: 'FR',
  french: 'FR',
  de: 'DE',
  german: 'DE',
  es: 'ES',
  spanish: 'ES',
  it: 'IT',
  italian: 'IT',
  ja: 'JP',
  jp: 'JP',
  japanese: 'JP',
};

const REGION_IMPLIED_LANG: Record<string, { region: RegionCode; langs: LanguageCode[] }> = {
  usa: { region: 'NTSC-U', langs: ['EN'] },
  canada: { region: 'NTSC-U', langs: ['EN'] },
  uk: { region: 'PAL', langs: ['EN'] },
  'united kingdom': { region: 'PAL', langs: ['EN'] },
  australia: { region: 'PAL', langs: ['EN'] },
  france: { region: 'PAL', langs: ['FR'] },
  germany: { region: 'PAL', langs: ['DE'] },
  spain: { region: 'PAL', langs: ['ES'] },
  italy: { region: 'PAL', langs: ['IT'] },
  netherlands: { region: 'PAL', langs: ['NL'] },
  japan: { region: 'NTSC-J', langs: ['JP'] },
  europe: { region: 'PAL', langs: [] },
  scandinavia: { region: 'PAL', langs: [] },
  world: { region: 'Region-Free', langs: ['EN'] },
  korea: { region: 'NTSC-J', langs: [] },
  asia: { region: 'NTSC-J', langs: [] },
};

export function extractShortCode(serial: string): string {
  const s = serial.trim().toUpperCase();
  if (!s) return '';

  // PlayStation: strip trailing -0 / -1 / GH / P suffixes -> SLES-03936
  const psMatch = s.match(/^([A-Z]{4}-\d{5})/);
  if (psMatch) return psMatch[1];

  // GameCube / Wii / Nintendo full serial: DL-DOL-GZLP-EUR or NUS-P-NZLP-EUR or HAC-P-AAAAA-EUR -> GZLP / NZLP / AAAAA
  const nintMatch = s.match(/^(?:DL-)?(?:DOL|RVL|WUP|NUS|AGB|NTR|CTR|DMG|CGB|HAC|LA-H)-(?:[A-Z]-)?([A-Z0-9]{4,5})/);
  if (nintMatch) return nintMatch[1];

  // Already a 4-5 char game code like NZLP or AAAAA
  if (/^[A-Z0-9]{4,5}$/.test(s)) return s;

  return s;
}

function normalizeCleanTitle(rawTitle: string): string {
  // Remove parenthetical tags and reorder ", The" -> "The ..."
  let clean = rawTitle.replace(/\s*\([^)]*\)/g, '').replace(/\s*\[[^\]]*\]/g, '').trim();
  const theMatch = clean.match(/^(.+?),\s+The(\s*[-:].*)?$/i);
  if (theMatch) {
    clean = `The ${theMatch[1]}${theMatch[2] || ''}`.trim();
  }
  return clean;
}

function parseLanguagesAndRegion(
  fullName: string,
  explicitRegion: string,
  explicitLanguage: string
): {
  regionLabel: string;
  region: RegionCode;
  languages: LanguageCode[];
  languageTier: 'multi' | 'single' | 'unknown';
} {
  const langs = new Set<LanguageCode>();
  let explicitLangTagCount = 0;

  // 1. Parse explicit `language "English / French / German"` field
  if (explicitLanguage) {
    for (const part of explicitLanguage.split(/[\/,]+/)) {
      const token = part.trim().toLowerCase();
      if (LANG_TOKEN_MAP[token]) {
        langs.add(LANG_TOKEN_MAP[token]);
        explicitLangTagCount++;
      } else if (token.length >= 2) {
        // Other language like Swedish/Portuguese/Polish still counts toward Multi-N
        explicitLangTagCount++;
      }
    }
  }

  // 2. Parse parenthetical tags in fullName: e.g. (Europe) (En,Fr,De,Es,It) (Disc 1)
  const parens = Array.from(fullName.matchAll(/\(([^)]+)\)/g)).map((m) => m[1].trim());
  let regionLabel = explicitRegion.trim();

  for (const tag of parens) {
    // Check if tag looks like a language list: En,Fr,De or En,Fr,De,Es,It or Fr+En
    const parts = tag.split(/[,+]+/).map((p) => p.trim());
    const looksLikeLangList =
      parts.length >= 1 &&
      parts.every((p) => /^[A-Z][a-z](?:-[A-Z]{2})?$/.test(p));

    if (looksLikeLangList) {
      for (const p of parts) {
        const key = p.slice(0, 2).toLowerCase();
        if (LANG_TOKEN_MAP[key]) langs.add(LANG_TOKEN_MAP[key]);
        explicitLangTagCount++;
      }
      continue;
    }

    // Check region tag if not already set
    if (!regionLabel) {
      const lower = tag.toLowerCase();
      const firstRegionPart = lower.split(',')[0].trim();
      if (REGION_IMPLIED_LANG[firstRegionPart]) {
        regionLabel = tag;
      }
    }
  }

  // Determine RegionCode and implied language if no explicit language tag was found
  let region: RegionCode = 'Unknown';
  const regionKey = regionLabel.split(',')[0].trim().toLowerCase();
  const regionInfo = REGION_IMPLIED_LANG[regionKey];
  if (regionInfo) {
    region = regionInfo.region;
    if (langs.size === 0 && regionInfo.langs.length > 0) {
      regionInfo.langs.forEach((l) => langs.add(l));
    }
  } else if (regionLabel.toLowerCase().includes('europe')) {
    region = 'PAL';
  } else if (regionLabel.toLowerCase().includes('usa')) {
    region = 'NTSC-U';
    if (langs.size === 0) langs.add('EN');
  } else if (regionLabel.toLowerCase().includes('japan')) {
    region = 'NTSC-J';
    if (langs.size === 0) langs.add('JP');
  }

  // Handle single-country PAL where DAT doesn't repeat `(Fr)` because `(France)` is already the region
  // Conversely, `(Europe)` with NO language tag in Redump usually means English-only Europe release (not multi-lang!)
  if (langs.size === 0 && regionKey === 'europe') {
    langs.add('EN');
  }

  const langArray = Array.from(langs);
  let languageTier: 'multi' | 'single' | 'unknown' = 'unknown';
  if (langArray.length >= 2 || explicitLangTagCount >= 2) {
    languageTier = 'multi';
  } else if (langArray.length === 1) {
    languageTier = 'single';
  }

  return {
    regionLabel: regionLabel || (region !== 'Unknown' ? region : ''),
    region,
    languages: langArray,
    languageTier,
  };
}

export function parseClrMameProDat(datText: string): ParsedDatGame[] {
  const results: ParsedDatGame[] = [];
  const lines = datText.split(/\r?\n/);

  let inGame = false;
  let depth = 0;
  let name = '';
  let region = '';
  let language = '';
  let serial = '';
  let publisher = '';
  let developer = '';
  let releaseYear: number | null = null;

  const dedupe = new Set<string>();

  function flushGame() {
    if (!name) return;

    const cleanTitle = normalizeCleanTitle(name);
    const { regionLabel, region: parsedRegion, languages, languageTier } = parseLanguagesAndRegion(
      name,
      region,
      language
    );

    const discMatch = name.match(/\(Disc\s+(\d+)\)/i);
    const discNumber = discMatch ? Number(discMatch[1]) : null;
    const lowerName = name.toLowerCase();
    const isDemo =
      /\(demo\b/i.test(name) ||
      /^s[cl]ed-/i.test(serial) ||
      /\bdemo\s+disc\b/i.test(lowerName);
    const isBonus =
      /\(bonus\b/i.test(name) ||
      /\bbonus\s+(disc|dvd)\b/i.test(lowerName) ||
      /\bmaking\s+of\b/i.test(lowerName) ||
      /\bsoundtrack\b/i.test(lowerName);
    const isUnlicensed =
      /\(unl\)/i.test(name) ||
      /\(pirate\)/i.test(name) ||
      /\baction replay\b/i.test(lowerName) ||
      /\bgamesh[ao]rk\b/i.test(lowerName);

    const normalizedSerial = serial.trim().toUpperCase();
    const shortCode = extractShortCode(normalizedSerial);

    // Deduplicate identical entries (e.g., .z64/.v64 or duplicate serial revisions with same fullName+serial)
    const key = `${normalizedSerial}|${name}`;
    if (dedupe.has(key)) return;
    dedupe.add(key);

    results.push({
      serial: normalizedSerial,
      shortCode,
      fullName: name,
      cleanTitle,
      regionLabel,
      region: parsedRegion,
      languages,
      languageTier,
      discNumber,
      isDemo,
      isBonus,
      isUnlicensed,
      releaseYear,
      publisher,
      developer,
    });
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!inGame) {
      if (line.startsWith('game (')) {
        inGame = true;
        depth = 1;
        name = '';
        region = '';
        language = '';
        serial = '';
        publisher = '';
        developer = '';
        releaseYear = null;
      }
      continue;
    }

    // Track parentheses depth (skipping quoted strings)
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (!inQuotes) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
      }
    }

    if (depth <= 0) {
      flushGame();
      inGame = false;
      continue;
    }

    // Extract top-level fields (or rom serial fallback)
    if (line.startsWith('name "') && !name) {
      const m = line.match(/^name\s+"([^"]+)"/);
      if (m) name = m[1];
    } else if (line.startsWith('region "')) {
      const m = line.match(/^region\s+"([^"]+)"/);
      if (m) region = m[1];
    } else if (line.startsWith('language "')) {
      const m = line.match(/^language\s+"([^"]+)"/);
      if (m) language = m[1];
    } else if (line.startsWith('serial "')) {
      const m = line.match(/^serial\s+"([^"]+)"/);
      if (m && !serial) serial = m[1];
    } else if (line.startsWith('publisher "')) {
      const m = line.match(/^publisher\s+"([^"]+)"/);
      if (m) publisher = m[1];
    } else if (line.startsWith('developer "')) {
      const m = line.match(/^developer\s+"([^"]+)"/);
      if (m) developer = m[1];
    } else if (line.startsWith('releaseyear ')) {
      const m = line.match(/^releaseyear\s+(\d{4})/);
      if (m) releaseYear = Number(m[1]);
    } else if (!serial && line.includes('serial "')) {
      const m = line.match(/serial\s+"([^"]+)"/);
      if (m) serial = m[1];
    }
  }

  return results;
}

export async function syncPreservationPlatform(platformId: string): Promise<{
  platformId: string;
  source: string;
  entryCount: number;
}> {
  const cfg = PRESERVATION_SOURCES.find((s) => s.platformId === platformId);
  if (!cfg) {
    throw new Error(`Geen Redump/No-Intro bron beschikbaar voor platform "${platformId}".`);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30000);
  let text = '';
  try {
    const resp = await fetch(cfg.url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'CollectoHub/1.0 (Retro Game Catalog Sync)' },
    });
    if (!resp.ok) {
      throw new Error(`Download mislukt voor ${platformId} (HTTP ${resp.status}).`);
    }
    text = await resp.text();
  } finally {
    clearTimeout(timer);
  }

  const parsed = parseClrMameProDat(text);
  const db = getDb();

  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM preservation_releases WHERE platform_id = ?').run(platformId);

    const insert = db.prepare(`
      INSERT INTO preservation_releases (
        source, platform_id, serial, short_code, full_name, clean_title,
        region_label, region, languages_json, language_tier, disc_number,
        is_demo, is_bonus, is_unlicensed, release_year, publisher, developer
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const g of parsed) {
      insert.run(
        cfg.source,
        platformId,
        g.serial,
        g.shortCode,
        g.fullName,
        g.cleanTitle,
        g.regionLabel,
        g.region,
        JSON.stringify(g.languages),
        g.languageTier,
        g.discNumber,
        g.isDemo ? 1 : 0,
        g.isBonus ? 1 : 0,
        g.isUnlicensed ? 1 : 0,
        g.releaseYear,
        g.publisher,
        g.developer
      );
    }

    db.prepare(
      `INSERT INTO preservation_sync_status (platform_id, source, entry_count, synced_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(platform_id) DO UPDATE SET
         source = excluded.source,
         entry_count = excluded.entry_count,
         synced_at = datetime('now')`
    ).run(platformId, cfg.source, parsed.length);

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { platformId, source: cfg.source, entryCount: parsed.length };
}

export function getPreservationSyncStatuses(): PreservationSyncStatus[] {
  const db = getDb();
  const platforms = db
    .prepare('SELECT id, name FROM platforms ORDER BY id')
    .all() as Array<{ id: string; name: string }>;
  const nameMap = new Map(platforms.map((p) => [p.id, p.name]));

  const syncedRows = db
    .prepare('SELECT * FROM preservation_sync_status')
    .all() as Array<Record<string, unknown>>;
  const syncedMap = new Map(syncedRows.map((r) => [String(r.platform_id), r]));

  return PRESERVATION_SOURCES.map((cfg) => {
    const row = syncedMap.get(cfg.platformId);
    return {
      platformId: cfg.platformId,
      platformName: nameMap.get(cfg.platformId) || cfg.platformId,
      source: cfg.source,
      available: true,
      entryCount: row ? Number(row.entry_count) : 0,
      syncedAt: row ? String(row.synced_at) : null,
    };
  });
}

export function formatLanguageSummary(
  languages: LanguageCode[],
  tier: 'multi' | 'single' | 'unknown'
): string {
  if (languages.length === 0) return 'Onbekend';
  if (tier === 'multi' || languages.length >= 2) {
    return `Multi-${languages.length} (${languages.join(', ')})`;
  }
  return `Single-lang (${languages[0]})`;
}

export function queryPreservationReleases(
  rawQuery: string,
  platformFilter?: string
): PreservationRelease[] {
  const db = getDb();
  const q = rawQuery.trim();
  if (!q) return [];

  const upper = q.toUpperCase().replace(/[_\s]+/g, '-');
  const shortCode = extractShortCode(upper);
  const likeTerm = `%${q}%`;

  const params: Array<string> = [];
  let where = `(
    UPPER(serial) = ?
    OR UPPER(short_code) = ?
    OR UPPER(serial) LIKE ?
    OR clean_title LIKE ?
    OR full_name LIKE ?
  )`;
  params.push(upper, shortCode || upper, `${upper}%`, likeTerm, likeTerm);

  if (platformFilter) {
    where = `platform_id = ? AND ${where}`;
    params.unshift(platformFilter);
  }

  const rows = db
    .prepare(
      `SELECT * FROM preservation_releases
       WHERE ${where}
       ORDER BY
         is_unlicensed ASC,
         CASE
           WHEN UPPER(serial) = ? THEN 0
           WHEN UPPER(short_code) = ? THEN 1
           ELSE 2
         END,
         is_demo ASC,
         is_bonus ASC,
         CASE WHEN disc_number IS NULL THEN 0 ELSE disc_number END ASC,
         clean_title ASC
       LIMIT 24`
    )
    .all(...params, upper, shortCode || upper) as Array<Record<string, unknown>>;

  // Deduplicate by (platform_id, serial, full_name) and hydrate sibling disc counts & bonus/demo hints
  const siblingStmt = db.prepare(`
    SELECT serial, disc_number, full_name, is_demo, is_bonus
    FROM preservation_releases
    WHERE platform_id = ? AND clean_title = ? AND is_unlicensed = 0
    ORDER BY disc_number ASC, serial ASC
    LIMIT 40
  `);

  const seenKeys = new Set<string>();
  const hydrated: PreservationRelease[] = [];

  for (const r of rows) {
    const serial = String(r.serial || '');
    const fullName = String(r.full_name);
    const dedupeKey = `${r.platform_id}|${serial}|${r.region_label}|${r.disc_number}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    let languages: LanguageCode[] = [];
    try {
      languages = JSON.parse(String(r.languages_json || '[]'));
    } catch {
      languages = [];
    }
    const languageTier = String(r.language_tier || 'unknown') as 'multi' | 'single' | 'unknown';

    // Look up sibling discs & related bonus/demo discs for the same game on this platform
    const siblings = siblingStmt.all(
      String(r.platform_id),
      String(r.clean_title)
    ) as Array<Record<string, unknown>>;

    const regionLabel = String(r.region_label || '');
    const sameRegionDiscs = siblings.filter(
      (s) =>
        !s.is_demo &&
        !s.is_bonus &&
        s.disc_number !== null &&
        (regionLabel === '' || String(s.full_name).toLowerCase().includes(`(${regionLabel.toLowerCase()}`))
    );

    const uniqueDiscNums = new Map<number, { serial: string; discNumber: number; fullName: string }>();
    for (const s of sameRegionDiscs) {
      const dn = Number(s.disc_number);
      if (!uniqueDiscNums.has(dn)) {
        uniqueDiscNums.set(dn, {
          serial: String(s.serial || ''),
          discNumber: dn,
          fullName: String(s.full_name),
        });
      }
    }

    const relatedBonusOrDemo: Array<{ serial: string; fullName: string; kind: 'demo' | 'bonus' }> = [];
    const seenBonus = new Set<string>();
    for (const s of siblings) {
      if (!s.is_demo && !s.is_bonus) continue;
      const fn = String(s.full_name);
      if (seenBonus.has(fn)) continue;
      seenBonus.add(fn);
      relatedBonusOrDemo.push({
        serial: String(s.serial || ''),
        fullName: fn,
        kind: s.is_bonus ? 'bonus' : 'demo',
      });
    }

    const discNumber = r.disc_number === null ? null : Number(r.disc_number);
    const totalDiscs = Math.max(1, uniqueDiscNums.size, discNumber || 1);

    hydrated.push({
      id: Number(r.id),
      source: String(r.source),
      platformId: String(r.platform_id),
      serial,
      shortCode: String(r.short_code || ''),
      fullName,
      cleanTitle: String(r.clean_title),
      regionLabel,
      region: String(r.region || 'Unknown') as RegionCode,
      languages,
      languageTier,
      languageSummary: formatLanguageSummary(languages, languageTier),
      discNumber,
      totalDiscs,
      siblingDiscs: Array.from(uniqueDiscNums.values()).sort((a, b) => a.discNumber - b.discNumber),
      relatedBonusOrDemo: relatedBonusOrDemo.slice(0, 6),
      isDemo: Boolean(r.is_demo),
      isBonus: Boolean(r.is_bonus),
      releaseYear: r.release_year === null ? null : Number(r.release_year),
      publisher: String(r.publisher || ''),
      developer: String(r.developer || ''),
    });

    if (hydrated.length >= 12) break;
  }

  return hydrated;
}

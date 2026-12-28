import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../db/database.js';
import { COVERS_DIR, ensureDataDirectories } from '../config.js';
import { normalizeSerial, parseProductId } from './serialParser.js';
import { parseBarcode } from './barcodeParser.js';
import { resolveLibretroCoverUrl } from './coverResolver.js';
import {
  formatLanguageSummary,
  queryPreservationReleases,
} from './preservationSync.js';
import type {
  CatalogEntry,
  ComponentTemplate,
  LanguageCode,
  LookupResult,
  ParsedBarcodeInfo,
  PreBuyVerdict,
  PreservationRelease,
  RegionCode,
} from '../../../shared/types.js';

export function mapCatalogRow(row: Record<string, unknown>): CatalogEntry {
  let discLanguages: LanguageCode[] = ['EN'];
  let expectedComponents: ComponentTemplate[] = [];
  try {
    discLanguages = JSON.parse(String(row.disc_languages_json || '["EN"]'));
  } catch {
    discLanguages = ['EN'];
  }
  try {
    expectedComponents = JSON.parse(String(row.expected_components_json || '[]'));
  } catch {
    expectedComponents = [];
  }

  return {
    id: Number(row.id),
    productId: String(row.product_id),
    barcode: String(row.barcode || ''),
    title: String(row.title),
    platformId: String(row.platform_id),
    region: String(row.region || 'PAL') as RegionCode,
    releaseYear: row.release_year === null ? null : Number(row.release_year),
    publisher: String(row.publisher || ''),
    developer: String(row.developer || ''),
    genre: String(row.genre || ''),
    discLanguages,
    boxLanguage: String(row.box_language || 'EN') as LanguageCode,
    manualLanguage: String(row.manual_language || 'EN') as LanguageCode,
    expectedComponents,
    coverUrl: String(row.cover_url || ''),
    estimatedLooseEur: row.estimated_loose_eur === null ? null : Number(row.estimated_loose_eur),
    estimatedCibEur: row.estimated_cib_eur === null ? null : Number(row.estimated_cib_eur),
    estimatedNewEur: row.estimated_new_eur === null ? null : Number(row.estimated_new_eur),
    priceUpdatedAt: row.price_updated_at ? String(row.price_updated_at) : null,
    priceSource: String(row.price_source || ''),
    notes: String(row.notes || ''),
  };
}

function getSetting(key: string): string {
  const db = getDb();
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value || '';
}

function buildExternalLinks(
  query: string,
  titleHint?: string,
  platformId?: string | null,
  platformName?: string | null,
  serialHint?: string,
  barcodeInfo?: ParsedBarcodeInfo | null
) {
  const searchTerm = encodeURIComponent(
    [titleHint || query, platformName || ''].filter(Boolean).join(' ')
  );
  const titleOnly = encodeURIComponent(titleHint || query);
  const serialOrQuery = encodeURIComponent(serialHint || titleHint || query);

  const links: LookupResult['externalLinks'] = [];

  if (barcodeInfo) {
    const code = encodeURIComponent(barcodeInfo.ean13);
    links.push(
      {
        label: `PriceCharting (EAN ${barcodeInfo.ean13})`,
        url: `https://www.pricecharting.com/search-products?q=${code}&type=prices`,
        kind: 'price',
      },
      {
        label: 'eBay Sold (Barcode)',
        url: `https://www.ebay.nl/sch/i.html?_nkw=${code}&LH_Complete=1&LH_Sold=1`,
        kind: 'price',
      },
      {
        label: 'Google (Exacte Barcode)',
        url: `https://www.google.com/search?q=%22${code}%22`,
        kind: 'box',
      }
    );
  }

  links.push(
    {
      label: 'Redump (Disc Talen & Serial)',
      url: `http://redump.org/discs/quicksearch/${serialOrQuery}/`,
      kind: 'database',
    },
    {
      label: 'MobyGames (Doos-inhoud & Releases)',
      url: `https://www.mobygames.com/search/?q=${titleOnly}&type=game`,
      kind: 'box',
    },
    {
      label: 'RetroPlace (Edities & Scans)',
      url: `https://www.retroplace.com/en/games?q=${titleOnly}`,
      kind: 'box',
    }
  );

  if (platformId === 'ps1' || platformId === 'ps2' || platformId === 'psp') {
    links.splice(barcodeInfo ? 4 : 1, 0, {
      label: 'PSXDataCenter (Scans & Inhoud)',
      url: `https://www.google.com/search?q=site%3Apsxdatacenter.com+${serialOrQuery}`,
      kind: 'box',
    });
  } else if (platformId && ['gc', 'wii', 'wiiu', 'nds', '3ds', 'switch', 'ps3'].includes(platformId)) {
    const tdbSection =
      platformId === 'gc' || platformId === 'wii'
        ? 'Wii'
        : platformId === 'wiiu'
        ? 'WiiU'
        : platformId === 'ps3'
        ? 'PS3'
        : platformId === 'switch'
        ? 'Switch'
        : platformId === '3ds'
        ? '3DS'
        : 'DS';
    links.splice(barcodeInfo ? 4 : 1, 0, {
      label: `GameTDB (${tdbSection} Covers & Talen)`,
      url: `https://www.gametdb.com/${tdbSection}/Search?title=${titleOnly}`,
      kind: 'box',
    });
  }

  if (!barcodeInfo) {
    links.push(
      {
        label: 'PriceCharting (Richtprijzen)',
        url: `https://www.pricecharting.com/search-products?q=${searchTerm}&type=prices`,
        kind: 'price',
      },
      {
        label: 'eBay Verkocht (EU)',
        url: `https://www.ebay.nl/sch/i.html?_nkw=${searchTerm}&LH_Complete=1&LH_Sold=1`,
        kind: 'price',
      }
    );
  }

  links.push({
    label: 'Vinted',
    url: `https://www.vinted.be/catalog?search_text=${searchTerm}`,
    kind: 'marketplace',
  });

  return links;
}

function buildPreBuyVerdict(
  targetLanguage: LanguageCode,
  preservationMatches: PreservationRelease[],
  catalogMatches: CatalogEntry[]
): PreBuyVerdict | null {
  const topPres = preservationMatches[0];
  const topCat = catalogMatches[0];

  if (!topPres && !topCat) return null;

  const langs: LanguageCode[] = topPres
    ? topPres.languages
    : topCat
    ? topCat.discLanguages
    : [];

  const tier: 'multi' | 'single' | 'unknown' = topPres
    ? topPres.languageTier
    : langs.length >= 2
    ? 'multi'
    : langs.length === 1
    ? 'single'
    : 'unknown';

  const languageBadge = formatLanguageSummary(langs, tier);
  const discCountFromCatalog = topCat
    ? Math.max(1, topCat.expectedComponents.filter((c) => c.category === 'media').length)
    : 1;
  const discCount = Math.max(topPres?.totalDiscs || 1, discCountFromCatalog);

  const bonusOrDemoNotes: string[] = [];
  if (topPres && topPres.relatedBonusOrDemo.length > 0) {
    for (const rel of topPres.relatedBonusOrDemo.slice(0, 3)) {
      bonusOrDemoNotes.push(
        `${rel.kind === 'bonus' ? 'Bonus-disc' : 'Demo-disc'} bekend in ${topPres.source}: ${rel.fullName}${
          rel.serial ? ` (${rel.serial})` : ''
        }`
      );
    }
  }
  if (topCat) {
    const extras = topCat.expectedComponents.filter(
      (c) =>
        c.category === 'insert' ||
        /demo|bonus|kaart|map|soundtrack|artbook|poster/i.test(c.name)
    );
    for (const ex of extras) {
      if (!bonusOrDemoNotes.some((n) => n.toLowerCase().includes(ex.name.toLowerCase()))) {
        bonusOrDemoNotes.push(
          `Catalogus-extra: ${ex.name}${ex.requiredForCib ? ' (vereist voor CIB!)' : ' (optionele / eerste-druk extra)'}`
        );
      }
    }
    if (topCat.notes && /demo|bonus|kaart|map|eerste druk|limited/i.test(topCat.notes)) {
      bonusOrDemoNotes.push(topCat.notes);
    }
  }

  const target = targetLanguage === 'NONE' || targetLanguage === 'MULTI' ? 'EN' : targetLanguage;
  const hasTarget = langs.includes(target);
  const sourceLabel = topPres
    ? `${topPres.source}${topPres.serial ? ` · ${topPres.serial}` : ''}`
    : `Lokale Catalogus · ${topCat!.productId}`;

  if (langs.length === 0) {
    return {
      status: 'check',
      targetLanguage: target,
      headline: 'Talen niet expliciet geverifieerd in database',
      detail:
        'Controleer de achterkant van het doosje of klik op Redump / PSXDataCenter om de exacte disc-talen te verifiëren vóór aankoop.',
      languageBadge: 'Talen controleren',
      discCount,
      hasBonusOrDemoHint: bonusOrDemoNotes.length > 0,
      bonusOrDemoNotes,
      sourceLabel,
    };
  }

  if (hasTarget) {
    return {
      status: 'safe',
      targetLanguage: target,
      headline: `${languageBadge} — ${target} staat effectief op de disc/cartridge`,
      detail:
        tier === 'multi'
          ? `Veilig om te kopen voor het spel zelf, ook met een anderstalige doos/cover (bv. FR of DE). Voor een Purist ${target}-set kun je later enkel de cover/handleiding upgraden.`
          : `Deze release bevat ${target}. Controleer vóór aankoop enkel of het aantal discs (${discCount}) en eventuele extra's compleet zijn.`,
      languageBadge,
      discCount,
      hasBonusOrDemoHint: bonusOrDemoNotes.length > 0,
      bonusOrDemoNotes,
      sourceLabel,
    };
  }

  return {
    status: 'warning',
    targetLanguage: target,
    headline: `Let op: ${languageBadge} — géén ${target} op deze disc/cartridge!`,
    detail: `Volgens ${sourceLabel} bevat deze specifieke uitgave enkel ${langs.join(
      ', '
    )}. Koop deze versie niet als je de game in het ${target} wilt spelen — kijk hieronder naar een andere regionale serial.`,
    languageBadge,
    discCount,
    hasBonusOrDemoHint: bonusOrDemoNotes.length > 0,
    bonusOrDemoNotes,
    sourceLabel,
  };
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 4000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': 'CollectoHub/1.0 (Self-Hosted Retro Game Catalog)',
        ...(init?.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function cleanBarcodeProductTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\b(sony|nintendo|playstation|ps1|ps2|ps3|psx|psp|gamecube|wii u|wii|switch|snes|nes|n64|gba|nds|3ds|pal|ntsc|eur|uk|fr|de|nl|video game|jeu video|spiel|sealed|new|platinum|classics|edition)\b/gi, ' ')
    .replace(/[\(\[\-–—|]+.*$/g, (m) => (m.length > 26 ? '' : m))
    .replace(/\s+/g, ' ')
    .trim();
}

async function lookupBarcodeOnline(barcodeInfo: ParsedBarcodeInfo): Promise<{
  title: string;
  brand?: string;
  description?: string;
  imageUrl?: string;
  source: string;
} | null> {
  // 1. PriceCharting API by UPC if user configured token
  const pcToken = getSetting('pricecharting_token');
  if (pcToken) {
    try {
      const code = barcodeInfo.upc12 || barcodeInfo.ean13;
      const resp = await fetchWithTimeout(
        `https://www.pricecharting.com/api/product?t=${encodeURIComponent(pcToken)}&upc=${encodeURIComponent(code)}`,
        undefined,
        4000
      );
      if (resp.ok) {
        const data = (await resp.json()) as Record<string, unknown>;
        if (data.status === 'success' && data['product-name']) {
          return {
            title: String(data['product-name']),
            brand: data['console-name'] ? String(data['console-name']) : undefined,
            source: 'PriceCharting UPC API',
          };
        }
      }
    } catch {
      // fall through
    }
  }

  // 2. Free UPCitemdb Trial API (no API key needed)
  for (const candidateCode of [barcodeInfo.ean13, barcodeInfo.upc12].filter(Boolean) as string[]) {
    try {
      const resp = await fetchWithTimeout(
        `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(candidateCode)}`,
        undefined,
        4000
      );
      if (!resp.ok) continue;
      const data = (await resp.json()) as {
        items?: Array<{
          title?: string;
          brand?: string;
          description?: string;
          images?: string[];
        }>;
      };
      const first = data.items?.[0];
      if (first?.title) {
        return {
          title: first.title,
          brand: first.brand,
          description: first.description,
          imageUrl: first.images?.[0],
          source: 'UPCitemdb',
        };
      }
    } catch {
      // ignore offline/rate limit
    }
  }

  return null;
}

async function searchWikipediaCandidates(query: string, platformGuess: string | null) {
  try {
    const q = encodeURIComponent(`${query} video game`);
    const resp = await fetchWithTimeout(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${q}&gsrlimit=4&prop=pageimages|extracts&exintro=1&explaintext=1&exsentences=2&piprop=thumbnail&pithumbsize=420&format=json`,
      undefined,
      3500
    );
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            extract?: string;
            thumbnail?: { source?: string };
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages || {});
    return pages
      .filter((p) => p.title && p.thumbnail?.source)
      .slice(0, 3)
      .map((p) => {
        const yearMatch = (p.extract || '').match(/\b(19[789]\d|20[012]\d)\b/);
        return {
          title: String(p.title).replace(/\s*\(video game\)$/i, ''),
          platformId: platformGuess,
          releaseYear: yearMatch ? Number(yearMatch[1]) : null,
          coverUrl: p.thumbnail?.source || '',
          source: 'Wikipedia / Wikimedia',
          description: p.extract || '',
        };
      });
  } catch {
    return [];
  }
}

async function searchIgdbCandidates(query: string, platformGuess: string | null) {
  const clientId = getSetting('igdb_client_id');
  const clientSecret = getSetting('igdb_client_secret');
  if (!clientId || !clientSecret) return [];

  try {
    const tokenResp = await fetchWithTimeout(
      `https://id.twitch.tv/oauth2/token?client_id=${encodeURIComponent(clientId)}&client_secret=${encodeURIComponent(clientSecret)}&grant_type=client_credentials`,
      { method: 'POST' },
      4000
    );
    if (!tokenResp.ok) return [];
    const tokenData = (await tokenResp.json()) as { access_token?: string };
    if (!tokenData.access_token) return [];

    const safeQuery = query.replace(/"/g, '');
    const igdbResp = await fetchWithTimeout(
      'https://api.igdb.com/v4/games',
      {
        method: 'POST',
        headers: {
          'Client-ID': clientId,
          Authorization: `Bearer ${tokenData.access_token}`,
          'Content-Type': 'text/plain',
        },
        body: `search "${safeQuery}"; fields name,first_release_date,cover.image_id,summary; limit 5;`,
      },
      4500
    );
    if (!igdbResp.ok) return [];
    const games = (await igdbResp.json()) as Array<{
      name: string;
      first_release_date?: number;
      cover?: { image_id?: string };
      summary?: string;
    }>;

    return games.map((g) => ({
      title: g.name,
      platformId: platformGuess,
      releaseYear: g.first_release_date
        ? new Date(g.first_release_date * 1000).getUTCFullYear()
        : null,
      coverUrl: g.cover?.image_id
        ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${g.cover.image_id}.jpg`
        : '',
      source: 'IGDB',
      description: g.summary ? g.summary.slice(0, 180) : '',
    }));
  } catch {
    return [];
  }
}

export async function lookupPriceCharting(query: string): Promise<{
  looseEur: number | null;
  cibEur: number | null;
  newEur: number | null;
  productName?: string;
} | null> {
  const token = getSetting('pricecharting_token');
  if (!token) return null;
  try {
    const barcode = parseBarcode(query);
    const param = barcode
      ? `upc=${encodeURIComponent(barcode.upc12 || barcode.ean13)}`
      : `q=${encodeURIComponent(query)}`;
    const resp = await fetchWithTimeout(
      `https://www.pricecharting.com/api/product?t=${encodeURIComponent(token)}&${param}`,
      undefined,
      4500
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as Record<string, unknown>;
    if (data.status !== 'success') return null;
    const toEur = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? Math.round((n / 100) * 0.92 * 100) / 100 : null;
    };
    return {
      looseEur: toEur(data['loose-price']),
      cibEur: toEur(data['cib-price']),
      newEur: toEur(data['new-price']),
      productName: data['product-name'] ? String(data['product-name']) : undefined,
    };
  } catch {
    return null;
  }
}

export async function performLookup(
  rawQuery: string,
  platformFilter?: string,
  targetLanguage: LanguageCode = 'EN'
): Promise<LookupResult> {
  const query = rawQuery.trim();
  const barcodeInfo = parseBarcode(query);
  const parsed = barcodeInfo
    ? {
        normalizedId: '',
        recognized: false,
        platformId: barcodeInfo.platformIdHint,
        platformGuessName: barcodeInfo.publisherHint,
        region: (barcodeInfo.probableLanguage === 'JP' ? 'NTSC-J' : 'PAL') as RegionCode,
        countryCode: null,
        countryLabel: barcodeInfo.countryHint,
        probableBoxLanguage: barcodeInfo.probableLanguage || 'EN',
        probableDiscLanguages: [barcodeInfo.probableLanguage || 'EN'],
        notes: barcodeInfo.notes,
      }
    : parseProductId(query);

  const db = getDb();

  let barcodeProductMatch: LookupResult['barcodeProductMatch'] = null;
  let effectiveSearchTerm = query;

  // 1. Check local catalog_entries (by barcode first if numeric barcode, otherwise product_id / title)
  let catalogRows: Array<Record<string, unknown>> = [];
  if (barcodeInfo) {
    catalogRows = db
      .prepare(
        `SELECT * FROM catalog_entries
         WHERE barcode = ? OR (? IS NOT NULL AND barcode = ?)
         LIMIT 10`
      )
      .all(barcodeInfo.ean13, barcodeInfo.upc12, barcodeInfo.upc12) as Array<Record<string, unknown>>;

    // Also check if user already saved an item with this barcode in their own collection
    if (catalogRows.length === 0) {
      barcodeProductMatch = await lookupBarcodeOnline(barcodeInfo);
      if (barcodeProductMatch?.title) {
        const cleanedTitle = cleanBarcodeProductTitle(barcodeProductMatch.title);
        if (cleanedTitle.length >= 2) {
          effectiveSearchTerm = cleanedTitle;
          catalogRows = db
            .prepare(`SELECT * FROM catalog_entries WHERE title LIKE ? LIMIT 10`)
            .all(`%${cleanedTitle}%`) as Array<Record<string, unknown>>;
        }
      }
    } else {
      effectiveSearchTerm = String(catalogRows[0].title);
    }
  } else {
    const normalizedQuery = normalizeSerial(query);
    const likeTerm = `%${query}%`;
    const likeNorm = `%${normalizedQuery}%`;

    catalogRows = (
      platformFilter
        ? db
            .prepare(
              `SELECT * FROM catalog_entries
               WHERE platform_id = ?
                 AND (UPPER(product_id) = ? OR UPPER(product_id) LIKE ? OR title LIKE ?)
               ORDER BY
                 CASE WHEN UPPER(product_id) = ? THEN 0 ELSE 1 END,
                 title ASC
               LIMIT 15`
            )
            .all(platformFilter, normalizedQuery, likeNorm, likeTerm, normalizedQuery)
        : db
            .prepare(
              `SELECT * FROM catalog_entries
               WHERE UPPER(product_id) = ? OR UPPER(product_id) LIKE ? OR title LIKE ?
               ORDER BY
                 CASE WHEN UPPER(product_id) = ? THEN 0 ELSE 1 END,
                 title ASC
               LIMIT 15`
            )
            .all(normalizedQuery, likeNorm, likeTerm, normalizedQuery)
    ) as Array<Record<string, unknown>>;
  }

  const catalogMatches = catalogRows.map(mapCatalogRow);

  // 2. Query synced Redump / No-Intro preservation releases (using resolved title if barcode matched!)
  const presQuery = barcodeInfo && effectiveSearchTerm === query ? '' : effectiveSearchTerm;
  const preservationMatches = presQuery
    ? queryPreservationReleases(presQuery, platformFilter || barcodeInfo?.platformIdHint || undefined)
    : [];
  const presCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM preservation_releases')
    .get() as { cnt: number };
  const preservationSyncedCount = Number(presCountRow?.cnt || 0);

  const preBuyVerdict = buildPreBuyVerdict(targetLanguage, preservationMatches, catalogMatches);

  const titleHint =
    catalogMatches[0]?.title ||
    preservationMatches[0]?.cleanTitle ||
    (barcodeProductMatch?.title ? cleanBarcodeProductTitle(barcodeProductMatch.title) : '') ||
    (!parsed.recognized && !barcodeInfo ? query : '');
  const detectedPlatformId =
    platformFilter ||
    catalogMatches[0]?.platformId ||
    preservationMatches[0]?.platformId ||
    parsed.platformId;
  const serialHint =
    preservationMatches[0]?.serial ||
    catalogMatches[0]?.productId ||
    (parsed.recognized ? parsed.normalizedId : undefined);

  const searchTermForOnline = titleHint || (barcodeInfo ? '' : query);
  const cleanTitleHint = searchTermForOnline.replace(/\s*\([^)]*\)\s*/g, ' ').trim();

  const [igdbResults, wikiResults, directLibretroCover] = await Promise.all([
    searchTermForOnline.length >= 2
      ? searchIgdbCandidates(searchTermForOnline, detectedPlatformId)
      : Promise.resolve([]),
    searchTermForOnline.length >= 2
      ? searchWikipediaCandidates(searchTermForOnline, detectedPlatformId)
      : Promise.resolve([]),
    detectedPlatformId && cleanTitleHint.length >= 2
      ? resolveLibretroCoverUrl(
          detectedPlatformId,
          preservationMatches[0]?.fullName || cleanTitleHint,
          cleanTitleHint
        )
      : Promise.resolve(''),
  ]);

  // Resolve real boxart for top preservation matches & catalog entries without cover
  await Promise.all([
    ...preservationMatches.slice(0, 5).map(async (rel) => {
      const siblingNames = rel.siblingDiscs.map((s) => s.fullName);
      const url = await resolveLibretroCoverUrl(
        rel.platformId,
        rel.fullName,
        rel.cleanTitle,
        siblingNames
      );
      if (url) rel.coverUrl = url;
    }),
    ...catalogMatches.slice(0, 5).map(async (cat) => {
      if (cat.coverUrl) return;
      const cleanCatTitle = cat.title.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
      const url = await resolveLibretroCoverUrl(cat.platformId, cleanCatTitle, cleanCatTitle);
      if (url) cat.coverUrl = url;
    }),
  ]);

  const onlineCandidates = [...igdbResults, ...wikiResults];
  if (
    directLibretroCover &&
    !onlineCandidates.some((c) => c.coverUrl === directLibretroCover)
  ) {
    onlineCandidates.unshift({
      title: cleanTitleHint || searchTermForOnline,
      platformId: detectedPlatformId,
      releaseYear: preservationMatches[0]?.releaseYear ?? catalogMatches[0]?.releaseYear ?? null,
      coverUrl: directLibretroCover,
      source: 'Libretro Boxart',
      description: 'Officiële hoge-resolutie retro boxart (automatisch gecachet bij toevoegen).',
    });
  }

  if (barcodeProductMatch?.imageUrl && !onlineCandidates.some((c) => c.coverUrl === barcodeProductMatch?.imageUrl)) {
    onlineCandidates.unshift({
      title: barcodeProductMatch.title,
      platformId: detectedPlatformId,
      releaseYear: null,
      coverUrl: barcodeProductMatch.imageUrl || '',
      source: barcodeProductMatch.source,
      description: barcodeProductMatch.description || '',
    });
  }

  if (catalogMatches.length > 0 && !catalogMatches[0].coverUrl && onlineCandidates[0]?.coverUrl) {
    catalogMatches[0].coverUrl = onlineCandidates[0].coverUrl;
  }

  return {
    query,
    parsed,
    barcodeInfo,
    barcodeProductMatch,
    preBuyVerdict,
    preservationMatches,
    preservationSyncedCount,
    catalogMatches,
    onlineCandidates,
    externalLinks: buildExternalLinks(
      query,
      titleHint || undefined,
      detectedPlatformId,
      parsed.platformGuessName,
      serialHint,
      barcodeInfo
    ),
  };
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function cacheRemoteCover(rawUrl: string): Promise<string> {
  if (!isSafeExternalUrl(rawUrl)) {
    throw new Error('Ongeldige of niet-toegestane afbeelding-URL.');
  }

  ensureDataDirectories();
  const resp = await fetchWithTimeout(rawUrl, undefined, 8000);
  if (!resp.ok) {
    throw new Error(`Kon afbeelding niet downloaden (HTTP ${resp.status}).`);
  }

  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.startsWith('image/')) {
    throw new Error('De URL verwijst niet naar een geldige afbeelding.');
  }

  const arrayBuffer = await resp.arrayBuffer();
  if (arrayBuffer.byteLength > 6 * 1024 * 1024) {
    throw new Error('Afbeelding is groter dan 6 MB.');
  }

  let ext = '.jpg';
  if (contentType.includes('png')) ext = '.png';
  else if (contentType.includes('webp')) ext = '.webp';
  else if (contentType.includes('gif')) ext = '.gif';

  const hash = crypto.createHash('sha256').update(Buffer.from(arrayBuffer)).digest('hex').slice(0, 24);
  const filename = `${hash}${ext}`;
  const fullPath = path.join(COVERS_DIR, filename);
  fs.writeFileSync(fullPath, Buffer.from(arrayBuffer));

  return `/api/covers/${filename}`;
}

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb } from '../db/database.js';
import { COVERS_DIR, ensureDataDirectories } from '../config.js';
import { normalizeSerial, parseProductId } from './serialParser.js';
import type {
  CatalogEntry,
  ComponentTemplate,
  LanguageCode,
  LookupResult,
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

function buildExternalLinks(query: string, titleHint?: string, platformName?: string | null) {
  const searchTerm = encodeURIComponent(
    [titleHint || query, platformName || ''].filter(Boolean).join(' ')
  );
  const rawQuery = encodeURIComponent(query);

  return [
    {
      label: 'PriceCharting (Richtprijzen)',
      url: `https://www.pricecharting.com/search-products?q=${searchTerm}&type=prices`,
      kind: 'price' as const,
    },
    {
      label: 'eBay Verkocht (EU)',
      url: `https://www.ebay.nl/sch/i.html?_nkw=${searchTerm}&LH_Complete=1&LH_Sold=1`,
      kind: 'price' as const,
    },
    {
      label: 'Vinted',
      url: `https://www.vinted.be/catalog?search_text=${searchTerm}`,
      kind: 'marketplace' as const,
    },
    {
      label: 'RetroPlace / Serial Info',
      url: `https://www.retroplace.com/en/games?q=${rawQuery}`,
      kind: 'database' as const,
    },
  ];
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
    const resp = await fetchWithTimeout(
      `https://www.pricecharting.com/api/product?t=${encodeURIComponent(token)}&q=${encodeURIComponent(query)}`,
      undefined,
      4500
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as Record<string, unknown>;
    if (data.status !== 'success') return null;
    // PriceCharting returns prices in USD pennies; approximate EUR conversion 0.92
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

export async function performLookup(rawQuery: string, platformFilter?: string): Promise<LookupResult> {
  const query = rawQuery.trim();
  const parsed = parseProductId(query);
  const db = getDb();

  const normalizedQuery = normalizeSerial(query);
  const likeTerm = `%${query}%`;
  const likeNorm = `%${normalizedQuery}%`;

  const rows = (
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

  const catalogMatches = rows.map(mapCatalogRow);
  const titleHint = catalogMatches[0]?.title || (!parsed.recognized ? query : '');

  // Run online lookups in parallel (gracefully ignoring failures when offline)
  const searchTermForOnline = titleHint || query;
  const [igdbResults, wikiResults] = await Promise.all([
    searchTermForOnline.length >= 2
      ? searchIgdbCandidates(searchTermForOnline, platformFilter || parsed.platformId)
      : Promise.resolve([]),
    searchTermForOnline.length >= 2
      ? searchWikipediaCandidates(searchTermForOnline, platformFilter || parsed.platformId)
      : Promise.resolve([]),
  ]);

  const onlineCandidates = [...igdbResults, ...wikiResults];

  // Enrich local catalog match cover art preview from online result if local entry has no cover yet
  if (catalogMatches.length > 0 && !catalogMatches[0].coverUrl && onlineCandidates[0]?.coverUrl) {
    catalogMatches[0].coverUrl = onlineCandidates[0].coverUrl;
  }

  return {
    query,
    parsed,
    catalogMatches,
    onlineCandidates,
    externalLinks: buildExternalLinks(
      query,
      catalogMatches[0]?.title || (parsed.recognized ? undefined : query),
      parsed.platformGuessName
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

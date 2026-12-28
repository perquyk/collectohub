const LIBRETRO_THUMB_BASE = 'https://raw.githubusercontent.com/libretro-thumbnails';

export const PLATFORM_THUMB_REPO: Record<string, string> = {
  ps1: 'Sony_-_PlayStation',
  ps2: 'Sony_-_PlayStation_2',
  ps3: 'Sony_-_PlayStation_3',
  psp: 'Sony_-_PlayStation_Portable',
  psvita: 'Sony_-_PlayStation_Vita',
  nes: 'Nintendo_-_Nintendo_Entertainment_System',
  snes: 'Nintendo_-_Super_Nintendo_Entertainment_System',
  n64: 'Nintendo_-_Nintendo_64',
  gc: 'Nintendo_-_GameCube',
  wii: 'Nintendo_-_Wii',
  wiiu: 'Nintendo_-_Wii_U',
  switch: 'Nintendo_-_Nintendo_Switch',
  gb: 'Nintendo_-_Game_Boy',
  gbc: 'Nintendo_-_Game_Boy_Color',
  gba: 'Nintendo_-_Game_Boy_Advance',
  nds: 'Nintendo_-_Nintendo_DS',
  '3ds': 'Nintendo_-_Nintendo_3DS',
  sms: 'Sega_-_Master_System_-_Mark_III',
  md: 'Sega_-_Mega_Drive_-_Genesis',
  saturn: 'Sega_-_Saturn',
  dc: 'Sega_-_Dreamcast',
  xbox: 'Microsoft_-_Xbox',
  x360: 'Microsoft_-_Xbox_360',
};

/**
 * Libretro-thumbnails replaces forbidden filename characters (&*\/:`<>?\|") with `_`.
 */
export function sanitizeLibretroName(name: string): string {
  return name.replace(/[&*\/:`<>?\\|"]/g, '_').trim();
}

export function buildLibretroBoxartUrl(platformId: string, datName: string): string | null {
  const repo = PLATFORM_THUMB_REPO[platformId];
  if (!repo || !datName.trim()) return null;
  const safe = sanitizeLibretroName(datName);
  return `${LIBRETRO_THUMB_BASE}/${repo}/master/Named_Boxarts/${encodeURIComponent(safe)}.png`;
}

// Simple in-memory URL existence cache so repeated lookups are instant
const urlCheckCache = new Map<string, boolean>();

async function checkUrlExists(url: string, timeoutMs = 3000): Promise<boolean> {
  if (urlCheckCache.has(url)) {
    return urlCheckCache.get(url)!;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: 'HEAD',
      signal: controller.signal,
      headers: { 'User-Agent': 'CollectoHub/1.0 (Retro Game Cover Resolver)' },
    });
    const ok = resp.ok;
    urlCheckCache.set(url, ok);
    return ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function generateNameVariants(fullName: string, cleanTitle?: string): string[] {
  const variants = new Set<string>();
  const add = (s: string) => {
    const t = s.trim();
    if (t) variants.add(t);
  };

  add(fullName);

  // Strip (Rev X), (v1.x), (Disc N) progressively
  const noRev = fullName.replace(/\s*\((?:Rev\s*\d+|v\d+(?:\.\d+)*)\)/gi, '').trim();
  add(noRev);

  const noDisc = noRev.replace(/\s*\(Disc\s*\d+\)/gi, '').trim();
  add(noDisc);

  // Strip trailing language list e.g. (En,Fr,De,Es,It)
  const noLang = noDisc.replace(/\s*\([A-Z][a-z](?:,[A-Z][a-z])+\)/g, '').trim();
  add(noLang);

  // If cleanTitle is provided, also generate common No-Intro/Redump naming patterns
  if (cleanTitle) {
    // Reorder leading "The ..." to "..., The" (Redump/No-Intro standard)
    const datStyled = cleanTitle.replace(/^The\s+(.+?)(\s*[:\-]\s*.*)?$/i, (_, base, rest) => {
      return `${base}, The${rest ? rest.replace(/^\s*:\s*/, ' - ') : ''}`;
    });
    const colonToDash = datStyled.replace(/:\s+/g, ' - ');

    for (const titleVariant of new Set([colonToDash, datStyled, cleanTitle.replace(/:\s+/g, ' - ')])) {
      add(`${titleVariant} (Europe) (En,Fr,De,Es,It)`);
      add(`${titleVariant} (Europe) (En,Fr,De)`);
      add(`${titleVariant} (Europe) (Disc 1)`);
      add(`${titleVariant} (Europe)`);
      add(`${titleVariant} (USA)`);
      add(`${titleVariant} (World)`);
    }
  }

  return Array.from(variants);
}

/**
 * Resolves a verified high-res boxart PNG URL from libretro-thumbnails for a platform + game name.
 */
export async function resolveLibretroCoverUrl(
  platformId: string,
  fullName: string,
  cleanTitle?: string,
  extraFallbackNames: string[] = []
): Promise<string> {
  if (!PLATFORM_THUMB_REPO[platformId]) return '';

  const candidates = [
    ...generateNameVariants(fullName, cleanTitle),
    ...extraFallbackNames.flatMap((n) => generateNameVariants(n)),
  ];

  // Deduplicate URLs and check in small parallel batches for speed
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const name of candidates) {
    const u = buildLibretroBoxartUrl(platformId, name);
    if (u && !seen.has(u)) {
      seen.add(u);
      urls.push(u);
    }
  }

  const batchSize = 4;
  for (let i = 0; i < Math.min(urls.length, 12); i += batchSize) {
    const batch = urls.slice(i, i + batchSize);
    const checks = await Promise.all(batch.map(async (u) => ({ u, ok: await checkUrlExists(u) })));
    const match = checks.find((c) => c.ok);
    if (match) return match.u;
  }

  return '';
}

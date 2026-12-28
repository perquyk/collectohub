import type { LanguageCode, ParsedSerialInfo, RegionCode } from '../../../shared/types.js';

interface CountryInfo {
  label: string;
  region: RegionCode;
  boxLanguage: LanguageCode;
  discLanguages: LanguageCode[];
}

const NINTENDO_COUNTRY_CODES: Record<string, CountryInfo> = {
  UKV: { label: 'Verenigd Koninkrijk (UKV)', region: 'PAL', boxLanguage: 'EN', discLanguages: ['EN'] },
  GBR: { label: 'Groot-Brittannië (GBR)', region: 'PAL', boxLanguage: 'EN', discLanguages: ['EN'] },
  EUR: { label: 'Europa (EUR)', region: 'PAL', boxLanguage: 'EN', discLanguages: ['EN', 'FR', 'DE', 'ES', 'IT'] },
  EUU: { label: 'Europa Multi (EUU)', region: 'PAL', boxLanguage: 'MULTI', discLanguages: ['EN', 'NL', 'FR', 'DE', 'ES', 'IT'] },
  EEC: { label: 'Europa (EEC)', region: 'PAL', boxLanguage: 'EN', discLanguages: ['EN'] },
  HOL: { label: 'Nederland / Benelux (HOL)', region: 'PAL', boxLanguage: 'NL', discLanguages: ['EN', 'NL'] },
  FAH: { label: 'Frankrijk / Nederland (FAH)', region: 'PAL', boxLanguage: 'FR', discLanguages: ['EN', 'FR', 'NL'] },
  FRA: { label: 'Frankrijk (FRA)', region: 'PAL', boxLanguage: 'FR', discLanguages: ['FR'] },
  NOE: { label: 'Duitsland (NOE)', region: 'PAL', boxLanguage: 'DE', discLanguages: ['DE'] },
  FRG: { label: 'Duitsland (FRG)', region: 'PAL', boxLanguage: 'DE', discLanguages: ['DE'] },
  ESP: { label: 'Spanje (ESP)', region: 'PAL', boxLanguage: 'ES', discLanguages: ['ES'] },
  ITA: { label: 'Italië (ITA)', region: 'PAL', boxLanguage: 'IT', discLanguages: ['IT'] },
  SCN: { label: 'Scandinavië (SCN)', region: 'PAL', boxLanguage: 'EN', discLanguages: ['EN'] },
  AUS: { label: 'Australië (AUS)', region: 'PAL', boxLanguage: 'EN', discLanguages: ['EN'] },
  USA: { label: 'Verenigde Staten (USA)', region: 'NTSC-U', boxLanguage: 'EN', discLanguages: ['EN'] },
  CAN: { label: 'Canada (CAN)', region: 'NTSC-U', boxLanguage: 'EN', discLanguages: ['EN', 'FR'] },
  JPN: { label: 'Japan (JPN)', region: 'NTSC-J', boxLanguage: 'JP', discLanguages: ['JP'] },
};

const SIMPLE_LANG_SUFFIX: Record<string, { label: string; lang: LanguageCode }> = {
  EN: { label: 'Engelse uitgave', lang: 'EN' },
  UK: { label: 'UK / Engelse uitgave', lang: 'EN' },
  FR: { label: 'Franse uitgave', lang: 'FR' },
  NL: { label: 'Nederlandse / Benelux uitgave', lang: 'NL' },
  DE: { label: 'Duitse uitgave', lang: 'DE' },
  ES: { label: 'Spaanse uitgave', lang: 'ES' },
  IT: { label: 'Italiaanse uitgave', lang: 'IT' },
  JP: { label: 'Japanse uitgave', lang: 'JP' },
};

export function normalizeSerial(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[_\s]+/g, '-')
    .replace(/-+/g, '-');
}

export function parseProductId(rawInput: string): ParsedSerialInfo {
  const normalized = normalizeSerial(rawInput);
  const notes: string[] = [];

  if (!normalized) {
    return {
      normalizedId: '',
      recognized: false,
      platformId: null,
      platformGuessName: null,
      region: 'Unknown',
      countryCode: null,
      countryLabel: null,
      probableBoxLanguage: 'EN',
      probableDiscLanguages: ['EN'],
      notes,
    };
  }

  // 1. PlayStation family: SLES-03936, SCES-00867, SLUS-01234, BLES-00246, ULES-00123, PCSB-00123
  const psMatch = normalized.match(
    /^(SLES|SCES|SLUS|SCUS|SLPS|SLPM|SCPS|SLAJ|SLKA|BLES|BCES|BLUS|BCUS|BLJM|BLJS|BCJS|BLAS|ULES|UCES|ULUS|UCUS|ULJM|UCJS|PCSB|PCSF|PCSE|PCSA|PCSG)-?(\d{5})(?:-([A-Z]{2,3}))?$/
  );
  if (psMatch) {
    const [, prefix, digits, suffix] = psMatch;
    const num = Number(digits);
    const canonical = `${prefix}-${digits}${suffix ? `-${suffix}` : ''}`;

    let platformId = 'ps1';
    let platformGuessName = 'PlayStation 1';
    if (prefix.startsWith('BL') || prefix.startsWith('BC')) {
      platformId = 'ps3';
      platformGuessName = 'PlayStation 3';
    } else if (prefix.startsWith('UL') || prefix.startsWith('UC')) {
      platformId = 'psp';
      platformGuessName = 'PlayStation Portable (PSP)';
    } else if (prefix.startsWith('PCS')) {
      platformId = 'psvita';
      platformGuessName = 'PlayStation Vita';
    } else if (
      ((prefix === 'SLES' || prefix === 'SCES') && num >= 50000) ||
      ((prefix === 'SLUS' || prefix === 'SCUS') && num >= 20000) ||
      ((prefix === 'SLPS' || prefix === 'SLPM' || prefix === 'SCPS') && num >= 20000)
    ) {
      platformId = 'ps2';
      platformGuessName = 'PlayStation 2';
    }

    let region: RegionCode = 'PAL';
    let probableBoxLanguage: LanguageCode = 'EN';
    let probableDiscLanguages: LanguageCode[] = ['EN'];

    if (
      prefix.endsWith('ES') ||
      prefix === 'PCSB' ||
      prefix === 'PCSF'
    ) {
      region = 'PAL';
      probableDiscLanguages = ['EN', 'FR', 'DE', 'ES', 'IT'];
      notes.push(
        `PlayStation ${prefix}-prefix duidt op een Europese PAL-release. Controleer bij PAL-spellen altijd of de cover/handleiding EN, FR, DE of NL is.`
      );
    } else if (
      prefix.endsWith('US') ||
      prefix === 'PCSE' ||
      prefix === 'PCSA'
    ) {
      region = 'NTSC-U';
      probableBoxLanguage = 'EN';
      probableDiscLanguages = ['EN'];
      notes.push('Noord-Amerikaanse NTSC-U release (standaard Engels).');
    } else {
      region = 'NTSC-J';
      probableBoxLanguage = 'JP';
      probableDiscLanguages = ['JP'];
      notes.push('Japanse / Aziatische NTSC-J release.');
    }

    if (prefix.startsWith('SC') || prefix.startsWith('BC') || prefix.startsWith('UC') || prefix === 'PCSF' || prefix === 'PCSA') {
      notes.push('First-party / door Sony uitgegeven titel (C-code).');
    } else {
      notes.push('Third-party uitgever (L-code).');
    }

    let countryCode: string | null = null;
    let countryLabel: string | null = null;
    if (suffix && SIMPLE_LANG_SUFFIX[suffix]) {
      countryCode = suffix;
      countryLabel = SIMPLE_LANG_SUFFIX[suffix].label;
      probableBoxLanguage = SIMPLE_LANG_SUFFIX[suffix].lang;
      notes.push(`Taalvariant-suffix "-${suffix}" herkend: ${countryLabel}.`);
    }

    return {
      normalizedId: canonical,
      recognized: true,
      platformId,
      platformGuessName,
      region,
      countryCode,
      countryLabel,
      probableBoxLanguage,
      probableDiscLanguages,
      notes,
    };
  }

  // 2. Nintendo standard product codes:
  // e.g. NES-ZL-EEC, SNSP-ZL-UKV, NUS-P-NSMP-EUR, DOL-P-GALE-EUR, RVL-P-RMGP-EUR, WUP-P-ARDP-EUR,
  // HAC-P-AAAAA-EUR, LA-H-AAAAA-EUR, DMG-APAU-EUR, CGB-BXTU-EUR, AGB-P-BPEE-EUR, NTR-P-ADAE-EUR, CTR-P-AMKP-EUR
  const nintendoPrefixMap: Array<{
    regex: RegExp;
    platformId: string;
    name: string;
  }> = [
    { regex: /^(NES)-([A-Z0-9]{2,4})(?:-([A-Z]{3}))?$/, platformId: 'nes', name: 'NES' },
    { regex: /^(SNSP|SNS|SHVC)-([A-Z0-9]{2,4})(?:-([A-Z]{3}))?$/, platformId: 'snes', name: 'Super Nintendo (SNES)' },
    { regex: /^(NUS)(?:-([A-Z]))?-([A-Z0-9]{4})(?:-([A-Z]{3}))?$/, platformId: 'n64', name: 'Nintendo 64' },
    { regex: /^(DOL)(?:-([A-Z]))?-([A-Z0-9]{4})(?:-([A-Z]{3}))?$/, platformId: 'gc', name: 'Nintendo GameCube' },
    { regex: /^(RVL)(?:-([A-Z]))?-([A-Z0-9]{4})(?:-([A-Z]{3}))?$/, platformId: 'wii', name: 'Nintendo Wii' },
    { regex: /^(WUP)(?:-([A-Z]))?-([A-Z0-9]{4})(?:-([A-Z]{3}))?$/, platformId: 'wiiu', name: 'Nintendo Wii U' },
    { regex: /^(HAC|LA-H)(?:-([A-Z]))?-([A-Z0-9]{4,5})(?:-([A-Z]{3}))?$/, platformId: 'switch', name: 'Nintendo Switch' },
    { regex: /^(DMG)(?:-([A-Z]))?-([A-Z0-9]{2,4})(?:-([A-Z]{3}))?$/, platformId: 'gb', name: 'Game Boy' },
    { regex: /^(CGB)(?:-([A-Z]))?-([A-Z0-9]{4})(?:-([A-Z]{3}))?$/, platformId: 'gbc', name: 'Game Boy Color' },
    { regex: /^(AGB)(?:-([A-Z]))?-([A-Z0-9]{4})(?:-([A-Z]{3}))?$/, platformId: 'gba', name: 'Game Boy Advance' },
    { regex: /^(NTR|TWL)(?:-([A-Z]))?-([A-Z0-9]{4})(?:-([A-Z]{3}))?$/, platformId: 'nds', name: 'Nintendo DS' },
    { regex: /^(CTR|KTR)(?:-([A-Z]))?-([A-Z0-9]{4})(?:-([A-Z]{3}))?$/, platformId: '3ds', name: 'Nintendo 3DS' },
  ];

  for (const entry of nintendoPrefixMap) {
    const m = normalized.match(entry.regex);
    if (!m) continue;

    const prefix = m[1];
    // Extract country suffix (last capture group if 3 letters)
    const lastGroup = m[m.length - 1];
    const gameCode = m.length === 4 ? m[2] : m[3];
    const regionLetter = m.length === 5 ? m[2] : undefined;

    let region: RegionCode = 'Unknown';
    let probableBoxLanguage: LanguageCode = 'EN';
    let probableDiscLanguages: LanguageCode[] = ['EN'];
    let countryCode: string | null = null;
    let countryLabel: string | null = null;

    if (lastGroup && NINTENDO_COUNTRY_CODES[lastGroup]) {
      const info = NINTENDO_COUNTRY_CODES[lastGroup];
      countryCode = lastGroup;
      countryLabel = info.label;
      region = info.region;
      probableBoxLanguage = info.boxLanguage;
      probableDiscLanguages = info.discLanguages;
      notes.push(`Nintendo landcode "-${lastGroup}" herkend: ${info.label}.`);
    } else if (prefix === 'SNSP' || regionLetter === 'P') {
      region = 'PAL';
      notes.push('PAL-regio herkend op basis van Nintendo P-regiocode.');
    } else if (prefix === 'SHVC' || regionLetter === 'J') {
      region = 'NTSC-J';
      probableBoxLanguage = 'JP';
      probableDiscLanguages = ['JP'];
      notes.push('Japanse NTSC-J regio herkend.');
    } else if (gameCode && gameCode.length === 4) {
      const regChar = gameCode[3];
      if (regChar === 'P' || regChar === 'X' || regChar === 'Y' || regChar === 'Z') {
        region = 'PAL';
      } else if (regChar === 'E') {
        region = 'NTSC-U';
      } else if (regChar === 'J') {
        region = 'NTSC-J';
        probableBoxLanguage = 'JP';
        probableDiscLanguages = ['JP'];
      } else if (regChar === 'F') {
        region = 'PAL';
        probableBoxLanguage = 'FR';
        probableDiscLanguages = ['FR'];
        notes.push('4e letter "F" in Nintendo gamecode wijst op een Franstalige uitgave.');
      } else if (regChar === 'D') {
        region = 'PAL';
        probableBoxLanguage = 'DE';
        probableDiscLanguages = ['DE'];
        notes.push('4e letter "D" in Nintendo gamecode wijst op een Duitstalige uitgave.');
      } else if (regChar === 'H') {
        region = 'PAL';
        probableBoxLanguage = 'NL';
        probableDiscLanguages = ['NL'];
        notes.push('4e letter "H" in Nintendo gamecode wijst op een Nederlandstalige uitgave.');
      }
    }

    if (entry.platformId === 'switch') {
      notes.push('Nintendo Switch cartridges zijn regio-vrij; de cover/doos-taal hangt af van de landcode.');
    }

    return {
      normalizedId: normalized,
      recognized: true,
      platformId: entry.platformId,
      platformGuessName: entry.name,
      region,
      countryCode,
      countryLabel,
      probableBoxLanguage,
      probableDiscLanguages,
      notes,
    };
  }

  // 3. Sega codes (e.g. MK-81001-50, T-12345-50, HDR-0001)
  const segaMatch = normalized.match(/^(MK|T|HDR)-?(\d{4,5})(?:-(\d{2}))?$/);
  if (segaMatch) {
    const [, prefix, , regionNum] = segaMatch;
    const isPal = regionNum === '50';
    const isDreamcast = prefix === 'HDR';
    notes.push(
      isPal
        ? 'Sega "-50" suffix duidt op een Europese PAL-release.'
        : 'Sega productcode herkend.'
    );
    return {
      normalizedId: normalized,
      recognized: true,
      platformId: isDreamcast ? 'dc' : 'md',
      platformGuessName: isDreamcast ? 'Sega Dreamcast' : 'Sega Mega Drive / Saturn',
      region: isPal ? 'PAL' : isDreamcast ? 'NTSC-J' : 'Unknown',
      countryCode: regionNum || null,
      countryLabel: isPal ? 'Europa (PAL -50)' : null,
      probableBoxLanguage: isDreamcast ? 'JP' : 'EN',
      probableDiscLanguages: isDreamcast ? ['JP'] : ['EN'],
      notes,
    };
  }

  return {
    normalizedId: normalized,
    recognized: false,
    platformId: null,
    platformGuessName: null,
    region: 'Unknown',
    countryCode: null,
    countryLabel: null,
    probableBoxLanguage: 'EN',
    probableDiscLanguages: ['EN'],
    notes: ['Geen standaard console-serial herkend — we zoeken op titel en catalogus.'],
  };
}

import type { LanguageCode, ParsedBarcodeInfo } from '../../../shared/types.js';

function validateGtinCheckDigit(digits: string): boolean {
  if (!/^\d+$/.test(digits)) return false;
  if (digits.length !== 8 && digits.length !== 12 && digits.length !== 13) return false;

  const nums = digits.split('').map(Number);
  const check = nums[nums.length - 1];
  const body = nums.slice(0, -1);

  let sum = 0;
  // Weight 3 from right to left (excluding check digit)
  for (let i = body.length - 1, pos = 0; i >= 0; i--, pos++) {
    sum += body[i] * (pos % 2 === 0 ? 3 : 1);
  }
  const expected = (10 - (sum % 10)) % 10;
  return check === expected;
}

interface PublisherPrefixRule {
  prefix: string;
  publisher: string;
  platformId?: string;
  language?: LanguageCode;
  note?: string;
}

const RETRO_PUBLISHER_PREFIXES: PublisherPrefixRule[] = [
  { prefix: '004549636', publisher: 'Nintendo Europe/Global', platformId: 'n64', note: 'Nintendo 64 / oudere Nintendo productreeks.' },
  { prefix: '004549639', publisher: 'Nintendo Europe/Global', platformId: 'gc', note: 'Nintendo GameCube PAL/EU productreeks.' },
  { prefix: '004549640', publisher: 'Nintendo Europe/Global', platformId: 'wii', note: 'Nintendo Wii PAL/EU productreeks.' },
  { prefix: '004549642', publisher: 'Nintendo Europe/Global', platformId: 'switch', note: 'Nintendo Switch productreeks.' },
  { prefix: '004549647', publisher: 'Nintendo Europe/Global', platformId: 'nds', note: 'Nintendo DS / 3DS productreeks.' },
  { prefix: '004549673', publisher: 'Nintendo Europe/Global', platformId: 'gba', note: 'Game Boy Advance productreeks.' },
  { prefix: '0045496', publisher: 'Nintendo', note: 'Officiële Nintendo barcode-prefix.' },
  { prefix: '4902370', publisher: 'Nintendo Japan (JAN)', language: 'JP', note: 'Japanse Nintendo JAN-13 barcode.' },
  { prefix: '0711719', publisher: 'Sony PlayStation (First-party)', note: 'Officiële Sony Computer Entertainment / PlayStation barcode.' },
  { prefix: '4948872', publisher: 'Sony PlayStation Japan (JAN)', language: 'JP', note: 'Japanse Sony PlayStation JAN-13 barcode.' },
  { prefix: '3296580', publisher: 'Bandai / Infogrames Europe', language: 'FR', note: 'Europese / Franse Bandai-Infogrames distributie (vaak PAL FR of Multi-5).' },
  { prefix: '3391891', publisher: 'Bandai Namco Europe', note: 'Europese Bandai Namco uitgave.' },
  { prefix: '330721', publisher: 'Ubisoft Europe', note: 'Ubisoft Europese distributie.' },
  { prefix: '4012927', publisher: 'Konami Europe', note: 'Konami Europese distributie.' },
  { prefix: '5021290', publisher: 'Square / Eidos UK-EU', language: 'EN', note: 'UK / Europese Square-Eidos uitgave.' },
  { prefix: '5030930', publisher: 'Electronic Arts Europe', note: 'EA Europese distributie.' },
  { prefix: '5050013', publisher: 'Take-Two / Rockstar UK-EU', language: 'EN' },
  { prefix: '5060004', publisher: 'Sega Europe', note: 'Sega Europese distributie.' },
];

function decodeGs1Country(ean13: string): { label: string; lang: LanguageCode | null } | null {
  const prefix3 = Number(ean13.slice(0, 3));
  if (prefix3 >= 300 && prefix3 <= 379) return { label: 'Frankrijk (GS1 300–379)', lang: 'FR' };
  if (prefix3 >= 400 && prefix3 <= 440) return { label: 'Duitsland (GS1 400–440)', lang: 'DE' };
  if ((prefix3 >= 450 && prefix3 <= 459) || (prefix3 >= 490 && prefix3 <= 499)) {
    return { label: 'Japan (JAN 450–499)', lang: 'JP' };
  }
  if (prefix3 >= 500 && prefix3 <= 509) return { label: 'Verenigd Koninkrijk (GS1 500–509)', lang: 'EN' };
  if (prefix3 >= 540 && prefix3 <= 549) return { label: 'België / Luxemburg (GS1 540–549)', lang: 'NL' };
  if (prefix3 >= 800 && prefix3 <= 839) return { label: 'Italië (GS1 800–839)', lang: 'IT' };
  if (prefix3 >= 840 && prefix3 <= 849) return { label: 'Spanje (GS1 840–849)', lang: 'ES' };
  if (prefix3 >= 870 && prefix3 <= 879) return { label: 'Nederland (GS1 870–879)', lang: 'NL' };
  if (prefix3 >= 0 && prefix3 <= 139) return { label: 'VS / Global UPC (000–139)', lang: 'EN' };
  return null;
}

export function parseBarcode(rawInput: string): ParsedBarcodeInfo | null {
  const cleaned = rawInput.replace(/[\s-]+/g, '').trim();
  if (!/^\d{8,14}$/.test(cleaned)) return null;

  let format: ParsedBarcodeInfo['format'] = 'Unknown';
  let ean13 = cleaned;
  let upc12: string | null = null;

  if (cleaned.length === 13) {
    format = 'EAN-13';
    ean13 = cleaned;
    if (cleaned.startsWith('0')) {
      upc12 = cleaned.slice(1);
    }
  } else if (cleaned.length === 12) {
    format = 'UPC-A';
    upc12 = cleaned;
    ean13 = `0${cleaned}`;
  } else if (cleaned.length === 8) {
    format = 'EAN-8';
    ean13 = cleaned;
  } else {
    return null;
  }

  const validCheckDigit = validateGtinCheckDigit(cleaned);
  const notes: string[] = [];

  if (!validCheckDigit) {
    notes.push('Controlecijfer (check digit) van deze barcode klopt niet — controleer of alle cijfers juist gescand/ingevuld zijn.');
  }

  const country = ean13.length === 13 ? decodeGs1Country(ean13) : null;
  const pubRule = RETRO_PUBLISHER_PREFIXES.find((r) => ean13.startsWith(r.prefix));

  if (pubRule?.note) notes.push(pubRule.note);
  if (country && !pubRule?.prefix.startsWith('0045496') && !pubRule?.prefix.startsWith('0711719')) {
    notes.push(`GS1 registratieland van de uitgever: ${country.label}.`);
  }

  return {
    isBarcode: true,
    raw: rawInput.trim(),
    ean13,
    upc12,
    format,
    validCheckDigit,
    countryHint: country?.label ?? null,
    publisherHint: pubRule?.publisher ?? null,
    platformIdHint: pubRule?.platformId ?? null,
    probableLanguage: pubRule?.language ?? country?.lang ?? null,
    notes,
  };
}

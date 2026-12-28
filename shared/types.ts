export type UserRole = 'admin' | 'user';

export type ItemStatus = 'owned' | 'wishlist';

export type ComponentCategory =
  | 'media'
  | 'case'
  | 'cover'
  | 'manual'
  | 'insert'
  | 'hardware'
  | 'other';

export type ComponentStatus = 'present' | 'missing' | 'repro' | 'damaged';

export type ComponentCondition = 'mint' | 'very_good' | 'good' | 'fair' | 'poor';

export type LanguageCode =
  | 'EN'
  | 'NL'
  | 'FR'
  | 'DE'
  | 'ES'
  | 'IT'
  | 'JP'
  | 'MULTI'
  | 'NONE';

export type RegionCode = 'PAL' | 'NTSC-U' | 'NTSC-J' | 'Region-Free' | 'Unknown';

export type PlatformFamily =
  | 'playstation'
  | 'nintendo-home'
  | 'nintendo-handheld'
  | 'sega-xbox-other';

export interface ComponentTemplate {
  name: string;
  category: ComponentCategory;
  requiredForCib: boolean;
  languageRelevant: boolean;
  defaultLanguage?: LanguageCode;
}

export interface Platform {
  id: string;
  name: string;
  shortName: string;
  family: PlatformFamily;
  manufacturer: string;
  releaseYear: number | null;
  defaultComponents: ComponentTemplate[];
  isCustom?: boolean;
}

export interface UserProfile {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  defaultPuristLanguage: LanguageCode;
  defaultCurrency: string;
  createdAt: string;
}

export interface InviteRecord {
  id: number;
  token: string;
  createdBy: number;
  usedBy: number | null;
  usedByUsername?: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface ItemComponent {
  id?: number;
  itemId?: number;
  name: string;
  category: ComponentCategory;
  requiredForCib: boolean;
  status: ComponentStatus;
  language: LanguageCode;
  languagesIncluded: LanguageCode[];
  condition: ComponentCondition | null;
  notes: string;
  sortOrder: number;
}

export interface PriceHistoryEntry {
  id: number;
  itemId: number;
  loosePrice: number | null;
  cibPrice: number | null;
  newPrice: number | null;
  source: string;
  recordedAt: string;
}

export interface PuristIssue {
  componentName: string;
  category: ComponentCategory;
  kind: 'missing' | 'wrong_language' | 'repro' | 'damaged' | 'edition_mismatch';
  summary: string;
  wantedLanguage?: LanguageCode;
  currentLanguage?: LanguageCode;
}

export type CompletenessLevel = 'Sealed' | 'CIB' | 'Incompleet' | 'Loose' | 'Geen onderdelen';

export interface ItemEvaluation {
  completeness: CompletenessLevel;
  cibProgress: {
    present: number;
    required: number;
  };
  hasRepro: boolean;
  missingRequired: string[];
  puristEnabled: boolean;
  puristSatisfied: boolean;
  puristIssues: PuristIssue[];
  effectiveEstimatedValue: number | null;
  profitLoss: number | null;
}

export interface CollectionItem {
  id: number;
  userId: number;
  catalogEntryId: number | null;
  status: ItemStatus;
  title: string;
  platformId: string;
  platformName?: string;
  platformShortName?: string;
  productId: string;
  barcode: string;
  region: RegionCode;
  edition: string;
  copyLabel: string;
  isSealed: boolean;
  coverUrl: string;
  pricePaid: number | null;
  purchaseDate: string | null;
  purchaseSource: string;
  targetMaxPrice: number | null;
  estimatedValue: number | null;
  estimatedLoose: number | null;
  estimatedCib: number | null;
  estimatedNew: number | null;
  priceUpdatedAt: string | null;
  puristEnabled: boolean;
  puristTargetLanguage: LanguageCode;
  puristRequireCib: boolean;
  puristTargetEdition: string;
  wishlistPriority: 1 | 2 | 3;
  notes: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  components: ItemComponent[];
  evaluation: ItemEvaluation;
}

export interface CatalogEntry {
  id: number;
  productId: string;
  barcode: string;
  title: string;
  platformId: string;
  region: RegionCode;
  releaseYear: number | null;
  publisher: string;
  developer: string;
  genre: string;
  discLanguages: LanguageCode[];
  boxLanguage: LanguageCode;
  manualLanguage: LanguageCode;
  expectedComponents: ComponentTemplate[];
  coverUrl: string;
  estimatedLooseEur: number | null;
  estimatedCibEur: number | null;
  estimatedNewEur: number | null;
  priceUpdatedAt: string | null;
  priceSource: string;
  notes: string;
}

export interface ParsedSerialInfo {
  normalizedId: string;
  recognized: boolean;
  platformId: string | null;
  platformGuessName: string | null;
  region: RegionCode;
  countryCode: string | null;
  countryLabel: string | null;
  probableBoxLanguage: LanguageCode;
  probableDiscLanguages: LanguageCode[];
  notes: string[];
}

export interface ParsedBarcodeInfo {
  isBarcode: boolean;
  raw: string;
  ean13: string;
  upc12: string | null;
  format: 'EAN-13' | 'UPC-A' | 'EAN-8' | 'Unknown';
  validCheckDigit: boolean;
  countryHint: string | null;
  publisherHint: string | null;
  platformIdHint: string | null;
  probableLanguage: LanguageCode | null;
  notes: string[];
}

export interface PreservationRelease {
  id: number;
  source: string;
  platformId: string;
  serial: string;
  shortCode: string;
  fullName: string;
  cleanTitle: string;
  regionLabel: string;
  region: RegionCode;
  languages: LanguageCode[];
  languageTier: 'multi' | 'single' | 'unknown';
  languageSummary: string;
  discNumber: number | null;
  totalDiscs: number;
  siblingDiscs: Array<{ serial: string; discNumber: number | null; fullName: string }>;
  relatedBonusOrDemo: Array<{ serial: string; fullName: string; kind: 'demo' | 'bonus' }>;
  isDemo: boolean;
  isBonus: boolean;
  releaseYear: number | null;
  publisher: string;
  developer: string;
  coverUrl?: string;
}

export interface PreBuyVerdict {
  status: 'safe' | 'warning' | 'check';
  targetLanguage: LanguageCode;
  headline: string;
  detail: string;
  languageBadge: string;
  discCount: number;
  hasBonusOrDemoHint: boolean;
  bonusOrDemoNotes: string[];
  sourceLabel: string;
}

export interface PreservationSyncStatus {
  platformId: string;
  platformName: string;
  source: string;
  available: boolean;
  entryCount: number;
  syncedAt: string | null;
}

export interface LookupResult {
  query: string;
  parsed: ParsedSerialInfo;
  barcodeInfo: ParsedBarcodeInfo | null;
  barcodeProductMatch: {
    title: string;
    brand?: string;
    description?: string;
    imageUrl?: string;
    source: string;
  } | null;
  preBuyVerdict: PreBuyVerdict | null;
  preservationMatches: PreservationRelease[];
  preservationSyncedCount: number;
  catalogMatches: CatalogEntry[];
  onlineCandidates: Array<{
    title: string;
    platformId: string | null;
    releaseYear: number | null;
    coverUrl: string;
    source: string;
    productId?: string;
    description?: string;
  }>;
  externalLinks: Array<{
    label: string;
    url: string;
    kind: 'price' | 'database' | 'marketplace' | 'box';
  }>;
}

export interface IntegrationSettings {
  igdbClientId: string;
  igdbClientSecretConfigured: boolean;
  priceChartingTokenConfigured: boolean;
  theGamesDbApiKeyConfigured: boolean;
}

export interface BackupPayload {
  schemaVersion: 1;
  app: 'CollectoHub';
  exportedAt: string;
  user: {
    username: string;
    displayName: string;
    defaultPuristLanguage: LanguageCode;
    defaultCurrency: string;
  };
  customPlatforms: Platform[];
  items: Array<Omit<CollectionItem, 'id' | 'userId' | 'evaluation' | 'platformName' | 'platformShortName'>>;
}

export const LANGUAGE_LABELS: Record<LanguageCode, string> = {
  EN: 'Engels (EN)',
  NL: 'Nederlands (NL)',
  FR: 'Frans (FR)',
  DE: 'Duits (DE)',
  ES: 'Spaans (ES)',
  IT: 'Italiaans (IT)',
  JP: 'Japans (JP)',
  MULTI: 'Multilang',
  NONE: 'Taal-neutraal',
};

export const LANGUAGE_SHORT: Record<LanguageCode, string> = {
  EN: 'EN',
  NL: 'NL',
  FR: 'FR',
  DE: 'DE',
  ES: 'ES',
  IT: 'IT',
  JP: 'JP',
  MULTI: 'MULTI',
  NONE: '—',
};

export const CONDITION_LABELS: Record<ComponentCondition, string> = {
  mint: 'Mint',
  very_good: 'Zeer goed',
  good: 'Goed',
  fair: 'Redelijk',
  poor: 'Matig',
};

export const COMPONENT_STATUS_LABELS: Record<ComponentStatus, string> = {
  present: 'Aanwezig',
  missing: 'Ontbreekt',
  repro: 'Repro',
  damaged: 'Beschadigd',
};

export const CATEGORY_LABELS: Record<ComponentCategory, string> = {
  media: 'Disc / Cartridge',
  case: 'Doos / Jewel Case',
  cover: 'Cover / Inlay',
  manual: 'Handleiding',
  insert: 'Inserts / Extra',
  hardware: 'Hardware / Accessoire',
  other: 'Overig',
};

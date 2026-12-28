import type {
  CompletenessLevel,
  ItemComponent,
  ItemEvaluation,
  LanguageCode,
  PuristIssue,
} from './types.js';
import { LANGUAGE_SHORT } from './types.js';

export interface EvaluatableItem {
  status: 'owned' | 'wishlist';
  edition: string;
  isSealed?: boolean;
  pricePaid: number | null;
  estimatedValue: number | null;
  estimatedLoose: number | null;
  estimatedCib: number | null;
  estimatedNew: number | null;
  puristEnabled: boolean;
  puristTargetLanguage: LanguageCode;
  puristRequireCib: boolean;
  puristTargetEdition: string;
  components: ItemComponent[];
}

function componentSatisfiesLanguage(
  component: ItemComponent,
  targetLanguage: LanguageCode
): boolean {
  if (targetLanguage === 'NONE' || targetLanguage === 'MULTI') return true;
  if (component.language === 'NONE') return true;
  if (component.category === 'case') return true;
  if (component.language === targetLanguage) return true;
  if (
    component.language === 'MULTI' &&
    Array.isArray(component.languagesIncluded) &&
    component.languagesIncluded.includes(targetLanguage)
  ) {
    return true;
  }
  if (
    Array.isArray(component.languagesIncluded) &&
    component.languagesIncluded.includes(targetLanguage)
  ) {
    return true;
  }
  return false;
}

export function evaluateItem(item: EvaluatableItem): ItemEvaluation {
  const components = item.components ?? [];
  const required = components.filter((c) => c.requiredForCib);
  const presentRequired = required.filter(
    (c) => c.status === 'present' || c.status === 'damaged'
  );
  const missingRequired = required
    .filter((c) => c.status === 'missing' || c.status === 'repro')
    .map((c) => c.name);
  const hasRepro = components.some((c) => c.status === 'repro');

  let completeness: CompletenessLevel;
  if (item.isSealed) {
    completeness = 'Sealed';
  } else if (components.length === 0) {
    completeness = 'Geen onderdelen';
  } else if (required.length > 0 && presentRequired.length === required.length) {
    completeness = 'CIB';
  } else {
    const presentAny = components.filter(
      (c) => c.status === 'present' || c.status === 'damaged'
    );
    const onlyMedia =
      presentAny.length > 0 && presentAny.every((c) => c.category === 'media');
    completeness = onlyMedia ? 'Loose' : 'Incompleet';
  }

  const puristIssues: PuristIssue[] = [];

  if (item.puristEnabled) {
    const targetLang = item.puristTargetLanguage;
    const targetLangShort = LANGUAGE_SHORT[targetLang] ?? targetLang;

    for (const comp of components) {
      if (comp.status === 'missing') {
        if (!item.isSealed && item.puristRequireCib && comp.requiredForCib) {
          puristIssues.push({
            componentName: comp.name,
            category: comp.category,
            kind: 'missing',
            summary: `${comp.name} ontbreekt — zoek ${targetLang !== 'NONE' && comp.category !== 'case' ? targetLangShort + '-versie' : 'origineel'}`,
            wantedLanguage: comp.category !== 'case' ? targetLang : undefined,
          });
        }
        continue;
      }

      if (comp.status === 'repro') {
        puristIssues.push({
          componentName: comp.name,
          category: comp.category,
          kind: 'repro',
          summary: `${comp.name} is repro — vervang door origineel${
            comp.category !== 'case' && targetLang !== 'NONE'
              ? ` (${targetLangShort})`
              : ''
          }`,
          wantedLanguage: comp.category !== 'case' ? targetLang : undefined,
          currentLanguage: comp.language,
        });
        continue;
      }

      if (
        comp.category !== 'case' &&
        comp.language !== 'NONE' &&
        targetLang !== 'NONE' &&
        !componentSatisfiesLanguage(comp, targetLang)
      ) {
        const currentShort = LANGUAGE_SHORT[comp.language] ?? comp.language;
        puristIssues.push({
          componentName: comp.name,
          category: comp.category,
          kind: 'wrong_language',
          summary: `${comp.name} is ${currentShort} — upgrade naar ${targetLangShort}`,
          wantedLanguage: targetLang,
          currentLanguage: comp.language,
        });
      }
    }

    if (
      item.puristTargetEdition.trim() !== '' &&
      item.edition.trim().toLowerCase() !==
        item.puristTargetEdition.trim().toLowerCase()
    ) {
      puristIssues.push({
        componentName: 'Editie',
        category: 'other',
        kind: 'edition_mismatch',
        summary: `Huidige editie is "${item.edition || 'Onbekend'}" — doel is "${item.puristTargetEdition}"`,
      });
    }
  }

  // Pick effective estimated value: explicit estimatedValue first, otherwise Sealed -> New, CIB -> CIB, Loose -> Loose
  let effectiveEstimatedValue: number | null = item.estimatedValue;
  if (effectiveEstimatedValue === null) {
    if (completeness === 'Sealed' && item.estimatedNew !== null) {
      effectiveEstimatedValue = item.estimatedNew;
    } else if (completeness === 'CIB' && item.estimatedCib !== null) {
      effectiveEstimatedValue = item.estimatedCib;
    } else if (completeness === 'Loose' && item.estimatedLoose !== null) {
      effectiveEstimatedValue = item.estimatedLoose;
    } else if (item.estimatedCib !== null && item.estimatedLoose !== null) {
      const ratio =
        required.length > 0 ? presentRequired.length / required.length : 0.5;
      effectiveEstimatedValue =
        Math.round(
          (item.estimatedLoose + (item.estimatedCib - item.estimatedLoose) * ratio) * 100
        ) / 100;
    } else {
      effectiveEstimatedValue =
        item.estimatedNew ?? item.estimatedCib ?? item.estimatedLoose ?? null;
    }
  }

  const profitLoss =
    item.pricePaid !== null && effectiveEstimatedValue !== null
      ? Math.round((effectiveEstimatedValue - item.pricePaid) * 100) / 100
      : null;

  return {
    completeness,
    cibProgress: {
      present: presentRequired.length,
      required: required.length,
    },
    hasRepro,
    missingRequired,
    puristEnabled: item.puristEnabled,
    puristSatisfied: !item.puristEnabled || puristIssues.length === 0,
    puristIssues,
    effectiveEstimatedValue,
    profitLoss,
  };
}

export function formatCurrency(
  amount: number | null | undefined,
  currency = 'EUR'
): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return '—';
  }
  try {
    return new Intl.NumberFormat('nl-BE', {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `€${amount.toFixed(2)}`;
  }
}

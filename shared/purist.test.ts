import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateItem } from './purist.js';

test('Digimon World 2003 FR cover + multilang disc + missing manual with EN CIB purist goal', () => {
  const result = evaluateItem({
    status: 'owned',
    edition: 'Black Label',
    pricePaid: 25,
    estimatedValue: null,
    estimatedLoose: 28,
    estimatedCib: 62,
    estimatedNew: 185,
    puristEnabled: true,
    puristTargetLanguage: 'EN',
    puristRequireCib: true,
    puristTargetEdition: '',
    components: [
      {
        name: 'Disc 1',
        category: 'media',
        requiredForCib: true,
        status: 'present',
        language: 'MULTI',
        languagesIncluded: ['EN', 'FR', 'DE', 'ES', 'IT'],
        condition: 'very_good',
        notes: '',
        sortOrder: 0,
      },
      {
        name: 'Jewel Case',
        category: 'case',
        requiredForCib: true,
        status: 'present',
        language: 'NONE',
        languagesIncluded: [],
        condition: 'good',
        notes: '',
        sortOrder: 1,
      },
      {
        name: 'Front Cover / Inlay',
        category: 'cover',
        requiredForCib: true,
        status: 'present',
        language: 'FR',
        languagesIncluded: [],
        condition: 'good',
        notes: '',
        sortOrder: 2,
      },
      {
        name: 'Back Inlay',
        category: 'cover',
        requiredForCib: true,
        status: 'present',
        language: 'FR',
        languagesIncluded: [],
        condition: 'good',
        notes: '',
        sortOrder: 3,
      },
      {
        name: 'Handleiding (Manual)',
        category: 'manual',
        requiredForCib: true,
        status: 'missing',
        language: 'FR',
        languagesIncluded: [],
        condition: null,
        notes: '',
        sortOrder: 4,
      },
    ],
  });

  assert.equal(result.completeness, 'Incompleet');
  assert.deepEqual(result.cibProgress, { present: 4, required: 5 });
  assert.deepEqual(result.missingRequired, ['Handleiding (Manual)']);
  assert.equal(result.puristSatisfied, false);
  // Disc 1 is MULTI including EN -> no issue; Jewel Case is neutral -> no issue;
  // Front Cover FR -> wrong_language; Back Inlay FR -> wrong_language; Manual -> missing
  assert.equal(result.puristIssues.length, 3);
  assert.ok(result.puristIssues.some((i) => i.kind === 'wrong_language' && i.componentName.includes('Front Cover')));
  assert.ok(result.puristIssues.some((i) => i.kind === 'wrong_language' && i.componentName.includes('Back Inlay')));
  assert.ok(result.puristIssues.some((i) => i.kind === 'missing' && i.componentName.includes('Handleiding')));
  assert.ok(result.effectiveEstimatedValue !== null && result.effectiveEstimatedValue > 28 && result.effectiveEstimatedValue < 62);
});

test('Full English CIB satisfies Purist goal and uses CIB price', () => {
  const result = evaluateItem({
    status: 'owned',
    edition: 'Black Label',
    pricePaid: 40,
    estimatedValue: null,
    estimatedLoose: 28,
    estimatedCib: 62,
    estimatedNew: 185,
    puristEnabled: true,
    puristTargetLanguage: 'EN',
    puristRequireCib: true,
    puristTargetEdition: 'Black Label',
    components: [
      {
        name: 'Disc 1',
        category: 'media',
        requiredForCib: true,
        status: 'present',
        language: 'MULTI',
        languagesIncluded: ['EN', 'FR', 'DE', 'ES', 'IT'],
        condition: 'mint',
        notes: '',
        sortOrder: 0,
      },
      {
        name: 'Jewel Case',
        category: 'case',
        requiredForCib: true,
        status: 'present',
        language: 'NONE',
        languagesIncluded: [],
        condition: 'mint',
        notes: '',
        sortOrder: 1,
      },
      {
        name: 'Front Cover',
        category: 'cover',
        requiredForCib: true,
        status: 'present',
        language: 'EN',
        languagesIncluded: [],
        condition: 'mint',
        notes: '',
        sortOrder: 2,
      },
      {
        name: 'Handleiding',
        category: 'manual',
        requiredForCib: true,
        status: 'present',
        language: 'EN',
        languagesIncluded: [],
        condition: 'mint',
        notes: '',
        sortOrder: 3,
      },
    ],
  });

  assert.equal(result.completeness, 'CIB');
  assert.equal(result.puristSatisfied, true);
  assert.equal(result.puristIssues.length, 0);
  assert.equal(result.effectiveEstimatedValue, 62);
  assert.equal(result.profitLoss, 22);
});

test('Sealed copy evaluates as Sealed and uses estimatedNew price', () => {
  const result = evaluateItem({
    status: 'owned',
    edition: 'Black Label',
    isSealed: true,
    pricePaid: 120,
    estimatedValue: null,
    estimatedLoose: 28,
    estimatedCib: 62,
    estimatedNew: 185,
    puristEnabled: true,
    puristTargetLanguage: 'EN',
    puristRequireCib: true,
    puristTargetEdition: '',
    components: [
      {
        name: 'Front Cover',
        category: 'cover',
        requiredForCib: true,
        status: 'present',
        language: 'EN',
        languagesIncluded: [],
        condition: 'mint',
        notes: '',
        sortOrder: 0,
      },
    ],
  });

  assert.equal(result.completeness, 'Sealed');
  assert.equal(result.puristSatisfied, true);
  assert.equal(result.effectiveEstimatedValue, 185);
  assert.equal(result.profitLoss, 65);
});

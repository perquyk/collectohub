import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProductId } from './serialParser.js';

test('Parses PlayStation 1/2/3 PAL and NTSC serials accurately', () => {
  const ps1Pal = parseProductId('sles-03936');
  assert.equal(ps1Pal.recognized, true);
  assert.equal(ps1Pal.normalizedId, 'SLES-03936');
  assert.equal(ps1Pal.platformId, 'ps1');
  assert.equal(ps1Pal.region, 'PAL');

  const ps1Fr = parseProductId('SLES-03936-FR');
  assert.equal(ps1Fr.platformId, 'ps1');
  assert.equal(ps1Fr.probableBoxLanguage, 'FR');

  const ps2Pal = parseProductId('SCES-50003');
  assert.equal(ps2Pal.platformId, 'ps2');
  assert.equal(ps2Pal.region, 'PAL');

  const ps3Pal = parseProductId('BLES-00246');
  assert.equal(ps3Pal.platformId, 'ps3');
  assert.equal(ps3Pal.region, 'PAL');

  const ps1Usa = parseProductId('SLUS-00707');
  assert.equal(ps1Usa.platformId, 'ps1');
  assert.equal(ps1Usa.region, 'NTSC-U');
  assert.equal(ps1Usa.probableBoxLanguage, 'EN');
});

test('Parses Nintendo Home & Handheld codes including country/language suffixes', () => {
  const snesUk = parseProductId('SNSP-ZL-UKV');
  assert.equal(snesUk.recognized, true);
  assert.equal(snesUk.platformId, 'snes');
  assert.equal(snesUk.region, 'PAL');
  assert.equal(snesUk.probableBoxLanguage, 'EN');

  const snesFr = parseProductId('SNSP-MW-FRA');
  assert.equal(snesFr.platformId, 'snes');
  assert.equal(snesFr.probableBoxLanguage, 'FR');

  const n64Eur = parseProductId('NUS-P-NZLP-EUR');
  assert.equal(n64Eur.platformId, 'n64');
  assert.equal(n64Eur.region, 'PAL');

  const gcEur = parseProductId('DOL-P-GALE-EUR');
  assert.equal(gcEur.platformId, 'gc');
  assert.equal(gcEur.region, 'PAL');

  const gbaNl = parseProductId('AGB-P-BPEE-HOL');
  assert.equal(gbaNl.platformId, 'gba');
  assert.equal(gbaNl.probableBoxLanguage, 'NL');
});

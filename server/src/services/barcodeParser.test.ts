import test from 'node:test';
import assert from 'node:assert/strict';
import { parseBarcode } from './barcodeParser.js';

test('Validates and decodes EAN-13 and UPC-A retro game barcodes', () => {
  // Nintendo GameCube PAL Wind Waker EAN-13: 0045496390907 (check digit valid)
  const gc = parseBarcode('0045496390907');
  assert.ok(gc);
  assert.equal(gc.format, 'EAN-13');
  assert.equal(gc.validCheckDigit, true);
  assert.equal(gc.platformIdHint, 'gc');
  assert.equal(gc.publisherHint, 'Nintendo Europe/Global');
  assert.equal(gc.upc12, '045496390907');

  // 12-digit UPC-A normalizes to 13-digit EAN-13
  const upc = parseBarcode('045496390907');
  assert.ok(upc);
  assert.equal(upc.format, 'UPC-A');
  assert.equal(upc.validCheckDigit, true);
  assert.equal(upc.ean13, '0045496390907');

  // French Bandai / Infogrames prefix 3296580...
  const fr = parseBarcode('3296580802382');
  assert.ok(fr);
  assert.equal(fr.probableLanguage, 'FR');
  assert.equal(fr.publisherHint, 'Bandai / Infogrames Europe');

  // Non-barcode serial returns null
  assert.equal(parseBarcode('SLES-03936'), null);
});

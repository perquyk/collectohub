import test from 'node:test';
import assert from 'node:assert/strict';
import { extractShortCode, parseClrMameProDat } from './preservationSync.js';

const SAMPLE_REDUMP_PS1 = `
clrmamepro (
	name "Sony - PlayStation"
)

game (
	name "Digimon World 2003 (Europe) (En,Fr,De,Es,It)"
	region "Europe"
	language "English / French / German / Spanish / Italian"
	serial "SLES-03936"
	rom ( name "Digimon World 2003 (Europe) (En,Fr,De,Es,It).bin" serial "SLES-03936" )
)

game (
	name "Metal Gear Solid (Europe) (Disc 1)"
	region "Europe"
	serial "SLES-01370"
	rom ( name "Metal Gear Solid (Europe) (Disc 1).bin" serial "SLES-01370" )
)

game (
	name "Metal Gear Solid (Europe) (Disc 2)"
	region "Europe"
	serial "SLES-11370"
	rom ( name "Metal Gear Solid (Europe) (Disc 2).bin" serial "SLES-11370" )
)

game (
	name "Metal Gear Solid (France) (Disc 1)"
	region "France"
	serial "SLES-01506"
	rom ( name "Metal Gear Solid (France) (Disc 1).bin" serial "SLES-01506" )
)

game (
	name "Metal Gear Solid (Europe) (Demo 1)"
	region "Europe"
	serial "SLED-01400"
	rom ( name "Metal Gear Solid (Europe) (Demo 1).bin" serial "SLED-01400" )
)

game (
	name "Legend of Zelda, The - The Wind Waker (Europe) (En,Fr,De,Es,It)"
	region "Europe"
	language "English / French / German / Spanish / Italian"
	serial "DL-DOL-GZLP-EUR"
)
`;

test('Parses Redump ClrMamePro DAT for Multi-5, Single-lang FR, multi-disc, and Demo discs', () => {
  const games = parseClrMameProDat(SAMPLE_REDUMP_PS1);
  assert.equal(games.length, 6);

  const digimon = games.find((g) => g.serial === 'SLES-03936');
  assert.ok(digimon);
  assert.equal(digimon.cleanTitle, 'Digimon World 2003');
  assert.equal(digimon.languageTier, 'multi');
  assert.deepEqual(digimon.languages, ['EN', 'FR', 'DE', 'ES', 'IT']);

  const mgsFr = games.find((g) => g.serial === 'SLES-01506');
  assert.ok(mgsFr);
  assert.equal(mgsFr.cleanTitle, 'Metal Gear Solid');
  assert.equal(mgsFr.languageTier, 'single');
  assert.deepEqual(mgsFr.languages, ['FR']);
  assert.equal(mgsFr.discNumber, 1);

  const mgsDemo = games.find((g) => g.serial === 'SLED-01400');
  assert.ok(mgsDemo);
  assert.equal(mgsDemo.isDemo, true);

  const windWaker = games.find((g) => g.serial === 'DL-DOL-GZLP-EUR');
  assert.ok(windWaker);
  assert.equal(windWaker.cleanTitle, 'The Legend of Zelda - The Wind Waker');
  assert.equal(windWaker.shortCode, 'GZLP');
  assert.equal(extractShortCode('DOL-P-GZLP-EUR'), 'GZLP');
});

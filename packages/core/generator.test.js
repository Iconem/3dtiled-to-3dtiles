import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { generator, tilesetAsset, passThroughAsset, isOurGenerator, VERSION, TOOLKIT } from './generator.js';
import { buildImplicitTileset } from './octree.js';
import { placedTileset } from './placement.js';
import { buildPointsGlb } from './points-glb.js';
import { emptyGlb } from './gltf-cut.js';

const rootVersion = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const glbJson = (glb) => { const b = Buffer.from(glb.buffer ?? glb, glb.byteOffset ?? 0, glb.byteLength); return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)).trim()); };

test('one scheme: "3dtiled-to-3dtiles <tool> <version>", the version the root package.json\'s', () => {
  assert.equal(VERSION, rootVersion);
  assert.equal(generator('copc'), `${TOOLKIT} copc ${rootVersion}`);
  assert.ok(isOurGenerator(generator('merge')));
  assert.ok(!isOurGenerator('Cesium ion'));
});

test('tilesetAsset: 1.1, our generator, extra fields kept', () => {
  assert.deepEqual(tilesetAsset('sog'), { version: '1.1', generator: generator('sog') });
  assert.deepEqual(tilesetAsset('merge', { extras: { name: 'n' } }), { version: '1.1', generator: generator('merge'), extras: { name: 'n' } });
});

test('passThroughAsset: their generator stays, ours goes to extras, their extras kept', () => {
  const a = passThroughAsset({ version: '1.0', generator: 'Bentley ContextCapture', extras: { k: 1 } }, 'proxy');
  assert.deepEqual(a, { version: '1.0', generator: 'Bentley ContextCapture', extras: { k: 1, generator: generator('proxy') } });
  assert.deepEqual(passThroughAsset(undefined, 'proxy'), { version: '1.1', extras: { generator: generator('proxy') } });
});

test('the core writers name us: octree tileset, placement, POINTS and empty GLBs', async () => {
  const ts = buildImplicitTileset({ box: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], rootGeometricError: 1, contentGeometricError: 1, maxLevel: 1, subtreeLevels: 2, urlParam: 'u', tool: 'copc' });
  assert.equal(ts.asset.generator, generator('copc'));
  const placed = placedTileset('https://h/t.json', [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], { sphere: [0, 0, 0, 1], geometricError: 1 });
  assert.equal(placed.asset.generator, generator('placement'));
  assert.equal(placed.asset.extras.placedFrom, 'https://h/t.json');
  assert.equal(glbJson(await buildPointsGlb(new Float32Array([0, 0, 0]), null, 1)).asset.generator, generator('points'));
  assert.equal(glbJson(await emptyGlb()).asset.generator, generator('cut'));
});

// The small world set behind the demo link (aggregate-sets/world-sampler.json): a few open scans on every inhabited
// continent, copied from the other committed sets. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ecefToLlh } from '../core/index.js';

const DIR = new URL('./aggregate-sets/', import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8'));
const { entries } = read('world-sampler.json');
const CONTINENT = { FIN: 'Europe', POL: 'Europe', MWI: 'Africa', FRA: 'Europe', NPL: 'Asia', JPN: 'Asia', AUS: 'Oceania', NZL: 'Oceania', USA: 'North America', CAN: 'North America', BRA: 'South America' };

test('world-sampler: every inhabited continent', () => {
  assert.deepEqual([...new Set(entries.map((e) => CONTINENT[e.country]))].sort(), ['Africa', 'Asia', 'Europe', 'North America', 'Oceania', 'South America']);
});

test('world-sampler: meshes, point clouds and splats', () => {
  const n = (k) => entries.filter((e) => e.kind === k).length;
  assert.equal(entries.length, 11);
  assert.ok(n('mesh') >= 3 && n('points') >= 3 && n('splats') >= 2 && n('mesh') + n('points') + n('splats') === entries.length);
});

test('world-sampler: each entry is in another committed set (the two SuperSplat scenes are not), under an open licence, credited, placed, and needs no key', () => {
  const others = new Set(readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'world-sampler.json' && f !== 'restricted-meshes.json' && f !== 'vendor-meshes.json').flatMap((f) => read(f).entries.map((e) => e.url)));
  for (const e of entries) {
    assert.ok(others.has(e.url) || (e.format === 'sog' && e.page), `${e.name}: not in another set`);
    assert.match(e.licence, /^(CC BY|CC0|US public domain|Licence Ouverte|Open data)/, e.name);
    assert.doesNotMatch(e.licence, /\b(NC|ND)\b|non-?commercial/i, e.name);
    assert.ok(e.attribution && e.provider, e.name);
    assert.ok(!e.proxy, e.name);
    const [x, y, z, r] = e.bounds.sphere;
    assert.ok(r > 0 && r < 100_000 && e.bounds.footprint?.length > 3, e.name);
    const h = ecefToLlh(x, y, z);
    assert.ok(Object.values(h).every(Number.isFinite), e.name);
  }
});

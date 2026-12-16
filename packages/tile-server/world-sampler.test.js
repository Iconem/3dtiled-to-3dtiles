// The small world set behind the demo link (aggregate-sets/world-sampler.json): a few open scans on every inhabited
// continent, copied from the other committed sets. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ecefToLlh } from '../core/index.js';

const DIR = new URL('./aggregate-sets/', import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8'));
const { entries } = read('world-sampler.json');
const CONTINENT = { FIN: 'Europe', ITA: 'Europe', TZA: 'Africa', TKM: 'Asia', THA: 'Asia', JPN: 'Asia', AUS: 'Oceania', USA: 'North America', MEX: 'North America', PER: 'South America' };

test('world-sampler: every inhabited continent', () => {
  assert.deepEqual([...new Set(entries.map((e) => CONTINENT[e.country]))].sort(), ['Africa', 'Asia', 'Europe', 'North America', 'Oceania', 'South America']);
});

test('world-sampler: each entry is in another committed set, open, credited, placed, and needs no key', () => {
  const others = new Set(readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'world-sampler.json' && f !== 'restricted-meshes.json' && f !== 'vendor-meshes.json').flatMap((f) => read(f).entries.map((e) => e.url)));
  for (const e of entries) {
    assert.ok(others.has(e.url), `${e.name}: not in another set`);
    assert.match(e.licence, /^(CC BY|US public domain)/, e.name);
    assert.doesNotMatch(e.licence, /ND/, e.name);
    assert.ok(e.attribution && e.provider, e.name);
    assert.ok(!e.share && !e.proxy, e.name);
    const [x, y, z, r] = e.bounds.sphere;
    assert.ok(r > 0 && r < 50_000 && e.bounds.footprint?.length > 3, e.name);
    const h = ecefToLlh(x, y, z);
    assert.ok(Object.values(h).every(Number.isFinite), e.name);
  }
});

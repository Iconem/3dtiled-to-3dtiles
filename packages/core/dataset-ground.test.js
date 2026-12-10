// node --test packages/core/dataset-ground.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offsetFromSamples, sceneOffsetFromSamples } from './dataset-ground.js';

const bin = (h, top, cell = 10) => ({ lon: 0, lat: 0, h, top, cell, n: 100 });

test('open ground decides: roofs and a basement are left out', () => {
  // terrain at 100 m everywhere; the scan's open ground at 90 m (10 m too low)
  const samples = [
    bin(90, 90.5), bin(90.2, 91), bin(89.8, 90.6), bin(90, 90.4),       // open: a square, a street
    bin(90, 112), bin(91, 115),                                           // walls and roofs: top far above bottom
    bin(80, 93),                                                          // a basement under a courtyard
  ];
  const r = offsetFromSamples(samples, samples.map(() => 100));
  assert.equal(r.by, 'open ground');
  assert.equal(r.open, 4);
  assert.ok(Math.abs(r.dz - 10) < 0.25, `dz ${r.dz}`);
});

test('no open ground: the 70th percentile of the low bins, as before', () => {
  const samples = [bin(90, 110), bin(91, 112), bin(92, 120), bin(89, 105)];
  const r = offsetFromSamples(samples, samples.map(() => 100));
  assert.equal(r.by, 'low bins');
  assert.equal(r.dz, 10);
});

test('a terrain read both ways must agree too', () => {
  const samples = [bin(90, 90.5), bin(90, 90.5), bin(90, 90.5), bin(90, 140)];
  const terrain = [100, 100, 100, 100];
  const r = offsetFromSamples(samples, terrain, [100.2, 130, 130, 100]);   // a terrain building over two bins
  assert.equal(r.open, 1);
  assert.equal(r.by, 'low bins');
});

test('a scene: one offset from every dataset, placements counted', () => {
  // two datasets of one site: A's ground is 10 m low, B was already lifted 4 m by its placement and is 6 m low
  const a = { samples: [bin(90, 90.5), bin(90, 90.4), bin(90, 110)], terrain: [100, 100, 100] };
  const b = { samples: [bin(90, 90.3), bin(90, 90.2), bin(90, 90.1)], terrain: [100, 100, 100], lift: 4 };
  const r = sceneOffsetFromSamples([a, b]);
  assert.equal(r.datasets, 2);
  assert.equal(r.by, 'open ground');
  // open d: A 10, 10; B 6, 6, 6 → median 6
  assert.equal(r.dz, 6);
});

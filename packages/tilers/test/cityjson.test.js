// cityjson-to-3dtiles.js: CityJSONSeq (Roofer's output) to GLB tiles and a tileset.json. A synthetic building in
// EPSG:7415 (RD New + NAP, what Roofer writes for the Netherlands): its mesh must be a closed, outward solid of the
// right volume, coloured by its semantics, and its tile placed where it is on the globe, lifted by the geoid.
import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { epsgOfReference, projector, readSeq, tileOfSeq, cityjsonToTileset } from '../cityjson-to-3dtiles.js';
import { trianglesOf, solidChecks } from '../../tile-server/buildings/test-helpers.js';

// A 10 × 20 m block, 6 m high, in Amsterdam, with a gabled LoD 2.2 roof (ridge at 9 m along the long side) and a flat LoD 1.2.
function seqFile(dir) {
  const header = { type: 'CityJSON', version: '2.0', transform: { scale: [0.001, 0.001, 0.001], translate: [122000, 486000, 0] },
    metadata: { referenceSystem: 'https://www.opengis.net/def/crs/EPSG/0/7415' }, CityObjects: {}, vertices: [] };
  const m = (x, y, z) => [x * 1000, y * 1000, z * 1000];
  // 0-3 ground, 4-7 eaves at 6 m, 8-9 ridge at 9 m (x = 5), 10-13 flat roof at 6 m for LoD 1.2
  const vertices = [m(0, 0, 0), m(10, 0, 0), m(10, 20, 0), m(0, 20, 0), m(0, 0, 6), m(10, 0, 6), m(10, 20, 6), m(0, 20, 6), m(5, 0, 9), m(5, 20, 9)];
  const lod22 = { type: 'Solid', lod: '2.2', boundaries: [[
    [[3, 2, 1, 0]],                // ground, facing down
    [[0, 1, 5, 8, 4]], [[2, 3, 7, 9, 6]],   // gable walls
    [[1, 2, 6, 5]], [[3, 0, 4, 7]],         // long walls
    [[4, 8, 9, 7]], [[5, 6, 9, 8]],         // roof planes
  ]], semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'WallSurface' }, { type: 'RoofSurface' }], values: [[0, 1, 1, 1, 1, 2, 2]] } };
  const lod12 = { type: 'Solid', lod: '1.2', boundaries: [[[[3, 2, 1, 0]], [[0, 1, 5, 4]], [[1, 2, 6, 5]], [[2, 3, 7, 6]], [[3, 0, 4, 7]], [[4, 5, 6, 7]]]],
    semantics: { surfaces: [{ type: 'GroundSurface' }, { type: 'WallSurface' }, { type: 'RoofSurface' }], values: [[0, 1, 1, 1, 1, 2]] } };
  const feature = { type: 'CityJSONFeature', id: 'b1', vertices, CityObjects: {
    b1: { type: 'Building', children: ['b1-0'], attributes: { identificatie: 'NL.IMBAG.Pand.1', rf_h_ground: 0, rf_h_roof_max: 9, rf_roof_type: 'slanted' }, geometry: [] },
    'b1-0': { type: 'BuildingPart', parents: ['b1'], geometry: [lod12, lod22] },
  } };
  const f = path.join(dir, '122000_486000.city.jsonl');
  fs.writeFileSync(f, `${JSON.stringify(header)}\n${JSON.stringify(feature)}\n`);
  return f;
}

test('reference systems: the EPSG code of an OGC URL, a compound one read through its horizontal part', () => {
  assert.equal(epsgOfReference('https://www.opengis.net/def/crs/EPSG/0/7415'), 7415);
  assert.equal(epsgOfReference('urn:ogc:def:crs:EPSG::28992'), 28992);
  assert.equal(epsgOfReference('EPSG:2154'), 2154);
  assert.equal(epsgOfReference(undefined), null);
  const [lon, lat] = projector('EPSG:7415')(155000, 463000);   // the RD origin, Amersfoort
  assert.ok(Math.abs(lon - 5.3872) < 3e-3 && Math.abs(lat - 52.1552) < 2e-3, `${lon}, ${lat}`);   // Bessel to WGS84: a few metres
  assert.equal(projector('EPSG:999999'), null);
});

test('a building: a closed solid of the right volume, its LoD chosen, coloured by its surfaces', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cityjson-test-'));
  const seq = readSeq(seqFile(dir)), project = projector('EPSG:7415');
  const t = await tileOfSeq(seq, { project });
  const c = solidChecks(trianglesOf(t.mesh));
  assert.equal(c.open, 0, 'watertight');
  assert.equal(c.flipped, 0, 'every triangle wound as its normal');
  assert.ok(Math.abs(c.volume - (10 * 20 * 6 + 10 * 3 / 2 * 20)) < 0.5, `LoD 2.2 by default: ${c.volume} m³`);
  const flat = await tileOfSeq(seq, { project, lod: '1.2' });
  assert.ok(Math.abs(solidChecks(trianglesOf(flat.mesh)).volume - 1200) < 0.5, 'LoD 1.2 when asked for');
  assert.equal(t.buildings, 1);
  // three colours: walls, roof, ground
  const colours = new Set(); for (let i = 0; i < t.mesh.colors.length; i += 4) colours.add(t.mesh.colors.slice(i, i + 3).join());
  assert.equal(colours.size, 3);
  // NAP heights lifted by the geoid (about 43 m in Amsterdam), unless they are ellipsoidal already
  assert.ok(t.llh.minH > 40 && t.llh.minH < 46, `ground at ${t.llh.minH} m above the ellipsoid`);
  const ell = await tileOfSeq(seq, { project, seaLevel: false });
  assert.ok(Math.abs(ell.llh.minH) < 0.01);
});

test('heights in feet: the unit the CRS states is used, in the mesh and in the height table', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cityjson-test-'));
  seqFile(dir);
  const heights = async (crs) => {
    const out = path.join(dir, crs.replace(/\W/g, '')); await cityjsonToTileset(dir, out, { crs, seaLevel: false });
    const r = JSON.parse(fs.readFileSync(path.join(out, 'tileset.json'))).root.boundingVolume.region; return r[5] - r[4] - 2;   // the region has a metre of margin on both sides
  };
  const m = await heights('EPSG:28992'), ft = await heights('EPSG:28992+6360');
  assert.ok(Math.abs(m - 9) < 0.01 && Math.abs(ft - 9 * 1200 / 3937) < 0.01, `${m} m, ${ft} m`);
  const t = await tileOfSeq(readSeq(path.join(dir, '122000_486000.city.jsonl')), { project: projector('EPSG:7415'), zUnit: 0.3048 });
  assert.ok(Math.abs(solidChecks(trianglesOf(t.mesh)).volume - 1500 * 0.3048) < 0.5);
});

test('a folder of CityJSONSeq files → tileset.json, one leaf per file with its own frame', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cityjson-test-')), out = path.join(dir, 'out');
  seqFile(dir);
  const r = await cityjsonToTileset(dir, out);
  assert.deepEqual([r.tiles, r.buildings, r.crs], [1, 1, 'EPSG:7415']);
  const ts = JSON.parse(fs.readFileSync(path.join(out, 'tileset.json'), 'utf8'));
  assert.equal(ts.asset.version, '1.1');
  const [w, s, e, n] = ts.root.boundingVolume.region.map((v) => (v * 180) / Math.PI);
  assert.ok(w > 4.8 && e < 5 && s > 52.3 && n < 52.4, 'in Amsterdam');
  const leaf = ts.root.children[0];
  assert.equal(leaf.transform.length, 16);
  assert.ok(Math.hypot(...leaf.transform.slice(12, 15)) > 6.3e6, 'an ECEF frame');
  assert.ok(fs.statSync(path.join(out, leaf.content.uri)).size > 1000);
  assert.equal(fs.readFileSync(path.join(out, leaf.content.uri)).toString('latin1', 0, 4), 'glTF');
  await assert.rejects(cityjsonToTileset(path.join(dir, 'out', 'tiles'), path.join(dir, 'none')), /no \.city\.jsonl/);
});

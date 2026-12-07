// A mosaic names itself and its datasets through standard 3D Tiles 1.1 metadata: `tileset.metadata` (class
// `mosaic`) for the set, each dataset's tile `metadata` (class `dataset`), both with a property carrying the
// general semantic NAME, which is what the Blender add-on and CesiumJS read. Names come from the manifest,
// never from a set's file name or a share-link token. No network: bounds are baked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildAggregate, subtreeTileset } from './aggregate-live.js';
import { llhToEcef } from '../core/index.js';

const MODULE = pathToFileURL(fileURLToPath(new URL('./aggregate-live.js', import.meta.url))).href;

/** Baked bounds for a dataset at lon/lat: buildAggregate places it without a request. */
const at = (lon, lat) => ({ sphere: [...llhToEcef(lon, lat, 100), 300], geometricError: 300 });

/**
 * The 3D Tiles 1.1 rules for metadata entities (tileset.schema.json, metadataEntity, class.property, and the
 * general semantics of the 3d-tiles Semantics reference): every entity names a class of the schema, every
 * property it sets is declared there, a STRING property holds a string, and ID / NAME / DESCRIPTION are
 * STRING scalars. Returns the list of problems.
 */
function metadataProblems(ts) {
  const problems = [];
  const classes = ts.schema?.classes ?? {};
  if (ts.schema && (typeof ts.schema.id !== 'string' || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(ts.schema.id))) problems.push(`schema.id ${ts.schema.id}`);
  for (const [cn, c] of Object.entries(classes)) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(cn)) problems.push(`class id ${cn}`);
    for (const [pn, p] of Object.entries(c.properties ?? {})) {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(pn)) problems.push(`property id ${cn}.${pn}`);
      if (['ID', 'NAME', 'DESCRIPTION'].includes(p.semantic) && (p.type !== 'STRING' || p.array)) problems.push(`${cn}.${pn}: ${p.semantic} must be a STRING scalar`);
    }
    const sems = Object.values(c.properties ?? {}).map((p) => p.semantic).filter(Boolean);
    if (new Set(sems).size !== sems.length) problems.push(`${cn}: a semantic used twice`);
  }
  const entity = (where, e) => {
    if (!e) return;
    const c = classes[e.class];
    if (!c) { problems.push(`${where}: class ${e.class} not in the schema`); return; }
    for (const [k, v] of Object.entries(e.properties ?? {})) {
      const p = c.properties?.[k];
      if (!p) problems.push(`${where}: ${k} not declared in ${e.class}`);
      else if (p.type === 'STRING' && typeof v !== 'string') problems.push(`${where}: ${k} is not a string`);
    }
  };
  entity('tileset', ts.metadata);
  (function walk(t, p) { entity(p, t.metadata); entity(`${p}.content`, t.content?.metadata); (t.children ?? []).forEach((c, i) => walk(c, `${p}/${i}`)); })(ts.root, 'root');
  return problems;
}

/** What the Blender add-on does (feature_meta.TilesetMetadata.note): the value of the property with semantic NAME. */
function semanticName(ts, entity) {
  const cls = ts.schema?.classes?.[entity?.class];
  const prop = Object.entries(cls?.properties ?? {}).find(([, p]) => p.semantic === 'NAME')?.[0];
  return prop ? entity.properties?.[prop] : undefined;
}
const leaves = (t, out = []) => { if (t.content?.uri && !t.children) out.push(t); for (const c of t.children ?? []) leaves(c, out); return out; };

test('the mosaic and each dataset carry a NAME through 3D Tiles 1.1 metadata', async () => {
  const urls = ['https://a.example/rome/tileset.json', 'https://b.example/paris/tileset.json'];
  const known = { [urls[0]]: at(12.49, 41.89), [urls[1]]: at(2.35, 48.85) };
  const labels = { [urls[0]]: { id: 'r', name: 'Rome, Forum', description: 'Drone survey', project: 'Rome' }, [urls[1]]: { id: 'p', name: 'Paris' } };
  const ts = await buildAggregate(urls, { nest: 'off', known, labels, title: { name: 'Two capitals', description: 'A test set', provider: null } });
  assert.deepEqual(metadataProblems(ts), []);
  assert.equal(ts.asset.version, '1.1');
  assert.deepEqual(ts.metadata, { class: 'mosaic', properties: { name: 'Two capitals', description: 'A test set' } });
  assert.equal(semanticName(ts, ts.metadata), 'Two capitals');
  const byUri = Object.fromEntries(leaves(ts.root).map((t) => [t.content.uri, t]));
  assert.equal(semanticName(ts, byUri[urls[0]].metadata), 'Rome, Forum');
  assert.equal(semanticName(ts, byUri[urls[1]].metadata), 'Paris');
  assert.equal(byUri[urls[0]].metadata.properties.description, 'Drone survey');
  assert.equal(ts.schema.classes.dataset.properties.description.semantic, 'DESCRIPTION');
  assert.equal(ts.schema.classes.dataset.properties.id.semantic, 'ID');
});

test('no title: the mosaic is named by what it holds; a cut subtree keeps the mosaic\'s name', async () => {
  const two = ['https://a.example/x/tileset.json', 'https://a.example/y/tileset.json'];
  const ts = await buildAggregate(two, { nest: 'off', known: { [two[0]]: at(10, 45), [two[1]]: at(11, 45) } });
  assert.deepEqual(ts.metadata, { class: 'mosaic', properties: { name: 'Mosaic of 2 datasets' } });
  assert.equal(ts.asset.extras.name, 'Mosaic of 2 datasets');
  assert.deepEqual(metadataProblems(ts), []);
  const urls = two.slice(0, 1);
  const named = await buildAggregate(urls, { nest: 'off', known: { [urls[0]]: at(10, 45) }, title: { name: 'Set' } });
  const sub = subtreeTileset(named, named.root, 2, (k) => `?cell=${k}`, '(root)');
  assert.deepEqual(sub.metadata, named.metadata);
  assert.deepEqual(metadataProblems(sub), []);
});

/** One request against a fresh process (the sets directory is read per request): { status, body }. */
function request(env, url) {
  const script = `
    import { handleAggregate } from ${JSON.stringify(MODULE)};
    const req = { method: 'GET', headers: { host: 'test' }, async *[Symbol.asyncIterator]() {} };
    let status = 0, out = '';
    const res = { writeHead(s) { status = s; return res; }, setHeader() {}, write(c) { out += c; return true; }, end(c) { if (c) out += c; process.stdout.write(JSON.stringify({ status, body: out })); process.exit(0); } };
    await handleAggregate(req, res, new URL(${JSON.stringify(url)}, 'http://test'));`;
  return new Promise((resolve, reject) => {
    execFile(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, ...env }, timeout: 20000, maxBuffer: 64 << 20 }, (err, stdout) => {
      if (err && !stdout) return reject(err);
      try { resolve(JSON.parse(stdout)); } catch { reject(new Error(`no answer: ${stdout}`)); }
    });
  });
}

test('?set=: names from the manifest (label, title), never its file name nor a share-link token; hide= still works', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'agg-meta-'));
  const sets = path.join(dir, 'sets');
  await mkdir(sets);
  const env = { AGGREGATE_CACHE_DIR: dir, AGGREGATE_SETS_DIR: sets };
  const entries = [
    { url: 'https://a.example/one/tileset.json', format: '3dtiles', name: 'One', bounds: at(2, 48) },
    { url: 'https://a.example/two/tileset.json', format: '3dtiles', label: 'Two (label)', bounds: at(3, 48) },
    { url: 'https://a.example/three/tileset.json', format: '3dtiles', title: 'Three (title)', bounds: at(4, 48) },
    { url: 'https://share.example/s/Zk3q9TxW2pLmN8vR4sYb7cDe/tileset.json', format: '3dtiles', bounds: at(5, 48) },
    { url: 'https://a.example/scenes/tileset.json', format: '3dtiles', project: 'Proj', scene: 'Nave', bounds: at(6, 48) },
  ];
  try {
    await writeFile(path.join(sets, 'labelled.json'), JSON.stringify({ label: 'My labelled set', description: 'Five datasets', entries }));
    await writeFile(path.join(sets, 'secret-n4m3.json'), JSON.stringify({ unlisted: true, entries }));
    const r = await request(env, '/aggregate/tileset.json?set=labelled&nest=geodetic');
    assert.equal(r.status, 200, r.body);
    const ts = JSON.parse(r.body);
    assert.deepEqual(metadataProblems(ts), []);
    assert.equal(semanticName(ts, ts.metadata), 'My labelled set');
    assert.equal(ts.metadata.properties.description, 'Five datasets');
    const names = Object.fromEntries(leaves(ts.root).map((t) => [t.content.uri, semanticName(ts, t.metadata)]));
    assert.equal(names[entries[0].url], 'One');
    assert.equal(names[entries[1].url], 'Two (label)');
    assert.equal(names[entries[2].url], 'Three (title)');
    assert.equal(names[entries[3].url], undefined, 'a share link gets no name from its URL');
    assert.equal(names[entries[4].url], 'Nave');
    assert.ok(!JSON.stringify(Object.values(names)).includes('Zk3q9TxW'));

    // the ids hide= takes are unchanged
    const id = leaves(ts.root).find((t) => t.content.uri === entries[0].url).metadata.properties.id;
    const hidden = JSON.parse((await request(env, `/aggregate/tileset.json?set=labelled&nest=geodetic&hide=${id}`)).body);
    assert.equal(leaves(hidden.root).length, entries.length - 1);
    assert.ok(!leaves(hidden.root).some((t) => t.content.uri === entries[0].url));

    // an unlisted set without a label is named by its size: its file name (its secret) is not published
    const s = JSON.parse((await request(env, '/aggregate/tileset.json?set=secret-n4m3&nest=geodetic')).body);
    assert.equal(semanticName(s, s.metadata), 'Mosaic of 5 datasets');
    assert.equal(s.asset.extras.name, 'Mosaic of 5 datasets');
    assert.ok(!JSON.stringify(s).includes('secret-n4m3'));

    // &name= renames the mosaic and changes nothing else of it
    const renamed = JSON.parse((await request(env, '/aggregate/tileset.json?set=labelled&nest=geodetic&name=My%20survey')).body);
    assert.deepEqual(metadataProblems(renamed), []);
    assert.equal(semanticName(renamed, renamed.metadata), 'My survey');
    assert.equal(renamed.asset.extras.name, 'My survey');
    assert.equal(renamed.metadata.properties.description, 'Five datasets');
    assert.deepEqual(renamed.root, ts.root);

    // the groups of the nested tree are named too, through a class of the same schema
    const groups = [];
    (function walk(t) { if (t.children) { groups.push(t); t.children.forEach(walk); } })(ts.root);
    assert.ok(groups.length >= 1);
    for (const g of groups) assert.match(semanticName(ts, g.metadata), /^\d+ datasets/);
    assert.match(semanticName(ts, ts.root.metadata), /^5 datasets/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('counts by format and external tilesets: the root tileset, index.json and demo.json agree', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'agg-counts-'));
  const sets = path.join(dir, 'sets');
  await mkdir(sets);
  const env = { AGGREGATE_CACHE_DIR: dir, AGGREGATE_SETS_DIR: sets };
  const ring = [[2, 48], [2.01, 48], [2.01, 48.01], [2, 48]];
  const entries = [
    { url: 'https://a.example/one/tileset.json', format: '3dtiles', name: 'One', bounds: { ...at(2, 48), footprint: ring, footprints: [ring, ring] } },
    { url: 'https://a.example/two/tileset.json', name: 'Two', bounds: at(3, 48) },
    { url: 'https://a.example/a.copc.laz', format: 'copc', name: 'Cloud', bounds: at(4, 48) },
    { url: 'https://a.example/SceneServer', format: 'i3s', name: 'Mesh', bounds: at(5, 48) },
  ];
  try {
    await writeFile(path.join(sets, 'mixed.json'), JSON.stringify({ label: 'Mixed', entries }));
    const formats = { '3dtiles': 2, copc: 1, i3s: 1 };
    const ts = JSON.parse((await request(env, '/aggregate/tileset.json?set=mixed&nest=geodetic')).body);
    assert.deepEqual(ts.asset.extras.formats, formats);
    assert.deepEqual(ts.asset.extras.externalTilesets, { datasets: 4, groups: 0, inline: 4 });
    const index = JSON.parse((await request(env, '/aggregate/index.json?set=mixed&nest=geodetic')).body);
    assert.deepEqual(index.formats, formats);
    assert.deepEqual(index.externalTilesets, { datasets: 4, groups: 0, inline: 4 });
    const demo = JSON.parse((await request(env, '/aggregate/demo.json')).body);
    assert.deepEqual(demo.mixed.formats, formats);
    assert.deepEqual(demo.mixed.externalTilesets, { datasets: 4, groups: 0 });
    assert.ok(!JSON.stringify(demo.mixed).includes('footprint'), 'outlines stay in the manifest');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// A finished tileset on this machine opens through /tiles, its files through /local, and nothing else does.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { handleLocalTileset, allowLocalTileset } from './local-tileset.js';

const box = { box: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] };
const ts = (uri, more = {}) => JSON.stringify({ asset: { version: '1.1' }, geometricError: 9, root: { boundingVolume: box, geometricError: 5, refine: 'ADD', content: { uri }, ...more } });

test('a local tileset, its tiles and the tilesets beside it', async (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'local ts-')), saved = { ...process.env };
  const write = (f, body) => { const p = path.join(d, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); return p; };
  const merged = write('all/venezia.json', ts('../part%201/tileset.json'));
  write('part 1/tileset.json', ts('tiles/a.glb')); write('part 1/tiles/a.glb', 'glb!'); write('part 1/notes.txt', 'x'); write('part 1/.hidden.json', '{}');
  const secret = write('secret.json', '{"key":1}'), other = write('other/tileset.json', ts('x.glb'));
  const srv = http.createServer(async (q, r) => { const u = new URL(q.url, 'http://x'); if (!await handleLocalTileset(q, r, u)) { r.writeHead(501); r.end(); } });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  t.after(() => { srv.close(); Object.assign(process.env, { TILED_ALLOW_EXPORT: saved.TILED_ALLOW_EXPORT ?? '', TILED_LOCAL_SOURCES: saved.TILED_LOCAL_SOURCES ?? '' }); fs.rmSync(d, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${srv.address().port}`;
  const open = (file, q = '') => fetch(`${base}/tiles/tileset.json?url=${encodeURIComponent(file)}${q}`);
  const local = (file) => fetch(`${base}/local/${file.split(/[\\/]/).filter(Boolean).map(encodeURIComponent).join('/')}`);

  process.env.TILED_ALLOW_EXPORT = ''; process.env.TILED_LOCAL_SOURCES = '';
  assert.equal((await open(merged)).status, 501, 'a public server leaves it alone');
  assert.equal((await local(merged)).status, 403);

  process.env.TILED_ALLOW_EXPORT = '1';
  const r = await open(merged);
  assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), '*');
  const j = await r.json();
  const child = await fetch(new URL(j.root.content.uri, r.url));                         // as a viewer follows it: ../part%201/tileset.json
  assert.equal(child.status, 200);
  const tile = await fetch(new URL((await child.json()).root.content.uri, child.url));
  assert.equal(tile.headers.get('content-type'), 'model/gltf-binary'); assert.equal(await tile.text(), 'glb!');

  assert.equal((await local(secret)).status, 403, 'a JSON outside the folders opened');
  assert.equal((await local(other)).status, 403, 'a tileset nobody opened');
  assert.equal((await local(path.join(d, 'part 1/notes.txt'))).status, 403, 'not a file of a tileset');
  assert.equal((await local(path.join(d, 'part 1/.hidden.json'))).status, 403);
  assert.equal((await fetch(`${base}/local/${encodeURIComponent(path.join(d, 'part 1'))}%2F..%2Fsecret.json`)).status, 403, 'a path that leaves the folder');
  assert.equal((await local(path.join(d, 'part 1/tiles/none.glb'))).status, 404);
  assert.equal((await open(secret)).status, 501, 'a JSON that is no tileset');
  assert.equal((await open(merged, '&format=potree')).status, 501, 'a format asked for is not overruled');

  const folder = await (await open(path.dirname(other), '&lon=12.34&lat=45.43')).json();  // the folder itself, placed on the globe
  assert.ok(Math.hypot(...folder.root.transform.slice(12, 15)) > 6.3e6);

  process.env.TILED_ALLOW_EXPORT = '';
  assert.equal(allowLocalTileset(merged), merged);                                       // what `3dtiled serve` does
  assert.equal((await open(merged)).status, 200);
  assert.equal((await open(other)).status, 501, 'and only that one');
});

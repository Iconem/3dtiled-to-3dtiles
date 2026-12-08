// /vendor/<vendor>/<id>/<path>: Pix4D, DroneDeploy and iTwin public shares, whose short-lived key the server fetches the
// way each vendor's own share page does, then signs or rewrites every tile request. The vendors are mocked: no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { handleVendorShare, shareAvailable, vendorShareUrlFor, presignS3, __test } from './vendor-share-live.js';
import { __test as agg, entryProbeUrl } from './aggregate-live.js';

const dir = mkdtempSync(path.join(tmpdir(), 'vendor-shares-'));
const file = path.join(dir, 'vendor-shares.json');
const SHARES = {
  pix4d: { 1234: { shareToken: 'p4dsharetoken0000' } },
  dronedeploy: { '6024774f5b0b537fc3409ba6': { shareJwt: 'ddsharejwt.aaa.bbb' } },
  itwin: {
    'aaaaaaaa-0000-0000-0000-000000000001': { iTwinId: 'tw-1', shareKey: 'itwinsharekey' },
    'aaaaaaaa-0000-0000-0000-000000000002': { iTwinId: 'tw-2', clientId: 'svc-me', clientSecret: 'svc-secret' },
  },
};
writeFileSync(file, JSON.stringify(SHARES));
test.after(() => rmSync(dir, { recursive: true, force: true }));

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (payload) => `${b64({ alg: 'HS256' })}.${b64(payload)}.c2ln`;
const tileset = (uri, extra = {}) => ({ asset: { version: '1.0' }, geometricError: 100, root: { boundingVolume: { sphere: [1, 2, 3, 50] }, geometricError: 10, refine: 'REPLACE', content: { uri }, ...extra } });
const reply = (body, status = 200, type = 'application/json') =>
  new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), { status, headers: { 'content-type': type } });

/** A fake `fetch` routing by URL prefix; records every call. */
function mockFetch(routes) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    for (const [prefix, fn] of routes) if (String(url).startsWith(prefix)) return fn(String(url), init);
    return reply({ error: 'no route' }, 404);
  };
  f.calls = calls;
  return f;
}

/** Calls the handler as the server would; the answer as { status, headers, body (Buffer), json? }. */
async function get(pathname) {
  const u = new URL(pathname, 'http://[::1]:3412');
  let status, headers, body;
  const res = { writeHead(s, h) { status = s; headers = h; }, setHeader() {}, end(b) { body = Buffer.from(b ?? ''); } };
  const handled = await handleVendorShare({ method: 'GET', headers: {} }, res, u);
  assert.equal(handled, true);
  let json; try { json = JSON.parse(body.toString('utf8')); } catch { /* binary */ }
  return { status, headers, body, json };
}

function setup(routes) {
  __test.reset();
  process.env.VENDOR_SHARES_FILE = file;
  const f = mockFetch(routes);
  __test.setFetch(f);
  return f;
}

const P4D_CREDS = (exp = new Date(Date.now() + 12 * 3600e3)) => ({
  access_key: 'ASIAEXAMPLE', secret_key: 'secretexample', session_token: 'sessiontokenexample', expiration: exp.toISOString(),
  bucket: 'prod-pix4d-cloud-eu-central-1', key: 'org_grp-x/project-1234', region: 'eu-central-1',
});
const S3 = 'https://prod-pix4d-cloud-eu-central-1.s3.eu-central-1.amazonaws.com/org_grp-x/project-1234/';

// ── signing ──────────────────────────────────────────────────────────────────────────────────────

test('presignS3 reproduces the AWS SigV4 query-string example (GET test.txt, examplebucket, 2013-05-24)', () => {
  const url = presignS3({ host: 'examplebucket.s3.amazonaws.com', bucket: 'examplebucket', region: 'us-east-1', access_key: ['AKIA', 'IOSFODNN7EXAMPLE'].join('')   /* AWS's documented example key */, secret_key: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' },
    ['test.txt'], { now: new Date('2013-05-24T00:00:00Z'), expires: 86400 });
  assert.match(url, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
});

// ── Pix4D ────────────────────────────────────────────────────────────────────────────────────────

test('pix4d: one STS fetch for the share, every S3 GET signed, the tileset rewritten, no key in any answer', async () => {
  const f = setup([
    ['https://cloud.pix4d.com/project/api/v3/projects/1234/s3_credentials/', () => reply(P4D_CREDS())],
    [`${S3}tiled_mesh/mesh.json`, () => reply(tileset(`${S3}tiled_mesh/data/0.b3dm`, { children: [{ boundingVolume: { sphere: [1, 2, 3, 5] }, geometricError: 0, content: { uri: 'data/1.b3dm' } }] }))],
    [`${S3}tiled_mesh/data/`, () => reply(new Uint8Array([0x62, 0x33, 0x64, 0x6d]), 200, 'application/octet-stream')],
  ]);
  const root = await get('/vendor/pix4d/1234/tiled_mesh/mesh.json');
  assert.equal(root.status, 200);
  assert.equal(root.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(root.json.root.content.uri, '/vendor/pix4d/1234/tiled_mesh/data/0.b3dm', 'an absolute URI into the project becomes this route');
  assert.equal(root.json.root.children[0].content.uri, 'data/1.b3dm', 'a relative URI resolves against the mirrored path as it is');
  assert.equal(root.json.asset.extras.name, 'mesh');
  const tile = await get('/vendor/pix4d/1234/tiled_mesh/data/1.b3dm');
  assert.equal(tile.status, 200);
  assert.equal(tile.body.toString(), 'b3dm');
  const s3 = f.calls.filter((c) => c.url.startsWith(S3));
  assert.equal(s3.length, 2);
  for (const c of s3) {
    const u = new URL(c.url);
    assert.equal(u.searchParams.get('X-Amz-Security-Token'), 'sessiontokenexample');
    assert.match(u.searchParams.get('X-Amz-Credential'), /^ASIAEXAMPLE\/\d{8}\/eu-central-1\/s3\/aws4_request$/);
    assert.match(u.searchParams.get('X-Amz-Signature'), /^[0-9a-f]{64}$/);
  }
  assert.equal(f.calls.filter((c) => c.url.includes('s3_credentials')).length, 1, 'the key is fetched once');
  for (const a of [root, tile]) assert.doesNotMatch(a.body.toString('latin1'), /secretexample|sessiontokenexample|p4dsharetoken|X-Amz/);
});

test('pix4d: a key about to expire is fetched again; a 403 (revoked key) refetches it once', async () => {
  let n = 0, denied = 1;
  const f = setup([
    ['https://cloud.pix4d.com/', () => { n++; return reply(P4D_CREDS(new Date(Date.now() + (n === 1 ? 30e3 : 12 * 3600e3)))); }],
    [S3, () => (denied-- > 0 ? reply('<Error>AccessDenied</Error>', 403, 'application/xml') : reply(new Uint8Array([1, 2]), 200, 'application/octet-stream'))],
  ]);
  await get('/vendor/pix4d/1234/a.b3dm');            // key 1 (30 s left: inside the margin), 403, key 2, 200
  assert.equal(n, 2);
  const again = await get('/vendor/pix4d/1234/b.b3dm');
  assert.equal(again.status, 200);
  assert.equal(n, 2, 'key 2 is still fresh');
  assert.equal(f.calls.filter((c) => c.url.startsWith(S3)).length, 3);
});

test('pix4d: a failing credentials endpoint answers 502 and is not asked again for a minute', async () => {
  const f = setup([['https://cloud.pix4d.com/', () => reply({ detail: 'down' }, 500)]]);
  const a = await get('/vendor/pix4d/1234/a.b3dm');
  const b = await get('/vendor/pix4d/1234/b.b3dm');
  assert.equal(a.status, 502);
  assert.equal(b.status, 502);
  assert.equal(f.calls.length, 1);
  assert.doesNotMatch(a.body.toString(), /p4dsharetoken/);
});

// ── DroneDeploy ──────────────────────────────────────────────────────────────────────────────────

test('dronedeploy: the plan API gives the tiles JWT, sent with each tile in the accept header', async () => {
  const tilesJwt = jwt({ aud: 'dronedeploy_3d_tiles_prod', template: 'https://3d-tiles-prod.dronedeploy.com/60251954380f1ee20cc1c913/', exp: Math.floor(Date.now() / 1000) + 4 * 86400 });
  const other = jwt({ exp: Math.floor(Date.now() / 1000) + 86400, scope: ['x'] });
  const f = setup([
    ['https://www.dronedeploy.com/api/v1/plan/6024774f5b0b537fc3409ba6', (u, init) => (init.headers['x-dd-public-token'] === 'ddsharejwt.aaa.bbb'
      ? reply({ name: 'Zomba', layer: { layers: [{ jwt: other }, { jwt: tilesJwt }] } }) : reply({}, 403))],
    ['https://3d-tiles-prod.dronedeploy.com/60251954380f1ee20cc1c913/mesh_tileset/tileset.json', () => reply(tileset('0/0.b3dm'))],
  ]);
  const r = await get('/vendor/dronedeploy/6024774f5b0b537fc3409ba6/mesh_tileset/tileset.json');
  assert.equal(r.status, 200);
  assert.equal(r.json.root.content.uri, '0/0.b3dm');
  const tileCall = f.calls.find((c) => c.url.includes('3d-tiles-prod'));
  assert.equal(tileCall.init.headers.accept, `*/*;access_token=${tilesJwt}`);
  assert.doesNotMatch(r.body.toString(), /eyJ|ddsharejwt/);
});

test('dronedeploy: a plan without a 3D tiles token is a 502, not a crash', async () => {
  setup([['https://www.dronedeploy.com/', () => reply({ layer: { layers: [] } })]]);
  const r = await get('/vendor/dronedeploy/6024774f5b0b537fc3409ba6/mesh_tileset/tileset.json');
  assert.equal(r.status, 502);
  assert.match(r.body.toString(), /no 3D tiles token/);
});

// ── iTwin ────────────────────────────────────────────────────────────────────────────────────────

const SAS = 'https://realityblobprodeussa01.blob.core.windows.net/aaaaaaaa-0000-0000-0000-000000000001?sv=2020&se=2099-01-01T00%3A00%3A00Z&sr=c&sp=rl&sig=abcd';
test('itwin: a share key (Basic) gives the readaccess SAS, appended to every blob GET; names with spaces keep working', async () => {
  const f = setup([
    ['https://api.bentley.com/reality-management/reality-data/aaaaaaaa-0000-0000-0000-000000000001/readaccess?iTwinId=tw-1',
      (u, init) => (init.headers.Authorization === 'Basic itwinsharekey' ? reply({ _links: { containerUrl: { href: SAS } } }) : reply({}, 401))],
    ['https://realityblobprodeussa01.blob.core.windows.net/aaaaaaaa-0000-0000-0000-000000000001/Aerial%20Mapping%20-%20Mesh.json?sv=', () => reply(tileset('Data/Tile_0.b3dm'))],
  ]);
  const r = await get('/vendor/itwin/aaaaaaaa-0000-0000-0000-000000000001/Aerial%20Mapping%20-%20Mesh.json');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.root.content.uri, 'Data/Tile_0.b3dm');
  assert.ok(f.calls.at(-1).url.endsWith('&sig=abcd'));
  assert.doesNotMatch(r.body.toString(), /sig=|itwinsharekey/);
});

test('itwin: client credentials of one\'s own service app are exchanged for a bearer token first', async () => {
  const f = setup([
    ['https://ims.bentley.com/connect/token', (u, init) => {
      const b = new URLSearchParams(init.body);
      return b.get('grant_type') === 'client_credentials' && b.get('client_id') === 'svc-me' ? reply({ access_token: 'bearer-abc', expires_in: 3600 }) : reply({}, 400);
    }],
    ['https://api.bentley.com/', (u, init) => (init.headers.Authorization === 'Bearer bearer-abc' ? reply({ _links: { containerUrl: { href: SAS.replace('0001?', '0002?') } } }) : reply({}, 401))],
    ['https://realityblobprodeussa01.blob.core.windows.net/', () => reply(new Uint8Array([7]), 200, 'application/octet-stream')],
  ]);
  const r = await get('/vendor/itwin/aaaaaaaa-0000-0000-0000-000000000002/Data/t.b3dm');
  assert.equal(r.status, 200);
  assert.equal(f.calls.length, 3);
});

// ── the route's guards ───────────────────────────────────────────────────────────────────────────

test('the route refuses paths leaving the dataset, unknown vendors, unknown shares, and answers 404 without the file', async () => {
  const f = setup([]);
  assert.equal((await get('/vendor/pix4d/1234/../x.json')).status, 400);
  assert.equal((await get('/vendor/pix4d/1234/a%2F..%2Fb.json')).status, 400, 'an encoded slash inside a segment');
  assert.equal((await get('/vendor/acme/1234/a.json')).status, 404);
  assert.equal((await get('/vendor/pix4d/9999/a.json')).status, 404);
  delete process.env.VENDOR_SHARES_FILE;
  assert.equal((await get('/vendor/pix4d/1234/a.json')).status, 404);
  assert.equal(f.calls.length, 0, 'nothing reached a vendor');
});

test('a vendor that hangs: requests time out (504), and beyond the queue they are refused at once (503)', async () => {
  const hang = (u, init) => new Promise((resolve, reject) => init.signal?.addEventListener('abort', () => reject(init.signal.reason)));
  setup([['https://cloud.pix4d.com/', () => reply(P4D_CREDS())], [S3, hang]]);
  Object.assign(__test.LIMITS, { tileTimeoutMs: 50, maxInFlight: 1, maxQueued: 1 });
  const alive = setInterval(() => {}, 20);   // AbortSignal.timeout's timer does not hold the event loop open by itself
  const all = await Promise.all([get('/vendor/pix4d/1234/a.b3dm'), get('/vendor/pix4d/1234/b.b3dm'), get('/vendor/pix4d/1234/c.b3dm')]);
  clearInterval(alive);
  const codes = all.map((r) => r.status).sort();
  assert.deepEqual(codes, [503, 504, 504]);
});

// ── the sets ─────────────────────────────────────────────────────────────────────────────────────

test('a set entry with a share: kept only where the private file holds it, handed out through /vendor', () => {
  __test.reset();
  process.env.VENDOR_SHARES_FILE = file;
  const e = { format: '3dtiles', url: `${S3}tiled_mesh/mesh.json`, share: { vendor: 'pix4d', id: '1234', path: 'tiled_mesh/mesh.json' } };
  assert.equal(shareAvailable(e), true);
  assert.equal(shareAvailable({ ...e, share: { ...e.share, id: '9999' } }), false);
  assert.equal(shareAvailable({ url: 'https://x.example/tileset.json' }), true, 'an entry without a share is not concerned');
  const o = 'https://tiles.example';
  assert.equal(agg.childUrlFor(e, o), `${o}/vendor/pix4d/1234/tiled_mesh/mesh.json`);
  assert.equal(entryProbeUrl(e, o), `${o}/vendor/pix4d/1234/tiled_mesh/mesh.json`);
  assert.equal(vendorShareUrlFor({ vendor: 'itwin', id: 'abc', path: 'Aerial Mapping - Mesh.json' }, o), `${o}/vendor/itwin/abc/Aerial%20Mapping%20-%20Mesh.json`);
  delete process.env.VENDOR_SHARES_FILE;
  assert.equal(shareAvailable(e), false, 'no file, no entry');
});

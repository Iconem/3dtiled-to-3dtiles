// The hosts that answer only with their own viewer as the referring page (HOST_HEADERS in proxy-live.js): /proxy sends
// that Referer upstream, for the tileset JSON and for each tile, and the aggregate does not hand them out directly.
// Leica Geosystems' sample bucket (CityMapper-2 meshes, vendor-meshes) since 2026-12-27. The upstream is stubbed: no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleProxy, needsUpstreamHelp, upstreamFetch } from './proxy-live.js';

const LEICA = 'https://hxgn-cp-abs-samples.s3.amazonaws.com/CM/Munich-20201025/Mesh/tileset.json';
const VIEWER = 'https://samples.processing.services.hxgncontent.com/';

/** fetch() replaced for the test: 403 without the viewer's Referer, as the bucket answers; the requests are kept. */
function stubFetch(t, body) {
  const seen = [], real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const h = new Headers(init.headers);
    seen.push({ url: String(url), referer: h.get('referer') });
    if (h.get('referer') !== VIEWER) return new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403, headers: { 'content-type': 'application/xml' } });
    return typeof body === 'string' || body instanceof Uint8Array
      ? new Response(body, { status: 200, headers: { 'content-type': 'application/octet-stream' } })
      : new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  t.after(() => { globalThis.fetch = real; });
  return seen;
}
function fakeRes() {
  const res = { status: 0, headers: {}, body: null };
  res.writeHead = (s, h) => { res.status = s; res.headers = h; };
  res.end = (b) => { res.body = b; };
  return res;
}

test('host headers: the Leica bucket needs the server (not handed out at its own address)', () => {
  assert.equal(needsUpstreamHelp(LEICA), true);
  assert.equal(needsUpstreamHelp('https://example.com/tileset.json'), false);
});

test('host headers: upstreamFetch sends the Leica viewer as the Referer', async (t) => {
  const seen = stubFetch(t, { asset: { version: '1.0' } });
  const r = await upstreamFetch(LEICA);
  assert.equal(r.status, 200);
  assert.equal(seen[0].referer, VIEWER);
});

test('host headers: a Leica tileset through /proxy/tileset.json loads, its tiles go through /proxy with the Referer', async (t) => {
  const tileset = { asset: { version: '1.0' }, geometricError: 60, root: { boundingVolume: { region: [0.2018, 0.8398, 0.2028, 0.8403, 480, 634] }, geometricError: 30, refine: 'REPLACE', content: { uri: 'Data/0/0.b3dm' } } };
  const seen = stubFetch(t, tileset);
  const res = fakeRes();
  const u = new URL(`http://localhost/proxy/tileset.json?url=${encodeURIComponent(LEICA)}`);
  assert.equal(await handleProxy({ headers: {} }, res, u), true);
  assert.equal(res.status, 200);
  assert.equal(seen[0].referer, VIEWER);
  const out = JSON.parse(res.body);
  const tile = out.root.content.uri;
  assert.match(tile, /^\/proxy\/p\/https\/hxgn-cp-abs-samples\.s3\.amazonaws\.com\/CM\/Munich-20201025\/Mesh\/Data\/0\/0\.b3dm/);
  assert.equal(res.headers['Access-Control-Allow-Origin'], '*');

  // the tile, through the address the tileset gave it
  const seenTile = stubFetch(t, new Uint8Array([0x62, 0x33, 0x64, 0x6d]));
  const res2 = fakeRes();
  assert.equal(await handleProxy({ headers: {} }, res2, new URL(`http://localhost${tile}`)), true);
  assert.equal(res2.status, 200);
  assert.equal(seenTile[0].url, 'https://hxgn-cp-abs-samples.s3.amazonaws.com/CM/Munich-20201025/Mesh/Data/0/0.b3dm');
  assert.equal(seenTile[0].referer, VIEWER);
  assert.equal(Buffer.from(res2.body).toString('latin1'), 'b3dm');
});

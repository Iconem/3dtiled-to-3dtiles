/**
 * gltf1-inline.js — make a b3dm's glTF 1.0 self-contained before the upgrade route converts it.
 *
 * Macao's 3D Map meshes (gvi-hk) keep their textures and shaders next to the tiles: a binary glTF 1.0
 * (KHR_binary_glTF) whose images say `../images/<tile>/<id>.jpg`. The converter only takes a self-contained model ("glTF
 * model references separate files but no resourceDirectory is supplied"), so every tile answered 500 and the three
 * Macao datasets drew nothing in either renderer. Each external uri is fetched relative to the tile and written back as
 * a data: uri; one that cannot be fetched becomes a 1×1 grey pixel (an image) or an empty data: uri, so the geometry
 * still shows. Anything else (glTF 2.0, no external uri) is returned unchanged.
 */
const GREY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN4+P//fwAJlwPyZRX5FgAAAABJRU5ErkJggg==';
const cache = new Map();                          // absolute url → data: uri (textures are shared between tiles)
const CACHE_MAX = 128;

const mimeOf = (url, header) => header?.split(';')[0]
  || (/\.png$/i.test(url) ? 'image/png' : /\.jpe?g$/i.test(url) ? 'image/jpeg' : /\.(glsl|vert|frag|shader)$/i.test(url) ? 'text/plain' : 'application/octet-stream');

async function dataUriOf(abs, fetcher, isImage) {
  if (cache.has(abs)) return cache.get(abs);
  let uri;
  try {
    const r = await fetcher(abs);
    if (!r.ok) throw new Error(String(r.status));
    const buf = Buffer.from(await r.arrayBuffer());
    uri = `data:${mimeOf(abs, r.headers.get('content-type'))};base64,${buf.toString('base64')}`;
  } catch {
    uri = isImage ? GREY_PNG : 'data:,';
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(abs, uri);
  return uri;
}

/** `b3dm` with its glTF 1.0's external uris inlined (resolved against `tileUrl`, fetched with `fetcher`). */
export async function inlineGltf1Resources(b3dm, tileUrl, fetcher = fetch) {
  if (b3dm.length < 48 || b3dm.toString('latin1', 0, 4) !== 'b3dm') return b3dm;
  const [ftj, ftb, btj, btb] = [12, 16, 20, 24].map((o) => b3dm.readUInt32LE(o));
  const at = 28 + ftj + ftb + btj + btb;
  const glb = b3dm.subarray(at);
  if (glb.length < 20 || glb.toString('latin1', 0, 4) !== 'glTF' || glb.readUInt32LE(4) !== 1) return b3dm;
  const jsonLen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.toString('utf8', 20, 20 + jsonLen));
  const refs = [];
  for (const kind of ['images', 'shaders', 'buffers']) {
    for (const item of Object.values(json[kind] || {})) {
      if (item && typeof item.uri === 'string' && !item.uri.startsWith('data:')) refs.push({ item, image: kind === 'images' });
    }
  }
  if (!refs.length) return b3dm;
  await Promise.all(refs.map(async (ref) => { ref.item.uri = await dataUriOf(new URL(ref.item.uri, tileUrl).href, fetcher, ref.image); }));
  let text = JSON.stringify(json);
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const jsonBuf = Buffer.from(text, 'utf8');
  const body = glb.subarray(20 + jsonLen);
  const head = Buffer.alloc(20);
  head.write('glTF', 0, 'latin1');
  head.writeUInt32LE(1, 4);
  head.writeUInt32LE(20 + jsonBuf.length + body.length, 8);
  head.writeUInt32LE(jsonBuf.length, 12);
  head.writeUInt32LE(0, 16);
  const out = Buffer.concat([b3dm.subarray(0, at), head, jsonBuf, body]);
  out.writeUInt32LE(out.length, 8);
  return out;
}

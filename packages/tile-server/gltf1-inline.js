/**
 * gltf1-inline.js — make a b3dm's glTF 1.0 self-contained before the upgrade route converts it.
 *
 * Macao's 3D Map meshes (gvi-hk) keep their textures and shaders next to the tiles: a binary glTF 1.0
 * (KHR_binary_glTF) whose images say `../images/<tile>/<id>.jpg`. The converter only takes a self-contained model ("glTF
 * model references separate files but no resourceDirectory is supplied"), so every tile answered 500 and the three
 * Macao datasets drew nothing in either renderer. Each external uri is fetched relative to the tile and written back as
 * a data: uri; one that cannot be fetched becomes a 1×1 grey pixel (an image) or an empty data: uri, so the geometry
 * still shows.
 *
 * The same meshes pack each vertex's UV (and normal) into ONE float, which their own glTF 1.0 shader unpacks
 * (`DecodeTexCoord(a_texcoord0, u_v4TCen_Ext)`, `DecodeNormal(a_normal)`, 4096 steps per axis). glTF 2.0 has no shaders,
 * so the upgraded model kept a SCALAR TEXCOORD_0: CesiumJS fails to compile it ("cannot convert float to vec2") and
 * 3DTRjs samples one texel. Such attributes are decoded here into plain VEC2 / VEC3 floats appended to the body.
 * Anything else (glTF 2.0, nothing external, nothing packed) is returned unchanged.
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

const HALF = 4096;
const shaderText = (json, id) => {
  const uri = json.shaders?.[id]?.uri || '';
  const m = /^data:[^,]*?(;base64)?,(.*)$/s.exec(uri);
  if (!m) return '';
  try { return m[1] ? Buffer.from(m[2], 'base64').toString('utf8') : decodeURIComponent(m[2]); } catch { return ''; }
};
const split = (f) => [Math.floor(f) / HALF, f - Math.floor(f)];

/** Decode the one-float-per-vertex UVs and normals described above; returns the new body, or null if nothing was packed. */
export function unpackAttributes(json, body) {
  const bin = json.buffers?.binary_glTF;
  if (!bin) return null;
  const pad = Buffer.alloc((4 - (body.length % 4)) % 4);   // float data must start 4-aligned
  const extra = [pad];
  let size = body.length + pad.length;
  const done = new Map();                            // accessor id + decoder → new accessor id
  for (const mesh of Object.values(json.meshes || {})) {
    for (const prim of mesh.primitives || []) {
      const mat = json.materials?.[prim.material];
      const tech = json.techniques?.[mat?.technique];
      const prog = json.programs?.[tech?.program];
      const vs = prog ? shaderText(json, prog.vertexShader) : '';
      if (!/DecodeTexCoord|DecodeNormal/.test(vs) || !/fHALF_SCALAR\s*=\s*4096/.test(vs)) continue;
      for (const [attr, param] of Object.entries(tech.attributes || {})) {
        const semantic = tech.parameters?.[param]?.semantic;
        const accId = semantic && prim.attributes?.[semantic];
        const acc = json.accessors?.[accId];
        if (!acc || acc.type !== 'SCALAR' || acc.componentType !== 5126) continue;
        const call = new RegExp(String.raw`(DecodeTexCoord|DecodeNormal)\(\s*${attr}\s*(?:,\s*u_(\w+))?\s*\)`).exec(vs);
        if (!call) continue;
        let cenExt = null;
        if (call[1] === 'DecodeTexCoord') {
          const uniform = call[2] && tech.uniforms?.[`u_${call[2]}`];
          cenExt = uniform && (mat.values?.[uniform] ?? tech.parameters?.[uniform]?.value);
          if (!Array.isArray(cenExt) || cenExt.length < 4) continue;
        }
        const key = `${accId}|${call[1]}|${cenExt}`;
        if (!done.has(key)) {
          const view = json.bufferViews?.[acc.bufferView];
          if (!view || (view.buffer !== 'binary_glTF')) continue;
          const start = (view.byteOffset || 0) + (acc.byteOffset || 0);
          const stride = acc.byteStride || view.byteStride || 4;
          if (start + stride * (acc.count - 1) + 4 > body.length) continue;
          const n = call[1] === 'DecodeTexCoord' ? 2 : 3;
          const out = Buffer.alloc(acc.count * n * 4);
          const lo = Array(n).fill(Infinity), hi = Array(n).fill(-Infinity);
          for (let i = 0; i < acc.count; i++) {
            const [x, y] = split(body.readFloatLE(start + i * stride));
            let v;
            if (n === 2) v = [(x * 2 - 1) * cenExt[2] + cenExt[0], (y * 2 - 1) * cenExt[3] + cenExt[1]];
            else {
              const fx = x * 4 - 2, fy = y * 4 - 2, f = fx * fx + fy * fy, g = Math.sqrt(Math.max(0, 1 - f * 0.25));
              v = [fx * g, fy * g, 1 - f * 0.5];
            }
            v.forEach((c, k) => { out.writeFloatLE(c, (i * n + k) * 4); lo[k] = Math.min(lo[k], c); hi[k] = Math.max(hi[k], c); });
          }
          const viewId = `unpacked_view_${done.size}`, newAcc = `unpacked_accessor_${done.size}`;
          json.bufferViews[viewId] = { buffer: 'binary_glTF', byteOffset: size, byteLength: out.length, target: 34962 };
          json.accessors[newAcc] = { bufferView: viewId, byteOffset: 0, byteStride: 0, componentType: 5126, count: acc.count, type: n === 2 ? 'VEC2' : 'VEC3', min: lo, max: hi };
          extra.push(out);
          size += out.length;
          done.set(key, newAcc);
        }
        prim.attributes[semantic] = done.get(key);
      }
    }
  }
  if (extra.length === 1) return null;
  bin.byteLength = size;
  return Buffer.concat([body, ...extra]);
}

/**
 * A primitive whose technique takes no TEXCOORD while its material names a texture (Macao's normal-only surfaces):
 * the upgrade would write a baseColorTexture with no UVs, which CesiumJS cannot compile ("v_texCoord_0: undeclared
 * identifier"). Such a primitive gets a copy of its material without the texture, so its diffuse colour is used.
 * Returns true when anything changed.
 */
export function dropTexturesWithoutUvs(json) {
  let changed = false;
  for (const mesh of Object.values(json.meshes || {})) {
    for (const prim of mesh.primitives || []) {
      const mat = json.materials?.[prim.material];
      const tech = json.techniques?.[mat?.technique];
      if (!mat || !tech || Object.keys(prim.attributes || {}).some((k) => k.startsWith('TEXCOORD'))) continue;
      const textured = Object.entries(mat.values || {}).filter(([, v]) => typeof v === 'string' && json.textures?.[v]);
      if (!textured.length) continue;
      const id = `${prim.material}_no_uv`;
      if (!json.materials[id]) {
        const values = { ...mat.values };
        for (const [k] of textured) delete values[k];
        json.materials[id] = { ...mat, values };
      }
      prim.material = id;
      changed = true;
    }
  }
  return changed;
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
  await Promise.all(refs.map(async (ref) => { ref.item.uri = await dataUriOf(new URL(ref.item.uri, tileUrl).href, fetcher, ref.image); }));
  let body = glb.subarray(20 + jsonLen);
  const unpacked = unpackAttributes(json, body);
  const untextured = dropTexturesWithoutUvs(json);
  if (!refs.length && !unpacked && !untextured) return b3dm;
  if (unpacked) body = unpacked;
  let text = JSON.stringify(json);
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const jsonBuf = Buffer.from(text, 'utf8');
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

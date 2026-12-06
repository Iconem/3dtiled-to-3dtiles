// crawl Terria catalog JSON (terria-reference / group urls), print 3d-tiles/i3s/potree items
const [,, start, referer, outFile] = process.argv;
import fs from 'node:fs';
import zlib from 'node:zlib';
const seen = new Set(); const out = [];
const H = { 'User-Agent': 'Mozilla/5.0 Chrome/131', ...(referer ? { Referer: referer } : {}) };
async function get(u) {
  const r = await fetch(u, { headers: H }); if (!r.ok) throw new Error('http ' + r.status);
  let b = Buffer.from(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  return JSON.parse(b.toString('utf8'));
}
const queue = [start];
function walk(o, path, base) {
  if (Array.isArray(o)) { o.forEach(x => walk(x, path, base)); return; }
  if (!o || typeof o !== 'object') return;
  const name = o.name ? path + '/' + o.name : path;
  if (typeof o.url === 'string') {
    let u; try { u = new URL(o.url, base).href; } catch { u = o.url; }
    if (o.type === 'terria-reference' || o.type === 'group' || /root\.json|release\.json|catalog/.test(u) && /\.json/.test(u) && !/tileset\.json/.test(u) && o.type !== '3d-tiles') { if (!seen.has(u)) { seen.add(u); queue.push(u); } }
    else if (/3d-tiles|i3s|potree|tileset|gltf|czml/i.test(o.type || '') || /tileset\.json/.test(u)) out.push({ name, type: o.type, url: u });
  }
  for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') walk(v, name, base);
}
let n = 0; const P=8;
while (queue.length && n < (+process.env.LIMIT||800)) {
  const u = queue.shift(); n++;
  try { walk(await get(u), '', u); } catch (e) { console.error('ERR', u, e.message); }
}
fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
console.error('fetched', n, 'items', out.length);

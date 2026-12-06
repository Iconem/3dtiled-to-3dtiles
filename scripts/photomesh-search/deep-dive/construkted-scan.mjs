#!/usr/bin/env node
// Construkted Reality public assets: list them from the WordPress REST API pages saved by
//   curl "https://construkted.com/wp-json/wp/v2/assets?per_page=100&page=N&_fields=id,date,slug,title,asset-category,content,tags"
// then fetch each asset's root tileset.json from its Wasabi bucket (US or EU, by the upload-location
// field) and estimate the root bounding volume size. Output TSV: url, km2, geo(bool), title, date, category.
// Usage: node construkted-scan.mjs <dirWithPages> > out.tsv     (2 requests in flight, root only)
import { readFileSync, readdirSync } from "node:fs";
const dir = process.argv[2];
const assets = readdirSync(dir).filter((f) => f.endsWith(".json")).flatMap((f) => { try { return JSON.parse(readFileSync(`${dir}/${f}`, "utf8")); } catch { return []; } });
const bucket = (a) => /Frankfurt|Germany|EU|Europe|Amsterdam|London/i.test(a.content?.rendered || "") ? "https://s3.eu-central-2.wasabisys.com/construkted-assets-eu" : "https://s3.us-east-2.wasabisys.com/construkted-assets";
function size(bv, transform) {
  if (bv.region) { const [w, s, e, n] = bv.region; const R = 6378137; return { km2: Math.abs((e - w) * R * Math.cos((s + n) / 2)) * Math.abs((n - s) * R) / 1e6, geo: true }; }
  const geo = !!transform || (bv.box && Math.hypot(bv.box[0], bv.box[1], bv.box[2]) > 6e6) || (bv.sphere && Math.hypot(...bv.sphere.slice(0, 3)) > 6e6);
  if (bv.box) { const b = bv.box; const hx = Math.hypot(b[3], b[4], b[5]), hy = Math.hypot(b[6], b[7], b[8]); return { km2: 4 * hx * hy / 1e6, geo }; }
  if (bv.sphere) return { km2: Math.PI * bv.sphere[3] ** 2 / 1e6, geo };
  return { km2: null, geo };
}
const q = [...assets]; const out = [];
async function worker() {
  while (q.length) {
    const a = q.shift(); const url = `${bucket(a)}/${a.slug}/tileset.json`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) { console.log([url, "http" + r.status, "", a.title?.rendered, a.date, a["asset-category"]].join("\t")); continue; }
      const t = await r.json(); const s = size(t.root.boundingVolume, t.root.transform);
      console.log([url, s.km2?.toFixed(3), s.geo, a.title?.rendered, a.date, a["asset-category"]].join("\t"));
    } catch (e) { console.log([url, "err", "", a.title?.rendered, a.date, a["asset-category"]].join("\t")); }
  }
}
await Promise.all([worker(), worker()]);

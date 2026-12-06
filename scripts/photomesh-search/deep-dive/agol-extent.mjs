#!/usr/bin/env node
// Quick size filter for ArcGIS Scene/3DTiles services: one request per service (SceneServer?f=json
// layers[0].fullExtent / 3DTilesServer tileset.json root). Prints TSV: url, km2, lon, lat, then input cols.
// Usage: node agol-extent.mjs in.tsv > out.tsv   (in.tsv first column = service url)
import { readFileSync } from "node:fs";
const rows = readFileSync(process.argv[2], "utf8").trim().split("\n").map((l) => l.split("\t"));
const R = 6378137, rad = Math.PI / 180;
function ext(e) {
  if (!e) return null; const wk = e.spatialReference?.latestWkid || e.spatialReference?.wkid;
  let { xmin, ymin, xmax, ymax } = e; if (![xmin, ymin, xmax, ymax].every(Number.isFinite)) return null;
  if (wk === 4326 || wk === 4490 || (Math.abs(xmax) <= 180 && Math.abs(ymax) <= 90 && !wk)) { const la = (ymin + ymax) / 2; return { km2: (xmax - xmin) * rad * R * Math.cos(la * rad) * (ymax - ymin) * rad * R / 1e6, lon: (xmin + xmax) / 2, lat: la }; }
  if (wk === 3857 || wk === 102100) { const lat = (y) => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / rad; const la = lat((ymin + ymax) / 2); const k = Math.cos(la * rad) ** 2; return { km2: (xmax - xmin) * (ymax - ymin) * k / 1e6, lon: (xmin + xmax) / 2 / R / rad, lat: la }; }
  return { km2: (xmax - xmin) * (ymax - ymin) / 1e6, lon: null, lat: null, wk };
}
const q = [...rows];
async function w() {
  while (q.length) {
    const r = q.shift(); const u = r[0]; let o = null;
    try {
      if (/3DTilesServer/i.test(u)) {
        const t = await (await fetch(u.replace(/\/?$/, "").replace(/3DTilesServer$/i, "3DTilesServer/tileset.json"), { signal: AbortSignal.timeout(25000) })).json();
        const bv = t.root.boundingVolume; if (bv.region) { const [w_, s, e, n] = bv.region; o = { km2: (e - w_) * R * Math.cos((s + n) / 2) * (n - s) * R / 1e6, lon: (w_ + e) / 2 / rad, lat: (s + n) / 2 / rad }; }
        else if (bv.box) { const b = bv.box; o = { km2: 4 * Math.hypot(b[3], b[4], b[5]) * Math.hypot(b[6], b[7], b[8]) / 1e6, lon: null, lat: null }; }
      } else {
        const j = await (await fetch(u + "?f=json", { signal: AbortSignal.timeout(25000) })).json();
        const L = j.layers?.[0]; o = ext(L?.fullExtent || j.fullExtent || L?.extent); if (j.error) o = { err: j.error.code };
      }
    } catch (e) { o = { err: "x" }; }
    console.log([u, o?.err ? "err" + o.err : o?.km2?.toFixed(2) ?? "", o?.lon?.toFixed?.(4) ?? "", o?.lat?.toFixed?.(4) ?? "", ...r.slice(1)].join("\t"));
  }
}
await Promise.all([w(), w(), w(), w()]);

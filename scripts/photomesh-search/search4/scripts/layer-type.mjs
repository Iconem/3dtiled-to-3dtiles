#!/usr/bin/env node
// Quick anonymous check of SceneServer / 3DTilesServer service URLs (TSV, url in col 1): prints
// url \t status \t layerType \t extentKm2 \t lon \t lat \t name. 4 requests in flight.
// Usage: node layer-type.mjs <in.tsv>
import { readFileSync } from "node:fs";
const rows = readFileSync(process.argv[2], "utf8").split("\n").filter(Boolean).map((l) => l.split("\t"));
const q = [...rows];
const km2 = (e) => { if (!e || e.xmin == null) return ["", "", ""]; const geo = Math.abs(e.xmax) <= 180 && Math.abs(e.ymax) <= 90; if (!geo) return ["", "", ""]; const lat = (e.ymin + e.ymax) / 2; const w = (e.xmax - e.xmin) * 111.32 * Math.cos(lat * Math.PI / 180), h = (e.ymax - e.ymin) * 110.57; return [(w * h).toFixed(2), ((e.xmin + e.xmax) / 2).toFixed(3), lat.toFixed(3)]; };
async function w() {
  while (q.length) {
    const [u, , name] = q.shift();
    try {
      if (/3DTilesServer/.test(u)) {
        const r = await fetch(u.replace(/\/?$/, "") + "/tileset.json", { signal: AbortSignal.timeout(20000) });
        console.log([u, r.status, "3DTiles", "", "", "", name].join("\t")); continue;
      }
      const r = await fetch(u + "/layers/0?f=json", { signal: AbortSignal.timeout(20000) });
      const j = await r.json();
      if (j.error) { console.log([u, "err" + j.error.code, "", "", "", "", name].join("\t")); continue; }
      const e = j.fullExtent || j.store?.extent && { xmin: j.store.extent[0], ymin: j.store.extent[1], xmax: j.store.extent[2], ymax: j.store.extent[3] };
      console.log([u, r.status, j.layerType, ...km2(e), name].join("\t"));
    } catch (e) { console.log([u, "fail", "", "", "", "", name].join("\t")); }
  }
}
await Promise.all([w(), w(), w(), w()]);

#!/usr/bin/env node
// For each keyword, search ArcGIS Online for public Scene / 3DTiles service items mentioning it (up to 300 per
// keyword), drop URLs already known, and print TSV: url, keyword, title, owner, itemId. Anonymous, sequential.
// Usage: node agol-kw-scenes.mjs <known.txt> kw1 kw2 ...
import { readFileSync } from "node:fs";
const [knownFile, ...kws] = process.argv.slice(2);
const kn = new Set(readFileSync(knownFile, "utf8").split("\n").map((u) => decodeURIComponent(u).replace(/\/(SceneServer|3DTilesServer).*/, "")));
const seen = new Set();
for (const kw of kws) {
  let n = 0;
  for (let start = 1; start > 0 && start <= 201;) {
    const q = `"${kw}" (type:"Scene Service" OR type:"3DTiles Service")`;
    let j; try { j = await (await fetch(`https://www.arcgis.com/sharing/rest/search?q=${encodeURIComponent(q)}&num=100&start=${start}&f=json`, { signal: AbortSignal.timeout(30000) })).json(); } catch { break; }
    for (const r of j.results || []) {
      if (!r.url) continue; const root = decodeURIComponent(r.url).replace(/\/(SceneServer|3DTilesServer).*/, "");
      if (kn.has(root) || seen.has(root)) continue; seen.add(root); n++;
      console.log([r.url.replace(/\/layers\/\d+$/, ""), kw, (r.title || "").replace(/\t/g, " "), r.owner, r.id].join("\t"));
    }
    start = j.nextStart;
  }
  console.error(kw, n);
}

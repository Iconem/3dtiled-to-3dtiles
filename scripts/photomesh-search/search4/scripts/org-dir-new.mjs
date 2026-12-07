#!/usr/bin/env node
// List an ArcGIS Online org's hosted tile services directory (tiles*.arcgis.com/tiles/<org>/arcgis/rest/services)
// and print SceneServer / 3DTilesServer services whose URL is not in the known list.
// Usage: node org-dir-new.mjs <known.txt> <host/orgId> [<host/orgId> ...]   e.g. tiles.arcgis.com/b6zSqPB0TQc3mBgU
import { readFileSync } from "node:fs";
const [knownFile, ...orgs] = process.argv.slice(2);
const known = readFileSync(knownFile, "utf8");
const kn = new Set(known.split("\n").map((u) => decodeURIComponent(u.replace(/\/(layers\/\d+|tileset\.json)$/, "").replace(/\/SceneServer.*|\/3DTilesServer.*/, ""))));
for (const o of orgs) {
  const [host, org] = o.split("/");
  const base = `https://${host}/tiles/${org}/arcgis/rest/services`;
  let j; try { j = await (await fetch(base + "?f=json", { signal: AbortSignal.timeout(30000) })).json(); } catch (e) { console.error(o, "err", e.message); continue; }
  const sv = (j.services || []).filter((s) => /SceneServer|3DTilesServer/.test(s.type));
  let n = 0;
  for (const s of sv) {
    const root = decodeURIComponent(s.url.replace(/\/(SceneServer|3DTilesServer).*/, ""));
    if (kn.has(root)) continue;
    n++; console.log([s.url, s.type, s.name, s.created ? new Date(+s.created).toISOString().slice(0, 10) : ""].join("\t"));
  }
  console.error(o, "scene/3dtiles:", sv.length, "new:", n);
}

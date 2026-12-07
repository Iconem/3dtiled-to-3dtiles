#!/usr/bin/env node
// Resolve ArcGIS Online org url keys (<key>.maps.arcgis.com) to org ids and names, anonymously.
// Usage: node org-resolve.mjs key1 key2 ...   -> TSV: key, orgId, name, country? (region), public(bool)
const keys = process.argv.slice(2);
const q = [...keys];
async function w() {
  while (q.length) {
    const k = q.shift();
    try {
      const r = await fetch(`https://${k}.maps.arcgis.com/sharing/rest/portals/self?f=json`, { signal: AbortSignal.timeout(20000) });
      const j = await r.json();
      if (j.id) console.log([k, j.id, (j.name || "").replace(/\t/g, " "), j.region || j.countryCode || "", j.canSearchPublic, j.access || ""].join("\t"));
      else console.error(k, "no id", JSON.stringify(j).slice(0, 80));
    } catch (e) { console.error(k, "err", e.message); }
  }
}
await Promise.all([w(), w(), w(), w()]);

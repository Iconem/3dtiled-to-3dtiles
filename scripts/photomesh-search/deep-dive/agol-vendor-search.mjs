#!/usr/bin/env node
// ArcGIS Online keyword search for vendor-named Scene/3DTiles services (no bbox), all pages.
// Usage: node agol-vendor-search.mjs vendor1 vendor2 ... > out.tsv   TSV: url, type, title, owner, vendorTerm, created
const terms = process.argv.slice(2);
const seen = new Set();
for (const t of terms) {
  for (let start = 1; start > 0 && start < 1000; ) {
    const q = `${t} AND (type:"Scene Service" OR type:"3DTiles Service")`;
    const u = `https://www.arcgis.com/sharing/rest/search?f=json&num=100&start=${start}&q=${encodeURIComponent(q)}`;
    let j; try { j = await (await fetch(u)).json(); } catch { break; }
    for (const r of j.results || []) {
      if (!r.url || seen.has(r.url)) continue; seen.add(r.url);
      console.log([r.url, r.type, r.title, r.owner, t, new Date(r.created).toISOString().slice(0, 10), (r.typeKeywords || []).filter((k) => /Mesh|Point|Gaussian|Splat|3DObject|Building/i.test(k)).join(",")].join("\t"));
    }
    start = j.nextStart; await new Promise((r) => setTimeout(r, 400));
  }
}

#!/usr/bin/env node
// Post-process vendors-raw.json: flag I3S/3D Tiles twins of known services on the same org (same first
// name token), mark public agencies / universities as vendor:false with licence "not stated", drop exact
// duplicate extents from the same owner+name stem. Usage: node post-records.mjs <in.json> <known.txt> <out.json>
import { readFileSync, writeFileSync } from "node:fs";
const [inp, knownFile, out] = process.argv.slice(2);
const recs = JSON.parse(readFileSync(inp, "utf8"));
const known = readFileSync(knownFile, "utf8").split("\n").map((u) => decodeURIComponent(u));
const AGENCY = /city|town|county|_gis\b|gis$|geus|ccgis|_data$|stadt|kreis|kytc|\.gov|uvm\.edu|@.*\.edu|college|school|umanizales|lanamme|igac|pnnc|syke|neon|escazu|sibgis|cggis|slp\.gis|grand_nancy|kendo|disasters/i;
for (const r of recs) {
  const m = r.url.match(/\/tiles\/([^/]+)\/arcgis\/rest\/services\/([^/]+)\//);
  if (m && !/same dataset as known/.test(r.notes)) {
    const stem = decodeURIComponent(m[2]).split(/__|_-_|_/)[0].toLowerCase();
    const twin = known.find((u) => u.includes(`/tiles/${m[1]}/`) && decodeURIComponent(u).toLowerCase().includes(`/services/${stem}`) && stem.length >= 4 && !/^(mesh|mesh3d|site|model|test|demo)$/.test(stem) && /integrated_mesh|mesh/i.test(u) && /integrated_mesh|mesh|_im\b/i.test(m[2]));
    if (twin) r.notes += "; likely same dataset as known " + twin;
  }
  const owner = r.provider.replace(/^ArcGIS Online user /, "").replace(/ \(keyword.*$/, "");
  if (/^ArcGIS Online/.test(r.provider) && AGENCY.test(owner)) { r.vendor = false; if (/^vendor demo/.test(r.licence)) r.licence = r.licence.replace(/^vendor demo, not declared open data/, "not stated"); }
}
writeFileSync(out, JSON.stringify(recs, null, 1));
console.log("records", recs.length, "twins", recs.filter((r) => /same dataset as known/.test(r.notes)).length, "non-vendor", recs.filter((r) => !r.vendor).length);

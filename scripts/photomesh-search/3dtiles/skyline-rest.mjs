#!/usr/bin/env node
// Probe SkylineGlobe Server mesh layers (TSV: tileset url <tab> layer name) that no other part
// file already covers, keep textured layers of at least --min-km2, and name country/city from
// the nearest GeoNames city (cities15000). Output is a found.json-style part file.
//
// Usage: node skyline-rest.mjs <layers.tsv> <partsDir> <cities15000.txt> <out.json> [--min-km2 1]   (the committed part was then filtered to 3..1000 km2: small village/kibbutz captures and one bogus 2,786 km2 box removed)

import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [tsv, partsDir, citiesFile, outFile] = process.argv.slice(2);
const minKm2 = process.argv.includes("--min-km2") ? +process.argv[process.argv.indexOf("--min-km2") + 1] : 1;

const covered = new Set();
for (const f of readdirSync(partsDir).filter((f) => f.endsWith(".json") && join(partsDir, f) !== outFile)) {
  try { for (const r of JSON.parse(readFileSync(join(partsDir, f), "utf8"))) covered.add(r.url); } catch {}
}
const ISO2TO3 = { US: "USA", CA: "CAN", MX: "MEX", IL: "ISR", AU: "AUS", NZ: "NZL", DE: "DEU", CH: "CHE", AT: "AUT", NL: "NLD", BE: "BEL", FR: "FRA", GB: "GBR", IT: "ITA", ES: "ESP", PT: "PRT", SI: "SVN", HR: "HRV", PL: "POL", CZ: "CZE", RO: "ROU", GR: "GRC", NO: "NOR", SE: "SWE", FI: "FIN", DK: "DNK", EE: "EST", HK: "HKG", SG: "SGP", JP: "JPN", KR: "KOR", CN: "CHN", TW: "TWN", AE: "ARE", SA: "SAU", QA: "QAT", OM: "OMN", ZA: "ZAF", BR: "BRA", AR: "ARG", CO: "COL", PE: "PER", CL: "CHL", PA: "PAN", HT: "HTI", IN: "IND", TH: "THA", MY: "MYS", VN: "VNM", ID: "IDN", PH: "PHL", TR: "TUR", MA: "MAR", EG: "EGY", KE: "KEN", NG: "NGA", IE: "IRL", LU: "LUX", HU: "HUN", SK: "SVK", BG: "BGR", RS: "SRB", UA: "UKR", PS: "PSE", JO: "JOR", CY: "CYP", MT: "MLT", IS: "ISL", LT: "LTU", LV: "LVA" };
const cities = readFileSync(citiesFile, "utf8").split("\n").map((l) => l.split("\t")).filter((f) => f.length > 8).map((f) => ({ name: f[1], lat: +f[4], lon: +f[5], cc: f[8] }));
function nearest(lon, lat) {
  let best = null, bd = Infinity;
  for (const c of cities) {
    const d = (c.lat - lat) ** 2 + ((c.lon - lon) * Math.cos(lat * Math.PI / 180)) ** 2;
    if (d < bd) { bd = d; best = c; }
  }
  return best;
}

const rows = readFileSync(tsv, "utf8").split(/\r?\n/).map((l) => l.split("\t")).filter((r) => r[0] && r[0].startsWith("http") && !covered.has(r[0]));
process.stderr.write(`${rows.length} uncovered layers\n`);
const out = [];
let i = 0;
async function worker() {
  while (i < rows.length) {
    const [url, layer] = rows[i++];
    let p;
    try { p = JSON.parse((await run("node", [join(here, "probe-3dtiles.mjs"), url, "--max-depth", "20"], { encoding: "utf8", timeout: 120000 })).stdout.trim()); }
    catch { continue; }
    if (!String(p.tested).startsWith("ok") || p.textured !== true || !(p.approxKm2 >= minKm2) || p.lon == null) continue;
    const c = nearest(p.lon, p.lat);
    const year = (layer.match(/(19|20)\d\d/) || [])[0];
    out.push({
      name: `${layer.replace(/\.\d+$/, "").replace(/_/g, " ").trim()} (Skyline demo)`,
      country: ISO2TO3[c.cc] || c.cc, city: c.name, format: "3dtiles", url, cors: p.cors, needs: p.needs, textured: true,
      licence: "vendor demo, not declared open data", vendor: true, provider: "Skyline Software (SkylineGlobe Server public demo cloud)",
      year: year ? +year : null, lon: p.lon, lat: p.lat, approxKm2: p.approxKm2, tested: p.tested,
      source: url.replace(/\/b3dm\/.*/, "/streamer.ashx?request=GetCapabilities&service=3DML"),
      notes: `layer ${layer}; nearest city ${c.name}; ${p.notes}`,
    });
    writeFileSync(outFile, JSON.stringify(out, null, 1));
  }
}
await Promise.all(Array.from({ length: 8 }, worker));
writeFileSync(outFile, JSON.stringify(out, null, 1));
process.stderr.write(`${out.length} kept\n`);

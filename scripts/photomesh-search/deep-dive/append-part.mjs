#!/usr/bin/env node
// Turn probe-3dtiles.mjs JSONL results plus a selection file into found.json-style records and
// append them to a part file (dedup by url). Country/city come from the nearest GeoNames city.
// Usage: node append-part.mjs <probe.jsonl> <selection.json> <part.json> <cities15000.txt>
//   selection.json: [{url, name, provider, licence, vendor, year, source, notes, textured?, city?, country?}]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
const [probeFile, selFile, partFile, citiesFile] = process.argv.slice(2);
const probes = new Map(readFileSync(probeFile, "utf8").trim().split("\n").filter(Boolean).map((l) => { const o = JSON.parse(l); return [o.url, o]; }));
const iso2to3 = { US:"USA",GB:"GBR",FR:"FRA",DE:"DEU",AT:"AUT",CH:"CHE",SI:"SVN",IL:"ISR",PS:"PSE",GR:"GRC",ZA:"ZAF",NL:"NLD",AU:"AUS",CZ:"CZE",IN:"IND",CO:"COL",SG:"SGP",EE:"EST",JP:"JPN",IT:"ITA",ES:"ESP",BE:"BEL",FI:"FIN",NZ:"NZL",CA:"CAN",BR:"BRA",TW:"TWN",CN:"CHN",KR:"KOR",PL:"POL",DK:"DNK",NO:"NOR",SE:"SWE",UA:"UKR",MX:"MEX",TH:"THA",MY:"MYS",AE:"ARE",SA:"SAU",PT:"PRT",IE:"IRL",LU:"LUX",HK:"HKG",PE:"PER",VE:"VEN",PN:"CHL",RS:"SRB",MA:"MAR",TR:"TUR",MC:"MCO" };
const cities = readFileSync(citiesFile, "utf8").split("\n").map((l) => l.split("\t")).filter((c) => c.length > 14).map((c) => ({ name: c[1], lat: +c[4], lon: +c[5], cc: c[8] }));
const nearest = (lon, lat) => { let b = null, bd = 1e9; for (const c of cities) { const d = (c.lat - lat) ** 2 + ((c.lon - lon) * Math.cos(lat * Math.PI / 180)) ** 2; if (d < bd) { bd = d; b = c; } } return b; };
const part = existsSync(partFile) ? JSON.parse(readFileSync(partFile, "utf8")) : [];
const have = new Set(part.map((r) => r.url));
let n = 0;
for (const s of JSON.parse(readFileSync(selFile, "utf8"))) {
  if (have.has(s.url)) continue;
  const p = probes.get(s.url) || {};
  const nc = p.lon != null ? nearest(p.lon, p.lat) : null;
  part.push({
    name: s.name, country: s.country || (nc ? iso2to3[nc.cc] || nc.cc : ""), city: s.city || (nc ? nc.name : ""),
    format: s.format || "3dtiles", url: s.url, cors: p.cors ?? false, needs: p.needs || s.needs || "",
    textured: s.textured ?? p.textured ?? null, licence: s.licence || "not stated", vendor: s.vendor ?? true,
    provider: s.provider || "", year: s.year ?? null, lon: p.lon ?? s.lon ?? null, lat: p.lat ?? s.lat ?? null,
    approxKm2: p.approxKm2 ?? s.approxKm2 ?? null, tested: p.tested || s.tested || "fail:not probed", source: s.source || "",
    notes: [s.notes, p.notes].filter(Boolean).join("; "),
  });
  n++;
}
writeFileSync(partFile, JSON.stringify(part, null, 1));
console.log(`appended ${n}, part now ${part.length}`);

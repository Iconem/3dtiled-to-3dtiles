#!/usr/bin/env node
// Query many public CKAN catalogues for 3D-mesh datasets and print resource URLs that look
// like streamable 3D Tiles / I3S / COPC endpoints (not downloads of zip/obj).
//
// Usage: node ckan-scan.mjs [portals.txt] > ckan-urls.tsv
//   portals.txt: one CKAN API base per line, e.g. https://catalog.data.gov/api/3
// Output TSV: url <tab> portal <tab> dataset title <tab> licence

import { readFileSync } from "node:fs";

const DEFAULT_PORTALS = [
  "https://catalog.data.gov/api/3", "https://open.canada.ca/data/api/3", "https://data.gov.au/data/api/3",
  "https://ckan.opendata.swiss/api/3", "https://data.gov.ie/api/3", "https://www.geospatial.jp/ckan/api/3",
  "https://dados.gov.br/api/3", "https://ckan.govdata.de/api/3", "https://daten.berlin.de/api/3",
  "https://suche.transparenz.hamburg.de/api/3", "https://www.data.gv.at/katalog/api/3", "https://www.avoindata.fi/data/api/3",
  "https://opendata.nrw/api/3", "https://data.nsw.gov.au/data/api/3", "https://discover.data.vic.gov.au/api/3",
  "https://www.data.qld.gov.au/api/3", "https://data.sa.gov.au/data/api/3", "https://catalogue.data.govt.nz/api/3",
  "https://data.gov.sg/api/3", "https://datos.gob.mx/busca/api/3", "https://data.gov.gr/api/3", "https://data.gov.ro/api/3",
  "https://data.gov.cz/api/3", "https://dane.gov.pl/api/3", "https://data.gov.lv/dati/api/3", "https://data.gov.sk/api/3",
  "https://opendata.cbs.nl/api/3", "https://data.overheid.nl/data/api/3", "https://open.data.gov.sa/api/3",
  "https://data.humdata.org/api/3", "https://datos.gob.cl/api/3", "https://datos.gob.ar/api/3", "https://catalogodatos.gub.uy/api/3",
  "https://www.datos.gov.co/api/3", "https://ckan.publishing.service.gov.uk/api/3", "https://data.london.gov.uk/api/3",
  "https://opendata.bonn.de/api/3", "https://offenedaten-koeln.de/api/3", "https://opendata.duesseldorf.de/api/3",
  "https://www.opendata-hro.de/api/3", "https://open-data.stadt-muenster.de/api/3", "https://open.bydata.de/api/3",
  "https://data.stadt-zuerich.ch/api/3", "https://data.bs.ch/api/3", "https://data.tainan.gov.tw/api/3",
];
const QUERIES = ['"3D Tiles"', '"tileset.json"', "3dtiles", '"3D mesh"', "photomesh", "photomaillage", '"Reality Mesh"', '"3D-Mesh"', '"Mesh 3D"', "SceneServer", "Stadtmodell"];
const portals = process.argv[2] ? readFileSync(process.argv[2], "utf8").split(/\r?\n/).filter((s) => s && !s.startsWith("#")) : DEFAULT_PORTALS;
const LOOKS_STREAMABLE = /tileset[^/]*\.json|Cesium_Global\.json|\/Scene\/[^/]+\.json|SceneServer|\.copc\.laz|ept\.json|\/3dtiles\/?$|\/3d-?tiles/i;

async function get(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "Mozilla/5.0 (ckan-scan)" } });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; } finally { clearTimeout(t); }
}

const seen = new Set();
await Promise.all(portals.map(async (base) => {
  let hits = 0, ok = false;
  for (const q of QUERIES) {
    const j = await get(`${base}/action/package_search?q=${encodeURIComponent(q)}&rows=200`);
    if (!j || !j.result || !Array.isArray(j.result.results)) continue;
    ok = true;
    for (const p of j.result.results) {
      const text = [String(typeof p.notes === "object" ? JSON.stringify(p.notes) : p.notes || ""), ...(p.resources || []).flatMap((r) => [r.url || "", r.description || ""])].join("\n");
      const urls = new Set((p.resources || []).map((r) => r.url).filter(Boolean));
      for (const m of text.matchAll(/https?:\/\/[^\s"'<>)\]]+/g)) urls.add(m[0]);
      for (const u of urls) {
        if (!LOOKS_STREAMABLE.test(u) || seen.has(u)) continue;
        seen.add(u); hits++;
        console.log([u, base, String(typeof p.title === "object" ? Object.values(p.title || {})[0] : p.title || "").replace(/\s+/g, " "), p.license_title || p.license_id || ""].join("\t"));
      }
    }
  }
  process.stderr.write(`${base}: ${ok ? hits + " urls" : "no API answer"}\n`);
}));

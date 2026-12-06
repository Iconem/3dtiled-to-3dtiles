#!/usr/bin/env node
// Find VC Map (virtualcitysystems) and plexmap city instances and list the 3D Tiles layers
// declared in their public configuration.
//
// *.virtualcitymap.de uses a wildcard certificate, so certificate-transparency logs do not
// list the instances; unknown subdomains answer 403. We therefore guess subdomains from a
// list of place names (GeoNames cities15000, country filter) and keep those that answer 200.
//
// Usage:
//   node vcmap-scan.mjs --geonames cities15000.txt --countries DE,AT,CH --domains virtualcitymap.de,plexmap.de > vcmap-layers.tsv
//   node vcmap-scan.mjs --hosts hosts.txt > vcmap-layers.tsv     (explicit host list, may include paths)
// Output TSV: host <tab> appBase <tab> layerName <tab> url <tab> layerType

import { readFileSync } from "node:fs";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith("--") ? a.concat([[v.slice(2), arr[i + 1]]]) : a), []));
const domains = (args.domains || "virtualcitymap.de,plexmap.de").split(",");
const countries = new Set((args.countries || "DE").split(","));
const CONC = +(args.concurrency || 24);

function slugs(name) {
  const base = name.toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/\(.*?\)/g, "").trim();
  const first = base.split(/[\s/,]+/)[0];
  const s = new Set([base.replace(/[\s.]+/g, "-"), base.replace(/[\s.\-]+/g, ""), first]);
  return [...s].filter((x) => /^[a-z0-9-]{2,40}$/.test(x));
}

let hosts = [];
if (args.hosts) hosts = readFileSync(args.hosts, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
if (args.geonames) {
  const names = new Set();
  for (const line of readFileSync(args.geonames, "utf8").split("\n")) {
    const f = line.split("\t");
    if (!countries.has(f[8])) continue;
    for (const s of slugs(f[1])) { names.add(s); names.add("kreis-" + s); }
  }
  for (const n of names) for (const d of domains) hosts.push(`${n}.${d}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, asJson = true) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { "User-Agent": "Mozilla/5.0 (vcmap-scan)" } });
    if (r.status !== 200) return null;
    const txt = await r.text();
    if (!asJson) return txt;
    try { return JSON.parse(txt); } catch { return null; }
  } catch { return null; } finally { clearTimeout(t); }
}

// Walk any JSON and return objects that look like 3D Tiles layers (have a url to a tileset or a datasource-data path)
function collectLayers(j, out = []) {
  if (Array.isArray(j)) { j.forEach((x) => collectLayers(x, out)); return out; }
  if (j && typeof j === "object") {
    const url = typeof j.url === "string" ? j.url : null;
    const type = j.type || j.layerType || "";
    if (url && (/tileset|cesium|3dtiles|datasource-data/i.test(url) || /Tileset|Building|Mesh|PointCloud/i.test(type))) {
      out.push({ name: j.name || j.title || (j.properties && j.properties.title) || "", url, type });
    }
    for (const v of Object.values(j)) if (v && typeof v === "object") collectLayers(v, out);
  }
  return out;
}

async function scanHost(h) {
  const roots = h.includes("/") ? [`https://${h.replace(/\/$/, "")}/`] : [`https://${h}/`, `https://${h}/public/`];
  const results = [];
  for (const base of roots) {
    const html = await get(base, false);
    if (!html) continue;
    const configs = new Set(["app.config.json", "config.json", "map.config.json"].map((n) => new URL(n, base).href));
    const start = await get(new URL("assets/start.js", base).href, false); // VC Map 5 names its app config here
    if (start) for (const m of start.matchAll(/["']([^"']+?\.json)["']/g)) configs.add(new URL(m[1], base).href);
    // VC Map 4 used map.config.json / config/config.json, plexmap uses its own; pull any *.json referenced in html
    for (const m of html.matchAll(/["']([^"']+?\.json)["']/g)) configs.add(new URL(m[1], base).href);
    const seen = new Set();
    const queue = [...configs];
    while (queue.length && seen.size < 40) {
      const c = queue.shift();
      if (seen.has(c)) continue;
      seen.add(c);
      const j = await get(c);
      if (!j) continue;
      // VC Map 5: config.json { modules: ["config/xyz.json" | {...}] }
      for (const m of j.modules || []) if (typeof m === "string") queue.push(new URL(m, c).href);
      for (const l of collectLayers(j)) {
        let u;
        if (l.type && !/Tileset|PointCloud|Building|Mesh/i.test(l.type)) continue; // skip terrain, imagery, vector
        try { u = new URL(l.url, base).href; } catch { continue; } // VC Map resolves relative urls against the app page
        if (/\.json(\?|$)/.test(u) || /tileset/i.test(u)) results.push([h, base, l.name, u, l.type]);
        else if (/datasource-data/.test(u)) results.push([h, base, l.name, u.replace(/\/?$/, "/tileset.json"), l.type]);
      }
    }
    if (results.length) break;
  }
  return results;
}

let i = 0, alive = 0;
const seenUrl = new Set();
async function worker() {
  while (i < hosts.length) {
    const h = hosts[i++];
    const rows = await scanHost(h);
    if (rows.length) alive++;
    for (const r of rows) {
      if (seenUrl.has(r[3])) continue;
      seenUrl.add(r[3]);
      console.log(r.join("\t"));
    }
  }
}
process.stderr.write(`${hosts.length} candidate hosts\n`);
await Promise.all(Array.from({ length: CONC }, worker));
process.stderr.write(`${alive} hosts with 3D layers\n`);

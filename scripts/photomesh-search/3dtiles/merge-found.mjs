#!/usr/bin/env node
// Merge the per-search result files (parts/*.json, each a JSON array of found.json records)
// into one found.json, dropping URLs already known and duplicates (compared by host+path,
// ignoring query string and trailing slash, case-insensitive host).
//
// Usage: node merge-found.mjs <partsDir> <known-urls.txt> <out found.json>

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [partsDir, knownFile, outFile] = process.argv.slice(2);
const norm = (u) => {
  // SkylineGlobe Server: one layer is reachable under several site paths (/sg, /SG/default, /SG/Demos...)
  // and by name or id; the numeric id is unique per server, so key on host + id.
  const sky = u.match(/^https?:\/\/([^/]*skyline[^/]*)\/.*\/b3dm\/(?:[^/]*\.)?(\d+)\/tileset\.json/i);
  if (sky) return `${sky[1].toLowerCase()}/skyline-layer/${sky[2]}`;
  try { const x = new URL(u.trim()); return (x.host.toLowerCase() + decodeURIComponent(x.pathname)).replace(/\/+$/, ""); }
  catch { return u.trim(); }
};
const known = new Set(readFileSync(knownFile, "utf8").split(/\r?\n/).filter(Boolean).map(norm));
const FIELDS = ["name", "country", "city", "format", "url", "cors", "needs", "textured", "licence", "vendor", "provider", "year", "lon", "lat", "approxKm2", "tested", "source", "notes"];

const out = new Map();
const footprints = new Set();
let dropKnown = 0, dropDup = 0;
for (const f of readdirSync(partsDir).filter((f) => f.endsWith(".json")).sort()) {
  let arr;
  try { arr = JSON.parse(readFileSync(join(partsDir, f), "utf8")); } catch (e) { console.error(`skip ${f}: ${e.message}`); continue; }
  for (const r of arr) {
    if (!r || !r.url) continue;
    const k = norm(r.url);
    if (known.has(k)) { dropKnown++; continue; }
    if (out.has(k)) { dropDup++; continue; }
    // Skyline only: same host + same footprint (centre ~10 m, area 0.1 km2) = one layer published under several ids/names
    // (not applied elsewhere: PLATEAU LoD2/LoD3 and some I3S services legitimately share a root extent)
    let host = ""; try { host = new URL(r.url).host.toLowerCase(); } catch {}
    const fp = /skyline/.test(host) && r.lon != null && r.approxKm2 != null ? `${host}|${(+r.lon).toFixed(4)}|${(+r.lat).toFixed(4)}|${(+r.approxKm2).toFixed(1)}` : null;
    if (fp && footprints.has(fp)) { dropDup++; continue; }
    if (fp) footprints.add(fp);
    const rec = {};
    for (const fld of FIELDS) rec[fld] = r[fld] ?? (fld === "needs" || fld === "notes" ? "" : null);
    rec.notes = [rec.notes, `part:${f}`].filter(Boolean).join("; ");
    out.set(k, rec);
  }
}
const list = [...out.values()];
writeFileSync(outFile, JSON.stringify(list, null, 1));
const by = (key) => list.reduce((m, r) => ((m[r[key]] = (m[r[key]] || 0) + 1), m), {});
console.log(`${list.length} records (dropped ${dropKnown} known, ${dropDup} duplicates)`);
console.log("ok:", list.filter((r) => String(r.tested).startsWith("ok")).length, "textured ok:", list.filter((r) => String(r.tested).startsWith("ok") && r.textured === true).length);
console.log("by country", by("country"));
console.log("by format", by("format"));

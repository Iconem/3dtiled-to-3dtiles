#!/usr/bin/env node
// Probe a hand-curated candidate list and write a found.json-style part file.
// Candidate file: JSON array of objects with at least `url`; any of the found.json fields
// (name, country, city, format, licence, vendor, provider, year, source, notes) may be given,
// plus optional `referer` to send. Probe results (cors, textured, lon, lat, approxKm2, tested)
// overwrite nothing that the candidate sets explicitly except the measured fields.
//
// Usage: node build-part.mjs <candidates.json> <out-part.json>

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const [candFile, outFile] = process.argv.slice(2);
const cands = JSON.parse(readFileSync(candFile, "utf8"));
const out = [];
for (const c of cands) {
  const args = [join(here, "probe-3dtiles.mjs"), c.url, "--max-depth", "25"];
  if (c.referer) args.push("--referer", c.referer);
  let p = {};
  try { p = JSON.parse(execFileSync("node", args, { encoding: "utf8", timeout: 180000 }).trim().split("\n").pop()); }
  catch (e) { p = { tested: "fail:probe crashed" }; }
  const rec = {
    name: c.name, country: c.country, city: c.city || "", format: c.format || (p.notes && p.notes.startsWith("i3s") ? "i3s" : "3dtiles"),
    url: c.url, cors: p.cors ?? false, needs: p.needs || "", textured: c.textured ?? p.textured ?? null,
    licence: c.licence || "not stated", vendor: !!c.vendor, provider: c.provider || "", year: c.year ?? null,
    lon: p.lon ?? c.lon ?? null, lat: p.lat ?? c.lat ?? null, approxKm2: p.approxKm2 ?? c.approxKm2 ?? null,
    tested: p.tested || "fail:no result", source: c.source || "", notes: [c.notes, p.notes].filter(Boolean).join("; "),
  };
  out.push(rec);
  process.stderr.write(`${rec.tested.padEnd(14)} ${String(rec.textured).padEnd(6)} ${rec.name}\n`);
  writeFileSync(outFile, JSON.stringify(out, null, 1)); // incremental
}

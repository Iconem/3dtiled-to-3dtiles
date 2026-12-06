#!/usr/bin/env node
// Fast "already known?" check: reads URLs (args or stdin, first TSV column) and prints KNOWN/new.
// Corpus: known-urls.txt, search2/found.json, photomesh-world.json, all search2+search3 parts,
// and the repo's aggregate sets + viewer sources (path given by REPO env or default worktree).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const S = process.env.SCRATCH || "./search";   // folder with known-urls.txt and the part files
const R = process.env.REPO || ".";
const files = [`${S}/known-urls.txt`, `${S}/search2/found.json`, `${S}/photomesh-world.json`];
for (const d of [`${S}/search2/parts`, `${S}/search3/parts`, `${R}/packages/tile-server/aggregate-sets`]) for (const f of readdirSync(d)) files.push(join(d, f));
files.push(`${R}/packages/tile-server/aggregate-live.js`);
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); const s = statSync(p); if (s.isDirectory()) walk(p); else if (/\.(js|ts|tsx|json|vue)$/.test(f)) files.push(p); } };
try { walk(`${R}/apps/viewer/src`); } catch {}
let corpus = ""; for (const f of files) { try { corpus += readFileSync(f, "utf8").toLowerCase() + "\n"; } catch {} }
corpus = corpus.replace(/%2f/g, "/");
const key = (u) => u.toLowerCase().replace(/^https?:\/\//, "").replace(/\?.*/, "").replace(/\/(tileset|root|layer)\.json$/, "").replace(/\/(3dtilesserver|sceneserver).*$/, "/$1").replace(/\/$/, "");
let input = process.argv.slice(2);
if (!input.length) input = readFileSync(0, "utf8").split(/\r?\n/).map((l) => l.split("\t")[0].trim()).filter(Boolean);
for (const u of input) console.log((corpus.includes(key(u)) ? "KNOWN" : "new") + "\t" + u);

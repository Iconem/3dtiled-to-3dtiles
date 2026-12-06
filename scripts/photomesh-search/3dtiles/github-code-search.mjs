#!/usr/bin/env node
// Search GitHub code for absolute 3D Tiles tileset URLs and print each distinct URL once.
// Needs the GitHub CLI (`gh`) logged in (code search requires an authenticated user).
// The code-search API allows ~10 requests/minute, so queries are spaced out.
//
// Usage: node github-code-search.mjs [queries.txt] > gh-urls.tsv
//   queries.txt: one GitHub code-search query per line ('#' comments allowed).
// Output: TSV  url <tab> repo <tab> path

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const DEFAULT_QUERIES = [
  '"tileset.json" https language:JavaScript',
  '"tileset.json" https language:TypeScript',
  '"tileset.json" https language:HTML',
  '"tileset.json" https language:Vue',
  '"tileset.json" https language:JSON',
  '"tileset.json" https language:Python',
  '"Cesium3DTileset" "tileset.json" mesh',
  '"tileset.json" photogrammetry',
  '"tileset.json" photomesh',
  '"tileset.json" "reality mesh"',
  '"tileset.json" maillage',
  '"tileset.json" stadtmodell',
  '"tileset.json" "3dmesh"',
  '"tileset.json" "oblique"',
  '"tileset.json" "倾斜"',
  '"tileset.json" "实景三维"',
  '"tileset.json" "datasource-data"',
  '"Cesium_Global.json"',
  '"Scene/Production" json 3dtiles',
  '"tileset.json" "amazonaws.com" mesh',
  '"tileset.json" "blob.core.windows.net"',
  '"tileset.json" "storage.googleapis.com"',
];

const queries = process.argv[2]
  ? readFileSync(process.argv[2], "utf8").split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#"))
  : DEFAULT_QUERIES;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const seen = new Set();
const URL_RE = /https?:\/\/[^\s"'`()<>\\,;]+?\.json\b[^\s"'`()<>\\,;]*/g;

for (const q of queries) {
  for (let page = 1; page <= 3; page++) {
    let res;
    try {
      const out = execFileSync("gh", ["api", "-X", "GET", "search/code", "-f", `q=${q}`, "-f", "per_page=100", "-f", `page=${page}`,
        "-H", "Accept: application/vnd.github.text-match+json"], { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "pipe"] });
      res = JSON.parse(out);
    } catch (e) {
      process.stderr.write(`query failed (${q} p${page}): ${String(e.stderr || e.message).slice(0, 200)}\n`);
      await sleep(65000);
      continue;
    }
    process.stderr.write(`${q} p${page}: ${res.items.length}/${res.total_count}\n`);
    for (const it of res.items) {
      for (const m of it.text_matches || []) {
        for (const u of m.fragment.match(URL_RE) || []) {
          if (!process.env.URL_RE && !/tileset|cesium|3dtiles|tiles|mesh|scene/i.test(u)) continue;
          if (seen.has(u)) continue;
          seen.add(u);
          console.log([u, it.repository.full_name, it.path].join("\t"));
        }
      }
    }
    await sleep(7000);
    if (res.items.length < 100) break;
  }
}

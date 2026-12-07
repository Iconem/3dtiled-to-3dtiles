#!/usr/bin/env node
// GitHub code search (needs `gh` logged in), then grep URLs matching a regex out of the text matches.
// Usage: node gh-url-grep.mjs <url-regex> <query1> [query2 ...]  -> TSV url, repo, path (distinct url)
// Spaced 7 s apart for the code-search rate limit; reads up to 3 pages of 100 per query.
import { execFileSync } from "node:child_process";
const [re, ...queries] = process.argv.slice(2);
const rx = new RegExp(re, "gi"); const seen = new Set();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const q of queries) {
  for (let page = 1; page <= 3; page++) {
    let j;
    try { j = JSON.parse(execFileSync("gh", ["api", "-H", "Accept: application/vnd.github.text-match+json", `search/code?q=${encodeURIComponent(q)}&per_page=100&page=${page}`], { encoding: "utf8", maxBuffer: 1 << 26 })); }
    catch (e) { console.error(q, page, "error", String(e.message).slice(0, 100)); await sleep(30000); break; }
    for (const it of j.items || []) for (const m of it.text_matches || []) for (const u of (m.fragment.match(rx) || [])) {
      const k = u.replace(/["'`),;]+$/, ""); if (seen.has(k)) continue; seen.add(k); console.log([k, it.repository.full_name, it.path].join("\t"));
    }
    console.error(q, "page", page, "items", (j.items || []).length, "total", j.total_count);
    await sleep(7000);
    if ((j.items || []).length < 100) break;
  }
}

#!/usr/bin/env node
/**
 * merge-tilers.mjs — copy `tiler` and `tiler_from` from scripts/tilers/aggregate-tilers.json into the entries
 * of the aggregate sets, matched by `url`.
 *
 *   node scripts/tilers/merge-tilers.mjs [set names or paths…]   default: every committed aggregate set
 *     [--dry-run]         say what would change, write nothing
 *     [--from <file>]     another records file
 *
 * An entry whose record names no program is left without the two fields (and loses them if an earlier merge gave
 * them). The file's text is edited in place: the two fields are written right before the entry's "url", and nothing
 * else changes, layout included. A file is checked after the edit (same JSON but for the two fields) before it is
 * written, and a set file with no change is not rewritten.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SETS_DIR = path.join(REPO, 'packages/tile-server/aggregate-sets');
const argv = process.argv.slice(2);
const dry = argv.includes('--dry-run');
const fromAt = argv.indexOf('--from');
const from = fromAt >= 0 ? path.resolve(argv[fromAt + 1]) : path.join(REPO, 'scripts/tilers/aggregate-tilers.json');
const named = argv.filter((a, i) => !a.startsWith('--') && (fromAt < 0 || i !== fromAt + 1));
const files = named.length
  ? named.map((n) => (n.endsWith('.json') ? path.resolve(n) : path.join(SETS_DIR, `${n}.json`)))
  : (await fs.readdir(SETS_DIR)).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(SETS_DIR, f));

const records = JSON.parse(await fs.readFile(from, 'utf8'));

const STR = '"(?:[^"\\\\]|\\\\.)*"';
/** An entry's `"url": "…"`, with the two fields an earlier merge may have put in front of it. */
const URL_KEY = new RegExp(`("tiler":\\s*${STR},\\s*"tiler_from":\\s*${STR},\\s*)?"url"(:\\s*)(${STR})`, 'g');
const strip = (m) => JSON.stringify({ ...m, entries: (m.entries ?? []).map(({ tiler, tiler_from, ...e }) => e) });

let total = 0;
for (const file of files) {
  const text = await fs.readFile(file, 'utf8');
  const before = JSON.parse(text);
  const urls = new Set((before.entries ?? []).map((e) => e.url));
  let changed = 0;
  // the text is edited in place, so the file keeps its layout whatever wrote it: the two fields go right before "url",
  // separated the way "url" is from the key before it
  const out = text.replace(URL_KEY, (whole, old, colon, urlJson, at) => {
    const url = JSON.parse(urlJson);
    if (!urls.has(url)) return whole;   // a "url" that is not an entry's
    const rec = records[url];
    let g = at;
    while (g > 0 && ' \t\r\n'.includes(text[g - 1])) g--;
    const gap = text.slice(g, at);
    const sep = gap.includes('\n') ? gap.slice(gap.lastIndexOf('\n') - (gap.includes('\r\n') ? 1 : 0)) : ' ';
    const fields = rec?.tiler ? `"tiler"${colon}${JSON.stringify(rec.tiler)},${sep}"tiler_from"${colon}${JSON.stringify(rec.tiler_from ?? null)},${sep}` : '';
    if (fields !== (old ?? '')) changed++;
    return `${fields}"url"${colon}${urlJson}`;
  });
  const after = JSON.parse(out);
  const namedHere = (after.entries ?? []).filter((e) => e.tiler).length;
  const expected = (before.entries ?? []).filter((e) => records[e.url]?.tiler).length;
  if (strip(after) !== strip(before) || namedHere !== expected) throw new Error(`${path.basename(file)}: the edit would change more than the two fields (or miss entries: ${namedHere} of ${expected}); nothing written`);
  total += changed;
  console.log(`${path.basename(file)}: ${namedHere} of ${(after.entries ?? []).length} entries have a tiler, ${changed} changed${dry ? ' (dry run)' : ''}`);
  if (changed && !dry) await fs.writeFile(file, out);
}
console.log(`${total} entries ${dry ? 'would change' : 'changed'} in ${files.length} sets`);

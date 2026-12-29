#!/usr/bin/env node
/**
 * round8.mjs — the eighth review of the aggregate sets (2026-12-29): XGRIDS' LCC2 sample scenes, streamed from their zips.
 *
 *   node scripts/photomesh-search/curation/round8.mjs            # dry run: what would change
 *   node scripts/photomesh-search/curation/round8.mjs --write    # edits splats-world.json and REVIEW.md
 *
 * XGRIDS publishes 24 LCC2 scenes on its developer site (Sample Data), each a ZIP of the LCC2 file set on a CloudFront
 * host that answers range requests (206; no CORS, so the browser reads them through the tile server). lcc2-live.js reads
 * such a zip in place since this round: its directory from its end (remote-zip.js), the `*.lcc2` manifest
 * entry, then each chunk entry by one range read when a tile needs it, inflated alone (work/round8/measure.mjs: the
 * first two levels of the 2.5 GB Cultural Palace read 5.6 MB).
 *
 * Added: the 4 scenes whose manifest georeferences them (two in WGS 84 / UTM 50N, which lccGeoref now reads, two in
 * CGCS2000 Gauss-Krüger), into splats-world (licence not stated on the page: the licence-unknown class; provider XGRIDS),
 * from xgrids-samples.jsonl (baked, tiler read). Left out: the 20 whose manifest has no CRS (epsg 0, or 1 for the
 * Venetian) and whose site the name does not fix: placed nowhere, they would sit at the centre of the Earth.
 *
 * Decisions taken on the set files of commit 9e22d6bf (round 7); entries matched by url; idempotent.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, setDir, args, inline, urlKey, readJsonl } from './lib.mjs';
import { setAt, fileAt } from './base.mjs';

const DAY = '2026-12-29', BEFORE8 = '9e22d6bf', DIR = 'scripts/photomesh-search/curation', SET = 'splats-world';
const ALL = fs.readdirSync(setDir).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
const atBase = new Set(ALL.flatMap((s) => { try { return setAt(BEFORE8, s).entries.map((e) => urlKey(e.url)); } catch { return []; } }));
const samples = readJsonl(path.join(here, 'xgrids-samples.jsonl'));
const adds = samples.filter((r) => !atBase.has(urlKey(r.entry.url)));
const SKIPPED = 20;
console.log(`XGRIDS LCC2 samples: ${adds.length} to add to ${SET} (${samples.length - adds.length} already in a set); ${SKIPPED} left out, no georeference`);
for (const r of adds) console.log(`  + ${r.entry.name}`);

if (args.write) {
  const file = path.join(setDir, `${SET}.json`), text = fs.readFileSync(file, 'utf8'), eol = text.includes('\r\n') ? '\r\n' : '\n';
  const json = JSON.parse(text), lines = text.split(eol), h = lines.findIndex((l) => /^\s*"entries": \[/.test(l));
  const body = lines.slice(h + 1, h + 1 + json.entries.length).map((l) => l.replace(/,$/, ''));
  const here2 = new Set(json.entries.map((e) => urlKey(e.url)));
  const rows = [...body, ...adds.filter((r) => !here2.has(urlKey(r.entry.url))).map((r) => `    ${inline(r.entry)}`)];
  const base = setAt(BEFORE8, SET).entries.length, total = base + adds.length;
  const head = lines.slice(0, h + 1).map((l) => (l.startsWith('  "label": ')
    ? l.replace(/Gaussian-splat tilesets — \d[\d,]* public (?:3D Tiles splat services|splat datasets: \d+ 3D Tiles splat services)/, `Gaussian-splat tilesets — ${total} public splat datasets: ${base} 3D Tiles splat services`)
      .replace(/ \(KHR_gaussian_splatting \+ SPZ\)(, and \d+ XGRIDS LCC2 sample scenes streamed from their zips)?/, ` (KHR_gaussian_splatting + SPZ), and ${adds.length} XGRIDS LCC2 sample scenes streamed from their zips`)
    : l));
  const out = [...head, ...rows.map((l, i) => (i < rows.length - 1 ? `${l},` : l)), ...lines.slice(h + 1 + json.entries.length)].join(eol);
  if (JSON.parse(out).entries.length !== rows.length) throw new Error('wrong entry count');
  fs.writeFileSync(file, out);

  const earlier = fileAt(BEFORE8, `${DIR}/REVIEW.md`).replace(/\r\n/g, '\n').replace(/^# .*$/m, '## Round 7 and earlier, as round7.mjs wrote them on 2026-12-27');
  const md = `# Review of the aggregate sets: round 8 (${DAY}), then rounds 7 to 1

Written by \`round8.mjs\`. Round 8 starts from the sets of commit ${BEFORE8} (round 7).

## Round 8: XGRIDS' LCC2 samples, streamed from their zips

XGRIDS lists 24 LCC2 scenes on its developer site (Sample Data, no licence stated). Each is a ZIP of the LCC2 file set
(\`<Name>/<Name>.lcc2\` or \`meta.lcc2\`, \`data/3dgs/*.sog\`, a collision mesh), every entry deflated, on a CloudFront host
that answers range requests with 206 and sends no CORS headers: the browser reads them through the tile server. The
tile server reads a zip where it lies: the end of the archive, its directory (no sample needs ZIP64), the
manifest entry, then a chunk entry (0.4 to 3 MB each) by one range read when a tile first needs it, inflated alone.
A scene's tileset costs 9 to 167 KB; the first two levels of Flower Shop Kiosk read 2.35 MB of its 70 MB, those of
the 2.5 GB Cultural Palace 5.6 MB.

Every manifest's \`description\` reads "XGrids all rights reserved" (with the exporter's version): the exporter writes it
into each scene, XGRIDS' page states no licence. Recorded as not stated (the licence-unknown class), as decided; to be
read again if XGRIDS publishes terms.

Added to \`${SET}\` (${adds.length}, provider XGRIDS; baked; tiler: the LCC2 manifest names XGRIDS' exporter):

${adds.map((r) => `- ${r.entry.name}`).join('\n')}

Left out (${SKIPPED}): the scenes whose manifest has no CRS (\`epsg\` 0, or 1 for the Venetian) and whose site the name
does not fix (Industrial Piping, Urban Graffiti Corner, Flower Shop Kiosk, Havlíčkovy sady, Stanford University, The
Venetian Resort, Pent House, Train Museum, Wedding Hall, Huanxiu Garden, NWU, Room Tour, Religious Center, Bamboo
Temple, Book Store, Apartment, Church, Conference Hall, Sculpture, Office Showroom). They stream as well; placed
nowhere they would sit at the centre of the Earth. Two of them name a site (Stanford University, Havlíčkovy sady in
Prague) and could be placed by \`lon\`/\`lat\` like Open Heritage 3D's scans, at the site but not aligned.

${earlier}`;
  fs.writeFileSync(path.join(here, 'REVIEW.md'), md);
  console.log('written');
}

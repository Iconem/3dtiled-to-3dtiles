#!/usr/bin/env node
/**
 * plateau.mjs — the textured 3D city models of Project PLATEAU (MLIT, Japan) as aggregate entries.
 *
 *   node plateau.mjs --work=<dir> list     → <work>/plateau-candidates.json   (from the PLATEAU VIEW data catalogue)
 *   node probe.mjs --work=<dir> --kind=3dt --name=plateau --per-host=3 --threads=3
 *   node plateau.mjs --work=<dir> stage    → <work>/plateau-staged.json       (a manifest the bake reads)
 *
 * The catalogue (https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets, no key) lists every dataset of every
 * city. Kept, as 3D Tiles, textured, in their `latest` form: building models (`bldg`) of LOD2 and above, bridges (`brid`)
 * of LOD2 and above, road models (`tran`) of LOD3 and underground malls (`ubld`) of LOD4: one tileset per city or ward,
 * per type and per LOD (LOD3 and LOD4 cover a district of the city, in more detail). The `latest` URL is a small
 * wrapper tileset on the catalogue API that points at the current asset, so an entry follows the yearly updates.
 * LOD1 (extruded footprints) is left to the one national tileset the buildings-3d set already holds.
 * Names: the romanised city and ward from the asset's own path, then the Japanese name. Licence: CC BY 4.0, as the
 * PLATEAU site policy states for the 3D city models.
 */
import fs from 'node:fs';
import path from 'node:path';
import { args, work, UA, readJsonl, knownUrls, urlKey } from './lib.mjs';

const CATALOGUE = 'https://api.plateauview.mlit.go.jp/datacatalog/plateau-datasets';
const step = process.argv.slice(2).find((a) => !a.startsWith('--'));
const cap = (s) => s[0].toUpperCase() + s.slice(1);
// the one asset path that holds no romanised name
const NAMES = { 43204: 'Arao-shi' };
// the model types kept, from which LOD, and what an entry calls them
const MIN_LOD = { bldg: 2, brid: 2, tran: 3, ubld: 4 };
const THING = { bldg: 'buildings', brid: 'bridges', tran: 'roads', ubld: 'underground mall' };
/** "01100_sapporo-shi_city_2020_…_01101_chuo-ku_lod2" → { city: "Sapporo-shi", ward: "Chuo-ku" } */
function romaji(assetUrl, cityCode, wardCode) {
  const dir = decodeURIComponent(assetUrl).split('/').slice(-2, -1)[0] ?? '';
  const c = new RegExp(`(?:^|_)${cityCode}_([a-z][a-z-]*?)_(?:city|pref)_`).exec(dir);
  const w = wardCode ? new RegExp(`_${wardCode}_([a-z][a-z-]*?)_`).exec(dir) : null;
  return { city: c ? cap(c[1]) : null, ward: w ? cap(w[1]) : null };
}

if (step === 'list') {
  const file = path.join(work, 'plateau-datasets.json');
  if (!fs.existsSync(file)) fs.writeFileSync(file, Buffer.from(await (await fetch(CATALOGUE, { headers: { 'User-Agent': UA } })).arrayBuffer()));
  const cat = JSON.parse(fs.readFileSync(file, 'utf8'));
  const keep = (x) => x.format === '3D Tiles' && x.texture && Number(x.lod) >= (MIN_LOD[x.type_en] ?? 99);
  // the dated datasets carry the asset path (romanised names) and the survey year: the newest per id
  const dated = new Map();
  for (const x of cat.datasets.filter(keep)) { const p = dated.get(x.id); if (!p || x.year > p.year) dated.set(x.id, x); }
  const { known } = knownUrls();
  const list = [];
  for (const x of cat.latest_datasets.filter(keep)) {
    if (known.has(urlKey(x.url))) continue;
    const d = dated.get(x.id);
    const r = d ? romaji(d.url, x.city_code, x.ward_code) : {};
    list.push({ id: x.id, entryUrl: x.url, format: '3dtiles', type: x.type_en, lod: Number(x.lod), pref: x.pref, city: x.city, ward: x.ward ?? null,
      cityCode: x.city_code, wardCode: x.ward_code ?? null, cityEn: r.city ?? NAMES[x.city_code] ?? null, wardEn: r.ward ?? null, year: d?.year ?? null, bytes: x.file_size ?? null });
  }
  fs.writeFileSync(path.join(work, 'plateau-candidates.json'), JSON.stringify(list).replace(/\},\{"id"/g, '},\n{"id"') + '\n');
  console.log(`${list.length} textured tilesets (${Object.entries(list.reduce((a, l) => (a[l.type] = (a[l.type] ?? 0) + 1, a), {})).map(([k, n]) => `${n} ${k}`).join(', ')}), ${new Set(list.map((l) => l.wardCode ?? l.cityCode)).size} cities and wards, ${list.filter((l) => !l.cityEn).length} without a romanised name`);
} else if (step === 'stage') {
  const list = JSON.parse(fs.readFileSync(path.join(work, 'plateau-candidates.json'), 'utf8'));
  const probes = new Map(readJsonl(path.join(work, 'plateau-probe.jsonl')).map((p) => [p.itemId, p]));
  const entries = [], drops = [];
  for (const m of list) {
    const p = probes.get(m.id);
    if (!p?.ok || p.type !== 'mesh' || !p.textured) { drops.push({ stage: 'filter', kind: 'plateau', title: m.id, url: m.entryUrl, reason: p ? `probe: ${p.error ?? 'no texture in the leaf read'}` : 'not probed' }); continue; }
    const place = [m.cityEn, m.wardEn].filter(Boolean).join(' ') || m.city;
    const ja = [m.city, m.ward].filter(Boolean).join(' ');
    entries.push({ format: '3dtiles', name: `${place} — PLATEAU ${THING[m.type]} LOD${m.lod}, textured (${ja})`, country: 'JPN', project: 'PLATEAU (MLIT)',
      scene: place, ...(m.year ? { date: String(m.year) } : {}), licence: 'CC BY 4.0 (Project PLATEAU site policy)', provider: 'PLATEAU (MLIT Japan)',
      attribution: '© Project PLATEAU / MLIT Japan', url: m.entryUrl });
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  fs.writeFileSync(path.join(work, 'plateau-staged.json'), `{\n  "label": "PLATEAU textured city models, staged for the bake",\n  "entries": [\n${entries.map((e) => '    ' + JSON.stringify(e)).join(',\n')}\n  ]\n}\n`);
  fs.writeFileSync(path.join(work, 'plateau-drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + (drops.length ? '\n' : ''));
  console.log(`staged ${entries.length}, dropped ${drops.length}`);
} else { console.error('usage: plateau.mjs --work=<dir> list|stage'); process.exit(2); }

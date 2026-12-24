#!/usr/bin/env node
/**
 * catalogue-search.mjs — round 3 (2026-12-24): asks a national open-data catalogue for a publisher's 3D data and
 * prints each record's title, publisher, licence and address. Keyless; answers cached under work/catalogue/.
 *
 *   node catalogue-search.mjs <catalogue> "<query>" [--rows=20]
 *   catalogues: fr (data.gouv.fr), de (GovData), nl (data.overheid.nl), es (datos.gob.es), pl (dane.gov.pl),
 *               eu (data.europa.eu, which harvests the national ones), ckan:<base URL> (any CKAN portal)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { work, args, getJson } from './lib.mjs';

const dir = path.join(work, 'catalogue'); fs.mkdirSync(dir, { recursive: true });
const rows = Number(args.rows ?? 15);
const ckan = (base) => ({
  url: (q) => `${base}/api/3/action/package_search?q=${encodeURIComponent(q)}&rows=${rows}`,
  read: (j) => (j.result?.results ?? []).map((d) => ({ title: d.title, org: d.organization?.title ?? d.author ?? d.maintainer, licence: [...new Set([d.license_id, d.license_title, ...(d.resources ?? []).map((r) => r.license)].filter((x) => x && x !== 'notspecified'))].join(', ').replace(/https?:\/\/dcat-ap.de\/def\/licenses\//g, ''), page: `${base}/dataset/${d.name}` })),
});
const CAT = {
  fr: { url: (q) => `https://www.data.gouv.fr/api/1/datasets/?q=${encodeURIComponent(q)}&page_size=${rows}`, read: (j) => (j.data ?? []).map((d) => ({ title: d.title, org: d.organization?.name, licence: d.license, page: d.page })) },
  de: ckan('https://ckan.govdata.de'),
  nl: ckan('https://data.overheid.nl/data'),
  es: { url: (q) => `https://datos.gob.es/apidata/catalog/dataset/title/${encodeURIComponent(q)}?_pageSize=${rows}&_page=0`, read: (j) => (j.result?.items ?? []).map((d) => ({ title: [].concat(d.title ?? []).map((t) => t._value ?? t).join(' / ').slice(0, 120), org: d.publisher, licence: d.license, page: d._about })) },
  pl: { url: (q) => `https://api.dane.gov.pl/1.4/datasets?q=${encodeURIComponent(q)}&per_page=${rows}`, read: (j) => (j.data ?? []).map((d) => ({ title: d.attributes?.title, org: d.relationships?.institution?.links?.related, licence: d.attributes?.license_name ?? d.attributes?.license_condition_source, page: d.links?.self })) },
  eu: { url: (q) => `https://data.europa.eu/api/hub/search/search?q=${encodeURIComponent(q)}&filter=dataset&limit=${rows}`, read: (j) => (j.result?.results ?? []).map((d) => ({ title: d.title?.en ?? Object.values(d.title ?? {})[0], org: d.publisher?.name ?? d.catalog?.id, licence: [...new Set((d.distributions ?? []).map((x) => x.license?.id ?? x.license?.label ?? x.license?.resource).filter(Boolean))].join(', '), page: `https://data.europa.eu/data/datasets/${d.id}` })) },
};
const [name, q] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const cat = name?.startsWith('ckan:') ? ckan(name.slice(5).replace(/\/$/, '')) : CAT[name];
if (!cat || !q) { console.error('usage: node catalogue-search.mjs <fr|de|nl|es|pl|eu|ckan:URL> "<query>"'); process.exit(1); }
const url = cat.url(q), file = path.join(dir, `${crypto.createHash('sha1').update(url).digest('hex').slice(0, 16)}.json`);
let j;
if (fs.existsSync(file)) j = JSON.parse(fs.readFileSync(file, 'utf8')); else { j = await getJson(url); if (!j.error) fs.writeFileSync(file, JSON.stringify(j)); }
if (j.error) console.log(`${name} "${q}": ${JSON.stringify(j.error)}`);
else { const r = cat.read(j); console.log(`${name} "${q}": ${r.length} records`); for (const d of r) console.log(`  ${String(d.licence ?? '(no licence)').slice(0, 60)} | ${String(d.org ?? '').slice(0, 40)} | ${String(d.title).slice(0, 90)} | ${d.page}`); }

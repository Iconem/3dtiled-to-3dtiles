#!/usr/bin/env node
/**
 * classify.mjs — turn the probed candidates into aggregate-set entries, or drop them with a reason.
 *
 *   node scripts/photomesh-search/esri-only/classify.mjs
 *     → esri-only/new-entries.json  ({ "photomeshes-world": [...], "vendor-meshes": [...], "restricted-meshes": [...] })
 *     → drops.jsonl                 (stage "dedupe" lines kept, stage "filter" lines rewritten)
 *
 * Public agencies, cities, universities, NGOs → photomeshes-world. Vendors, consultancies, Esri staff and demo
 * accounts → vendor-meshes. Queensland SISP meshes (licence restricted to SISP members) → restricted-meshes.
 * Licence: the item's licenseInfo where it states one, else "not stated". Drops: layers that fail the probe,
 * Esri's automated publishing tests, test uploads, generic or junk names from personal accounts with no
 * description, and spatial twins (same footprint centre within ~300 m and a root box within 3 %).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const list = JSON.parse(fs.readFileSync(path.join(here, 'deduped.json'), 'utf8'));
const probes = new Map(fs.readFileSync(path.join(here, 'probe.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((p) => [p.itemId, p]));
const geo = JSON.parse(fs.readFileSync(path.join(here, 'geocache.json'), 'utf8'));

// ── owners ────────────────────────────────────────────────────────────────────────────────────────────────
const VENDOR = new Set(['3CMaps', '3DCitiesSMorrish', 'ahall.rkk', 'Alexandre.Landry_wgi', 'WGI_Geospatial', 'ArcGISUrbanDev', 'ArchAerial',
  'asier_str', 'bconnolly_IVT5', 'ffischer_str', 'khoppe_str', 'corndorff', 'ldizon_str', 'Public_Item_Editor', 'tamr3060', 'charles.staton.nearmap',
  'steve.mulberry@nv5.com', 'awesome3D', 'bgkang_ebd', 'leejy_ebd', 'cbuffa@esri.com_prof_service', 'Chad_Lopez_IVT', 'CWelch_IVT1', 'ktalbot_IVT',
  'KTalbot_wdcintel', 'claire.macdonald_Nearmap8', 'derrick.westoby_apexmapping', 'diego.gonzalez1.na', 'dvargas_str', 'Esri_NL_Demos', 'EsriEG.TS',
  'esritwss', 'EsriUKContent', 'MAubrey@esriuk.com_Greenshoots', 'jheida@esri.nl', 'mats_esridech', 'psa_esridech', 'p.saiger-esri', 'mribot_esrifrance',
  'MSchueren@esri.com_geoxc_demox', 'hnubel@esri.com_geoxc_demox', 'tzwoelfer@esri.com_geoxc_demox', 'khoppe@esri.com_geoxc_demox', 'jkang@esri.com_government',
  'kcrawford@esri.com_POTF', 'gab10970@esri.com_esrifederal', 'jfraley_fed', 'jpbogado_esripy', 'Learn_ArcGIS', 'urban_publish', 'Urban_Robin', 'Urban_Jason',
  'zrhdata_publish', 'Tam_3D', 'Photo_AVT_3D', 'Pix4D_validationSA', 'rt_publisher1', 'v.huettermann@flecktarn', 'flucaciu_str', 'gdi3demo', 'GeoAcuity_Pro',
  'geohost', 'GIS1digitalE', 'GISTeam2_MKO', 'heljan_ekst', 'Jan.Kristian.Hellan@geodata.no_geodata', 'Infocemosa', 'innovalestari', 'InterpineInnovation',
  'j.oxtoby_APEMLTD1', 'r.neacsu_APEMLTD1', 'mwilkins_apemltd', 'juanjo.perez.contenidos', 'mchism_qsi', 'michael.brandtner@idc-edv.at', 'muge.guner@mipmap.nl',
  'nacho_geodinamica', 'nporras_3dxverse_hub', 'patfra', 'PEGE_NIRAS', 'portal_trustedops', 'Portcoast', 'rruiz_NGF', 'she119', 'train.gpone', 'Venue_Designer',
  'urban_007']);
// owner names are matched by prefix (the probe table truncates some), so list the stems too
const isVendor = (o) => VENDOR.has(o) || [...VENDOR].some((v) => o.toLowerCase().startsWith(v.toLowerCase())) || /(_str|@esri\.[a-z]+.*|_esri[a-z]*|esri[a-z]*_.*|_IVT\d*)$/i.test(o) || /esri/i.test(o);
const RESTRICTED = new Set(['TDIM_3D']);   // Queensland SISP: "restricted under licence to SISP members"
const VENDOR_NOTE = {
  corndorff: 'Esri demo, satellite reality mesh (Vantor/Maxar)', 'charles.staton.nearmap': 'Nearmap demo', 'claire.macdonald_Nearmap8': 'Nearmap demo',
  'steve.mulberry@nv5.com': 'NV5 demo', Portcoast: 'Portcoast (Vietnam) survey projects', zrhdata_publish: 'Esri test data', Pix4D_validationSA: 'Pix4D demo',
  Photo_AVT_3D: 'AVT Airborne Sensing demo', '3CMaps': 'Bluesky MetroVista', 'train.gpone': 'BlackSky satellite mesh, Esri demo', ldizon_str: 'BlackSky satellite mesh, Esri demo',
};

// ── drops by rule ─────────────────────────────────────────────────────────────────────────────────────────
const DROP_OWNER = {
  scenelayerpublisher: 'Esri automated publishing test: the same two clips near Anykščiai republished every week since 2024-10',
  phyllisli_scenelayersteam: 'Esri scene layers team test upload',
  galya_gis1: 'junk names ("1" … "6"), personal account, no description',
};
const TEST_NAME = /(^|[^a-z])(test|teste|copy|untitled)([^a-z]|$)|prueba/i;
const GENERIC_NAME = /^(scene\d*|mesh( layer)?|\d+|[a-c]|3d mesh|scène\d*|ahh3r837oqwe028439u4n)$/i;
// keep a test-named layer from a public body (FEMA's Dixie Fire batches are real captures)
const KEEP_TEST = new Set(['FEMA_HQ_IDM']);
// GMH_GA_emc: 15 processing variants of one Mongolian site; keep the merged one
const KEEP_ONLY = { GMH_GA_emc: /bimerase/ };

const clean = (t) => String(t).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
const yearOf = (t) => { const m = String(t).match(/(?<!\d)(19[2-9]\d|20[0-2]\d)(?!\d)/); return m ? m[1] : null; };
const ISO = { 'United States of America': 'USA', Lithuania: 'LTU', Germany: 'DEU', France: 'FRA', Australia: 'AUS', Latvia: 'LVA', Vietnam: 'VNM', 'New Zealand': 'NZL' };
const sizeOf = (p) => { const o = p.root?.obb; if (o) { const h = [...o.halfSize].sort((a, b) => b - a); return 4 * h[0] * h[1] / 1e6; } const s = p.root?.mbs; return s ? 2 * s[3] ** 2 / 1e6 : null; };

const drops = fs.readFileSync(path.join(here, 'drops.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((d) => d.stage === 'dedupe');
const drop = (m, reason) => drops.push({ stage: 'filter', name: m.name, owner: m.owner, itemId: m.itemId, url: m.layerUrl, country: m.country, reason });
// where the geocoder has no answer (sea, bay): the place the title or owner names
const GEO_FIX = { '103.433,4.739': { cc: 'MYS', city: 'Dungun' }, '23.964,57.023': { cc: 'LVA', city: 'Rīga' } };
const cands = [];
for (const m of list) {
  if (DROP_OWNER[m.owner]) { drop(m, DROP_OWNER[m.owner]); continue; }
  const p = probes.get(m.itemId);
  if (!p) { drop(m, 'not probed'); continue; }
  if (!p.ok) { drop(m, `probe failed: ${p.error}`); continue; }
  const title = p.item?.title || m.name;
  const desc = `${p.item?.snippet || ''} ${p.item?.description || ''}`.trim();
  const km2 = sizeOf(p);
  if (KEEP_ONLY[m.owner] && !KEEP_ONLY[m.owner].test(title)) { drop(m, 'processing variant of the same site (junk name), one kept'); continue; }
  if (TEST_NAME.test(title) && !KEEP_TEST.has(m.owner)) { drop(m, 'test upload (name says test/prueba/teste/copy)'); continue; }
  if (GENERIC_NAME.test(clean(title).replace(/ wsl\d+$/i, '')) && desc.length < 20) { drop(m, 'generic name, no description: personal upload'); continue; }
  if (km2 != null && km2 < 0.01) { drop(m, `tiny: ${km2.toFixed(4)} km²`); continue; }
  if (!p.layer.textured && !p.root?.textureNode && (km2 ?? 0) < 5) { drop(m, 'untextured and small'); continue; }
  if (Math.abs(m.centre[1]) < 0.1 && Math.abs(m.centre[0]) > 1) { drop(m, `wrong georeference: centre at ${m.centre} (on the equator, in the ocean)`); continue; }
  const fe = p.layer.fullExtent;
  if (fe && fe[6] === 4326 && (Math.abs(fe[3] - fe[0]) > 5 || Math.abs(fe[4] - fe[1]) > 5)) { drop(m, `absurd extent ${fe.slice(0, 2)}…${fe.slice(3, 5)}`); continue; }
  cands.push({ m, p, title, km2 });
}

// spatial twins: same centre (~300 m) and the same root box (within 3 %)
const setOf = (o) => RESTRICTED.has(o) ? 'restricted-meshes' : isVendor(o) ? 'vendor-meshes' : 'photomeshes-world';
const rank = (c) => [setOf(c.m.owner) === 'photomeshes-world' ? 0 : 1, -Date.parse(c.m.modified || 0)];
cands.sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1]; });
const kept = [];
for (const c of cands) {
  const twin = kept.find((k) => Math.hypot((k.m.centre[0] - c.m.centre[0]) * Math.cos(c.m.centre[1] * Math.PI / 180), k.m.centre[1] - c.m.centre[1]) < 0.003
    && k.km2 && c.km2 && Math.abs(k.km2 - c.km2) / Math.max(k.km2, c.km2) < 0.03);
  if (twin) { drop(c.m, `twin of "${twin.title}" (${twin.m.owner}): same place, same extent`); continue; }
  kept.push(c);
}

const out = { 'photomeshes-world': [], 'vendor-meshes': [], 'restricted-meshes': [] };
for (const { m, p, title } of kept.sort((a, b) => String(a.m.country).localeCompare(String(b.m.country)) || a.title.localeCompare(b.title))) {
  const set = setOf(m.owner);
  const gk = `${m.centre[0].toFixed(3)},${m.centre[1].toFixed(3)}`;
  const g = GEO_FIX[gk] || geo[gk] || {};
  const scene = g.city || g.region || m.country;
  let lic = (p.item?.licenseInfo || '').trim();
  if (lic.length > 200) lic = lic.slice(0, 197).replace(/\s+\S*$/, '') + ' …';
  lic = lic || (set === 'restricted-meshes' ? 'not stated on the item; the same owner’s other layers are "restricted under licence to SISP members" (Queensland)' : 'not stated');
  if (set === 'vendor-meshes') lic = `${lic}; vendor demo, not declared open data`;
  const access = (p.item?.accessInformation || '').trim();
  const e = { format: 'i3s', name: `${scene} — ${clean(title)}`, country: g.cc || ISO[m.country] || null, scene };
  const y = yearOf(title); if (y) e.date = y;
  Object.assign(e, { licence: lic, provider: `ArcGIS Online: ${m.owner}${VENDOR_NOTE[m.owner] ? ` (${VENDOR_NOTE[m.owner]})` : ''}`,
    attribution: access && access.length < 120 && !/^generated with|^this layer/i.test(access) ? `© ${access.replace(/^(©|\(c\)|copyright)\s*/i, '')}` : `© ${m.owner}`,
    url: m.service });
  out[set].push(e);
}
fs.writeFileSync(path.join(here, 'new-entries.json'), JSON.stringify(out, null, 1) + '\n');
fs.writeFileSync(path.join(here, 'drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
const by = {}; for (const d of drops) { const r = d.reason.replace(/ of ".*| \(.*|:.*/, ''); by[r] = (by[r] || 0) + 1; }
console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])), `dropped ${drops.length}`, by);

#!/usr/bin/env node
/**
 * classify.mjs — turn the probed candidates into staged aggregate entries, or drop them with a reason.
 *
 *   node scripts/photomesh-search/esri-catalogue/classify.mjs
 *     → esri-catalogue/staged.json   (a manifest the bake script reads: one entry per kept service, provisional names)
 *     → esri-catalogue/groups.json   ({ url: "public" | "vendor" | "restricted" }: which family of sets it goes to)
 *     → drops.jsonl                  (stage "dedupe" lines kept, stage "filter" lines rewritten)
 *
 * Same rules as the 2026-12-08 import (esri-only/classify.mjs), applied to the whole catalogue:
 *   - public: agencies, cities, universities, NGOs, and personal accounts that state nothing else (each entry says what
 *     its item says) → photomeshes-world or esri-sites, both open;
 *   - vendor: vendors, survey and drone firms, consultancies, Esri staff and demo accounts → vendor-meshes;
 *   - restricted: items whose licence says internal use only, confidential, not for distribution, all rights reserved,
 *     and Queensland SISP → restricted-meshes.
 * The size split (5 km²) is made after the bake, on the baked footprint (place.mjs).
 * Drops: layers that fail the probe, non-mesh layers, test uploads, generic names with no description, tiny or
 * untextured small layers, wrong georeference, and spatial twins (same centre within ~300 m, root box within 3 %).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const list = JSON.parse(fs.readFileSync(path.join(here, 'candidates.json'), 'utf8'));
const probes = new Map(fs.readFileSync(path.join(here, 'probe.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((p) => [p.itemId, p]));

// ── owners ────────────────────────────────────────────────────────────────────────────────────────────────
// the 2026-12-08 import's vendor list, and the firms found in this catalogue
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
  'urban_007',
  // found in this catalogue: survey, drone, engineering and mining firms, software demos
  'Portcoast1', 'ZameenGeomatics', 'DroneTechSolutions', 'spatialsys', 'yuri_worktech', 'alex.williams_heliguy', 'sanjay_huviair', 'WatershedCompany',
  'ckrebs', 'Krois@PIX4D', 'DanSkyAgTech', 'GIS_KBW', 'vitaliy.warthan@asm-mining.com', 'franzefoss_drone', 'jingsiang.huang', 'mking_pe', 'TENIE_RambollGlobal',
  'WSP_Arkiv', 'accessifly', 'dronepixel', 'blueraster', 'aerialethos', 'LandBros', 'DroneAgeAdmin', 'james.austin_Motivf', 'congtyidecovn', 'CampbellHardwick',
  'cristian.sanz@axsol.com.ar', 'oliver_HangarTechnology', 'cthompson@3bcs.com', 'gsobina_InfraBerg', 'DqPExpert', 'luiz.carneiro_smart_sky', 'Bar9SE',
  'jalavahinitech', 'k.okabe.aintec', 'GeoFormIceland', 'flpe_lt', 'Geosud', 'pguzman_explorer', 'dward.rkk', 'russell_jsapi', 'scene_viewer',
]);
const VENDOR_LC = new Set([...VENDOR].map((o) => o.toLowerCase()));
const ESRI = /esri/i;
const VENDOR_OWNER = /(_str|_IVT\d*)$|nearmap|pix4d|wingtra|hexagon|drone(deploy|tech|age|pixel|s?_?services)|geomatic|surveying|consult|engineer|solutions|technolog|_inc$|ltd|llc|gmbh|mining|construction|maxar|vantor|ramboll|aerial(?!_?survey)|aviation/i;
const VENDOR_CREDIT = /\b(inc|ltd|llc|gmbh|pty|corp|plc|limited|s\.a\.s?|b\.v\.)\b\.?|\bnearmap\b|\bvexcel\b|\bvantor\b|\bmaxar\b|\bdronedeploy\b|\bsedgman\b/i;
// public bodies are never vendors, whatever their account name holds
const PUBLIC = /gov|county|city|council|municipal|kommune|kommun|stadt|ville|pemkot|police|fire|ministry|\.edu|_edu|@edu|univ|college|school|district|authority|agency|national|federal|army|navy|fema|usgs|survey of|\bign\b|_ign|tasports|keskkonnaamet|parnu|tallinn|gotland|kalmar|kreis|cottbus|riga|moretonbay/i;
const RESTRICTED_OWNER = new Set(['TDIM_3D']);   // Queensland SISP: "restricted under licence to SISP members"
const RESTRICTED_LICENCE = /internal (\w+ )?use only|for internal use|internal project use|not for (public )?(distribution|redistribution|release)|confidential|for official use only|do not (share|distribute|copy)|all rights reserved|restricted under licen[cs]e|proprietary/i;
const isEsriStaff = (o) => ESRI.test(o);
// an owner whose items say "internal use only" on some: its other uploads are the same client work
const RESTRICTED_BY_ITEM = new Set(list.filter((m) => RESTRICTED_LICENCE.test(m.licenseInfo || '') || /client (data|project)/i.test(m.description || '')).map((m) => m.owner));
const groupOf = (m) => {
  const text = `${m.licenseInfo} ${m.description}`;
  if (RESTRICTED_OWNER.has(m.owner) || RESTRICTED_BY_ITEM.has(m.owner) || RESTRICTED_LICENCE.test(m.licenseInfo || '')) return 'restricted';
  if (VENDOR_LC.has(m.owner.toLowerCase()) || isEsriStaff(m.owner)) return 'vendor';
  if (PUBLIC.test(m.owner) || PUBLIC.test(m.accessInformation || '')) return 'public';
  if (VENDOR_OWNER.test(m.owner) || VENDOR_CREDIT.test(m.accessInformation || '')) return 'vendor';
  if (/\bclient (data|project)\b/i.test(text)) return 'restricted';
  return 'public';
};
const VENDOR_NOTE = {
  corndorff: 'Esri demo, satellite reality mesh (Vantor/Maxar)', 'charles.staton.nearmap': 'Nearmap demo', 'claire.macdonald_Nearmap8': 'Nearmap demo',
  'steve.mulberry@nv5.com': 'NV5 demo', Portcoast: 'Portcoast (Vietnam) survey projects', Portcoast1: 'Portcoast (Vietnam) survey projects',
  Pix4D_validationSA: 'Pix4D demo', 'Krois@PIX4D': 'Pix4D demo', Photo_AVT_3D: 'AVT Airborne Sensing demo', '3CMaps': 'Bluesky MetroVista',
  'train.gpone': 'BlackSky satellite mesh, Esri demo', ldizon_str: 'BlackSky satellite mesh, Esri demo',
};

// ── drops by rule ─────────────────────────────────────────────────────────────────────────────────────────
const DROP_OWNER = {
  galya_gis1: 'junk names ("1" … "6"), personal account, no description',
};
const TEST_NAME = /(^|[^a-z])(test\d*|teste|testing|copy|untitled|dummy|sample|demo_?test)([^a-z]|$)|prueba|probe(?!rt)/i;
// "casabldgsUNCIMTest", "agol_trees_testoutput"
const CAMEL_TEST = /[A-Za-z0-9]Test([^a-z]|$)|test(output|run|data|layer)/;
const GENERIC_NAME = /^(scene\d*|mesh( layer)?|layer\d*|\d+|[a-z]\d{0,3}|3d ?(mesh|model|map)|model|project\d*|new|scène\d*|integrated ?mesh|textured ?mesh|3d textured mesh|dsm mesh|slpk|ahh3r837oqwe028439u4n)$/i;
const KEEP_TEST = new Set(['FEMA_HQ_IDM']);
const KEEP_ONLY = { GMH_GA_emc: /bimerase/ };

const clean = (t) => String(t).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
const yearOf = (t) => { const m = String(t).match(/(?<!\d)(19[2-9]\d|20[0-2]\d)(?!\d)/); return m ? m[1] : null; };
// root size in km² (I3S obb, else mbs; 3D Tiles box, region or sphere); for twins and the tiny rule only
const sizeOf = (p) => {
  const r = p.root || {};
  if (r.obb?.halfSize) { const h = [...r.obb.halfSize].sort((a, b) => b - a); return 4 * h[0] * h[1] / 1e6; }
  if (r.mbs) return r.mbs[3] > 1000 || p.layer?.wkid !== 4326 ? 2 * r.mbs[3] ** 2 / 1e6 : null;
  if (r.box) { const a = Math.hypot(r.box[3], r.box[4], r.box[5]), b = Math.hypot(r.box[6], r.box[7], r.box[8]), c = Math.hypot(r.box[9], r.box[10], r.box[11]); const h = [a, b, c].sort((x, y) => y - x); return 4 * h[0] * h[1] / 1e6; }
  if (r.region) { const [w, s, e, n] = r.region; return (e - w) * 6371 * Math.cos((s + n) / 2) * (n - s) * 6371; }
  if (r.sphere) return 2 * r.sphere[3] ** 2 / 1e6;
  return null;
};
const centreOf = (m) => (m.extent ? [(m.extent[0] + m.extent[2]) / 2, (m.extent[1] + m.extent[3]) / 2] : null);

const drops = fs.readFileSync(path.join(here, 'drops.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((d) => d.stage === 'dedupe');
const drop = (m, reason) => drops.push({ stage: 'filter', title: m.title, owner: m.owner, itemId: m.id, url: m.entryUrl, reason });
const cands = [];
for (const m of list) {
  if (DROP_OWNER[m.owner]) { drop(m, DROP_OWNER[m.owner]); continue; }
  const p = probes.get(m.id);
  if (!p) { drop(m, 'not probed'); continue; }
  if (!p.ok) { drop(m, `probe failed: ${p.error}`); continue; }
  const title = m.title || p.layer?.name || '';
  const desc = `${m.snippet || ''} ${m.description || ''}`.trim();
  const km2 = sizeOf(p);
  if (p.layer && !/integratedmesh|3dobject/i.test(p.layer.layerType || '')) { drop(m, `not a mesh layer: ${p.layer.layerType}`); continue; }
  if (KEEP_ONLY[m.owner] && !KEEP_ONLY[m.owner].test(title)) { drop(m, 'processing variant of the same site (junk name), one kept'); continue; }
  if ((TEST_NAME.test(title) || CAMEL_TEST.test(title)) && !KEEP_TEST.has(m.owner)) { drop(m, 'test upload (name says test/copy/sample/prueba)'); continue; }
  if (GENERIC_NAME.test(clean(title).replace(/ wsl\d+$/i, '')) && desc.length < 20) { drop(m, 'generic name, no description: personal upload'); continue; }
  if (km2 != null && km2 < 0.0005) { drop(m, `tiny: ${km2.toFixed(5)} km² (an object, not a site)`); continue; }
  if (p.layer && !p.layer.textured && !p.root?.textureNode && (km2 ?? 0) < 5) { drop(m, 'untextured and small'); continue; }
  const c = centreOf(m);
  if (c && Math.abs(c[1]) < 0.1 && Math.abs(c[0]) < 0.1) { drop(m, `wrong georeference: item extent at 0°, 0°`); continue; }
  const fe = p.layer?.fullExtent;
  if (fe && fe[6] === 4326 && (Math.abs(fe[3] - fe[0]) > 4 || Math.abs(fe[4] - fe[1]) > 4)) { drop(m, `absurd layer extent ${fe.slice(0, 2)}…${fe.slice(3, 5)}`); continue; }
  cands.push({ m, p, title, km2, c, group: groupOf(m) });
}

// spatial twins: same centre (~300 m) and the same root box (within 3 %); public first, then the newest
const rank = (x) => [x.group === 'public' ? 0 : 1, -(x.m.modified || 0)];
cands.sort((a, b) => { const x = rank(a), y = rank(b); return x[0] - y[0] || x[1] - y[1]; });
const kept = [], grid = new Map();
const cell = (c) => `${Math.round(c[0] / 0.01)},${Math.round(c[1] / 0.01)}`;
for (const x of cands) {
  let twin = null;
  if (x.c && x.km2) {
    const [gx, gy] = cell(x.c).split(',').map(Number);
    for (let dx = -1; dx <= 1 && !twin; dx++) for (let dy = -1; dy <= 1 && !twin; dy++) {
      for (const k of grid.get(`${gx + dx},${gy + dy}`) || []) {
        if (Math.hypot((k.c[0] - x.c[0]) * Math.cos(x.c[1] * Math.PI / 180), k.c[1] - x.c[1]) < 0.003 && k.km2
          && Math.abs(k.km2 - x.km2) / Math.max(k.km2, x.km2) < 0.03) { twin = k; break; }
      }
    }
  }
  if (twin) { drop(x.m, `twin of "${twin.title}" (${twin.m.owner}): same place, same extent`); continue; }
  kept.push(x);
  if (x.c && x.km2) { const k = cell(x.c); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(x); }
}

const entries = [], groups = {};
for (const { m, p, title, group } of kept) {
  let lic = (m.licenseInfo || '').trim();
  if (lic.length > 200) lic = lic.slice(0, 197).replace(/\s+\S*$/, '') + ' …';
  lic = lic || (m.owner === 'TDIM_3D' ? 'not stated on the item; the same owner’s other layers are "restricted under licence to SISP members" (Queensland)' : 'not stated');
  if (group === 'vendor') lic = `${lic}; vendor demo, not declared open data`;
  const access = (m.accessInformation || '').trim();
  const e = { format: m.format, name: clean(title) };
  const y = yearOf(title); if (y) e.date = y;
  Object.assign(e, { licence: lic, provider: `ArcGIS Online: ${m.owner}${VENDOR_NOTE[m.owner] ? ` (${VENDOR_NOTE[m.owner]})` : ''}`,
    attribution: access && access.length < 120 && !/^generated with|^this layer|^created with/i.test(access) ? `© ${access.replace(/^(©|\(c\)|copyright)\s*/i, '')}` : `© ${m.owner}`,
    url: m.entryUrl });
  entries.push(e);
  groups[m.entryUrl] = { group, itemId: m.id, owner: m.owner, centre: centreOf(m), km2Root: p ? sizeOf(p) : null };
}
fs.writeFileSync(path.join(here, 'staged.json'), `{\n  "label": "ArcGIS Online integrated meshes, staged for the bake",\n  "entries": [\n${entries.map((e) => '    ' + JSON.stringify(e)).join(',\n')}\n  ]\n}\n`);
fs.writeFileSync(path.join(here, 'groups.json'), JSON.stringify(groups).replace(/\},"/g, '},\n"') + '\n');
fs.writeFileSync(path.join(here, 'drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
const by = {}; for (const d of drops.filter((d) => d.stage === 'filter')) { const r = d.reason.replace(/ of ".*| \(.*|:.*/, ''); by[r] = (by[r] || 0) + 1; }
const g = {}; for (const v of Object.values(groups)) g[v.group] = (g[v.group] || 0) + 1;
console.log(`kept ${entries.length}`, g, `filtered ${drops.filter((d) => d.stage === 'filter').length}`, by);

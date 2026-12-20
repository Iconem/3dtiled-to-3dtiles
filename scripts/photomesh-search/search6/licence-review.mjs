#!/usr/bin/env node
/**
 * licence-review.mjs — the entries of the open sets whose licence the wider RESTRICTED_LICENCE rule (lib.mjs) flags,
 * each read on its ArcGIS Online item (2026-12-20) and decided below: moved to a set that is not open, or kept with a
 * note saying why the match is a false alarm.
 *
 *   node licence-review.mjs            list what the rule flags in the open sets and what is decided for each
 *   node licence-review.mjs --apply    move the entries and write the notes (one line per entry, counts in the labels)
 *
 * Rule followed: terms that limit who may use the data or for what (non-commercial, a named licensee, "not without
 * permission", demonstration or education only) → restricted-meshes. A vendor's plain copyright notice ("all rights
 * reserved") with no limit on use → the vendor set of its type (vendor-meshes, vendor-scans): a vendor demo, not
 * declared open data. An open licence beside boilerplate the rule matches → kept, with `licenceNote`.
 * Open Heritage 3D (CC BY-NC-SA for most) is flagged too and stays in `open` (the owner's decision, 2026-12-20): a
 * curated source whose set label states the licence. funes.world (CC BY-NC) left `open` the same day: its set is now
 * listed with the non-open ones (NON_OPEN_SETS in aggregate-live.js), so it is no longer reviewed here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { args, setDir, inline, RESTRICTED_LICENCE } from './lib.mjs';

const OPEN = ['cities', 'photomeshes-world', 'esri-sites', 'buildings-3d', 'plateau', 'esri-3d', 'heritage-meshes', 'openheritage3d', 'splats-world',
  'japan-pointclouds', 'pointclouds-world', 'esri-pointclouds', 'esri-pointclouds-intensity', 'lidar-usa'];
const CURATED = new Set(['openheritage3d']);
const CC_NC_ND = 'CC BY-NC-ND 4.0 (the item links https://creativecommons.org/licenses/by-nc-nd/4.0/ under the words "Creative Commons Attribution 4.0"): non-commercial, no derivatives';
const NEARMAP = 'Restricted to access and use by Esri only; any other access, use, export or download is prohibited without the express written consent of Esri (Nearmap data; the item says to contact Nearmap)';
/** service path (after /services/) → [target set or null to keep, the licence as read on the item, note for a kept entry] */
const DECISIONS = {
  // photomeshes-world: Stadt Cuxhaven's eight meshes (owner Alta4_Cux)
  'Mesh_Ausschnitt4_2_Project/SceneServer': ['restricted-meshes', CC_NC_ND],
  'Mesh_Ausschnitt3_1_Project/SceneServer': ['restricted-meshes', CC_NC_ND],
  'Mesh_Ausschnitt4_3_Project/SceneServer': ['restricted-meshes', CC_NC_ND],
  'Mesh_Ausschnitt4_1_Project/SceneServer': ['restricted-meshes', CC_NC_ND],
  'Mesh_Ausschnitt2_Project/SceneServer': ['restricted-meshes', CC_NC_ND],
  'Mesh_Ausschnitt3_2_Project/SceneServer': ['restricted-meshes', CC_NC_ND],
  'Mesh_Ausschnitt1_Project/SceneServer': ['restricted-meshes', CC_NC_ND],
  'Mesh_Ausschnitt0_Project/SceneServer': ['restricted-meshes', CC_NC_ND],
  'Zurich_Integrated_Mesh/SceneServer': ['vendor-meshes', 'No special restrictions or limitations on using the item’s content have been provided. Copyright © Wingtra. All rights reserved; vendor demo, not declared open data'],
  'Melbourne__SM__Existing_Buildings_mesh/SceneServer': ['restricted-meshes', NEARMAP],
  'Nearmap_Mesh_MissionBay/SceneServer': ['restricted-meshes', NEARMAP],
  'Nottingham_2023_improved/SceneServer': ['restricted-meshes', 'Restricted to access and use within apps created by Nottingham City Council; any other access, use, export or download is prohibited without the express written consent of Nottingham City Council (Bluesky Metrovista)'],
  'Christchurch Scene Layer Package NZTM/SceneServer': ['restricted-meshes', 'CC BY-NC 3.0 NZ (https://creativecommons.org/licenses/by-nc/3.0/nz/): not for commercial purposes'],
  // esri-sites
  'OsborneFarmScene_3D_Mesh/SceneServer': ['restricted-meshes', 'Imagery is not to be used or reproduced without permission.'],
  'Montpelier_Textured_Mesh/SceneServer': ['restricted-meshes', 'Before using any of our products, please contact geo cgi (the item gives the address): use needs the owner’s agreement'],
  'HuntersStore_20250313/SceneServer': ['restricted-meshes', 'Data cannot be redistributed in any manner without written authorization. For educational non-commercial use only (Clemson Center for Geospatial Technologies)'],
  'Portsmouth_Bypass_20201212/SceneServer': ['restricted-meshes', 'CC BY-NC-SA 4.0: non-commercial'],
  'Carothers_Coastal_Gardens/SceneServer': ['restricted-meshes', 'Scene was made for informational and educational purposes only. Any use of this data should reflect that intention. (City of Seabrook)'],
  'Portcoast_IndustrialZone_Reality_3DMesh/SceneServer': ['restricted-meshes', 'Esri is authorized to use the layer in accordance with the associated G141 agreement; Esri Master License Agreement. Copyright © Portcoast Consultant Corporation: licensed to Esri, not to the public'],
  'Zurich__ETH_Honggerberg_wgs84/SceneServer': ['restricted-meshes', 'G-141 form (ETH Zürich’s permission to Esri) is available: licensed to Esri for its demos, not to the public (Esri demo account demo_3dgis)'],
  // splats-world
  'Milano_Gaussian_Large/3DTilesServer': ['restricted-meshes', 'Esri Master License Agreement; dataset approved for use in public Esri software demonstrations. Copyright © 2023 City of Milano. All rights reserved (Esri staff demo)'],
  'GovernmentPoint_Percos_Gov2_GaussianSplatLayer_1782667712/3DTilesServer': ['restricted-meshes', 'Provided for demonstration, research, educational, visualization and analytical purposes. Copyright © The Nature Conservancy. All rights reserved (Esri staff demo)'],
  // pointclouds-world
  'PCL__3857__F_Helsinki__CityCenter_PointCloud_RGB/SceneServer': [null, 'CC BY 4.0 (City of Helsinki lidar, Helsingin kaupungin kiinteistövirasto)',
    'False alarm of the licence rule: the item (Esri account scene_viewer) carries Esri’s Master License Agreement boilerplate and then states "License: Creative Commons Nimeä 4.0 Kansainvälinen (CC BY 4.0)", the licence of the City of Helsinki’s lidar data. Read 2026-12-20.'],
  'DSM_Point_Cloud_from_LAS/SceneServer': ['vendor-scans', '(c) 2021 Hexagon/Esri - All rights reserved. Captured with Leica CityMapper 2, processed with SURE by nFrames/Esri; vendor demo, not declared open data'],
};
const keyOf = (u) => decodeURIComponent(String(u).split(/[?#]/)[0]).match(/\/services\/(.+?\/(?:SceneServer|3DTilesServer))/i)?.[1] ?? null;
const fmtN = (n) => n.toLocaleString('en-US');
const read = (set) => { const file = path.join(setDir, `${set}.json`); return fs.existsSync(file) ? { file, txt: fs.readFileSync(file, 'utf8') } : null; };

const flagged = [], moves = [];
for (const set of OPEN) {
  const f = read(set); if (!f) continue;
  for (const e of JSON.parse(f.txt).entries) {
    if (!RESTRICTED_LICENCE.test(e.licence || '') || e.licenceNote) continue;
    const d = DECISIONS[keyOf(e.url)];
    flagged.push({ set, name: e.name, decided: CURATED.has(set) ? 'curated source, left' : d ? (d[0] ?? 'kept, note') : 'UNDECIDED' });
    if (d && !CURATED.has(set)) moves.push({ set, e, to: d[0], licence: d[1], note: d[2] });
  }
}
const by = {}; for (const x of flagged) { const k = `${x.set}: ${x.decided}`; by[k] = (by[k] || 0) + 1; }
console.log(`flagged in the open sets: ${flagged.length}`, by);
for (const x of flagged.filter((x) => x.decided === 'UNDECIDED')) console.log('  undecided:', x.set, x.name);
if (!args.apply) process.exit(0);

// one line per entry in every set: take the entry's line out of its file, write it (changed) at the end of the other
const touched = new Map();
const text = (set) => { if (!touched.has(set)) { const f = read(set); if (!f) throw new Error(`no set ${set}`); touched.set(set, { ...f, before: JSON.parse(f.txt).entries.length }); } return touched.get(set); };
const lineOf = (t, url) => { const at = t.txt.indexOf(JSON.stringify(url)); if (at < 0) throw new Error(`no line for ${url}`); const a = t.txt.lastIndexOf('\n', at) + 1; let b = t.txt.indexOf('\n', at); if (b < 0) b = t.txt.length; return [a, b + 1]; };
for (const m of moves) {
  const src = text(m.set), [a, b] = lineOf(src, m.e.url);
  const eol = src.txt.includes('\r\n') ? '\r\n' : '\n';
  const { bounds, ...rest } = m.e;
  const entry = { ...rest, licence: m.licence, ...(m.note ? { licenceNote: m.note } : {}), bounds };
  if (!m.to) { src.txt = src.txt.slice(0, a) + `    ${inline(entry)}${/,\s*$/.test(src.txt.slice(a, b)) ? ',' : ''}${eol}` + src.txt.slice(b); continue; }
  src.txt = src.txt.slice(0, a) + src.txt.slice(b);
  src.txt = src.txt.replace(/,(\r?\n  \])/, '$1');                       // the last entry went: no comma before the bracket
  const dst = text(m.to), deol = dst.txt.includes('\r\n') ? '\r\n' : '\n';
  const end = dst.txt.lastIndexOf(`${deol}  ]`);
  dst.txt = dst.txt.slice(0, end) + `,${deol}    ${inline(entry)}` + dst.txt.slice(end);
}
for (const [set, t] of touched) {
  const after = JSON.parse(t.txt).entries.length;
  const label = /^(\s*"label":\s*".*)$/m.exec(t.txt)?.[1];
  if (label?.includes(fmtN(t.before)) && after !== t.before) t.txt = t.txt.replace(label, label.replace(fmtN(t.before), fmtN(after)));
  fs.writeFileSync(t.file, t.txt);
  console.log(`${set}: ${t.before} → ${after}`);
}

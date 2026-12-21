#!/usr/bin/env node
/**
 * agol-buildings.mjs — the 3D-object scene layers of ArcGIS Online (buildings, bridges, city models) whose item states
 * an open licence, as entries of buildings-3d.
 *
 *   node ../search6/agol-crawl.mjs --q='type:"Scene Service" AND typekeywords:"3DObject"' --out=<work>/obj-items.json
 *   node agol-buildings.mjs select --work=<dir>   the items whose licence names an open licence → <work>/obj-open.json,
 *                                                 and the list to read (owner, title, licence)
 *   node agol-buildings.mjs stage  --work=<dir>   the ones kept below → <work>/obj-staged.json (a manifest the bake reads)
 *   node ../../aggregate-bake-bounds.mjs <work>/obj-staged.json --server=http://[::1]:<port> --fresh
 *   node agol-buildings.mjs place  --work=<dir> [--dry-run]   → buildings-3d.json
 *
 * The crawl of 2026-12-20 returned 134,104 public 3D-object layers; 2,300 items state a licence at all and 289 name an
 * open one (Creative Commons, CC0, ODbL, PDDL, Datenlizenz Deutschland, an open-government licence, public domain).
 * Those 289 were read one by one. KEEP lists what stayed: one layer per dataset, the publisher's own where there are
 * copies, the newest version. Left out, with the reason in <work>/obj-drops.jsonl:
 *   - non-commercial or no-derivatives licences, "research use only", the Esri Master License Agreement;
 *   - a city model published one layer a suburb or a borough (Wellington City Council's 91, Montréal's 6, Townsville's
 *     dated areas): parts of one dataset;
 *   - planning models of single development proposals (Ku-ring-gai Council's 41), synthetic and tutorial data;
 *   - copies of a model a set holds from its own source (Hamburg and NRW LoD2, Hong Kong, Dresden LOD2, the 3D BAG,
 *     PLATEAU's Sapporo), older versions and student copies of the District of Columbia's buildings.
 *   - two Catastro 3D layers behind a token (Fuengirola, Osuna).
 * San Francisco's (acrawford_community) was left out on 2026-12-20, its tiles an HTTP 500, and kept on 2026-12-21: the
 * layer declares an uncompressed geometry buffer but serves only the Draco one, which /stream now reads.
 * Public endpoints only, no key.
 */
import fs from 'node:fs';
import path from 'node:path';
import { args, work, setDir, req, readJsonl, knownUrls, urlKey, inline } from '../search6/lib.mjs';

const step = process.argv.slice(2).find((a) => !a.startsWith('--'));
const strip = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
export const OPEN_LICENCE = /creative ?commons|\bcc[- ]?(by|0|zero)\b|creativecommons\.org|public domain|open government licen[cs]e|\bOGL\b|odbl|open data commons|licence ouverte|etalab|dl-de|datenlizenz deutschland|open data licen[cs]e|opendata licen|open licen[cs]e|\bPDDL\b/i;
const NOT_OPEN = /non[- ]?commercial|\bby[- ]nc\b|no derivative|\bnc[- ](sa|nd)\b|research use only|master licen[cs]e agreement/i;

/** item id → [name, ISO3, scene, licence as the item states it (shortened), provider, attribution] */
const KEEP = {
  '6e4d654b': ['Washington DC buildings 2024 (I3S)', 'USA', 'Washington', 'CC BY 4.0', 'District of Columbia, Office of the Chief Technology Officer (DC GIS open data)', '© District of Columbia (DC GIS)'],
  '4aa4fa83': ['Townsville city centre buildings (I3S)', 'AUS', 'Townsville', 'CC BY 4.0', 'Townsville City Council', '© Townsville City Council'],
  '859e4f35': ['Townsville — Aitkenvale buildings (I3S)', 'AUS', 'Townsville', 'CC BY 4.0', 'Townsville City Council', '© Townsville City Council'],
  '64f5a01f': ['Townsville — Thuringowa buildings (I3S)', 'AUS', 'Townsville', 'CC BY 4.0', 'Townsville City Council', '© Townsville City Council'],
  '492e9cc1': ['Mairena del Aljarafe — Catastro 3D buildings (I3S)', 'ESP', 'Mairena del Aljarafe', 'CC BY 4.0 (source to name: Dirección General del Catastro)', 'Ayuntamiento de Mairena del Aljarafe', '© Dirección General del Catastro'],
  'b10db412': ['Fuengirola — Catastro 3D buildings (I3S)', 'ESP', 'Fuengirola', 'CC BY 4.0 (source to name: Dirección General del Catastro)', 'Ayuntamiento de Fuengirola', '© Dirección General del Catastro'],
  '29c2e8b0': ['Osuna — Catastro 3D buildings (I3S)', 'ESP', 'Osuna', 'CC BY 4.0 (source to name: Dirección General del Catastro)', 'Ayuntamiento de Osuna', '© Dirección General del Catastro'],
  'a7a66b43': ['Connecticut buildings, statewide (I3S)', 'USA', 'Connecticut', 'CC0', 'Connecticut GIS Office', '© Connecticut GIS Office'],
  '7b79c3c2': ['Zürich buildings (I3S)', 'CHE', 'Zürich', 'CC0 (Stadt Zürich open data, no attribution required)', 'ArcGIS Online: demo_3dgis (from Stadt Zürich open data)', '© Stadt Zürich'],
  '9ad28c89': ['Christchurch 3D buildings 2018 (I3S)', 'NZL', 'Christchurch', 'CC BY (a derivative of Christchurch City Council’s 3D buildings)', 'ArcGIS Online: eaglegis (from Christchurch City Council data)', '© Christchurch City Council'],
  'd7a671bb': ['Frankfurt Airport 3D model (I3S)', 'DEU', 'Frankfurt am Main', 'Datenlizenz Deutschland – Zero 2.0', 'ArcGIS Online: esri_DE_content (from the state’s open data)', '© Hessische Verwaltung für Bodenmanagement und Geoinformation'],
  '6bf427ed': ['Hamburg LOD3 buildings (I3S)', 'DEU', 'Hamburg', 'Datenlizenz Deutschland – Zero 2.0 (as the item states)', 'ArcGIS Online: esri_DE_content (from Hamburg’s open data)', '© Freie und Hansestadt Hamburg, LGV'],
  '342b4342': ['Frankfurt am Main LoD2 buildings (I3S)', 'DEU', 'Frankfurt am Main', 'Datenlizenz Deutschland – Zero 2.0', 'ArcGIS Online: esri_DE_content (from the state’s open data)', '© Hessische Verwaltung für Bodenmanagement und Geoinformation'],
  'afce63c0': ['München buildings (I3S)', 'DEU', 'München', 'Datenlizenz Deutschland – Zero 2.0 (as the item states)', 'ArcGIS Online: esri_DE_content (from Bavaria’s open data)', '© Bayerische Vermessungsverwaltung'],
  '50e8049a': ['Berlin buildings (I3S)', 'DEU', 'Berlin', 'Datenlizenz Deutschland – Zero 2.0', 'ArcGIS Online: esri_DE_content (from Berlin’s open data)', '© Geoportal Berlin'],
  'a25687e2': ['Zwolle digital twin buildings (I3S)', 'NLD', 'Zwolle', 'CC BY 4.0', 'Gemeente Zwolle', '© Gemeente Zwolle'],
  '13f45cff': ['Visby 3D buildings 2020 (I3S)', 'SWE', 'Visby', 'CC0 1.0', 'Region Gotland', '© Region Gotland'],
  '2095a030': ['Helsinki textured buildings (I3S)', 'FIN', 'Helsinki', 'CC BY 4.0', 'ArcGIS Online: jsapi_team (from the City of Helsinki’s open 3D city model)', '© City of Helsinki'],
  'b05208eb': ['Brno 3D bridges 2017 (I3S)', 'CZE', 'Brno', 'CC BY', 'Statutární město Brno', '© Statutární město Brno'],
  'eef5d438': ['Neckar-Odenwald-Kreis LoD2 buildings (I3S)', 'DEU', 'Neckar-Odenwald-Kreis', 'Datenlizenz Deutschland – Namensnennung 2.0 (LGL Baden-Württemberg)', 'Landratsamt Neckar-Odenwald-Kreis', '© LGL Baden-Württemberg, www.lgl-bw.de'],
  'e1a0e12f': ['Brisbane CBD buildings (I3S)', 'AUS', 'Brisbane', 'CC BY 4.0', 'Queensland Government', '© State of Queensland'],
  '44d36732': ['Brisbane — Woolloongabba buildings (I3S)', 'AUS', 'Brisbane', 'CC BY 4.0', 'Queensland Government', '© State of Queensland'],
  'e9ff2b83': ['Brisbane — CLEM7 tunnel (I3S)', 'AUS', 'Brisbane', 'CC BY 4.0', 'Queensland Government', '© State of Queensland'],
  '375b409d': ['Boulder buildings (I3S)', 'USA', 'Boulder', 'CC0 1.0', 'City of Boulder, Planning and Development Services', '© City of Boulder'],
  '20d9951c': ['Queenstown Lakes district buildings (I3S)', 'NZL', 'Queenstown', 'CC BY 4.0', 'Queenstown Lakes District Council', '© Queenstown Lakes District Council'],
  'd2441737': ['Ingolstadt LoD2 buildings (I3S)', 'DEU', 'Ingolstadt', 'CC BY 4.0 (Bayerische Vermessungsverwaltung open data)', 'ArcGIS Online: sittinger_baral (from Bavaria’s open data)', '© Bayerische Vermessungsverwaltung'],
  'caa5ff95': ['Bavaria LoD1 buildings, statewide (I3S)', 'DEU', 'Bayern', 'open data of the Bayerische Vermessungsverwaltung (CC BY 4.0), free to use as the item states', 'ArcGIS Online: ZGIS_basemap (University of Salzburg, from Bavaria’s open data)', '© Bayerische Vermessungsverwaltung'],
  'b7390dbd': ['Berchtesgadener Land LoD2 buildings (I3S)', 'DEU', 'Berchtesgadener Land', 'open data of the Bayerische Vermessungsverwaltung (CC BY 4.0), free to use as the item states', 'ArcGIS Online: ZGIS_basemap (University of Salzburg, from Bavaria’s open data)', '© Bayerische Vermessungsverwaltung'],
  '420b9e1b': ['Wien building block model, processed (I3S)', 'AUT', 'Wien', 'CC BY 4.0 (data.gv.at)', 'ArcGIS Online: SynerGISWien (from the City of Vienna’s open data)', '© Stadt Wien – data.wien.gv.at'],
  '4db4954b': ['Skalica — Námestie slobody buildings (I3S)', 'SVK', 'Skalica', 'CC BY 4.0', 'Trnavský samosprávny kraj', '© Trnavský samosprávny kraj'],
  '4ade2aef': ['Waimakariri district buildings LOD1.2 (I3S)', 'NZL', 'Rangiora', 'CC BY 4.0', 'Waimakariri District Council', '© Waimakariri District Council'],
  'd65b7418': ['San Francisco buildings with roof colours 2023 (I3S)', 'USA', 'San Francisco', 'PDDL 1.0 (DataSF building footprints) and US public domain (USGS 2023 lidar), as the item states', 'ArcGIS Online: acrawford_community (LOD2 from DataSF footprints and USGS 2023 lidar)', '© City and County of San Francisco (DataSF), USGS'],
};
const WHY_NOT = [
  [/^WellingtonCityCouncil$/, 'one of 91 layers of Wellington’s 3D buildings, published a suburb or a ward each: parts of one dataset'],
  [/krg\.nsw\.gov\.au/, 'a planning model of one development proposal, not a city model'],
  [/^mluubert_edu$/, 'a borough of Montréal’s or a part of Toronto’s building model, published a part each'],
  [/^michaela\.loedige_IRPUD$|^kwilson376|^allthingsspatial$|^tbakerk12$|^bconnolly_IVT5$|^Esri_Tutorials$|^EsriTrainingSvc$|^AWhite_Instructor$|^instructor01_esri$|^Samantha\.Hensley$|^Urban_Jason$|^Esri_Japan$|^ArcGISRuntimeSDK$/, 'tutorial, trial, synthetic or sample data, or parts of one building'],
  [/^esrichinahk$|^RGU_admi$|^a\.bruijn_hvs$|^v\.huettermann_Blaulicht$|^afguk_e1$/, 'a copy or another LOD of a model a set holds from its own source (Hong Kong, PLATEAU Sapporo, 3D BAG, Hamburg LoD2, Dresden)'],
  [/^PWilliamsGIS$|^asrireng@gmu|^hanyug_UPenn$|^arstukes@wm|^DCGISgroup$/, 'a student copy or a draft of the District of Columbia’s buildings (the 2024 scene is kept), or no licence stated beyond a disclaimer'],
];

if (step === 'select') {
  const J = JSON.parse(fs.readFileSync(path.join(work, 'obj-items.json'), 'utf8')), items = Array.isArray(J) ? J : J.items;
  const open = items.filter((it) => OPEN_LICENCE.test(strip(it.licenseInfo)));
  fs.writeFileSync(path.join(work, 'obj-open.json'), JSON.stringify(open));
  console.log(`${items.length} items, ${items.filter((it) => strip(it.licenseInfo)).length} state a licence, ${open.length} name an open one (${new Set(open.map((i) => i.owner)).size} owners)`);
  for (const it of open.sort((a, b) => a.owner.localeCompare(b.owner))) console.log([it.id.slice(0, 8), it.owner, it.title, strip(it.licenseInfo).slice(0, 90)].join(' | '));
} else if (step === 'stage') {
  const open = JSON.parse(fs.readFileSync(path.join(work, 'obj-open.json'), 'utf8'));
  const { known } = knownUrls();
  const entries = [], drops = [];
  for (const it of open) {
    const drop = (reason) => drops.push({ stage: 'filter', kind: '3dobject', title: it.title, owner: it.owner, itemId: it.id, url: it.url, reason });
    const k = KEEP[it.id.slice(0, 8)], lic = strip(it.licenseInfo);
    if (NOT_OPEN.test(lic)) { drop(`the licence restricts use: ${lic.slice(0, 100)}`); continue; }
    if (!k) { drop(WHY_NOT.find(([re]) => re.test(it.owner))?.[1] ?? 'another layer of the same dataset is kept (an older version, a copy, a part), or not a city model'); continue; }
    // a hosted scene layer answers on its organisation's tiles host (tiles.arcgis.com, tiles-eu1 …); older items give the services host
    const tiles = it.url.replace(/^https:\/\/services\d*(-[a-z0-9]+)?\.arcgis\.com\/([^/]+)\/arcgis\//i, (m, region, org) => `https://tiles${region ?? ''}.arcgis.com/tiles/${org}/arcgis/`).replace(/\/+$/, '');
    let url = null, why = '';
    for (const u of [...new Set([tiles, it.url.replace(/\/+$/, '')])]) {
      try {
        const S = await req(`${u}?f=json`);
        const L = (S.layers || [])[0];
        if (!L || !/3DObject/i.test(L.layerType || '')) { why = `not a 3D-object layer: ${L?.layerType}`; continue; }
        url = u; break;
      } catch (e) { why = `the service does not answer: ${String(e.message).slice(0, 80)}`; }
    }
    if (!url) { drop(why); continue; }
    if (known.has(urlKey(url))) { drop(`already in ${known.get(urlKey(url))}`); continue; }
    const [name, country, scene, licence, provider, attribution] = k;
    const year = /(?<!\d)(19[89]\d|20[0-2]\d)(?!\d)/.exec(name)?.[1];   // the survey year when the name states it (the item's dates are its upload's)
    entries.push({ format: 'i3s', name, country, scene, ...(year ? { date: year } : {}), licence, provider, attribution, url });
  }
  fs.writeFileSync(path.join(work, 'obj-staged.json'), `{\n  "label": "ArcGIS 3D-object layers with a stated open licence, staged for the bake",\n  "entries": [\n${entries.map((e) => '    ' + JSON.stringify(e)).join(',\n')}\n  ]\n}\n`);
  fs.writeFileSync(path.join(work, 'obj-drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
  const missing = Object.keys(KEEP).filter((id) => !open.some((it) => it.id.startsWith(id)));
  console.log(`staged ${entries.length} of ${Object.keys(KEEP).length} kept, dropped ${drops.length}${missing.length ? `, not in the crawl: ${missing}` : ''}`);
} else if (step === 'place') {
  const staged = JSON.parse(fs.readFileSync(path.join(work, 'obj-staged.json'), 'utf8'));
  const file = path.join(setDir, 'buildings-3d.json');
  let txt = fs.readFileSync(file, 'utf8');
  const eol = txt.includes('\r\n') ? '\r\n' : '\n';
  const have = new Set(JSON.parse(txt).entries.map((e) => e.url));
  const drops = readJsonl(path.join(work, 'obj-drops.jsonl')).filter((d) => d.stage !== 'bounds');
  const fresh = [];
  for (const e of staged.entries) {
    if (have.has(e.url)) continue;
    if (!e.bounds?.sphere || !e.bounds.footprint) { drops.push({ stage: 'bounds', kind: '3dobject', title: e.name, url: e.url, reason: 'no bounds or footprint from the bake' }); continue; }
    fresh.push(e);
  }
  if (fresh.length) {
    const end = txt.lastIndexOf(`${eol}  ]`);
    txt = txt.slice(0, end) + ',' + fresh.map((e) => `${eol}    ${inline(e)}`).join(',') + txt.slice(end);
    JSON.parse(txt);
    if (!args['dry-run']) fs.writeFileSync(file, txt);
  }
  fs.writeFileSync(path.join(work, 'obj-drops.jsonl'), drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
  console.log(`buildings-3d +${fresh.length}`, drops.filter((d) => d.stage === 'bounds').map((d) => d.title));
} else { console.error('usage: agol-buildings.mjs select|stage|place --work=<dir>'); process.exit(2); }

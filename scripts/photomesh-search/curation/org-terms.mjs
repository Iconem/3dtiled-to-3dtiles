#!/usr/bin/env node
/**
 * org-terms.mjs — round 2 (2026-12-23): the terms an organisation gives for all the data it publishes, for the entries
 * whose own item states no licence. Writes org-terms.json (committed): one record per organisation, with the source
 * URL of the finding. round2.mjs reads that file; this script rebuilds it from the caches in work/ (org-fetch.mjs,
 * org-sites-fetch.mjs: not committed) and from the table below.
 *
 *   node org-terms.mjs
 *
 * Three kinds of finding, each one read by hand before it went in:
 *   site     the organisation's open-data site states one licence for everything on it (SITE: the sentence is quoted);
 *   items    the organisation is a public body and its other public items state one open licence: at least 10 of its
 *            100 most viewed items carry terms, and 85 % or more of those name an open licence (ITEMS lists the
 *            organisations accepted; the counts are computed from work/org-items). Esri, its distributors, firms and
 *            universities are left out: their items carry other people's data;
 *   law      a US federal agency: its works are in the public domain in the United States (17 U.S.C. § 105).
 * A portal's own description that reserves all rights is a restricting term (RESTRICT).
 *
 * Not accepted, and left "licence unknown": a site footer's "all rights reserved" (it speaks of the website), a licence
 * on one project's page, a banner photo's licence, an organisation whose items disagree, any organisation without a
 * public name that its own open-data site does not identify.
 */
import fs from 'node:fs';
import path from 'node:path';
import { here, work } from './lib.mjs';
import { licenceClass } from '../../../packages/tile-server/aggregate-licence.js';

const search = (id) => `https://www.arcgis.com/sharing/rest/search?q=orgid:${id}&sortField=numViews&sortOrder=desc&num=100&f=json`;

/** Open-data sites that state one licence for all their data: [org id, organisation, licence, the site's sentence, site]. */
const SITE = [
  ['5BI85L7dtV6PVZGB', 'City of Maple Ridge', 'Open Government Licence – Maple Ridge', 'When you access the Open Data Portal, you agree to the Terms of Use for the Open Government Licence.', 'https://gis-mapleridge.opendata.arcgis.com'],
  ['5FkYBrhNzpVtlA6F', 'City of Aspen', 'CC BY 4.0', 'Map Aspen is licensed under a Creative Commons Attribution 4.0 International License.', 'https://mapaspen-cityofaspen.opendata.arcgis.com'],
  ['CPYspmTk3abe6d7i', 'Wellington City Council', 'CC BY 4.0', 'Wellington City Council GIS data that can be accessed online is made available under the Creative Commons Attribution 4.0 International (CC BY 4.0) License.', 'https://data-WCC.opendata.arcgis.com'],
  ['DX6evuu0top9W2wh', 'Region Gotland', 'CC0 1.0', 'All data som är publicerad är det i enlighet med licensen CC0 1.0 Universal.', 'https://dataportal-gotland.opendata.arcgis.com'],
  ['ghsX9CKghMvyYjBU', 'Commonwealth of Kentucky (KyGovMaps)', 'CC0', 'Except where otherwise noted, datasets on this site are licensed under a CC0 license and maps and applications on this site are licensed under a CC BY license.', 'https://opendata-kygeonet.opendata.arcgis.com'],
  ['hWByVnSkh6ElzHkf', 'Hawke’s Bay Regional Council', 'CC BY 4.0', 'All data, unless specifically stated otherwise, is licensed under a Creative Commons Attribution 4.0 International License.', 'https://hbrcopendata-hbrc.opendata.arcgis.com'],
  ['iLWAxhpxafhOza2U', 'City of Fredericton', 'Open Government Licence – City of Fredericton', 'The City of Fredericton’s open data follows the Open Government License - City of Fredericton agreement for the viewing, consumption, and manipulation of data.', 'https://data-Fredericton.opendata.arcgis.com'],
  ['lsxbLWF2l19Rmhqj', 'Infraestructura de Datos Espaciales de Cundinamarca', 'CC BY 4.0', 'La información dispuesta en este sitio web está bajo una Licencia Creative Commons Atribución 4.0 Internacional (CC BY 4.0).', 'https://ider.cundinamarca.gov.co'],
  ['Nefdxa42x2DnAd5Z', 'Town of Mountain Village', 'CC BY 4.0', 'All data are licensed under a Creative Commons Attribution 4.0 International license.', 'https://town-of-mountain-village-open-data-TMV.hub.arcgis.com'],
  ['NummVBqZSIJKUeVR', 'City of Houston', 'Public domain', 'COHGIS data is in the public domain and may be copied without permission.', 'https://houston-mycity.opendata.arcgis.com'],
  ['oM2Afmj2Zc4sLdCw', 'Kreis Steinfurt', 'Datenlizenz Deutschland – Namensnennung 2.0 (dl-de/by-2-0)', 'Alle Datensätze sind unter der Datenlizenz Deutschland Namensnennung 2.0 veröffentlicht.', 'https://gis-Kreis-Steinfurt.opendata.arcgis.com'],
  ['P9oWcU3j68LVOKFp', 'Tartu Linnavalitsus', 'CC BY 4.0', 'Andmed on avaldatud rahvusvahelise litsentsi Creative Commons Attribution 4.0 International (CC BY 4.0) alusel.', 'https://avaandmed-tartu.hub.arcgis.com'],
  ['PZQkxlojiiLRSa6b', 'Arakawa-Karyu River Office (MLIT)', 'CC BY 4.0 compatible (Japan’s Public Data License)', '本利用ルールは、クリエイティブ・コモンズ・ライセンスの表示4.0 国際 … と互換性があり、本利用ルールが適用されるコンテンツはCC BYに従うことでも利用することができます。', 'https://gis-opendata-arage.hub.arcgis.com'],
  ['zdB7qR0BtYrg0Xpl', 'City and County of Denver', 'CC BY 3.0', 'The City and County of Denver Open Data Catalog provides open data licensed under the Creative Commons Attribution 3.0 license (CC BY 3.0).', 'https://denvergov-geospatialdenver.opendata.arcgis.com'],
  ['2mOVdIcRtNH2JsSF', 'City of Oklahoma City', 'Open data: no legal encumbrances on use or reuse (City of Oklahoma City Open Data Policy)', 'its items’ terms of use link the Open Data Policy: data "in an open format, with no legal encumbrances on use or reuse … available for all to access and download in full without fees"', 'https://open-okc.hub.arcgis.com/pages/disclaimer'],
];
/** Public bodies whose other items are read for one open licence (the counts come from work/org-items): [org id, organisation]. */
const ITEMS = [
  ['152ojN3Ts9H3cdtl', 'City of Moreton Bay'], ['a4vR8lmmksFixzmB', 'Bristol City Council'], ['jtEBHlNWIdHEL4kx', 'Landkreis Cham'],
  ['yeXpdyjk3azbqItW', 'City of Launceston'], ['j3REJGFXNug7wAsB', 'City of Alpharetta'], ['WhQc2QZAmyA40edq', 'Trnavský samosprávny kraj'],
  ['bqfNVPUK3HOnCFmA', 'City of Johns Creek'], ['YCM10gnCAvCoAhpj', 'District of Squamish'], ['MUYyq09nvsUK8PSJ', 'Grand Belfort'],
  ['RNxkQaMWQcgbiF98', 'Canterbury Regional Council'], ['WnzC35krSYGuYov4', 'City of Cambridge'], ['mAJPyaZkZWzjRIy7', 'Lincoln County, Wyoming'],
  ['yyjDpIHsxn6gXsED', 'Statutární město Jihlava'], ['mJI7JYqAOKXPG7Hh', 'Galway County Council'], ['BRw7qlbbcVM2z8ab', 'Communauté d’Agglomération de Lens-Liévin'],
  ['pyZO1twqdVI0YIld', 'Transport for West Midlands'], ['neT9SoYxizqTHZPH', 'City of Washington, DC'], ['o2uOINLfbzW2zEYE', 'City of Port Adelaide Enfield'],
  ['NHqdsnvwfSTg42I8', 'City of Hobart'], ['S6UQzkU4EoJgYA53', 'Pardubický kraj'], ['wf0vVTiJ6EsaRnoH', 'Skellefteå kommun'],
  ['NP9XRUGtccDdwVYa', 'City of High Point'], ['rQj5FcfuWPllzwY8', 'Mono County and the Town of Mammoth Lakes'], ['JsDD4qdG5r2a7hR5', 'Suffolk County'],
  ['Fv0Tvc98QEDvQyjL', 'Palmerston North City Council'], ['JF5BD4Y14a3LnPcJ', 'Forestry and Land Scotland'], ['eqX2HMCD3H8MUs6Q', 'KiwiRail'],
  ['UXmFoWC7yDHcDN5Q', 'OC Public Works (Orange County, California)'],
];
/** US federal agencies: [org id, agency]. */
const FEDERAL = [
  ['cc7nIINtrZ67dyVJ', 'National Geospatial-Intelligence Agency'], ['2EWGcXO6Zo4cY7pS', 'US Army Corps of Engineers, Little Rock District'],
  ['SyUSN23vOoYdfLC8', 'USDA Agricultural Research Service'],
];
/** A portal whose own description reserves all rights: [org id, organisation, the words]. */
const RESTRICT = [
  ['ebkxxNZzyEryhBeM', 'Stellenbosch University (SUFM)', 'Copyright All rights reserved'],
];

// ── round 3 (2026-12-24) ────────────────────────────────────────────────────────────────────────────────────
/**
 * Round 3 read each publisher's own pages: its open-data portal and legal notice, the national catalogue, and the
 * configuration its viewer publishes (viewer-terms.mjs). What was read and found nothing is in
 * org-terms-searched.json. Same shape as SITE: the organisation's terms for all its open data.
 */
const SITE3 = [
  // Ayuntamiento de Madrid (UrtTdLP2PYSxwtI6) is not here: datos.madrid.es states CC BY 4.0 for the datasets of its
  // open-data portal, but the 98 entries are working scans its staff uploaded to ArcGIS Online, listed on no portal
  // (org-terms-searched.json). To accept them, add a row: [id, name, 'CC BY 4.0', quote, 'https://datos.madrid.es/pages/condiciones-de-uso'].
  ['flBhk9lC6HvZV0Sw', 'Parques Nacionales Naturales de Colombia', 'CC BY-SA 4.0', 'El USUARIO que utilice la información geoespacial publicada … deberá tener en cuenta los siguientes términos y condiciones de uso que serán adaptadas de la licencia “creative commons - compartir igual”. … 2025 por Parques Nacionales Naturales licenciado bajo CC BY-SA 4.0', 'https://portaldatosabiertos-pnnc.hub.arcgis.com/pages/trminos-y-condiciones'],
];
/**
 * Publishers outside ArcGIS Online, by the host of their tiles: [host, pattern on the address (or null: every entry
 * of the host), publisher, class, licence, basis, the publisher's words, where they were read].
 * basis: viewer (the terms or the layer credit in the viewer's own configuration), catalogue (the record of the same
 * model on a national open-data catalogue).
 */
const HOSTS = [
  ['3d.ruhr', '/3d_mesh/', 'Regionalverband Ruhr', 'open', 'Datenlizenz Deutschland – Namensnennung 2.0 (dl-de/by-2-0)', 'viewer', 'the credit of each 3D mesh layer: "RVR, dl-de/by-2-0"', 'https://3d.ruhr/configs/3a29da1d-001b-475e-a093-a201499a250f.json'],
  ['kreis-unna.virtualcitymap.de', null, 'Kreis Unna', 'open', 'Datenlizenz Deutschland – Namensnennung 2.0 (dl-de/by-2-0)', 'viewer', 'Die in den Anwendungen präsentierten Luftbilder und das 3D-Modell sind im Rahmen der Datenlizenz Deutschland – Namensnennung – Version 2.0 … für jede Nutzung freigegeben: Kreis Unna und RVR (ggf. Bildflugjahr)', 'https://kreis-unna.virtualcitymap.de/configs/91e36db0-8feb-4fd2-99f2-015cbb7342f2.json'],
  ['solingen.virtualcitymap.de', null, 'Klingenstadt Solingen', 'open', 'Datenlizenz Deutschland – Zero 2.0 (dl-de/zero-2-0)', 'viewer', 'Die enthaltenen Geodaten werden Ihnen von der Klingenstadt Solingen als OpenData bereitgestellt. Mit Ausnahme des Stadtplanwerkes können alle Datenbestände ohne Einschränkungen weiterverwendet werden. (its table lists each "3D-Stadtmodell (Mesh)" under DL-DE->Zero-2.0)', 'https://solingen.virtualcitymap.de/configs/d1629412-f4ce-4912-af29-8a89ef8d7db1.json'],
  ['soest.virtualcitymap.de', null, 'Stadt Soest', 'open', 'Datenlizenz Deutschland – Zero 2.0 (dl-de/zero-2-0)', 'viewer', 'Für die Datensätze gilt die Datenlizenz Deutschland Zero, Version 2.0 … Diese gilt sowohl für die abgebildeten als auch für die herunter geladenen Daten.', 'https://soest.virtualcitymap.de/configs/44aaee23-f1e4-4618-9f1e-3a46dd1f0447.json'],
  ['remscheid.virtualcitymap.de', '05_Mesh3D_Cesium|Mesh_2022', 'Stadt Remscheid', 'open', 'Datenlizenz Deutschland – Zero 2.0 (dl-de/zero-2-0)', 'viewer', 'PDF-Exporte und Screenshots von den folgenden Datensätzen unterliegen der Datenlizenz Deutschland – Zero – Version 2.0: … 3D-Stadtmodell 2022 (3D-Mesh) … 3D-Stadtmodell 2019 (3D-Mesh); "können alle Darstellungen der Daten ohne Einschränkungen weiterverwendet werden"', 'https://remscheid.virtualcitymap.de/configs/fda0127f-3daf-41f9-a13c-5fba0c9d3ecb.json'],
  ['webimaging.lillemetropole.fr', 'maillage/2020_mel', 'Métropole Européenne de Lille', 'open', 'Licence Ouverte 2.0 (Etalab)', 'catalogue', 'Maquette 3D - 2020 - MEL: "produite par photogrammétrie à partir de photos aériennes prises au printemps 2020", licence Licence Ouverte / Open Licence version 2.0', 'https://www.data.gouv.fr/datasets/maquette-3d-2020-mel-1'],
  ['kassel.virtualcitymap.de', null, 'Stadt Kassel', 'restricted', 'Not to be used without the permission of Stadt Kassel, private use excepted', 'viewer', 'Das 3D-Stadtmodell und alle Schrägluftbilder sind urheberrechtlich geschützt … Die Nutzung der Verzeichnisse, Karten und Bilder ist - außer zum privaten, persönlichen Gebrauch - auch auszugsweise nicht gestattet.', 'https://kassel.virtualcitymap.de/configs/21fca51f-f6ce-48c7-b584-e2f79286405c.json'],
  ['braunschweig.virtualcitymap.de', null, 'Stadt Braunschweig', 'restricted', 'All rights reserved: not to be copied, distributed or changed for commercial purposes without the consent of Stadt Braunschweig', 'viewer', 'Alle Rechte vorbehalten. Sämtliche Inhalte (Texte, Bilder, Grafiken, Animationen) sind urheberrechtlich geschützt. Sie dürfen ohne Zustimmung der Stadt Braunschweig zu kommerziellen Zwecken weder kopiert, verbreitet noch verändert werden.', 'https://braunschweig.virtualcitymap.de/configs/554dc091-3472-4910-a081-2cdfbcbf4963.json'],
];

const OPEN_FAMILY = /^(CC0|CC BY|CC BY-SA|OGL|Licence Ouverte|DL-DE BY|DL-DE Zero|public domain)$/;
/** The licence family an item's terms of use name, or null (a template's or a basemap's licence is not the organisation's). */
export const family = (t) => {
  t = String(t ?? '').replace(/<[^>]+>/g, ' ');
  if (/apache license|esri master licen[cs]e|web services and api terms|openstreetmap|ODbL|open database/i.test(t)) return null;
  const cc = t.match(/creative\s*commons[^.]{0,80}|(?<![a-z])cc[ -]?(by|0|zero|sa)[\w .-]{0,20}/i)?.[0] ?? '';
  if (cc) {
    const x = cc.toLowerCase(), nc = /non[- ]?commercial|\bnc\b|-nc/.test(x), nd = /no ?deriv|\bnd\b|-nd/.test(x), sa = /share ?alike|\bsa\b|-sa/.test(x);
    if (/cc[ -]?0|zero|public domain/.test(x)) return 'CC0';
    return `CC BY${nc ? '-NC' : ''}${nd ? '-ND' : ''}${sa ? '-SA' : ''}`;
  }
  if (/open government licen[cs]e/i.test(t)) return 'OGL';
  if (/licence ouverte|etalab/i.test(t)) return 'Licence Ouverte';
  if (/datenlizenz deutschland|dl-de/i.test(t)) return /zero/i.test(t) ? 'DL-DE Zero' : 'DL-DE BY';
  if (/public domain/i.test(t)) return 'public domain';
  return licenceClass(t) === 'unknown' ? null : 'other';      // a disclaimer or a credit states no term
};
const NAME = { OGL: 'Open Government Licence', 'DL-DE BY': 'Datenlizenz Deutschland – Namensnennung 2.0 (dl-de/by-2-0)', 'DL-DE Zero': 'Datenlizenz Deutschland – Zero 2.0', 'public domain': 'Public domain', 'Licence Ouverte': 'Licence Ouverte (Etalab)' };

const file = path.join(here, 'org-terms.json');
if (process.argv[1]?.endsWith('org-terms.mjs')) {
  const dir = path.join(work, 'org-items');
  if (!fs.existsSync(dir)) { console.error('work/org-items is absent (run org-fetch.mjs): org-terms.json left as committed'); process.exit(0); }
  const out = [], refused = [];
  for (const [id, name, licence, quote, site] of SITE) out.push({ org: id, name, class: 'open', licence, basis: 'site', quote, source: site });
  for (const [id, name] of ITEMS) {
    if (out.some((o) => o.org === id)) continue;
    const items = JSON.parse(fs.readFileSync(path.join(dir, `${id}.json`), 'utf8')).items ?? [], fam = {};
    for (const it of items) { const k = family(it.licenseInfo); if (k) fam[k] = (fam[k] || 0) + 1; }
    const stated = Object.values(fam).reduce((a, b) => a + b, 0);
    const open = Object.entries(fam).filter(([k]) => OPEN_FAMILY.test(k)).sort((a, b) => b[1] - a[1]), nOpen = open.reduce((a, [, n]) => a + n, 0);
    if (nOpen < 10 || nOpen / stated < 0.85) { refused.push(`${name}: ${nOpen} open of ${stated} with terms`); continue; }
    const licence = open.filter(([, n]) => n >= Math.max(2, 0.2 * nOpen)).map(([k]) => NAME[k] ?? k).join(' or ');
    out.push({ org: id, name, class: 'open', licence, basis: 'items', quote: `${open.map(([k, n]) => `${k} on ${n}`).join(', ')} of the ${stated} items with terms among its ${items.length} most viewed public items`, source: search(id) });
  }
  for (const [id, name] of FEDERAL) out.push({ org: id, name, class: 'open', licence: 'Public domain in the United States (US federal government work, 17 U.S.C. § 105)', basis: 'law', quote: 'a work of the United States Government', source: 'https://www.govinfo.gov/app/details/USCODE-2023-title17/USCODE-2023-title17-chap1-sec105' });
  for (const [id, name, words] of RESTRICT) out.push({ org: id, name, class: 'restricted', licence: 'All rights reserved', basis: 'portal', quote: words, source: `https://www.arcgis.com/sharing/rest/portals/${id}?f=json` });
  for (const [id, name, licence, quote, site] of SITE3) out.push({ org: id, name, class: 'open', licence, basis: 'site', quote, source: site, round: 3 });
  for (const [host, match, name, cls, licence, basis, quote, source] of HOSTS) out.push({ host, ...(match ? { match } : {}), name, class: cls, licence, basis, quote, source, round: 3 });
  fs.writeFileSync(file, `[\n${out.map((o) => `  ${JSON.stringify(o)}`).join(',\n')}\n]\n`);
  console.log(`${out.length} organisations with terms (${out.filter((o) => o.basis === 'site').length} by their site, ${out.filter((o) => o.basis === 'items').length} by their items, ${out.filter((o) => o.basis === 'law').length} by law, ${out.filter((o) => o.class === 'restricted').length} restricting)`);
  if (refused.length) console.log(`refused by the rule: ${refused.join('; ')}`);
}

/** org id → finding, from the committed file: the findings of round 2 by default, of rounds 2 and 3 with `orgTerms(3)`. */
export const orgTerms = (round = 2) => new Map(JSON.parse(fs.readFileSync(file, 'utf8')).filter((o) => o.org && (o.round ?? 2) <= round).map((o) => [o.org, o]));
/** The findings for publishers outside ArcGIS Online (round 3), and the one that covers an address, if any. */
export const hostTerms = () => JSON.parse(fs.readFileSync(file, 'utf8')).filter((o) => o.host);
export const hostTermFor = (list, url) => { let h = ''; try { h = new URL(url).host; } catch { return null; } return list.find((o) => o.host === h && (!o.match || new RegExp(o.match).test(url))) ?? null; };
/** The licence text an entry gets from its organisation's terms. */
export const orgLicence = (o) => ({
  licence: o.basis === 'site' ? `${o.licence}: ${o.name}’s terms for all its open data (${o.source}); the item itself states none`
    : o.basis === 'items' ? `${o.licence}: the licence ${o.name} states on its other public items (${o.quote}); the item itself states none`
    : o.basis === 'viewer' ? `${o.licence}: ${o.name}’s terms in its own viewer (${o.source})`
    : o.basis === 'catalogue' ? `${o.licence}: ${o.name}’s record of this model on the national open-data catalogue (${o.source})`
    : o.basis === 'law' ? `${o.licence}: ${o.name}; the item itself states none`
    : `${o.licence}: ${o.name}’s portal says "${o.quote}"; the item itself states none`,
  source: `organisation terms: ${o.source}`,
});

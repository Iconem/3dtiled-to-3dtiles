// The "licence unknown" class (aggregate-licence.js): what the free text of an entry's `licence` says. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { licenceClass, licenceTest, licenceNonCommercial } from './aggregate-licence.js';
import { DEMO_SETS } from './aggregate-live.js';

test('a licence that states nothing is unknown: empty, "not stated", a disclaimer, a credit line, a link title', () => {
  for (const t of [null, undefined, '', 'None', 'not stated', 'not checked', 'not stated on viewer', 'Government open data (terms not checked)',
    'not stated (US federal agency item; likely public domain)', 'not stated on item (Estonian Land Board open data is generally free to use)',
    'DAERA OpenContent (owner name); check item licence', 'Maa-amet 2021', '© Eurométropole de Strasbourg', 'city terms of use',
    'This map is for informational purposes only. The data contained herein is not collected under the supervision of a licensed surveyor.',
    'None. The California Department of Fish and Wildlife (CDFW) makes no warranty as to the suitability of these data for any purpose.']) {
    assert.equal(licenceClass(t), 'unknown', String(t));
  }
});

test('an open licence or grant is open, even after a hedge when it names the licence', () => {
  for (const t of ['CC BY 4.0', 'CC0', 'dl-de/by-2-0', 'Datenlizenz Deutschland – Zero 2.0', 'Licence Ouverte 2.0 (Etalab)', 'CC BY 4.0 / ODbL',
    'Open Government licence v 3.0', 'US Government public domain (USGS 3DEP; AWS Open Data registry: usgs-lidar)', 'open',
    'Lands Department terms: free use with credit', 'Creative Common By Atttribution version 4.0 (Australian Capital Territory)',
    'not stated per layer; GEO RĪGA portal footer links CC BY 4.0', 'cite Maa- ja Ruumiamet when using the data']) {
    assert.equal(licenceClass(t), 'open', t);
  }
});

test('a term that restricts use is restricted, not unknown', () => {
  for (const t of ['CC BY-NC-SA', 'For internal City use.', 'vendor demo, not declared open data', 'Esri staff demo, not declared open data.',
    'This data requires express written permission from the Board for extraction, download or any other use.',
    'not stated; item terms: The data published on this service are and remain the sole property of GEUS', 'Usage interne ou avec autorisation.']) {
    assert.equal(licenceClass(t), 'restricted', t);
  }
});

test('a set licence rule: known keeps open and restricted, unknown the rest, none everything', () => {
  const entries = [{ licence: 'CC BY 4.0' }, { licence: 'CC BY-NC' }, { licence: 'not stated' }, {}];
  assert.equal(entries.filter(licenceTest('known')).length, 2);
  assert.equal(entries.filter(licenceTest('unknown')).length, 2);
  assert.equal(entries.filter(licenceTest(undefined)).length, 4);
});

test('the texts of the 2026-12-22 review: organisation terms are open, vendor copyrights and view-only terms restricted', () => {
  for (const t of ['US federal government work (FEMA AGOL): public domain in the United States (17 U.S.C. § 105); the item states no licence',
    'CC BY 4.0: the GEO RĪGA portal’s open-data licence ("Atvērto datu izmantošanas licence", georiga.eu footer); the item states none',
    'Estonian Land Board open data licence (attribution; equivalent to CC BY 4.0): cite Maa- ja Ruumiamet',
    'Use limitations: None (the item’s terms of use; CDFW adds that it makes no warranty)', 'Free to use with credit: "Reference UCONN Clear/Esri if used elsewhere"',
    'dl-de/by-2-0 (Datenlizenz Deutschland – Namensnennung 2.0: GovData record "3D-Mesh Hamburg", Transparenzportal Hamburg)',
    'Free to use: "The user can download any required data, without any limitations" (GUGiK, Poland)']) {
    assert.equal(licenceClass(t), 'open', t);
  }
  for (const t of ['Copyright Nearmap (item credits): commercial imagery licensed to the publisher, not open data',
    'No download, non-commercial use only ("geen download … niet-commercieel": 3DNL terms of use)',
    'Free to view; downloaded data are under a non-commercial licence ("Licencia de Uso No Comercial", Decreto de Cantabria 87/2013)',
    'G-141 form (the owner’s permission to Esri): licensed to Esri for its demos, not to the public',
    'Free distribution for personal use; may not be sold or altered: restricted (California State Parks terms of use)',
    'Restricted to fair use in combination with ArcGIS software (Eagle Technology web services terms); source data LINZ',
    'All rights reserved: copyright of the suppliers, protected by licence agreements (Klaipėda)',
    'Not for use in commercial services without an agreement; Tromsø kommune to be named as source',
    'CC BY-NC 3.0 NZ (https://creativecommons.org/licenses/by-nc/3.0/nz/): not for commercial purposes']) {
    assert.equal(licenceClass(t), 'restricted', t);
  }
  for (const t of ['not stated on the item (checked 2026-12-22)', 'not stated on the service; its portal item is not public (checked 2026-12-22)',
    'not stated: the item keeps ArcGIS Online’s placeholder ("No special restrictions or limitations … have been provided")',
    'not stated on the item (Brest métropole’s other 3D and aerial data are open data on data.gouv.fr; this photomesh is not listed there)',
    'not stated on the item: it names a terms page ("3Dデータの公開と利用について") without its text']) {
    assert.equal(licenceClass(t), 'unknown', t);
  }
});

test('the open rule keeps the open class alone', () => {
  const entries = [{ licence: 'CC BY 4.0' }, { licence: 'CC BY-NC' }, { licence: 'not stated' }, {}];
  assert.deepEqual(entries.filter(licenceTest('open')), [{ licence: 'CC BY 4.0' }]);
});

test('ODbL alone is not open; named beside CC BY it stays open (2026-12-23)', () => {
  assert.equal(licenceClass('ODbL'), 'restricted');
  assert.equal(licenceClass('Open Database License (ODbL) 1.0'), 'restricted');
  assert.equal(licenceClass('CC BY 4.0 / ODbL'), 'open');
  assert.equal(licenceNonCommercial('ODbL'), false);
});

test('a Creative Commons NC or ND licence is flagged non-commercial, within the restricted class', () => {
  for (const t of ['CC BY-NC', 'CC BY-NC-SA — https://creativecommons.org/licenses/by-nc-sa/4.0', 'CC BY-ND 4.0', 'CC BY-NC-ND 4.0',
    'CC BY-NC-SA (the project page’s label; its link says CC BY, its DOI record says CC BY: the stricter reading is kept) — https://creativecommons.org/licenses/by/4.0',
    'This work is licensed under a Creative Commons Attribution-NonCommercial 4.0 International License',
    'CC BY-NC 3.0 NZ (https://creativecommons.org/licenses/by-nc/3.0/nz/): not for commercial purposes']) {
    assert.equal(licenceClass(t), 'restricted', t);
    assert.equal(licenceNonCommercial(t), true, t);
  }
  // open licences, other restricting terms and unknown texts are not flagged
  for (const t of ['CC BY 4.0', 'CC BY-SA 4.0', 'CC0', 'No download, non-commercial use only ("geen download … niet-commercieel": 3DNL terms of use)',
    'vendor demo, not declared open data', 'All rights reserved', 'not stated', '', null]) assert.equal(licenceNonCommercial(t), false, String(t));
});

test('the nc rule keeps the Creative Commons NC/ND entries alone; open, nc and unknown never share an entry', () => {
  const entries = [{ licence: 'CC BY 4.0' }, { licence: 'CC BY-NC' }, { licence: 'CC BY-ND 4.0' }, { licence: 'not stated' }, {}];
  assert.deepEqual(entries.filter(licenceTest('nc')), [{ licence: 'CC BY-NC' }, { licence: 'CC BY-ND 4.0' }]);
  assert.equal(entries.filter(licenceTest('open')).length + entries.filter(licenceTest('nc')).length + entries.filter(licenceTest('unknown')).length, entries.length);
});

test('the texts of the 2026-12-23 round: an organisation’s own terms are open, a portal that reserves all rights restricted', () => {
  for (const t of ['CC BY 4.0: City of Aspen’s terms for all its open data (https://mapaspen-cityofaspen.opendata.arcgis.com); the item itself states none',
    'CC BY: the licence City of Moreton Bay states on its other public items (CC BY on 31 of the 32 items with terms among its 100 most viewed public items); the item itself states none',
    'Open Government Licence – Maple Ridge: City of Maple Ridge’s terms for all its open data (https://gis-mapleridge.opendata.arcgis.com); the item itself states none',
    'Open data: no legal encumbrances on use or reuse (City of Oklahoma City Open Data Policy): City of Oklahoma City’s terms for all its open data (https://open-okc.hub.arcgis.com/pages/disclaimer); the item itself states none',
    'Public domain in the United States (US federal government work, 17 U.S.C. § 105): National Geospatial-Intelligence Agency; the item itself states none']) {
    assert.equal(licenceClass(t), 'open', t);
  }
  assert.equal(licenceClass('All rights reserved: Stellenbosch University (SUFM)’s portal says "Copyright All rights reserved"; the item itself states none'), 'restricted');
});

test('the committed sets: every entry of the open sets is open, CC NC/ND or unknown (small-scans keeps its restricted ones); no e-mail address anywhere', () => {
  const dir = new URL('./aggregate-sets/', import.meta.url);
  const read = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, dir), 'utf8'));
  // an entry with other restricting terms belongs to vendor-meshes, vendor-scans or restricted-meshes; the small scans
  // alone keep theirs (a set of its own first: no licence rule takes them, world does)
  for (const name of DEMO_SETS.open.include.filter((k) => k !== 'small-scans')) for (const e of read(name).entries) {
    const c = licenceClass(e.licence);
    assert.ok(c !== 'restricted' || licenceNonCommercial(e.licence), `${name}: "${e.name}" has restricting terms that are not a CC NC/ND licence: ${e.licence}`);
  }
  // those three sets hold no open licence and no CC NC/ND licence of a public body (a vendor's demo may quote one)
  for (const name of ['vendor-meshes', 'vendor-scans', 'restricted-meshes']) for (const e of read(name).entries) assert.notEqual(licenceClass(e.licence), 'open', `${name}: "${e.name}" is open: ${e.licence}`);
  const email = /[\w.+-]+@[\w-]+\.[a-z]{2,}/i;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) assert.ok(!email.test(readFileSync(new URL(f, dir), 'utf8')), `${f} holds an e-mail address`);
  // small-scans is a set of its own that the composites read by licence class (2026-12-24): once in each, never copied
  const small = read('small-scans').entries;
  assert.ok(small.length > 200);
  for (const k of ['open', 'open-nc', 'licence-unknown', 'world', 'world-all']) assert.equal(DEMO_SETS[k].include.filter((x) => x === 'small-scans').length, 1, `${k} reads small-scans once`);
  assert.ok(small.filter(licenceTest('open')).length > 10, 'some small scans are open data');
  assert.ok(small.filter(licenceTest('unknown')).length > 100, 'most small scans state no licence');
  assert.ok(small.some((e) => licenceClass(e.licence) === 'restricted' && !licenceNonCommercial(e.licence)), 'small-scans keeps its restricted entries');
  // round 3 (2026-12-24): terms read in a publisher's own viewer or on the national catalogue
  assert.equal(licenceClass(read('cities').entries.find((e) => /Soest photomesh 2023/.test(e.name)).licence), 'open');
  assert.equal(licenceClass(read('cities').entries.find((e) => /Lille Métropole photomesh 2020/.test(e.name)).licence), 'open');
  assert.ok(read('restricted-meshes').entries.some((e) => /Kassel 3D-Mesh 2024/.test(e.name)) && !read('photomeshes-world').entries.some((e) => /Kassel 3D-Mesh 2024/.test(e.name)), 'Kassel moved to restricted-meshes');
});

test('"no open licence" is a restricting term, not a grant', () => {
  assert.equal(licenceClass('© Nearmap; published by the City of Mesa, no open licence.'), 'restricted');
  assert.equal(licenceClass('Open data: no legal encumbrances on use or reuse'), 'open');
});

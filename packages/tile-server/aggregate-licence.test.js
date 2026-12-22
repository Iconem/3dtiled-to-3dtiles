// The "licence unknown" class (aggregate-licence.js): what the free text of an entry's `licence` says. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { licenceClass, licenceTest } from './aggregate-licence.js';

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
  for (const t of ['CC BY 4.0', 'CC0', 'dl-de/by-2-0', 'Datenlizenz Deutschland – Zero 2.0', 'Licence Ouverte 2.0 (Etalab)', 'ODbL',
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

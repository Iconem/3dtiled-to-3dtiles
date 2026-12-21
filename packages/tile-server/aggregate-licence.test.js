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

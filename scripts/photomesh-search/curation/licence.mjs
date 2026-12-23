/**
 * licence.mjs — step 4: the licence of each entry, as its source states it (2026-12-22).
 *
 * `licenceFor(f)` returns { licence, source?, changed } for one entry of features.mjs. Order of reading:
 *   1. a decision of this review (DECISIONS: a text read in full and decided by hand);
 *   2. what the entry already carries, when an earlier pass read a licence or a term (anything but "not stated");
 *   3. the ArcGIS item's terms of use (licenseInfo), as written;
 *   4. a licence or a vendor's copyright named in the item's credits, summary or description;
 *   5. the terms of the organisation that owns the item, where its portal or its law gives them for all its data (ORGS);
 *   6. a provider's terms read on its own portal, for what is hosted outside ArcGIS (PROVIDERS);
 *   7. else "not stated on the item (checked 2026-12-22)".
 * The class of the text is the tile server's rule (packages/tile-server/aggregate-licence.js): open, restricted, unknown.
 */
import crypto from 'node:crypto';
import { licenceClass } from '../../../packages/tile-server/aggregate-licence.js';

const CHECKED = 'checked 2026-12-22';
const cut = (t, n = 280) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, '')}…` : t);
const UNSTATED = /^(not stated|not checked|none|n\/a|-|unknown)?\.?$/i;

/** [test on the item or entry, licence text, source]: texts read in full on the items and decided by hand. */
const DECISIONS = [
  // terms the rule would misread, rewritten short
  [(f) => /creative commons attribution 4\.0 international licence\. you are not permitted to copy or republish/i.test(f.it?.licenseInfo ?? ''), 'CC BY 4.0 (Auckland Council: "may be used for personal and business purposes … provided under the Creative Commons Attribution 4.0 International licence")', 'item terms of use'],
  [(f) => /^None\. The California Department of Fish and Wildlife/i.test(f.it?.licenseInfo ?? ''), 'Use limitations: None (the item’s terms of use; CDFW adds that it makes no warranty)', 'item terms of use'],
  [(f) => /^None\. However, users should be aware/i.test(f.it?.licenseInfo ?? ''), 'Use limitations: None (the item’s terms of use, followed by an accuracy disclaimer)', 'item terms of use'],
  [(f) => /PNOA-LiDAR 2024.*CC-BY 4\.0/i.test(f.it?.licenseInfo ?? ''), 'CC BY 4.0 (derived from PNOA-LiDAR 2024 © Instituto Geográfico Nacional de España; field geometry © OpenStreetMap contributors, ODbL)', 'item terms of use'],
  [(f) => /Licencia de Uso No Comercial/i.test(f.it?.licenseInfo ?? ''), 'Free to view; downloaded data are under a non-commercial licence ("Licencia de Uso No Comercial", Decreto de Cantabria 87/2013)', 'item terms of use'],
  [(f) => /geen download.*niet-commercieel|niet-commercieel/i.test(f.it?.licenseInfo ?? ''), 'No download, non-commercial use only ("geen download … niet-commercieel": 3DNL terms of use)', 'item terms of use'],
  [(f) => /kan ikke benyttes i kommersielle tjenester uten avtale/i.test(f.it?.licenseInfo ?? ''), 'Not for use in commercial services without an agreement; Tromsø kommune to be named as source', 'item terms of use'],
  [(f) => /nur für die interne Nutzung/i.test(f.it?.licenseInfo ?? ''), 'For internal use of the Stadt Bruchsal only; terms of use not set yet ("nur für die interne Nutzung")', 'item terms of use'],
  [(f) => /exclusivamente para fins acad[êe]micos/i.test(f.it?.licenseInfo ?? ''), 'For academic, scientific and institutional purposes only (UFPR coursework)', 'item terms of use'],
  [(f) => /apsaugotos licencin[ėe]mis sutartimis/i.test(f.it?.licenseInfo ?? ''), 'All rights reserved: copyright of the suppliers, protected by licence agreements (Klaipėda)', 'item terms of use'],
  [(f) => /may not be sold or altered/i.test(f.it?.licenseInfo ?? ''), 'Free distribution for personal use; may not be sold or altered: restricted (California State Parks terms of use)', 'item terms of use'],
  [(f) => /^G-?141 form is available/i.test(f.it?.licenseInfo ?? ''), 'G-141 form (the owner’s permission to Esri): licensed to Esri for its demos, not to the public', 'item terms of use'],
  [(f) => /Eagle Technology web services terms of use/i.test(f.it?.licenseInfo ?? ''), 'Restricted to fair use in combination with ArcGIS software (Eagle Technology web services terms); source data LINZ', 'item terms of use'],
  [(f) => /^Reference UCONN Clear/i.test(f.it?.licenseInfo ?? ''), 'Free to use with credit: "Reference UCONN Clear/Esri if used elsewhere"', 'item terms of use'],
  [(f) => /3Dデータの公開と利用について/.test(f.it?.licenseInfo ?? ''), 'not stated on the item: it names a terms page ("3Dデータの公開と利用について") without its text', 'item terms of use'],
  [(f) => /^(Maa-amet \d{4}|MML( \(.*\))?|Ackermann \+ Wernli|layer limitations|Licence|None)$/i.test(f.it?.licenseInfo ?? '') && !/^Maa-amet/.test(f.it.licenseInfo), `not stated on the item (its terms of use hold only a credit or a placeholder; ${CHECKED})`, 'item terms of use'],
  // No licence, an AGOL placeholder: "No special restrictions or limitations … have been provided"
  [(f) => /^No special restrictions or limitations on using the item.s content have been provided\.?( Copyright ©[^.]*\.?)?$/i.test(f.it?.licenseInfo ?? ''), (f) => `not stated: the item keeps ArcGIS Online’s placeholder ("No special restrictions or limitations … have been provided")${/Copyright ©\s*([^.]*)/i.test(f.it.licenseInfo) ? `, © ${f.it.licenseInfo.match(/Copyright ©\s*([^.]*)/i)[1].trim()}` : ''}`, 'item terms of use'],
  // the item's credits or description name the licence
  [(f) => /LiDAR HD \(Licence Ouverte Etalab 2\.0\)/i.test(f.it?.accessInformation ?? ''), 'Licence Ouverte 2.0 (Etalab): IGN LiDAR HD, processed by the item’s owner', 'item credits'],
  [(f) => /License is Creative Commons Attribution 4\.0/i.test(f.it?.description ?? ''), 'CC BY 4.0 ("License is Creative Commons Attribution 4.0", item description)', 'item description'],
  [(f) => /Licensed under CC BY 4\.0/i.test(f.it?.description ?? '') && !f.it?.licenseInfo, (f) => `CC BY 4.0 (${cut(f.it.description.match(/[^.]*Licensed under CC BY 4\.0/i)[0].trim(), 160)})`, 'item description'],
  [(f) => /creativecommons\.org\/licenses\/by-nc/i.test(f.it?.accessInformation ?? ''), 'CC BY-NC 3.0 NZ (https://creativecommons.org/licenses/by-nc/3.0/nz/): not for commercial purposes', 'item credits'],
  [(f) => !f.it?.licenseInfo && /\b(confidential)\b/i.test(`${f.it?.snippet} ${(f.it?.tags ?? []).join(' ')}`), 'Confidential: "data is confidential and may not be published outside Esri" (item summary and tags)', 'item summary'],
  [(f) => !f.it?.licenseInfo && /not to be distributed without permission|Not for Re-Use|Do not share/i.test(`${f.it?.snippet} ${f.it?.description}`), (f) => `${cut(`${f.it.snippet} ${f.it.description}`.match(/[^.]*(not to be distributed without permission|Not for Re-Use|Do not share)[^.]*/i)[0].trim(), 200)} (item summary): not for reuse without permission`, 'item summary'],
  [(f) => !f.it?.licenseInfo && /intended for internal \w+ ?\w* use/i.test(f.it?.description ?? ''), 'For internal use: "intended for internal Bedford County use" (item description)', 'item description'],
];
const VENDOR_IMAGERY = /\b(nearmap|bluesky|aerometrex|vexcel|eagleview|cyclomedia|hexagon|aerowest|geofly|phase ?one|nframes|maxar|airbus|vantor|blacksky|getmapping|kavel ?10)\b/i;

// an account is named by a hash of its lowercased name, never by the name (as in relevance.mjs)
const ownerHash = (o) => crypto.createHash('sha256').update(String(o ?? '').toLowerCase()).digest('hex').slice(0, 12);
/** Organisations whose terms cover all the data they publish: [test on organisation id, name or owner, licence, source]. */
const ORGS = [
  [(f) => ['XG15cJAlne2vxtgt', 'v01gqwM5QqNysAAi', 'C8EMgrsFcRFL6LrL', 'WSiUmUhlFx4CtMBB', 'SXbDpmb7xQkk44JV', 'wooIevDLYznutGEM'].includes(f.orgId),
    (f) => `US federal government work (${f.org}): public domain in the United States (17 U.S.C. § 105); the item states no licence`, 'organisation: US federal agency'],
  [(f) => f.org === 'Riga City Council' || ownerHash(f.it?.owner) === '379563019e59',
    'CC BY 4.0: the GEO RĪGA portal’s open-data licence ("Atvērto datu izmantošanas licence", georiga.eu footer); the item states none', 'organisation terms: https://www.georiga.eu/'],
  [(f) => f.org === 'Maa- ja Ruumiamet',
    'Estonian Land Board open data licence (attribution; equivalent to CC BY 4.0): cite Maa- ja Ruumiamet', 'organisation terms: https://geoportaal.maaamet.ee/opendata-licence'],
  [(f) => f.org === 'Instituto Geográfico Nacional' && f.e.country === 'ESP',
    'CC BY 4.0 (IGN/CNIG Spain: the licence of its geographic data, scne.es); the item states none', 'organisation terms: https://www.scne.es/'],
  [(f) => /Institut plánování a rozvoje hlavního města Prahy/.test(f.org ?? ''),
    'CC BY-SA 4.0 (IPR Praha open data, geoportalpraha.cz); the item states none', 'organisation terms: https://geoportalpraha.cz/'],
];
const ORG_NOTES = [
  [(f) => /Brest métropole/.test(f.org ?? '') || /brest-metropole/.test(f.host), 'not stated on the item (Brest métropole’s other 3D and aerial data are open data on data.gouv.fr; this photomesh is not listed there)'],
  [(f) => f.org === 'Ayuntamiento de Madrid', 'not stated on the item (a staff account of the Ayuntamiento de Madrid; the city’s open-data terms were not found to cover it)'],
];
/** Providers outside ArcGIS, read on their own portal. */
const PROVIDERS = [
  [(f) => /Freie und Hansestadt Hamburg/.test(f.e.provider ?? '') && UNSTATED.test(f.e.licence ?? ''), 'dl-de/by-2-0 (Datenlizenz Deutschland – Namensnennung 2.0: GovData record "3D-Mesh Hamburg", Transparenzportal Hamburg)', 'catalogue: govdata.de'],
  [(f) => f.set === 'flai' && /geoservices\.ign\.fr\/cgu-licences/.test(f.e.licence ?? ''), (f) => `${f.e.licence.replace(/\s*\|.*$/, '')} — Licence Ouverte 2.0 (Etalab)`, 'licence page linked by the source'],
  [(f) => f.set === 'flai' && /swisstopo\.admin\.ch\/en\/terms-of-use-free-geodata/.test(f.e.licence ?? ''), (f) => `${f.e.licence.replace(/\s*\|.*$/, '')} — open government data, free use with attribution`, 'licence page linked by the source'],
  [(f) => f.set === 'flai' && /data-licensing\.html/.test(f.e.licence ?? ''), (f) => `${f.e.licence.replace(/\s*\|.*$/, '')} — NOAA data: US public domain (CC0)`, 'licence page linked by the source'],
  [(f) => f.set === 'flai' && /Atverto%20datu%20licence%20CC%20BY/.test(f.e.licence ?? ''), (f) => `${f.e.licence.replace(/\s*\|.*$/, '')} — CC BY 4.0`, 'licence page linked by the source'],
  [(f) => f.set === 'flai' && /frie%20geografiske%20data/.test(f.e.licence ?? ''), (f) => `${f.e.licence.replace(/\s*\|.*$/, '')} — free geographic data of Denmark, free use with attribution`, 'licence page linked by the source'],
  [(f) => f.set === 'flai' && /without any limitations/.test(f.e.licence ?? ''), 'Free to use: "The user can download any required data, without any limitations" (GUGiK, Poland)', 'source statement'],
];

export function licenceFor(f) {
  const cur = typeof f.e.licence === 'string' ? f.e.licence.trim() : '';
  const out = (licence, source) => ({ licence, source, cls: licenceClass(licence), changed: licence !== cur });
  const val = (v) => (typeof v === 'function' ? v(f) : v);
  const curClass = licenceClass(cur);
  for (const [test, licence, source] of DECISIONS) if (f.it && test(f)) {
    const l = val(licence);
    // a placeholder or a G-141 note never replaces a term an earlier pass read
    if (curClass !== 'unknown' && (/^not stated/.test(l) || /^G-141/.test(l))) break;
    return out(l, source);
  }
  for (const [test, licence, source] of PROVIDERS) if (test(f)) return out(val(licence), source);
  if (f.it) {
    const lic = f.it.licenseInfo;
    // an earlier pass read a licence or a term: kept, unless the item now says something the entry does not
    if (curClass !== 'unknown') return out(cur);
    if (lic && !UNSTATED.test(lic)) { const t = cut(lic); if (licenceClass(t) !== 'unknown') return out(t, 'item terms of use'); }
    const credit = `${f.it.accessInformation} ¦ ${f.it.snippet} ¦ ${f.it.description}`;
    const v = credit.match(VENDOR_IMAGERY);
    if (v && /copyright|©|\(c\)|courtesy|imagery from|reality model|provided by/i.test(credit) && !/esri|_str$|_IVT/i.test(f.it.owner)) {
      const line = cut((f.it.accessInformation || credit.match(new RegExp(`[^.¦]*${v[0]}[^.¦]*`, 'i'))[0]).trim(), 120);
      return out(`${/copyright|©|\(c\)/i.test(line) ? line : `© ${v[0]}: ${line}`} (item credits): commercial imagery licensed to the publisher, not open data`, 'item credits');
    }
    for (const [test, licence, source] of ORGS) if (test(f)) return out(val(licence), source);
    for (const [test, licence] of ORG_NOTES) if (test(f)) return out(val(licence));
    if (lic && !UNSTATED.test(lic)) return out(`not stated: the item’s terms of use hold a disclaimer only ("${cut(lic, 110)}")`, 'item terms of use');
    if (/^not stated/i.test(cur) && cur.length > 12) return out(cur);            // an earlier note kept
    return out(`not stated on the item (${CHECKED})`);
  }
  if (f.arcgis && curClass === 'unknown' && UNSTATED.test(cur)) return out(f.rec?.service?.error ? cur || 'not stated' : `not stated on the service; its portal item is not public (${CHECKED})`);
  return out(cur || 'not stated');
}

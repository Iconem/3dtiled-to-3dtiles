/**
 * lib.mjs — what the search6 steps share: URL keys (the same as esri-catalogue/dedupe.mjs), the owner lists of
 * esri-catalogue/classify.mjs (public body, vendor, restricted), polite fetching.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '../../..');
export const setDir = path.join(root, 'packages/tile-server/aggregate-sets');
export const args = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const i = a.indexOf('='); return [a.slice(2, i < 0 ? undefined : i), i < 0 ? true : a.slice(i + 1)]; }));
/** The work folder: crawls, probes and staged manifests (not committed). */
export const work = path.resolve(typeof args.work === 'string' ? args.work : path.join(here, 'work'));
export const UA = '3dtiled-photomesh-search (open-source 3D Tiles tooling; polite crawler)';

export const urlKey = (u) => String(u).replace(/^[a-z]+:\/\//i, '').split(/[?#]/)[0].toLowerCase()
  .replace(/\/tileset\.json$/, '').replace(/\/layers\/\d+\/?$/, '').replace(/\/+$/, '');
export const orgKey = (u) => {
  const m = urlKey(u).match(/\/tiles\/([^/]+)\/arcgis\/rest\/services\/(.+?)\/(sceneserver|3dtilesserver)/);
  return m ? `${m[1]}/${m[2]}` : null;
};
/** The URL an aggregate entry carries: the SceneServer root (no /layers/N), or the 3DTilesServer's tileset.json. */
export const entryUrl = (u) => {
  const s = String(u).split(/[?#]/)[0].replace(/\/+$/, '');
  if (/\/3DTilesServer(\/tileset\.json)?$/i.test(s)) return s.replace(/\/3DTilesServer(\/tileset\.json)?$/i, '/3DTilesServer/tileset.json');
  return s.replace(/\/layers\/\d+$/i, '');
};
export const formatOf = (u) => (/\/3DTilesServer\/|\/tileset\.json$/i.test(u) ? '3dtiles' : 'i3s');

/** Every URL the committed sets (and search4's vendor list) hold, by urlKey and by org + service. */
export function knownUrls() {
  const known = new Map(), knownOrg = new Map();
  const add = (u, where) => {
    const inner = /[?&]url=([^&]+)/.exec(u); if (inner) add(decodeURIComponent(inner[1]), where);
    known.set(urlKey(u), where); const o = orgKey(u); if (o) knownOrg.set(o, where);
  };
  for (const f of fs.readdirSync(setDir).filter((f) => f.endsWith('.json'))) {
    const txt = fs.readFileSync(path.join(setDir, f), 'utf8');
    for (const m of txt.matchAll(/"url":\s*"([^"]+)"/g)) add(m[1], f);
  }
  for (const v of JSON.parse(fs.readFileSync(path.join(root, 'scripts/photomesh-search/search4/vendors.json'), 'utf8'))) if (v.url) add(v.url, 'search4/vendors.json');
  return { known, knownOrg };
}
/** What the earlier Esri imports vetted and dropped (probe failures, tests, twins, bad bounds): url key → reason. */
export function priorDrops() {
  const prior = new Map();
  for (const f of ['esri-only/drops.jsonl', 'esri-catalogue/drops.jsonl']) {
    for (const l of fs.readFileSync(path.join(root, 'scripts/photomesh-search', f), 'utf8').split('\n').filter(Boolean)) {
      const d = JSON.parse(l);
      if (d.url && d.stage !== 'dedupe') prior.set(urlKey(d.url), d.reason);
    }
  }
  return prior;
}

// ── owners (esri-catalogue/classify.mjs, with the accounts this pass met) ───────────────────────────────────
export const TEST_OWNER = /^scenelayerpublisher$|scenelayersteam|prodtesting|^c_api_publisher$|^cliuprotest\d*$|^benkelman_test$|^sillicontest$|^zrhdata_publish$|^(code|wa)duitest\d*$|uitest\d*$|^AgolPower$|_runtime$|^advanced_us_agolsp$/i;
const VENDOR = ['3CMaps', '3DCitiesSMorrish', 'ahall.rkk', 'Alexandre.Landry_wgi', 'WGI_Geospatial', 'ArcGISUrbanDev', 'ArchAerial',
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
  'urban_007', 'Portcoast1', 'ZameenGeomatics', 'DroneTechSolutions', 'spatialsys', 'yuri_worktech', 'alex.williams_heliguy', 'sanjay_huviair', 'WatershedCompany',
  'ckrebs', 'Krois@PIX4D', 'DanSkyAgTech', 'GIS_KBW', 'vitaliy.warthan@asm-mining.com', 'franzefoss_drone', 'jingsiang.huang', 'mking_pe', 'TENIE_RambollGlobal',
  'WSP_Arkiv', 'accessifly', 'dronepixel', 'blueraster', 'aerialethos', 'LandBros', 'DroneAgeAdmin', 'james.austin_Motivf', 'congtyidecovn', 'CampbellHardwick',
  'cristian.sanz@axsol.com.ar', 'oliver_HangarTechnology', 'cthompson@3bcs.com', 'gsobina_InfraBerg', 'DqPExpert', 'luiz.carneiro_smart_sky', 'Bar9SE',
  'jalavahinitech', 'k.okabe.aintec', 'GeoFormIceland', 'flpe_lt', 'Geosud', 'pguzman_explorer', 'dward.rkk', 'russell_jsapi', 'scene_viewer',
  // met in this pass (point clouds, 3D Tiles services): Esri imagery and demo accounts, survey, drone and engineering firms
  'bconnolly_esri_imagery', 'acrawford_community', 'Pro_AirWorks_Ops', 'joel_AirWorks_Inc', 'rob.udink_cgi_nl', 'RiestererB_AyresAGO', 'lhenry_esrifrance',
  'OleMarius-Gulbrandsen@sweco.no', 'helge.muller-mathisen@sweco.no', 'ole.smedsrud@sweco.no', 'frode.edvardsen_asplanviak', 'ackermann_wernli', 'vraj_deldev',
  'Esri_NL_Demo', 'PeterBecker', 'jwolf_ChesBay',
];
const VENDOR_LC = new Set(VENDOR.map((o) => o.toLowerCase()));
const ESRI = /esri/i;
const VENDOR_OWNER = /(_str|_IVT\d*)$|nearmap|pix4d|wingtra|hexagon|drone(deploy|tech|age|pixel|s?_?services)|geomatic|surveying|consult|engineer|solutions|technolog|_inc$|ltd|llc|gmbh|mining|construction|maxar|vantor|ramboll|aerial(?!_?survey)|aviation|sweco|asplanviak|norconsult|cowi|multiconsult|airworks|_cgi_|wsp|aecom|arcadis|stantec|jacobs|geodata|rambøll|leica|trimble|riegl|yellowscan|dji|bentley|skydio|rocketdap|3dxverse/i;
const VENDOR_CREDIT = /\b(inc|ltd|llc|gmbh|pty|corp|plc|limited|s\.a\.s?|b\.v\.|a\.?s\.?a?)\b\.?|\bnearmap\b|\bvexcel\b|\bvantor\b|\bmaxar\b|\bdronedeploy\b|\bsedgman\b/i;
// public bodies are never vendors, whatever their account name holds
const PUBLIC = /gov|county|city|council|municipal|kommune|kommun|stadt|ville|pemkot|police|fire|ministry|\.edu|_edu|@edu|univ|college|school|district|authority|agency|national|federal|army|navy|fema|usgs|survey of|\bign\b|_ign|tasports|keskkonnaamet|parnu|tallinn|gotland|kalmar|kreis|cottbus|riga|moretonbay|madrid\.es|ulaval|kiwirail|ardot|ldeq|tntech|_ens$|flagstaff/i;
const RESTRICTED_OWNER = new Set(['TDIM_3D']);   // Queensland SISP: "restricted under licence to SISP members"
// Terms that restrict use. The first line is the esri-catalogue list; the others were added after reading every licence
// this pass kept: non-commercial terms, "for demonstration / education / display only", "not without permission",
// "the property of", FOUO. A disclaimer ("for informational purposes only, not a survey product") is not one.
export const RESTRICTED_LICENCE = new RegExp([
  String.raw`internal (\w+ )?use only|for internal use|internal project use|internal use|not for (public )?(distribution|redistribution|release)|confidential|for official use only|\bFOUO\b|do not (share|distribute|copy)|all rights reserved|restricted under licen[cs]e|proprietary`,
  String.raw`non[- ]?commercial|no comercial|nicht[- ]kommerziell|\b(cc[- ])?by[- ]nc\b|no derivative`,
  String.raw`(display|discussion|demonstrat\w*|demo|education(al)?|training|academic|teaching|research|evaluation)( and \w+| or \w+|, \w+)* (purposes?|use) only|\bdemo only\b|nur zu demonstrationszwecken|not intended for other purposes`,
  String.raw`(is|are) provided for (demonstration|research|educational)|restricted (use|to)\b|use (of this data )?is restricted|master licen[cs]e agreement`,
  String.raw`without (the )?(\w+ ){0,2}(permission|consent|authori[sz]ation)|before using[^.]{0,60}contact|(is|remain) the property of`,
  // added 2026-12-20, reading the licences of the point clouds without colour: a grant for education, Esri's G-141 form
  // (a licence to Esri, not to the public), Norwegian "not in commercial services without an agreement"
  String.raw`for education(al)? use\b|\bG-?141\b|kommersielle? \w+ uten avtale`,
].join('|'), 'i');
const vendorOwner = (m) => VENDOR_LC.has(m.owner.toLowerCase()) || ESRI.test(m.owner)
  || (!PUBLIC.test(m.owner) && !PUBLIC.test(m.accessInformation || '') && (VENDOR_OWNER.test(m.owner) || VENDOR_CREDIT.test(m.accessInformation || '')));

/**
 * "public" (agencies, cities, universities, NGOs, personal accounts that state nothing else), "vendor" or "restricted".
 * Restricted: the item's own licence restricts use, or (for an account that is not a vendor's) another item of the
 * same owner does. A vendor's other items stay vendor demos: they are out of the open sets either way.
 */
export function groupOf(m, restrictedOwners = new Set()) {
  if (RESTRICTED_OWNER.has(m.owner) || RESTRICTED_LICENCE.test(m.licenseInfo || '')) return 'restricted';
  if (vendorOwner(m)) return 'vendor';
  if (restrictedOwners.has(m.owner) || /\bclient (data|project)\b/i.test(`${m.licenseInfo} ${m.description}`)) return 'restricted';
  return 'public';
}
export const restrictedOwnersOf = (list) => new Set(list.filter((m) => RESTRICTED_LICENCE.test(m.licenseInfo || '') || /client (data|project)/i.test(m.description || '')).map((m) => m.owner));

export const TEST_NAME = /(^|[^a-z])(test\d*|teste|testing|copy|untitled|dummy|sample|demo_?test|delete|deleteme|tmp|temp)([^a-z]|$)|prueba|probe(?!rt)/i;
export const CAMEL_TEST = /[A-Za-z0-9]Test([^a-z]|$)|test(output|run|data|layer)/;
export const GENERIC_NAME = /^(scene\d*|mesh( layer)?|layer\d*|\d+|[a-z]\d{0,3}|3d ?(mesh|model|map)|model|project\d*|new|scène\d*|integrated ?mesh|textured ?mesh|3d textured mesh|dsm mesh|slpk|point ?cloud\d*|pointcloud ?layer|las\d*|lidar\d*|pc\d*|cloud\d*|merged|output|export|group\d*|nuage( de points)?|punktwolke|puntenwolk|nube( de puntos)?)$/i;
export const clean = (t) => String(t).replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
export const yearOf = (t) => { const m = String(t).match(/(?<!\d)(19[2-9]\d|20[0-2]\d)(?!\d)/); return m ? m[1] : null; };

// ── polite fetching: 6 requests per host at most, 429/5xx retried with a growing pause ──────────────────────
const PER_HOST = Number(args['per-host'] ?? 6), slots = new Map();
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const acquire = async (host) => {
  let s = slots.get(host); if (!s) slots.set(host, s = { n: 0, q: [] });
  if (s.n >= PER_HOST) await new Promise((r) => s.q.push(r));
  s.n++;
  return () => { s.n--; const next = s.q.shift(); if (next) next(); };
};
export class Fatal extends Error {}
/** GET: a JSON document (default), or `{ status, body }` with `json: false`; `range` asks for the first bytes only, or for [start, length]. */
export async function req(url, { range, json = true, timeoutMs = 40000 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const release = await acquire(new URL(url).host);
    let retry = false;
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, ...(range ? { Range: Array.isArray(range) ? `bytes=${range[0]}-${range[0] + range[1] - 1}` : `bytes=0-${range - 1}` } : {}) }, signal: AbortSignal.timeout(timeoutMs) });
      if ((res.status === 429 || res.status >= 500) && attempt < 3) { retry = true; await res.arrayBuffer().catch(() => {}); continue; }
      let body = Buffer.from(await res.arrayBuffer());
      if (body[0] === 0x1f && body[1] === 0x8b) { try { body = zlib.gunzipSync(body); } catch { /* a cut gzip stream: as is */ } }
      if (!json) return { status: res.status, body };
      let j; try { j = JSON.parse(body.toString('utf8')); } catch { throw new Fatal(`HTTP ${res.status}, not JSON`); }
      if (j && j.error && !j.root && !j.nodes) throw new Fatal(`service error ${j.error.code ?? ''} ${j.error.message ?? ''}`.trim());
      if (!res.ok) throw new Fatal(`HTTP ${res.status}`);
      return j;
    } catch (e) {
      if (e instanceof Fatal || attempt >= 2) throw e;
      retry = true;
    } finally { release(); if (retry) await sleep(1500 * 2 ** attempt); }
  }
}
export const readJsonl = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter((l) => { try { JSON.parse(l); return true; } catch { return false; } }).map((l) => JSON.parse(l)) : []);
export const inline = (v) => Array.isArray(v) ? `[${v.map(inline).join(', ')}]`
  : v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`).join(', ')} }`
  : JSON.stringify(v);

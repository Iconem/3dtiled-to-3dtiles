#!/usr/bin/env node
/**
 * ept-us.mjs — the two open lidar archives of the United States that are published as Entwine Point Tiles, one
 * aggregate entry per survey:
 *
 *   USGS 3DEP   the 3D Elevation Program point clouds (s3://usgs-lidar-public, managed by Hobu): one EPT per USGS
 *               project name. Licence: US Government public domain (AWS Open Data registry, usgs-lidar).
 *   NOAA        its coastal lidar holdings (s3://noaa-nos-coastal-lidar-pds/entwine/geoid18/<id>): one EPT per Digital
 *               Coast data set. Licence: "NOAA data disseminated through NODD are open to the public and can be used as
 *               desired", attribution requested (AWS Open Data registry, noaa-coastal-lidar).
 *
 * Two sets, split by size on the line world-small and world-large use (50 km on the footprint's longer side):
 *   lidar-usa            the surveys under 50 km (a city, a county, a stretch of coast, a forest): in `open`
 *   lidar-usa-regional   those of 50 km and more (groups of counties, blocks of a state programme): beside `flai`, in
 *                        `world-all` only, for the reason flai is: a blanket of lidar over every site of a country
 *
 *   node ept-us.mjs list  --work=<dir>   the two indexes → <work>/ept-candidates.json
 *   node ept-us.mjs probe --work=<dir>   each ept.json → <work>/ept-probe.jsonl (resumable)
 *   node ept-us.mjs stage --work=<dir>   → <work>/ept-staged.json (a manifest the bake reads), ept-drops.jsonl
 *   node ../esri-catalogue/bake-chunks.mjs --server=http://[::1]:<port> --staged=<work>/ept-staged.json --work=<work>/ept-bake
 *   node ept-us.mjs place --work=<dir> [--dry-run]   → lidar-usa.json, lidar-usa-regional.json, ept-drops.jsonl (stage "bounds")
 *
 * Indexes: https://raw.githubusercontent.com/hobuinc/usgs-lidar/master/boundaries/resources.geojson (name, points, EPT
 * URL of every USGS resource), the USGS WESM table (collection dates by work unit), and NOAA's STAC catalogue of its EPT
 * data (https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/stac/catalog.json: id and title).
 * One entry is one resource as its agency publishes it: a USGS project (a county, a group of counties, a block of a
 * state programme: the unit the USGS documents and delivers), a NOAA data set (one survey). No tile of a grid is one.
 * Dropped: an ept.json that does not answer or holds no points, a NOAA title that is a "USGS Lidar" survey the USGS
 * bucket holds under its own name, an EPT a set already holds, tests, twins (the same footprint centre within ~300 m
 * and the same area within 3 %: the older USGS_LPC_… name of a project beside its newer one), bounds nobody can believe.
 * Each entry says what it can be shaded by (`pointAttributes`): these surveys carry intensity and classes, and RGB
 * only now and then (kept as colour when the EPT's statistics show values above zero).
 * Public endpoints only, no key.
 */
import fs from 'node:fs';
import path from 'node:path';
import { args, work, setDir, req, readJsonl, knownUrls, urlKey, inline, UA } from '../search6/lib.mjs';
import { ecefToLlh } from '../../../packages/core/index.js';
import { extentKm, SPLIT_KM } from '../../../packages/tile-server/aggregate-size.js';   // the line world-small and world-large split on

const step = process.argv.slice(2).find((a) => !a.startsWith('--'));
const TODAY = new Date().toISOString().slice(0, 10);
const STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina',
  SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  PR: 'Puerto Rico', VI: 'US Virgin Islands', GU: 'Guam', AS: 'American Samoa', MP: 'Northern Mariana Islands' };
const ISO3 = { PR: 'PRI', VI: 'VIR', GU: 'GUM', AS: 'ASM', MP: 'MNP' };
const get = async (url, file) => {
  const f = path.join(work, file);
  if (!fs.existsSync(f)) fs.writeFileSync(f, Buffer.from(await (await fetch(url, { headers: { 'User-Agent': UA } })).arrayBuffer()));
  return fs.readFileSync(f, 'utf8');
};
const dropsFile = path.join(work, 'ept-drops.jsonl');
const yearOf = (t) => String(t).match(/(?<!\d)(19[89]\d|20[0-2]\d)(?!\d)/)?.[1] ?? null;

if (step === 'list') {
  fs.mkdirSync(work, { recursive: true });
  const usgs = JSON.parse(await get('https://raw.githubusercontent.com/hobuinc/usgs-lidar/master/boundaries/resources.geojson', 'usgs-resources.geojson'));
  const noaa = JSON.parse(await get('https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/stac/catalog.json', 'noaa-stac.json'));
  // WESM: collection dates by work unit (the resource names of the bucket are USGS project and work-unit names)
  const wesm = new Map();
  const csv = await get('https://rockyweb.usgs.gov/vdelivery/Datasets/Staged/Elevation/metadata/WESM.csv', 'wesm.csv');
  for (const l of csv.split('\n').slice(1)) { const c = l.split(','); if (c[0]) { wesm.set(c[0].toLowerCase(), { start: c[4], end: c[5], ql: c[6], project: c[2] }); if (c[2] && !wesm.has(c[2].toLowerCase())) wesm.set(c[2].toLowerCase(), { start: c[4], end: c[5], ql: c[6], project: c[2] }); } }
  const { known } = knownUrls();
  const out = [], drops = [];
  for (const f of usgs.features) {
    const p = f.properties, url = `https://s3-us-west-2.amazonaws.com/usgs-lidar-public/${p.name}/ept.json`;
    const w = wesm.get(p.name.toLowerCase()) ?? wesm.get(p.name.replace(/^USGS_LPC_/, '').replace(/_LAS_\d{4}$/, '').toLowerCase());
    out.push({ src: 'usgs', id: p.name, title: p.name, url, points: p.count, start: w?.start ?? null, end: w?.end ?? null, ql: w?.ql ?? null });
  }
  for (const l of noaa.links.filter((l) => l.rel === 'item')) {
    const id = /id_(\d+)/.exec(l.href)?.[1];
    if (!id) continue;
    const url = `https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/geoid18/${id}/ept.json`;
    if (known.has(urlKey(url))) { drops.push({ stage: 'list', src: 'noaa', title: l.title, url, reason: `already in ${known.get(urlKey(url))}` }); continue; }
    out.push({ src: 'noaa', id, title: l.title, url });
  }
  fs.writeFileSync(path.join(work, 'ept-candidates.json'), JSON.stringify(out).replace(/\},\{"src"/g, '},\n{"src"') + '\n');
  fs.writeFileSync(dropsFile, drops.map((d) => JSON.stringify(d)).join('\n') + (drops.length ? '\n' : ''));
  console.log(`usgs ${out.filter((c) => c.src === 'usgs').length} (${out.filter((c) => c.src === 'usgs' && c.start).length} with WESM dates), noaa ${out.filter((c) => c.src === 'noaa').length}, already held ${drops.length}`);
} else if (step === 'probe') {
  const list = JSON.parse(fs.readFileSync(path.join(work, 'ept-candidates.json'), 'utf8'));
  const out = path.join(work, 'ept-probe.jsonl');
  const done = new Set(readJsonl(out).map((l) => l.url));
  const q = list.filter((m) => !done.has(m.url));
  let i = 0;
  await Promise.all(Array.from({ length: Number(args.threads ?? 12) }, async () => {
    while (q.length) {
      const m = q.shift(), o = { url: m.url };
      try {
        const e = await req(m.url);
        const dim = (n) => e.schema?.find((s) => s.name === n);
        const max = (n) => dim(n)?.maximum ?? null;
        Object.assign(o, { ok: true, points: e.points, bounds: e.boundsConforming ?? e.bounds, srs: e.srs?.horizontal ? `${e.srs.authority}:${e.srs.horizontal}` : e.srs?.wkt ? 'wkt' : null,
          dataType: e.dataType, hierarchyType: e.hierarchyType, intensityMax: max('Intensity'), classMax: max('Classification'), classMin: dim('Classification')?.minimum ?? null,
          rgb: dim('Red') ? [max('Red'), max('Green'), max('Blue')] : null, hasIntensity: !!dim('Intensity'), hasClass: !!dim('Classification') });
      } catch (err) { o.ok = false; o.error = String(err.message).slice(0, 120); }
      fs.appendFileSync(out, JSON.stringify(o) + '\n');
      if (++i % 250 === 0) console.error(`  probed ${i}`);
    }
  }));
  const P = readJsonl(out);
  console.log(`probed ${P.length}: ok ${P.filter((p) => p.ok).length}, with RGB above zero ${P.filter((p) => p.ok && p.rgb?.some((v) => v > 0)).length}, no srs ${P.filter((p) => p.ok && !p.srs).length}`);
} else if (step === 'stage') {
  const list = JSON.parse(fs.readFileSync(path.join(work, 'ept-candidates.json'), 'utf8'));
  const probes = new Map(readJsonl(path.join(work, 'ept-probe.jsonl')).map((p) => [p.url, p]));
  const drops = readJsonl(dropsFile).filter((d) => d.stage === 'list');
  const stagedFile = path.join(work, 'ept-staged.json');
  const baked = new Map(fs.existsSync(stagedFile) ? JSON.parse(fs.readFileSync(stagedFile, 'utf8')).entries.filter((e) => e.bounds).map((e) => [e.url, e.bounds]) : []);
  const entries = [];
  for (const m of list) {
    const drop = (reason) => drops.push({ stage: 'filter', src: m.src, title: m.title, url: m.url, reason });
    const p = probes.get(m.url);
    if (!p?.ok) { drop(`ept.json does not answer: ${p?.error ?? 'not probed'}`); continue; }
    if (!p.points) { drop('no points'); continue; }
    if (!p.srs) { drop('no spatial reference in the EPT'); continue; }
    if (/(^|[^a-z])(test|sample|demo)([^a-z]|$)/i.test(m.title)) { drop('test or sample'); continue; }
    const colour = p.rgb?.some((v) => v > 0);
    const shade = colour ? null : [p.hasIntensity && (p.intensityMax ?? 1) > 0 && 'intensity', p.hasClass && (p.classMax == null || p.classMax > (p.classMin ?? 0)) && 'classification'].filter(Boolean);
    if (shade && !shade.length) { drop('no colour, and no intensity or classification that varies'); continue; }
    let e;
    if (m.src === 'usgs') {
      const base = m.title.replace(/^USGS_LPC_/, '').replace(/_LAS_\d{4}$/, '');
      // the state: the two letters most names start with, else the first token that is one (USGS_Lidar_Point_Cloud_NJ_…)
      const st = /^([A-Z]{2})_/.exec(base)?.[1] in STATES ? base.slice(0, 2) : base.split('_').find((t, i) => i > 0 && t in STATES && t !== 'OR' && t !== 'IN' && t !== 'ME'), state = STATES[st];
      const body = (state && base.startsWith(`${st}_`) ? base.slice(3) : base).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\s+/g, ' ').trim();
      const year = yearOf(base) ?? (m.start ? m.start.slice(0, 4) : null);   // the year the project is named after, else the year WESM says it was flown
      e = { format: 'ept', name: `${state ? `${state} — ` : ''}${body} lidar (USGS 3DEP ${m.title})`, country: ISO3[st] ?? 'USA', scene: state, date: year ?? undefined,
        licence: 'US Government public domain (USGS 3DEP; AWS Open Data registry: usgs-lidar)', provider: 'USGS 3D Elevation Program (EPT by Hobu, AWS Open Data)',
        attribution: 'USGS 3DEP', url: m.url };
      if (m.ql && m.ql !== 'Other') e.quality = m.ql;
    } else {
      if (/\bUSGS\b[^:]*\bLidar:/i.test(m.title) && !/topobathy/i.test(m.title)) { drop('a USGS lidar survey: the USGS bucket holds these under their own names (usgs-3dep)'); continue; }
      const t = m.title.replace(/\s+/g, ' ').trim();
      const st = [...t.matchAll(/\b([A-Z]{2})\b/g)].map((x) => x[1]).find((c) => STATES[c] && c !== 'OR' || (c === 'OR' && /, OR\b|\(OR\b|OR\)|- OR$| OR$/.test(t)));
      e = { format: 'ept', name: `${t} (NOAA Digital Coast ${m.id})`, country: ISO3[st] ?? 'USA', scene: STATES[st], date: yearOf(t) ?? undefined,
        licence: 'NOAA open data (NODD): open to the public, can be used as desired, attribution requested (AWS Open Data registry: noaa-coastal-lidar)',
        provider: `NOAA Office for Coastal Management (Digital Coast data set ${m.id})`, attribution: 'NOAA Office for Coastal Management', url: m.url };
    }
    for (const k of Object.keys(e)) if (e[k] === undefined) delete e[k];
    if (shade) e.pointAttributes = shade;
    e.points = p.points;
    if (baked.has(e.url)) e.bounds = baked.get(e.url);
    entries.push(e);
  }
  fs.writeFileSync(stagedFile, `{\n  "label": "US public-domain lidar surveys (EPT), staged for the bake",\n  "entries": [\n${entries.map((e) => '    ' + JSON.stringify(e)).join(',\n')}\n  ]\n}\n`);
  fs.writeFileSync(dropsFile, drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
  const by = {}; for (const d of drops) { const r = `${d.src}: ${d.reason.replace(/:.*/, '')}`; by[r] = (by[r] || 0) + 1; }
  console.log(`staged ${entries.length} (usgs ${entries.filter((e) => /usgs-lidar-public/.test(e.url)).length}, noaa ${entries.filter((e) => /noaa-nos/.test(e.url)).length}; colour ${entries.filter((e) => !e.pointAttributes).length}; ${entries.filter((e) => e.bounds).length} with bounds)`, by);
} else if (step === 'place') {
  const dry = Boolean(args['dry-run']);
  const staged = JSON.parse(fs.readFileSync(path.join(work, 'ept-staged.json'), 'utf8'));
  const ringKm2 = (ring) => { const lat0 = ring.reduce((s, p) => s + p[1], 0) / ring.length * Math.PI / 180; let a = 0; for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return Math.abs(a) / 2 * Math.cos(lat0) * 111.32 * 111.32; };
  const ringCentre = (ring) => { const p = ring.slice(0, -1); return [p.reduce((s, x) => s + x[0], 0) / p.length, p.reduce((s, x) => s + x[1], 0) / p.length]; };
  const areaOf = (b) => (b.footprints?.length ? b.footprints.reduce((s, r) => s + ringKm2(r), 0) : ringKm2(b.footprint));
  const faults = (b) => {
    if (!b?.sphere) return ['no bounds (the bake could not read it)'];
    const why = [], llh = ecefToLlh(b.sphere[0], b.sphere[1], b.sphere[2]);
    if (!Number.isFinite(b.geometricError)) why.push(`GE ${b.geometricError}`);
    if (llh[2] < -50000 || llh[2] > 100000) why.push(`centre ${Math.round(llh[2] / 1000)} km off the ellipsoid`);
    if (Math.abs(llh[1]) < 0.2 && Math.abs(llh[0]) < 0.2) why.push('placed at 0°, 0°');
    if (!b.footprint) why.push('no footprint');
    return why;
  };
  // twins: among the point clouds the sets hold, and among the new ones (a USGS project under its older and newer name)
  const grid = new Map();
  const add = (c, km2, label) => { const k = `${Math.round(c[0] / 0.01)},${Math.round(c[1] / 0.01)}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push({ c, km2, label }); };
  const twinOf = (c, km2) => {
    const [gx, gy] = [Math.round(c[0] / 0.01), Math.round(c[1] / 0.01)];
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const k of grid.get(`${gx + dx},${gy + dy}`) || []) {
      if (Math.hypot((k.c[0] - c[0]) * Math.cos(c[1] * Math.PI / 180), k.c[1] - c[1]) < 0.003 && Math.abs(k.km2 - km2) / Math.max(k.km2, km2) < 0.03) return k.label;
    }
    return null;
  };
  for (const set of ['pointclouds-world', 'japan-pointclouds', 'esri-pointclouds', 'esri-pointclouds-intensity']) {
    for (const e of JSON.parse(fs.readFileSync(path.join(setDir, `${set}.json`), 'utf8')).entries) if (e.bounds?.footprint) add(ringCentre(e.bounds.footprint), areaOf(e.bounds), `${set}: ${e.name}`);
  }
  const drops = readJsonl(dropsFile).filter((d) => d.stage !== 'bounds');
  const out = { 'lidar-usa': [], 'lidar-usa-regional': [] };
  // the newer name of a USGS project first (not USGS_LPC_…), then the one with more points
  const order = [...staged.entries].sort((a, b) => (/USGS_LPC_/.test(a.url) ? 1 : 0) - (/USGS_LPC_/.test(b.url) ? 1 : 0) || (/noaa/.test(a.url) ? 1 : 0) - (/noaa/.test(b.url) ? 1 : 0) || (b.points ?? 0) - (a.points ?? 0));
  for (const e of order) {
    const src = /usgs-lidar-public/.test(e.url) ? 'usgs' : 'noaa';
    const why = faults(e.bounds);
    if (!why.length) {
      const c = ringCentre(e.bounds.footprint), km2 = areaOf(e.bounds);
      const t = twinOf(c, km2);
      if (t) why.push(`twin of ${t}: same place, same footprint`);
      else { add(c, km2, `new: ${e.name}`); const { points, ...rest } = e; out[extentKm(e.bounds) < SPLIT_KM ? 'lidar-usa' : 'lidar-usa-regional'].push(rest); continue; }
    }
    drops.push({ stage: 'bounds', src, title: e.name, url: e.url, reason: why.join('; ') });
  }
  // the state of a survey whose title names none (NOAA: "2003 PSLC Lidar: Lewis County"): Esri's reverse geocoder at the footprint's centre
  const cacheFile = path.join(work, 'ept-geocache.json');
  const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  const nameless = Object.values(out).flat().filter((e) => !e.scene);
  const key = (e) => { const c = ringCentre(e.bounds.footprint); return `${c[0].toFixed(2)},${c[1].toFixed(2)}`; };
  const todo = [...new Set(nameless.map(key))].filter((k) => !(k in cache));
  let gi = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (gi < todo.length) {
      const k = todo[gi++];
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await fetch(`https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=json&langCode=en&location=${k}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
          if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
          const a = (await r.json()).address || {};
          cache[k] = { cc: a.CountryCode || null, region: a.Region || null };
          break;
        } catch { await new Promise((res) => setTimeout(res, 2000 * 2 ** attempt)); }
      }
    }
  }));
  fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 1) + '\n');
  for (const set of Object.keys(out)) out[set] = out[set].map((e) => {
    const g = e.scene ? null : cache[key(e)];
    // a US state or territory only: the centre of a survey along a border can fall across it
    const territory = ['PRI', 'VIR', 'GUM', 'MNP', 'ASM'].includes(g?.cc);
    if (!g?.region || (g.cc !== 'USA' && !territory)) return e;
    const { format, name, country, ...rest } = e;       // `scene` goes where the others carry it, after the country
    return { format, name, country: territory ? g.cc : country, scene: g.region, ...rest };
  });
  const fmtN = (n) => n.toLocaleString('en-US');
  const bakedAt = staged.boundsBakedAt || new Date().toISOString();
  const SOURCE = 'The public EPT bucket of the USGS 3DEP point clouds (s3://usgs-lidar-public: every resource of https://github.com/hobuinc/usgs-lidar boundaries/resources.geojson, collection years from the USGS WESM table) and NOAA’s STAC catalogue of its EPT data (https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/entwine/stac/catalog.json), read 2026-12-20: each ept.json read and each tree baked (scripts/photomesh-search/search7/ept-us.mjs)';
  const LICENCE = 'USGS 3DEP: US Government public domain. NOAA: “NOAA data disseminated through NODD are open to the public and can be used as desired”, attribution requested (both as the AWS Open Data registry states them; each entry repeats its own).';
  const SHADE = 'No colour for nearly all: each entry says in `pointAttributes` what it can be shaded by (intensity, classification), and its stream sends them. EPT through /stream?format=ept.';
  const count = (entries) => `${fmtN(entries.filter((e) => /usgs-lidar-public/.test(e.url)).length)} USGS 3DEP projects, ${fmtN(entries.filter((e) => /noaa-nos/.test(e.url)).length)} NOAA Digital Coast data sets`;
  const HEAD = {
    'lidar-usa': (entries) => ({
      label: `US lidar surveys under 50 km (${fmtN(entries.length)}) — airborne lidar point clouds of a city, a county, a stretch of coast or a forest: ${count(entries)}, one Entwine Point Tiles tree each, public domain and NOAA open data (${TODAY})`,
      provider: 'USGS 3D Elevation Program (EPT by Hobu) and NOAA Office for Coastal Management, on AWS Open Data',
      attribution: 'USGS 3DEP · NOAA Office for Coastal Management',
      source: SOURCE,
      note: `In Open data and world. ${LICENCE} One entry is one resource as its agency publishes it: a USGS project, a NOAA data set (one survey); the surveys of 50 km and more are in lidar-usa-regional. ${SHADE} The older USGS_LPC_… name of a project is left out when the project is there under its newer one, and NOAA’s copies of USGS surveys are left to the USGS bucket.`,
    }),
    'lidar-usa-regional': (entries) => ({
      label: `US lidar surveys of 50 km and more (${fmtN(entries.length)}) — regional airborne lidar: groups of counties, blocks of a state programme, long coasts: ${count(entries)}, one Entwine Point Tiles tree each, public domain and NOAA open data (${TODAY})`,
      provider: 'USGS 3D Elevation Program (EPT by Hobu) and NOAA Office for Coastal Management, on AWS Open Data',
      attribution: 'USGS 3DEP · NOAA Office for Coastal Management',
      source: SOURCE,
      note: `Open data, and like flai in neither open nor world: these blanket the United States (most hold billions of points over thousands of km²) and would lie over every site-scale dataset there; world-all holds them, and set=lidar-usa-regional serves them alone. ${LICENCE} One entry is one resource as its agency publishes it. ${SHADE}`,
    }),
  };
  for (const [set, entries] of Object.entries(out)) {
    entries.sort((a, b) => String(a.scene).localeCompare(String(b.scene)) || a.name.localeCompare(b.name));
    const head = { ...HEAD[set](entries), boundsBakedAt: bakedAt, footprintsBakedAt: bakedAt };
    const txt = JSON.stringify(head, null, 2).replace(/\n}$/, '') + `,\n  "entries": [\n${entries.map((e) => '    ' + inline(e)).join(',\n')}\n  ]\n}\n`;
    JSON.parse(txt);
    if (!dry) fs.writeFileSync(path.join(setDir, `${set}.json`), txt);
    console.log(set, entries.length, `colour ${entries.filter((e) => !e.pointAttributes).length}`);
  }
  fs.writeFileSync(dropsFile, drops.map((d) => JSON.stringify(d)).join('\n') + '\n');
  const by = {}; for (const d of drops.filter((d) => d.stage === 'bounds')) { const r = `${d.src}: ${d.reason.replace(/ of .*|:.*| -?\d.*/, '')}`; by[r] = (by[r] || 0) + 1; }
  console.log('bounds drops', by);
} else { console.error('usage: ept-us.mjs list|probe|stage|place --work=<dir>'); process.exit(2); }

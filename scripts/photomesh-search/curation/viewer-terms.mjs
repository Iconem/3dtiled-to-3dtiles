#!/usr/bin/env node
/**
 * viewer-terms.mjs — round 3 (2026-12-24): what a VC Map viewer says about the layers it publishes. Reads the viewer's
 * public configuration (app.config.json and its modules, the files the viewer itself loads), and prints for each
 * mesh or point-cloud layer its attribution, and the viewer's terms of use ("Nutzungsbedingungen") in full.
 * Cached under work/pages/ (page-terms.mjs).
 *
 *   node viewer-terms.mjs <host or base URL> [...]      e.g. node viewer-terms.mjs soest.virtualcitymap.de 3d.ruhr
 */
import { page } from './page-terms.mjs';
import { pool } from './lib.mjs';

const body = (t) => t.replace(/^<!--.*?-->\n/, '');
const walk = (v, fn) => { if (Array.isArray(v)) v.forEach((x) => walk(x, fn)); else if (v && typeof v === 'object') { fn(v); Object.values(v).forEach((x) => walk(x, fn)); } };
export async function viewerTerms(host) {
  const base = (host.startsWith('http') ? host : `https://${host}`).replace(/\/$/, '');
  const out = { host, layers: [], terms: [], links: [] };
  let app; try { app = JSON.parse(body(await page(`${base}/app.config.json`))); } catch { out.error = 'no app.config.json'; return out; }
  for (const m of app.modules ?? []) {
    let j; try { j = JSON.parse(body(await page(`${base}/${typeof m === 'string' ? m : m.url}`))); } catch { continue; }
    walk(j, (o) => {
      if (typeof o.type === 'string' && /CesiumTileset|PointCloud/i.test(o.type) && typeof o.url === 'string' && /mesh|punktwolke|pointcloud|cesium|3d[-_ ]?modell|tileset/i.test(`${o.name} ${o.url} ${JSON.stringify(o.properties?.title ?? '')}`))
        out.layers.push({ name: o.name, title: o.properties?.title, url: o.url, attribution: o.properties?.attributions ?? null });
      if (typeof o.content === 'string' && /nutzung|lizenz|licen|urheber|terms|copyright|open ?data/i.test(o.content)) out.terms.push(o.content);
      for (const k of ['url', 'href', 'termsOfUse']) if (typeof o[k] === 'string' && /impressum|nutzung|imprint|lizenz|licen|creativecommons|govdata/i.test(o[k])) out.links.push(`${o.name ?? k}: ${o[k]}`);
    });
  }
  out.links = [...new Set(out.links)]; out.terms = [...new Set(out.terms)];
  return out;
}
if (process.argv[1]?.endsWith('viewer-terms.mjs')) {
  const hosts = process.argv.slice(2).filter((a) => !a.startsWith('--')), res = new Array(hosts.length);
  await pool(hosts, async (h, i) => { res[i] = await viewerTerms(h); }, 8);
  for (const r of res) {
    console.log(`\n=== ${r.host}${r.error ? `: ${r.error}` : ''}`);
    for (const l of r.layers) console.log(`  layer ${l.name} | ${typeof l.title === 'string' ? l.title : JSON.stringify(l.title ?? '')} | ${l.url.slice(0, 90)} | attribution: ${JSON.stringify(l.attribution)}`);
    for (const t of r.terms) { const i = t.search(/nutzungsbedingung|nutzungshinweis|urheberrecht|lizenz|terms of use|licen/i); console.log(`  terms: ${t.slice(Math.max(0, i - 100), i + 1800).replace(/\s+/g, ' ')}`); }
    for (const l of r.links) console.log(`  link ${l}`);
  }
}

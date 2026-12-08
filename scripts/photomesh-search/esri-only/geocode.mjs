#!/usr/bin/env node
/**
 * geocode.mjs — a scene name (city) and ISO3 country for each probed candidate, from Esri's World geocoder
 * (reverseGeocode at the footprint centre; 4 requests at once). Cache: esri-only/geocache.json.
 *
 *   node scripts/photomesh-search/esri-only/geocode.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const list = JSON.parse(fs.readFileSync(path.join(here, 'deduped.json'), 'utf8'));
const probed = new Set(fs.readFileSync(path.join(here, 'probe.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).itemId));
const cacheFile = path.join(here, 'geocache.json');
const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
const key = (c) => `${c[0].toFixed(3)},${c[1].toFixed(3)}`;
const todo = [...new Set(list.filter((m) => probed.has(m.itemId) && m.centre).map((m) => key(m.centre)))].filter((k) => !cache[k]);
console.log(`geocoding ${todo.length}`);
let i = 0;
const worker = async () => {
  while (i < todo.length) {
    const k = todo[i++];
    const u = `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=json&langCode=en&location=${k}`;
    try {
      const a = (await (await fetch(u, { signal: AbortSignal.timeout(30000) })).json()).address || {};
      cache[k] = { cc: a.CountryCode || null, city: a.City || a.Subregion || a.Region || null, region: a.Region || null, district: a.District || a.Neighborhood || null };
    } catch { /* retried on the next run */ }
  }
};
await Promise.all([worker(), worker(), worker(), worker()]);
fs.writeFileSync(cacheFile, JSON.stringify(cache, null, 1) + '\n');
console.log(`cached ${Object.keys(cache).length}`);

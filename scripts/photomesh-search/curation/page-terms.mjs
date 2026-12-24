#!/usr/bin/env node
/**
 * page-terms.mjs — round 3 (2026-12-24): reads web pages (a publisher's legal notice, its open-data portal, a
 * national catalogue record, a viewer's imprint) and prints the sentences that name a licence or terms of use, so a
 * finding can be read by hand and quoted in org-terms.json. Each page is cached under work/pages/ (not committed);
 * at most 8 requests at a time (4 per host), 429/5xx retried with a growing pause.
 *
 *   node page-terms.mjs <url> [<url> …]            # the matching sentences of each page
 *   node page-terms.mjs --grep=<regex> <url> …     # sentences matching another pattern
 *   node page-terms.mjs --links <url>              # the page's links whose text or address looks like terms
 *   node page-terms.mjs --raw <url>                # the first 3,000 characters of the page's text
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { work, args, UA, sleep, pool, strip } from './lib.mjs';

const dir = path.join(work, 'pages'); fs.mkdirSync(dir, { recursive: true });
export const WORDS = /creative\s*commons|\bCC[- ]?(BY|0|ZERO)\b|open government|licence ouverte|etalab|datenlizenz|dl-de|public domain|gemeinfrei|open ?data|opendata|otwarte dane|datos abiertos|données ouvertes|reutiliza|réutilis|terms of use|conditions? (générales )?d[’']utilisation|condiciones de uso|nutzungsbedingungen|nutzungsrecht|weiterverwend|licen[cs]e|licencia|lizenz|licencj|ライセンス|利用規約|著作権|二次利用|オープンデータ|授權|開放資料|all rights reserved|alle rechte|tous droits|todos los derechos|non[- ]commercial|kommerziell|comercial|urheberrecht|copyright|prawa autorskie|wykorzyst/i;
const slots = new Map();
async function get(url) {
  const file = path.join(dir, `${crypto.createHash('sha1').update(url).digest('hex').slice(0, 16)}.html`);
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  const host = new URL(url).host;
  for (let attempt = 0; attempt < 4; attempt++) {
    while ((slots.get(host) ?? 0) >= 4) await sleep(200);
    slots.set(host, (slots.get(host) ?? 0) + 1);
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/json;q=0.9,*/*;q=0.8', 'Accept-Language': 'en,fr,de,es,ja,pl,zh-TW' }, redirect: 'follow', signal: AbortSignal.timeout(40000) });
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      const text = `<!-- ${res.status} ${res.url} -->\n${await res.text()}`;
      fs.writeFileSync(file, text);
      return text;
    } catch (e) {
      if (attempt === 3) return `<!-- failed: ${String(e.cause?.code ?? e.message)} -->`;
      await sleep(1500 * 2 ** attempt);
    } finally { slots.set(host, slots.get(host) - 1); }
  }
}
const text = (html) => strip(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, ' '));

if (process.argv[1]?.endsWith('page-terms.mjs')) {
  const urls = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const rx = args.grep ? new RegExp(args.grep, 'i') : WORDS;
  const out = new Array(urls.length);
  await pool(urls, async (u, i) => {
    const html = await get(u), head = html.match(/^<!-- (.*?) -->/)?.[1] ?? '';
    const lines = [`\n== ${u}  [${head}]`];
    if (args.raw) lines.push(text(html).slice(0, Number(args.raw === true ? 3000 : args.raw)));
    else if (args.links) {
      for (const m of html.matchAll(/<a\b[^>]*href="([^"#]+)"[^>]*>([\s\S]*?)<\/a>/gi)) { const t = strip(m[2]); if (rx.test(t) || /legal|licen|terms|nutzung|impressum|mentions|aviso|condi|open-?data|rechtlich|datenschutz|copyright|about/i.test(m[1])) lines.push(`  ${t.slice(0, 70)} → ${m[1].slice(0, 200)}`); }
    } else {
      const seen = new Set();
      for (const s of text(html).split(/(?<=[.!?。])\s+|\s{3,}/)) { if (!rx.test(s) || seen.has(s)) continue; seen.add(s); lines.push(`  · ${s.length > 420 ? `${s.slice(0, 420)}…` : s}`); if (seen.size >= Number(args.max ?? 14)) break; }
    }
    out[i] = [...new Set(lines)].join('\n');
  }, 8);
  console.log(out.join('\n'));
}
export { get as page, text as pageText };

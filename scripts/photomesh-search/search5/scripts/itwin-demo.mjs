#!/usr/bin/env node
// List the reality data visible to Bentley's public iTwin.js demo account and probe each 3D one.
// The token comes from https://connect-itwinjscodesandbox.bentley.com/api/userToken, the anonymous endpoint Bentley's
// own public samples (iTwin/appui storybook, presentation-rules-editor) call. It is short-lived; never written out.
// Usage: node itwin-demo.mjs <out.jsonl>
import { writeFileSync } from "node:fs";
const out = process.argv[2] || "itwin-demo.jsonl";
const tok = await (await fetch("https://connect-itwinjscodesandbox.bentley.com/api/userToken")).json();
const H = { Authorization: `Bearer ${tok._jwt}`, Accept: "application/vnd.bentley.itwin-platform.v1+json", Prefer: "return=representation" };
export const api = async (p) => { const r = await fetch(p.startsWith("http") ? p : `https://api.bentley.com${p}`, { headers: H, signal: AbortSignal.timeout(30000) }); return { status: r.status, j: r.ok ? await r.json() : await r.text() }; };
const claims = JSON.parse(Buffer.from(tok._jwt.split(".")[1], "base64url"));
console.error("token exp", tok._expiresAt, "scopes", claims.scope?.join?.(" ") || claims.scope, "aud", claims.aud);
const rows = [];
let it = await api("/itwins/?$top=1000"); console.error("itwins", it.status, typeof it.j === "string" ? it.j.slice(0, 200) : it.j.iTwins?.length);
const itwins = it.j.iTwins || [];
let rd = await api("/reality-management/reality-data/?$top=500"); console.error("reality-data (no itwin)", rd.status, typeof rd.j === "string" ? rd.j.slice(0, 200) : rd.j.realityData?.length);
for (const t of itwins) {
  const r = await api(`/reality-management/reality-data/?iTwinId=${t.id}&$top=500`);
  const list = r.j.realityData || [];
  console.error(t.displayName, t.id, "rd", r.status, list.length);
  for (const d of list) rows.push(JSON.stringify({ itwin: t.displayName, iTwinId: t.id, ...d }));
}
writeFileSync(out, rows.join("\n") + "\n");

/**
 * Tile raw input — a top-level tab, next to Stream live and Export (which take sources that are tiled already).
 *
 * Its own input field holds RAW input, a file or a folder (or a PostgreSQL address): a point cloud (LAS, LAZ, E57,
 * PTX, a point PLY), a mesh (OBJ, FBX, glTF, an OSGB folder…) or Gaussian splats (PLY, SPZ, SOG, .splat, .ksplat),
 * not a tiled source. The dataset of the Stream live and Export tabs is another field: only "Stream it" writes to it. This
 * card picks a third-party tiler for the input, shows that tool's own options, runs it in a subprocess with its output and
 * Cancel, and opens what it wrote: a COPC, a Potree folder, a streamed SOG, a RAD, a Nexus file or a .3tz archive goes
 * to the Stream live tab; a 3D Tiles tileset folder is finished already and is previewed as is, served by the tile-server.
 *
 * Which tools take the input is the server's answer (`GET /tilers?input=`): it looks at the path, so a folder is
 * matched by what it holds and a PLY by its header (points, a mesh or splats).
 *
 * The tools, their options and where each is on this machine come from the tile-server (`GET /tilers`, which reads
 * packages/tilers). The run goes through the main process's CLI runner (runCli RPC, src/bun/cli-runner.ts), exactly
 * the command shown under "Equivalent CLI": `node packages/tilers/cli.js run <tool> <input> <outDir> …`. A tool that
 * publishes a binary and is not installed is downloaded first, from its authors' release page, and checked against a
 * pinned SHA-256; that only happens after the button says so.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ChevronRightIcon, StarIcon } from 'lucide-react';
import { Combobox, ComboboxCollection, ComboboxContent, ComboboxEmpty, ComboboxGroup, ComboboxItem, ComboboxLabel, ComboboxList, ComboboxSearch, ComboboxTrigger } from '@/components/ui/combobox';
import { cn } from '@/lib/utils';
import type { AppModel } from './App';
import { Card, CardTitle } from './components/Card';
import { CrsCombo, type CrsKind } from './components/CrsCombo';
import { crsKind, proj4ForCode } from '../../../../packages/core/epsg.js';
import { Slider } from '@/components/ui/slider';
import { Actions, Advanced, Check, Chip, Choice, Code, CopyButton, Field, FieldLabel, Info, LogFold, MultiCombo, Result, StepProgress, TextInput, Tip, UrlBar, type Kind, type Message } from './components/bits';
import { tilerProgress, type TilerProgress } from './urls';
import { PreviewControl } from './StreamTab';
import { base, openExternal, pickDataset, pickerAvailable, pickerRpc } from './host';

interface ToolOption {
  key: string; label: string; type: 'int' | 'number' | 'bool' | 'enum' | 'text' | 'crs' | 'file';
  /** A file option (a second input, Roofer's footprints): the extensions it takes; `required`: a run needs it. */
  accept?: string[]; required?: boolean;
  values?: string[]; default: string | number | boolean; min?: number; max?: number; advanced?: boolean; help: string; placeholder?: string;
  /** A text option that is a list of names (attributes to keep): the known ones, and what joins them. */
  choices?: string[]; sep?: string;
  /** A CRS option: the kinds the tool reads, and how an EPSG code reaches it (packages/tilers/index.js resolveCrs). */
  accepts?: CrsKind[]; emit?: 'epsg' | 'code' | 'proj4';
  /** A thread count: one value for every tool, set with a slider up to this machine's threads. */
  threads?: boolean;
}
interface Tool {
  id: string; name: string; kind: 'pointcloud' | 'mesh' | 'vector' | 'splat' | 'buildings'; favorite: boolean; summary: string; homepage: string; licence: string;
  /** Offered only when its switch is on in Settings → Beta features. */
  beta?: boolean;
  inputs: string[]; dir: boolean | 'only'; ply: string | null;
  output: { format: string; label: string };
  delivery: 'bundled' | 'download' | 'uv' | 'cargo' | 'detect'; version: string | null; downloadable: boolean; downloadBytes: number | null;
  options: ToolOption[];
  /** `missing`: what a download would fetch (the tool, the runtime it needs); `downloadBytes`: their size. */
  found: { status: 'ready' | 'missing'; source: string | null; hint: string | null; path: string | null; missing: string[]; downloadable: boolean; downloadBytes: number };
}
/** GET /tilers/command: the tool's own command line, one line per step (packages/tilers/index.js nativeCommand). */
interface NativeCommand { lines?: string[]; env?: string[]; notes?: string[]; error?: string }
interface InputInfo { exists: boolean; dir: boolean; ext: string; exts: string[]; ply: 'points' | 'splats' | 'mesh' | null; db?: boolean }
interface TilerResult { tool: string; kind?: string; format: string; output: string; outDir: string; seconds: number }
const KINDS: Record<Tool['kind'], string> = { pointcloud: 'Point cloud', mesh: 'Mesh', splat: 'Splats', vector: 'Vector features', buildings: 'Buildings' };
/** The mesh formats most models come in: a mesh or vector tool that reads none of them says what it does read ("OSGB only"). */
const COMMON_MESH = new Set(['obj', 'glb', 'gltf', 'fbx', 'ply']);
const FORMAT_NAMES: Record<string, string> = { osgb: 'OSGB', shp: 'Shapefile', postgres: 'PostGIS', geojson: 'GeoJSON', gpkg: 'GeoPackage' };
const onlyFor = (t: Tool) => ((t.kind === 'mesh' || t.kind === 'vector') && !t.inputs.some((e) => COMMON_MESH.has(e))
  ? `${t.inputs.map((e) => FORMAT_NAMES[e] ?? e.toUpperCase()).join(', ')} only` : null);
const OnlyChip = ({ t }: { t: Tool }) => { const o = onlyFor(t); return o ? <span data-only className="flex-none rounded border border-border px-1 text-[10px] leading-4 text-muted-foreground">{o}</span> : null; };
const TILER_GROUPS: Record<Tool['kind'], string> = { pointcloud: 'Point cloud tilers', mesh: 'Mesh tilers', splat: 'Splat tilers', vector: 'Vector feature tilers', buildings: 'Buildings from a point cloud (beta)' };
const BetaChip = ({ t }: { t: Tool }) => (t.beta ? <span data-beta className="flex-none rounded border border-border px-1 text-[10px] leading-4 text-muted-foreground">Beta</span> : null);
const PLY: Record<string, string> = { points: 'a point cloud', splats: 'Gaussian splats', mesh: 'a mesh' };
/** The folder's key in /tilers/files/<key>/…: its path, UTF-8, base64url (tilers-live.js `outputKey`). */
const outputKey = (dir: string) => btoa(String.fromCharCode(...new TextEncoder().encode(dir))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const TILER_CLI = 'packages/tilers/cli.js';
const extOf = (src: string) => (/\.copc\.laz$/i.test(src) ? 'copc.laz' : (src.split(/[\\/]/).pop() ?? '').split('.').pop()?.toLowerCase() ?? '');
const nameOf = (p: string) => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() ?? p;
const quote = (a: string) => (/[\s"]/.test(a) ? `"${a}"` : a);
/** Where a run writes unless told otherwise: a folder next to the input, named after it and the tool. */
/** A group's name in the tool list: an entry of the list itself, so the arrow keys reach it and Enter or Space folds it. */
type GroupHead = { head: true; id: string; name: string; count: number; open: boolean; locked: boolean; none: boolean };
type ToolEntry = Tool | GroupHead;
const isHead = (t: ToolEntry | null | undefined): t is GroupHead => !!t && 'head' in t;
const toolLabel = (t: Tool) => `${t.name} ${t.output.label} ${KINDS[t.kind]} ${onlyFor(t) ?? ''}`;
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** The search of the tool list: every word typed is in the tool's label. */
const matches = (t: Tool, q: string) => { const l = fold(toolLabel(t)); return fold(q).split(/\s+/).filter(Boolean).every((w) => l.includes(w)); };

function defaultOutDir(src: string, toolId: string): string {
  if (!src || /^[a-z][a-z0-9+.-]*:\/\//i.test(src)) return '';
  const clean = src.replace(/[\\/]+$/, ''), cut = Math.max(clean.lastIndexOf('\\'), clean.lastIndexOf('/'));
  if (cut < 0) return '';
  const stem = clean.slice(cut + 1).replace(/\.(copc\.laz|compressed\.ply|[a-z0-9]+)$/i, '');
  return `${clean.slice(0, cut + 1)}${stem}-${toolId}`;
}
const SOURCES: Record<string, string> = { bundled: 'ships with this app', downloaded: 'downloaded by this app', built: 'built from source by this app', path: 'found on PATH', qgis: 'found in a QGIS install', pixi: 'found in pixi', env: 'set by an environment variable' };

const THREADS_KEY = '3dtiled-desktop-tiler-threads';
/** The tool groups folded in the tool list, by name (a JSON array), kept per machine. */
const FOLDED_KEY = '3dtiled-desktop-tiler-folded-groups';
/** The shared thread count in a tool's values, within the tool's range ('' leaves a tool's own default). */
function withThreads(tool: Tool | null, values: Record<string, string | boolean>, threads: string | undefined) {
  if (!tool || threads === undefined) return values;
  const out = { ...values };
  for (const o of tool.options) if (o.threads) out[o.key] = threads === '' ? '' : String(Math.min(o.max ?? Infinity, Math.max(o.min ?? 1, Number(threads))));
  return out;
}
/** What a number field lets through as it is typed: digits, a minus where its range goes below zero, one point in a decimal. */
const typable = (o: ToolOption, t: string) => new RegExp(`^${(o.min ?? 0) < 0 ? '-?' : ''}\\d*${o.type === 'number' ? '(\\.\\d*)?' : ''}$`).test(t);

/** The input CRS, one value for every tool (an output CRS, py3dtiles' srsOut, stays the tool's own). */
const sharedCrs = (o: ToolOption) => o.type === 'crs' && !/out$/i.test(o.key);

/**
 * An EPSG code as the tool reads it, as packages/tilers resolves it (`emit`): EPSG:2154, 2154, or the proj4 string for a
 * tool that reads only proj4 (PotreeConverter 1.7), so that the command shown is what the tool gets. A code without a
 * bundled proj4 stays as typed, and the run says so.
 */
function crsArg(o: ToolOption, v: string): string {
  if (crsKind(v) !== 'epsg') return v;
  const code = v.replace(/^epsg:/i, '');
  return o.emit === 'code' ? code : o.emit === 'proj4' ? proj4ForCode(code) ?? v : `EPSG:${code}`;
}

/** The arguments of a run: only the options that differ from the tool's defaults, so the command stays short. */
export function tilerArgs(tool: Tool, input: string, outDir: string, values: Record<string, string | boolean>, install: boolean): string[] {
  const args = [TILER_CLI, 'run', tool.id, input, outDir];
  for (const o of tool.options) {
    const v = values[o.key];
    if (v === undefined || v === '' || String(v) === String(o.default)) continue;
    args.push(`--${o.key}`, o.type === 'crs' ? crsArg(o, String(v).trim()) : String(v));
  }
  if (install) args.push('--install');
  return args;
}

// What the tools read (packages/tilers/tools.js), grouped for the Windows dialog's type list (`label=ext,ext;…`).
const RAW_FILE_TYPES = [
  'Raw input=las,laz,e57,ply,ptx,pts,pcd,bpf,xyz,csv,txt,obj,fbx,3ds,gltf,glb,stl,dae,ifc,3mf,x3d,gml,kml,shp,geojson,gpkg,spz,sog,splat,ksplat,lcc',
  'Point clouds=las,laz,e57,ply,ptx,pts,pcd,bpf,xyz,csv,txt',
  'Meshes and vectors=obj,fbx,3ds,gltf,glb,ply,stl,dae,ifc,3mf,x3d,gml,kml,shp,geojson,gpkg',
  'Gaussian splats=ply,spz,sog,splat,ksplat,lcc',
].join(';');

export function TilerCard({ app, onStream }: { app: AppModel; onStream: () => void }) {
  const { patchForm } = app;
  const [input, setInput] = useState('');
  const src = input.trim();
  const [allTools, setTools] = useState<Tool[] | null>(null);
  // a beta tool (Roofer) is offered only once Settings → Beta features switches it on
  const tools = useMemo(() => allTools && allTools.filter((t) => !t.beta || app.betaRoofer), [allTools, app.betaRoofer]);
  const [unavailable, setUnavailable] = useState('');
  const [toolId, setToolId] = useState('');
  const [values, setValues] = useState<Record<string, Record<string, string | boolean>>>({});
  const [crs, setCrs] = useState('');
  const [outDir, setOutDir] = useState('');
  const [status, setStatus] = useState<Message | null>(null);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<string[] | null>(null);
  const [progress, setProgress] = useState<TilerProgress | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [result, setResult] = useState<TilerResult | null>(null);
  const [info, setInfo] = useState<{ src: string; input: InputInfo; ids: string[] } | null>(null);
  const say = (msg: string, kind: Kind = 'info') => setStatus({ msg, kind });
  // One thread count for every tool (undefined: each tool's default; '': the tool decides), kept for the next time.
  const [threads, setThreadsState] = useState<string | undefined>(() => { try { return localStorage.getItem(THREADS_KEY) ?? undefined; } catch { return undefined; } });
  const setThreads = (t: string) => { setThreadsState(t); try { localStorage.setItem(THREADS_KEY, t); } catch { /* this session only */ } };
  // The tool list's groups fold by a click on their name; the fold is kept for the next time.
  const [folded, setFolded] = useState<string[]>(() => { try { const f = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]'); return Array.isArray(f) ? f : []; } catch { return []; } });
  const toggleGroup = (g: string) => setFolded((f) => {
    const next = f.includes(g) ? f.filter((x) => x !== g) : [...f, g];
    try { localStorage.setItem(FOLDED_KEY, JSON.stringify(next)); } catch { /* this session only */ }
    return next;
  });
  // the groups with no tool for this input start folded, whatever was kept: those opened all the same, until the next input
  const [opened, setOpened] = useState<string[]>([]);
  const toggleNone = (g: string) => setOpened((o) => (o.includes(g) ? o.filter((x) => x !== g) : [...o, g]));
  const [toolQuery, setToolQuery] = useState('');
  const [cores, setCores] = useState(() => navigator.hardwareConcurrency || 8);
  useEffect(() => { pickerRpc?.request.machineInfo({}).then((m) => m?.threads && setCores(m.threads)).catch(() => {}); }, []);

  const jobId = useRef<string | null>(null);
  const logEl = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  const host = pickerAvailable();

  async function loadTools() {
    if (!base) return setUnavailable('The tile-server is not running.');
    try {
      const r = await fetch(`${base}/tilers`);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return setUnavailable(j.error || `HTTP ${r.status}`);
      setTools(j.tools); setUnavailable('');
    } catch (e) { setUnavailable(`Could not read the tools: ${e}`); }
  }
  useEffect(() => { void loadTools(); }, []);

  // Another input starts afresh: the options typed for the last one (its CRS, where it goes on the globe) are not
  // this one's, and the result shown is not its result. A run in progress keeps its output.
  const lastSrc = useRef(src);
  useEffect(() => {
    if (lastSrc.current === src) return;
    lastSrc.current = src;
    setValues({}); setCrs(''); setOpened([]);
    if (!jobId.current) { setResult(null); setStatus(null); setLog(null); setProgress(null); }
  }, [src]);

  // What the path is, asked of the server a moment after the field stops changing: it can look at the disk.
  useEffect(() => {
    if (!base || !src) return setInfo(null);
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const j = await (await fetch(`${base}/tilers?input=${encodeURIComponent(src)}`)).json();
        if (!stale && j.input) setInfo({ src, input: j.input, ids: j.for ?? [] });
      } catch { /* the extension decides, below */ }
    }, 250);
    return () => { stale = true; clearTimeout(timer); };
  }, [src]);

  // The tools that take this input: the server's answer once it is in, the extension meanwhile. Offered first: a
  // favourite (starred, two or three per kind) that is on this machine already, then any tool that is, so that nothing is
  // downloaded unless the user picks a tool that needs it.
  const ext = extOf(src);
  const known = info?.src === src ? info : null;
  const fitting = useMemo(() => (tools ?? []).filter((t) => (known ? known.ids.includes(t.id) : t.dir !== 'only' && t.inputs.includes(ext)))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite)), [tools, ext, known]);
  // Every tool is listed. With an input, one that takes it is chosen for you, and those that do not are greyed out, below
  // the others. Without, none is chosen: all are there to look at.
  const fits = useMemo(() => new Set(fitting.map((t) => t.id)), [fitting]);
  const barred = (t: Tool) => !!src && !fits.has(t.id);
  const offered = useMemo(() => (src ? fitting : tools ?? []), [src, fitting, tools]);
  const ready = (t: Tool) => t.found.status === 'ready';
  const tool = offered.find((t) => t.id === toolId) ?? (src ? fitting.find((t) => t.favorite && ready(t)) ?? fitting.find(ready) ?? fitting[0] : null) ?? null;
  const groups = useMemo(() => (Object.keys(TILER_GROUPS) as Tool['kind'][])
    .map((k) => ({ value: TILER_GROUPS[k], tools: (tools ?? []).filter((t) => t.kind === k)
      .sort((a, b) => Number(fits.has(b.id)) - Number(fits.has(a.id)) || Number(b.favorite) - Number(a.favorite)) })).filter((g) => g.tools.length), [tools, fits]);
  // What the list shows: each group starts with its name, an entry that folds it (the chosen tool's group stays open).
  // A search shows the matching tools of every group, without the names.
  const chosenGroup = tool ? TILER_GROUPS[tool.kind] : null;
  const shownGroups = useMemo(() => groups.map((g): { value: string; items: ToolEntry[] } => {
    if (toolQuery.trim()) return { value: g.value, items: g.tools.filter((t) => matches(t, toolQuery)) };
    const none = !!src && !g.tools.some((t) => fits.has(t.id));
    const locked = g.value === chosenGroup, open = locked || (none ? opened.includes(g.value) : !folded.includes(g.value));
    const head: GroupHead = { head: true, id: `group:${g.value}`, name: g.value, count: g.tools.length, open, locked, none };
    return { value: g.value, items: [head, ...(open ? g.tools : [])] };
  }).filter((g) => g.items.length), [groups, folded, opened, src, fits, chosenGroup, toolQuery]);
  const toggle = (g: GroupHead) => { if (!g.locked) (g.none ? toggleNone : toggleGroup)(g.name); };
  const highlighted = useRef<ToolEntry | undefined>(undefined);
  useEffect(() => { if (tool && tool.id !== toolId) setToolId(tool.id); }, [tool, toolId]);
  const vals = { ...withThreads(tool, (tool && values[tool.id]) || {}, threads) };
  // the input CRS follows from tool to tool: EPSG:2154 typed for untwine is still there for PotreeConverter 1.7
  for (const o of tool?.options ?? []) if (sharedCrs(o) && crs) vals[o.key] = crs;
  const setVal = (key: string, v: string | boolean) => {
    const o = tool?.options.find((x) => x.key === key);
    if (!tool || !o) return;
    if (o.threads) return setThreads(String(v));
    if (sharedCrs(o)) return setCrs(String(v));
    setValues((all) => ({ ...all, [tool.id]: { ...(all[tool.id] ?? {}), [key]: v } }));
  };

  useLayoutEffect(() => { const el = logEl.current; if (el && follow.current) el.scrollTop = el.scrollHeight; }, [log]);

  const missing = tool?.found.status === 'missing';
  const willDownload = !!tool && missing && tool.found.downloadable;
  const blocked = !!tool && missing && !tool.found.downloadable;
  const isTileset = result?.format === '3dtiles';
  const tilesetUrl = result && isTileset && base ? `${base}/tilers/files/${outputKey(result.outDir)}/tileset.json` : '';
  const what = known?.input.db ? (known.input.exists ? 'a PostgreSQL database' : 'a PostgreSQL address that is not complete (postgresql://user@host:5432/database)')
    : known?.input.dir ? `a folder holding ${known.input.exts.slice(0, 6).map((e) => `.${e}`).join(', ') || 'no file'}` : `a .${ext || '?'} file${known?.input.ply ? ` holding ${PLY[known.input.ply]}` : ''}`;
  // the folder typed, or one next to the input
  const out = outDir.trim() || (tool ? defaultOutDir(src, tool.id) : '');
  const args = tool && src && out ? tilerArgs(tool, src, out, vals, willDownload) : null;
  const cliText = args ? `node ${args.map(quote).join(' ')}` : '';

  // The tool's own command line, as the tile-server plans it from the same options: what the run starts, step by step.
  const asked = useMemo(() => {
    if (!args || !tool) return '';
    const q = new URLSearchParams({ tool: tool.id, input: args[3], out: args[4] }), rest = args.slice(5).filter((a) => a !== '--install');
    for (let i = 0; i + 1 < rest.length; i += 2) q.set(`opt.${rest[i].slice(2)}`, rest[i + 1]);
    return q.toString().replace(/\+/g, '%20');      // the tile-server reads a + in a query as a plus (a file name may hold one)
  }, [args?.join('\0'), tool?.id]);
  const [native, setNative] = useState<NativeCommand | null>(null);
  useEffect(() => {
    if (!base || !asked) return setNative(null);
    let stale = false;
    const timer = setTimeout(async () => {
      try { const j = await (await fetch(`${base}/tilers/command?${asked}`)).json(); if (!stale) setNative(j); } catch { if (!stale) setNative(null); }
    }, 250);
    return () => { stale = true; clearTimeout(timer); };
  }, [asked, tool?.found.status]);
  const nativeText = native?.lines?.join('\n') ?? '';
  const nativeNote = [native?.env?.length ? `This app also sets ${native.env.join(', ')} for it.` : '', /^"/m.test(nativeText) ? 'In PowerShell, put & before a program in quotes.' : ''].filter(Boolean).join(' ');

  async function browseIn(directory: boolean) {
    const picked = await pickDataset({ directory, allowedFileTypes: directory ? '*' : RAW_FILE_TYPES }).catch((e) => { say(`File picker failed: ${e}`, 'err'); return []; });
    if (picked?.[0]) setInput(picked[0]);
  }

  async function browseOption(o: ToolOption) {
    const types = o.accept?.length ? `${o.label}=${o.accept.join(',')}` : '*';
    const picked = await pickDataset({ directory: false, allowedFileTypes: types }).catch((e: unknown) => { say(`File picker failed: ${e}`, 'err'); return []; });
    if (picked?.[0]) setVal(o.key, picked[0]);
  }

  async function browseOut() {
    if (!host) return say('The native picker needs the desktop app: type a folder path instead.', 'err');
    const picked = await pickDataset({ directory: true, allowedFileTypes: '*' }).catch(() => []);
    if (picked?.[0]) setOutDir(picked[0]);
  }

  async function start() {
    if (!src) return say('Enter the raw file above first.', 'err');
    if (!tool) return say(`No tool takes ${what}. Tiled sources (COPC, Potree, SOG…) go to the Stream live or Export tab.`, 'err');
    if (blocked) return say(`${tool.name} is not on this machine: ${tool.found.hint}`, 'err');
    const need = tool.options.find((o) => o.required && !String(vals[o.key] ?? '').trim());
    if (need) return say(`${need.label}: ${need.type === 'file' ? 'pick a file' : 'fill it in'} first.`, 'err');
    if (!out) return say('Pick an empty output folder.', 'err');
    if (!host || !pickerRpc) return say('Running a tiler needs the desktop app. The command below does the same from a terminal.', 'err');
    try {
      const { id } = await pickerRpc.request.runCli({ args: args! });
      jobId.current = id;
    } catch (e) { return say(`Could not start: ${e instanceof Error ? e.message : e}`, 'err'); }
    follow.current = true;
    setResult(null); setLog([]); setProgress(null); setLogOpen(true); setRunning(true);
    say(willDownload ? `Downloading ${tool.found.missing.join(' and ') || tool.name}…` : `Starting ${tool.name}…`);
    void poll();
  }

  /**
   * Tiny synthetic inputs to try the tools on (packages/tilers/samples.js): a LAS, a splat PLY and a textured OBJ,
   * written into a `3dtiled-samples` folder of the picked one. The LAS becomes the input.
   */
  async function makeSamples() {
    if (!host || !pickerRpc) return say('Writing the samples needs the desktop app: node packages/tilers/cli.js samples <folder> does the same.', 'err');
    const picked = await pickDataset({ directory: true, allowedFileTypes: '*' }).catch(() => []);
    if (!picked?.[0]) return;
    const dir = `${picked[0].replace(/[\\/]+$/, '')}${picked[0].includes('\\') ? '\\' : '/'}3dtiled-samples`;
    try {
      const { id } = await pickerRpc.request.runCli({ args: [TILER_CLI, 'samples', dir] });
      for (;;) {
        const st = await pickerRpc.request.cliStatus({ id });
        if (!st) return say('The job is gone.', 'err');
        if (st.state === 'running') { await new Promise((r) => setTimeout(r, 200)); continue; }
        const line = st.tail.find((l) => l.startsWith('TILER_SAMPLES '));
        if (st.state !== 'done' || !line) return say(`Could not write the samples: ${st.tail[st.tail.length - 1] ?? ''}`, 'err');
        const { files } = JSON.parse(line.slice('TILER_SAMPLES '.length)) as { files: string[] };
        lastSrc.current = files[0]!;                    // this change of input is ours: keep the message below
        setInput(files[0]!);
        return say(`Samples written to ${dir}: points.las (set as the input; its CRS is EPSG:32631), splats.ply, and the same terrain as mesh/mesh.obj, mesh.glb and mesh.ply.`, 'ok');
      }
    } catch (e) { say(`Could not write the samples: ${e instanceof Error ? e.message : e}`, 'err'); }
  }

  async function cancel() {
    if (jobId.current) await pickerRpc?.request.cancelCli({ id: jobId.current }).catch(() => false);
  }

  async function poll() {
    const id = jobId.current;
    if (!id || !pickerRpc) return;
    let st: Awaited<ReturnType<typeof pickerRpc.request.cliStatus>>;
    try { st = await pickerRpc.request.cliStatus({ id }); }
    catch { setTimeout(poll, 1000); return; }
    if (!st) { jobId.current = null; setRunning(false); return say('The job is gone (was the app restarted?).', 'err'); }
    const el = logEl.current;
    follow.current = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 24;
    // without the colour codes some tools write even when their output is not a terminal
    const clean = st.tail.filter((l) => !l.startsWith('TILER_RESULT ')).map((l) => l.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, ''));
    // the step bar and its count (Roofer's buildings), read from the output and kept out of the log shown
    const prog = tilerProgress(clean);
    const shown = clean.filter((l) => !l.startsWith('TILER_PROGRESS '));
    setLog(shown);
    const out = shown.filter((l) => !l.startsWith('[desktop]') && !l.startsWith('$ '));
    const last = out[out.length - 1]?.trim() ?? '';
    const secs = (((st.endedAt ?? Date.now()) - st.startedAt) / 1000).toFixed(st.endedAt ? 1 : 0);
    if (st.state === 'running') {
      setProgress(prog);
      const count = prog?.done != null ? `${prog.done}${prog.total ? ` of ${prog.total}` : ''} ${prog.unit ?? ''}${prog.rate ? `, ${prog.rate} a second` : ''}` : '';
      say(`${secs} s: ${count || last.slice(0, 160) || 'running…'}`); setTimeout(poll, 500); return;
    }
    setProgress(prog && st.state === 'done' ? { step: null, steps: prog.steps } : prog);
    jobId.current = null;
    setRunning(false);
    void loadTools();                                   // a downloaded tool is installed now
    if (st.state === 'done') {
      const line = st.tail.find((l) => l.startsWith('TILER_RESULT '));
      let r: TilerResult | null = null;
      try { r = line ? JSON.parse(line.slice('TILER_RESULT '.length)) : null; } catch { /* reported below */ }
      if (!r) return say(`Finished in ${secs} s, but the result line is missing: see the output.`, 'err');
      setResult(r);
      say(`Done in ${secs} s: ${r.output}`, 'ok');
    } else if (st.state === 'cancelled') {
      say(`Cancelled after ${secs} s. The folder may hold partial files.`, 'err');
    } else {
      say(`${tool?.name ?? 'The tool'} failed (exit code ${st.exitCode ?? '?'})${last ? `: ${last.slice(0, 200)}` : ''}. See the output below.`, 'err');
      setLogOpen(true);
    }
  }

  /** What the tiler wrote becomes the dataset, and the Stream live tab opens. */
  function streamIt() {
    if (!result) return;
    // A file on disk streams as a URL does: the server reads it by ranges, and nothing is converted ahead (cache=none).
    // A .3tz archive has no live adapter: it goes through the converter-backed route, unpacked once to the local cache.
    // the formats the dataset form lists by name; the others (a .3tz archive, a Nexus file) are found by their extension
    const live = ['copc', 'potree', 'vpc', 'sog', 'rad', 'nexus'].includes(result.format);
    patchForm({ src: result.output, format: ['copc', 'potree', 'vpc', 'sog', 'rad'].includes(result.format) ? result.format : '', cache: live ? 'none' : 'full' });
    onStream();
    app.say(live ? `Now streaming ${result.output}: tiles are built from the file as they are asked for.` : `Now streaming ${result.output}. The first load converts it to the local cache.`, 'ok');
  }
  /** A 3D Tiles tileset is finished: nothing to convert, it is served from its folder and shown. */
  function preview(renderer: 'cesium' | '3dtrjs') {
    if (!result || !tilesetUrl) return;
    const kind = result.kind ?? tool?.kind ?? 'mesh';
    app.previewIn(renderer, tilesetUrl, kind === 'vector' || kind === 'buildings' ? 'mesh' : kind, nameOf(result.outDir));
  }
  async function openFolder() {
    if (!result) return;
    if (host) await pickerRpc!.request.openFolder({ path: result.outDir }).catch(() => {});
    else say(result.outDir, 'info');
  }

  // A field shows the value a run will use, the tool's default included: an empty box reads as "nothing set".
  const field = (o: ToolOption) => {
    const v = vals[o.key];
    if (o.type === 'bool') return <Check key={o.key} id={`tiler-${o.key}`} checked={v === undefined ? Boolean(o.default) : Boolean(v)} onChange={(c) => setVal(o.key, c)} title={o.help}>{o.label}</Check>;
    if (o.type === 'enum') return (
      <Field key={o.key} label={o.label} info={o.help}>
        <Choice id={`tiler-${o.key}`} value={String(v ?? o.default)} onChange={(c) => setVal(o.key, c)} options={(o.values ?? []).map((x) => ({ value: x, label: x }))} />
      </Field>
    );
    // a list of names: chips to pick, and a pasted or typed list is taken as it is
    if (o.type === 'text' && o.choices) return (
      <Field key={o.key} label={o.label} info={o.help}>
        <MultiCombo id={`tiler-${o.key}`} value={String(v ?? '')} onChange={(c) => setVal(o.key, c)} choices={o.choices} sep={o.sep} placeholder={o.placeholder} />
      </Field>
    );
    if (o.type === 'crs') return (
      <Field key={o.key} label={o.label} info={o.help}>
        <CrsCombo id={`tiler-${o.key}`} value={String(v ?? o.default)} onChange={(c) => setVal(o.key, c)} accepts={o.accepts} emit={o.emit} placeholder={o.placeholder} disabled={running} />
      </Field>
    );
    // a thread count: a slider from the tool's minimum (or "Auto", the tool's own choice, when it has no default) to this machine's threads
    if (o.threads) {
      const auto = o.default === '', lo = o.min ?? 1, min = auto ? lo - 1 : lo;
      const max = Math.max(min + 1, Math.min(o.max ?? cores, cores));
      const at = v === undefined || (v === '' && !auto) ? (auto ? min : Number(o.default)) : v === '' ? min : Math.min(max, Math.max(lo, Number(v)));
      const step = Math.ceil((max - min + 1) / 24);
      const ticks = Array.from({ length: max - min + 1 }, (_, i) => min + i).filter((t) => (t - min) % step === 0 || t === max);
      return (
        <Field key={o.key} label={o.label} info={o.help}>
          <div className="flex h-9 items-center gap-3">
            <Slider id={`tiler-${o.key}`} aria-label={o.label} min={min} max={max} step={1} value={at} ticks={ticks} disabled={running}
              onValueChange={(n) => setVal(o.key, auto && n === min ? '' : String(n))} className="min-w-0 flex-1" />
            <span data-threads={auto && at === min ? '' : at} className="w-24 flex-none text-right text-xs tabular-nums">
              {auto && at === min ? 'Auto' : `${at} of ${cores}`}
              {String(at) === String(o.default) && <span className="text-muted-foreground"> · default</span>}
            </span>
          </div>
        </Field>
      );
    }
    // a second input file: a path, typed or picked
    if (o.type === 'file') return (
      <Field key={o.key} label={o.label} info={o.help} className="col-span-2 max-sm:col-span-1">
        <UrlBar>
          <TextInput id={`tiler-${o.key}`} value={String(v ?? '')} onChange={(e) => setVal(o.key, e.target.value)} placeholder={o.placeholder} disabled={running} className="flex-1" />
          {host && <Button id={`tiler-${o.key}-browse`} disabled={running} onClick={() => browseOption(o)}>File…</Button>}
        </UrlBar>
      </Field>
    );
    const numeric = o.type === 'int' || o.type === 'number';
    return (
      <Field key={o.key} label={o.label} info={o.help}>
        <TextInput id={`tiler-${o.key}`} value={String(v ?? (o.type === 'text' ? '' : o.default))} inputMode={numeric ? (o.type === 'int' ? 'numeric' : 'decimal') : undefined}
          onChange={(e) => { if (!numeric || typable(o, e.target.value)) setVal(o.key, e.target.value); }} placeholder={o.placeholder ?? String(o.default)} />
      </Field>
    );
  };
  const basic = tool?.options.filter((o) => !o.advanced) ?? [], advanced = tool?.options.filter((o) => o.advanced) ?? [];
  const grid = (list: ToolOption[]) => (
    <>
      <div className="mt-3 grid grid-cols-2 items-start gap-3 max-sm:grid-cols-1">{list.filter((o) => o.type !== 'bool').map(field)}</div>
      {list.some((o) => o.type === 'bool') && <div className="mt-1 flex flex-wrap items-center gap-x-4">{list.filter((o) => o.type === 'bool').map(field)}</div>}
    </>
  );
  const state = (t: Tool) => (t.found.status === 'ready' ? 'Ready' : t.found.downloadable ? `Download, ${(t.found.downloadBytes / 1e6).toFixed(0)} MB` : 'Not installed');
  const stateClass = (t: Tool) => (t.found.status === 'ready' ? 'text-muted-foreground' : t.found.downloadable ? 'text-foreground' : 'text-warning');
  /** What a greyed-out tool reads instead. */
  const reads = (t: Tool) => {
    const kinds = t.ply && ext === 'ply' && t.inputs.includes('ply') ? [`${t.ply} .ply`] : t.inputs.map((e) => (e === 'postgres' ? 'PostGIS' : `.${e}`));
    return `Reads ${kinds.slice(0, 3).join(' ')}${kinds.length > 3 ? '…' : ''}${t.dir === 'only' ? ' in a folder' : ''}`;
  };
  const accepted = (k: Tool['kind']) => [...new Set((tools ?? []).filter((t) => t.kind === k).flatMap((t) => t.inputs))].filter((e) => e !== 'postgres').map((e) => `.${e}`).join(' ');

  return (
    <Card id="tiler-card">
      <div className="mb-3 flex items-center gap-1.5">
        <CardTitle>Tile raw input</CardTitle>
        <Info label="About tiling">
          <p className="m-0">For a point cloud, a mesh or Gaussian splats that are <strong>not tiled yet</strong>. A third-party tiler runs on this machine, then the result opens here. A source that is tiled already goes to <em>Stream live</em> or <em>Export</em>.</p>
          <p className="m-0">This app writes no tiler: it finds, fetches and runs the official ones. A tool that is not installed is downloaded from its authors' release page and checked against a pinned SHA-256, only after the button says so.</p>
        </Info>
      </div>
      <UrlBar>
        <TextInput id="tiler-src" aria-label="Raw input: a file, a folder, or a PostgreSQL address" value={input} onChange={(e) => setInput(e.target.value)} disabled={running} placeholder={tool?.id === 'roofer' ? 'Classified LiDAR point cloud: a LAS, LAZ or COPC file, or a folder of them' : String.raw`Raw file or folder: C:\data\scan.laz, C:\data\model.obj, postgresql://user@host/db`} className="flex-1" />
        {host && <>
          <Tip text="Pick a raw file: a point cloud, a mesh, vectors or splats"><Button id="tiler-browse-file" disabled={running} onClick={() => browseIn(false)}>File…</Button></Tip>
          <Tip text="Pick a folder of raw files: LAS or LAZ files, an OSGB tree, meshes"><Button id="tiler-browse-dir" disabled={running} onClick={() => browseIn(true)}>Folder…</Button></Tip>
        </>}
      </UrlBar>
      {unavailable && <Result id="tiler-unavailable" message={{ msg: unavailable, kind: 'err' }} />}

      {/* The tool: one searchable list, grouped by what the tool tiles. With an input, the tools that do not take it are greyed out. */}
      {tools && (
        <>
          <div className="mt-3 flex items-center gap-2">
            <FieldLabel>Tool</FieldLabel>
            {src && tool && <Chip id="tiler-input" data-dir={known?.input.dir ? 'true' : 'false'} data-ply={known?.input.ply ?? ''}>Input: {what}{known && !known.input.exists && !known.input.db ? ', not found' : ''}</Chip>}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <Combobox<ToolEntry> items={shownGroups} filteredItems={shownGroups} value={tool} onValueChange={(t) => { if (t && !isHead(t) && !barred(t)) setToolId(t.id); }}
              onInputValueChange={(q) => setToolQuery(q)} onOpenChange={(o) => { if (!o) setToolQuery(''); }}
              onItemHighlighted={(t) => { highlighted.current = t; }}
              itemToStringLabel={(t: ToolEntry) => (isHead(t) ? t.name : toolLabel(t))} isItemEqualToValue={(x: ToolEntry, y: ToolEntry) => x?.id === y?.id} disabled={running || !tools.length}>
              <ComboboxTrigger id="tiler-tool" data-value={tool?.id ?? ''} aria-label="Tool" className="min-w-0 flex-1">
                {tool
                  ? <span className="flex min-w-0 flex-1 items-center gap-2">
                      {tool.favorite && <StarIcon aria-label="Favourite" className="size-3.5 flex-none fill-current text-foreground" />}
                      <span className="truncate font-medium">{tool.name}</span>
                      <span className="truncate text-xs text-muted-foreground">→ {tool.output.label}</span>
                      <OnlyChip t={tool} />
                      <BetaChip t={tool} />
                      <span className={cn('ml-auto flex-none text-xs', stateClass(tool))}>{state(tool)}</span>
                    </span>
                  : <span className="text-muted-foreground">{offered.length ? `Choose one of ${offered.length} tools` : 'No tool takes this input'}</span>}
              </ComboboxTrigger>
              <ComboboxContent>
                <ComboboxSearch id="tiler-tool-search" placeholder="Search: a tool, an output format…"
                  onKeyDown={(e) => {
                    // a group's name is highlighted: Enter or Space folds the group, and the list stays open
                    const h = highlighted.current;
                    if (!isHead(h) || (e.key !== 'Enter' && e.key !== ' ')) return;
                    e.preventDefault();
                    e.preventBaseUIHandler();
                    toggle(h);
                  }} />
                <ComboboxEmpty>{toolQuery.trim() ? 'No tool matches.' : null}</ComboboxEmpty>
                <ComboboxList className="max-h-[min(27rem,calc(var(--available-height)-2.5rem))]">
                  {(group: { value: string; items: ToolEntry[] }) => (
                    <ComboboxGroup key={group.value} items={group.items} aria-label={group.value}>
                      {toolQuery.trim() && <ComboboxLabel>{group.value}</ComboboxLabel>}
                      <ComboboxCollection>
                        {(t: ToolEntry) => isHead(t) ? (
                          <ComboboxItem key={t.id} value={t} data-group={t.name} aria-expanded={t.open} title={t.locked ? 'Holds the chosen tool' : undefined}
                            onClick={(e) => { e.preventBaseUIHandler(); toggle(t); }}
                            className={cn('gap-1 text-xs text-muted-foreground', !t.locked && 'cursor-pointer data-highlighted:text-foreground')}>
                            <ChevronRightIcon aria-hidden className={cn('size-3.5 flex-none transition-transform duration-150', t.open && 'rotate-90', t.locked && 'opacity-40')} />
                            <span className="truncate">{t.name}</span>
                            {t.none ? <span className="ml-auto flex-none">{known?.input.dir || !ext ? 'None for this input' : `None for .${ext}`}</span>
                              : !t.open && <span className="ml-auto flex-none tabular-nums">{t.count}</span>}
                          </ComboboxItem>
                        ) : (
                          <ComboboxItem key={t.id} value={t} data-tool={t.id} data-favorite={t.favorite || undefined} disabled={barred(t)}>
                            {t.favorite ? <StarIcon aria-label="Favourite" className="size-3.5 flex-none fill-current text-foreground" /> : <span className="size-3.5 flex-none" />}
                            <span className="truncate font-medium">{t.name}</span>
                            <span className="truncate text-xs text-muted-foreground">→ {t.output.label}</span>
                            {!barred(t) && <OnlyChip t={t} />}
                            <BetaChip t={t} />
                            {barred(t)
                              ? <span className="ml-auto flex-none text-xs text-muted-foreground">{reads(t)}</span>
                              : <span className={cn('ml-auto flex-none text-xs', stateClass(t))}>{state(t)}</span>}
                          </ComboboxItem>
                        )}
                      </ComboboxCollection>
                    </ComboboxGroup>
                  )}
                </ComboboxList>
              </ComboboxContent>
            </Combobox>
            {tool && (
                <Info label={`About ${tool.name}`}>
                <p className="m-0">{tool.summary}</p>
                <p className="m-0">Takes {tool.inputs.filter((e) => e !== 'postgres').map((e) => `.${e}`).join(' ') || 'a PostgreSQL address'}{tool.dir ? (tool.dir === 'only' ? ' in a folder' : ', or a folder of them') : ''}.</p>
                <p className="m-0"><a href={tool.homepage} onClick={(e) => { e.preventDefault(); openExternal(tool.homepage); }} className="underline">Project page</a>, {tool.licence} licence{tool.version ? `, version ${tool.version}` : ''}.</p>
                <p className="m-0">
                  {tool.found.status === 'ready'
                    ? <>On this machine: {SOURCES[tool.found.source ?? ''] ?? tool.found.source}{tool.found.hint ? ` (${tool.found.hint})` : ''}.</>
                    : tool.found.downloadable
                      ? <><strong>Not installed.</strong> Running it first downloads {tool.found.missing.join(' and ')} ({(tool.found.downloadBytes / 1e6).toFixed(0)} MB){tool.delivery === 'uv'
                          ? <>: uv installs that pinned version from PyPI into a private environment in this app's tools folder, nothing system-wide.</>
                          : tool.delivery === 'cargo'
                          ? <>: its authors publish source only, so the archive is checked against a pinned SHA-256 and compiled once (a few minutes), with this machine's Rust toolchain or one this app fetches for the build and removes afterwards.</>
                          : <> from the authors' release page, checked against a pinned SHA-256 and kept in this app's tools folder.</>}</>
                      : <><strong>Not on this machine:</strong> {tool.found.hint}.</>}
                </p>
              </Info>
            )}
          </div>
        </>
      )}

      {/* Nothing to run yet: what this tab takes. */}
      {tools && !tool && (
        <div id="tiler-none" className="mt-3">
          <Result id="tiler-status-none" message={status} className="mt-0 mb-3" />
          {src && <p className="m-0 mb-3 text-sm">No tool here takes <strong className="font-medium">{what}</strong>.</p>}
          <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {(Object.keys(KINDS) as Tool['kind'][]).filter((k) => accepted(k)).map((k) => <div key={k} id={`tiler-inputs-${k}`} className="contents"><dt className="font-medium text-foreground">{KINDS[k]}</dt><dd className="m-0">{accepted(k)}</dd></div>)}
            {tools.some((t) => t.inputs.includes('postgres')) && <div id="tiler-inputs-db" className="contents"><dt className="font-medium text-foreground">PostGIS table</dt><dd className="m-0">postgresql://user@host:5432/database</dd></div>}
          </dl>
          {!src && host && <Tip text="A LAS, a splat PLY and a textured OBJ, 1.3 MB, written into a folder you pick"><Button id="tiler-samples" size="sm" className="mt-3" onClick={makeSamples}>Write sample files to try</Button></Tip>}
        </div>
      )}

      {tool && (
        <>
          <span id="tiler-found" data-status={tool.found.status} hidden>{state(tool)}</span>

          {basic.length > 0 && grid(basic)}

          <Field label="Output folder" className="mt-3">
            <UrlBar>
              <TextInput id="tiler-out" value={outDir} onChange={(e) => setOutDir(e.target.value)} placeholder={defaultOutDir(src, tool.id) || 'An empty folder: C:\\tiled\\my-scan'} className="flex-1" />
              {host && <Button id="tiler-browse" onClick={browseOut}>Folder…</Button>}
              {running
                ? <Button id="tiler-cancel" variant="outline" onClick={cancel} className="border-destructive/60 text-destructive hover:bg-destructive/10 hover:text-destructive">Cancel</Button>
                : <Button id="tiler-start" variant="default" disabled={blocked} onClick={start}>{willDownload ? 'Download and run' : 'Run'}</Button>}
            </UrlBar>
          </Field>

          {!running && !result && native?.notes?.length ? <p id="tiler-notes" className="m-0 mt-2 text-xs leading-relaxed text-muted-foreground">{native.notes.join('. ')}.</p> : null}

          {/* one block per step; a long run of steps (a folder classified file by file) is one bar */}
          {progress && <StepProgress id="tiler-progress" steps={progress.steps > 8 ? { step: progress.step == null ? null : 1, steps: 1, done: (progress.step ?? 1) - 1, total: progress.steps } : progress} />}
          <Result id="tiler-status" message={status} />
          <LogFold wrapId="tiler-log-wrap" id="tiler-log" label="Output of the tool, last 200 lines" lines={log} open={logOpen} onOpenChange={setLogOpen} logRef={logEl} />
          <Actions id="tiler-done" hidden={!result}>
            {isTileset ? <>
              <PreviewControl id="tiler-preview" primary onPreview={preview} />
              <CopyButton id="tiler-copy-url" text={tilesetUrl} label="Copy URL" variant="outline" onCopied={() => app.say('Tileset URL copied: it works while this app runs.', 'ok')} />
            </> : <Button id="tiler-stream" variant="default" onClick={streamIt}>Stream it</Button>}
            <Button id="tiler-open" onClick={openFolder}>Open folder</Button>
          </Actions>

          <Advanced id="tiler-advanced">
            {advanced.length > 0 && grid(advanced)}
            <FieldLabel className="mt-3 mb-1.5">{tool.name}'s own command{nativeNote && <Info id="tiler-native-info" label="About this command">{nativeNote}</Info>}</FieldLabel>
            <UrlBar>
              <Code id="tiler-native" empty={!nativeText}>{nativeText || native?.error || 'Enter an input first'}</Code>
              <CopyButton id="tiler-native-copy" text={nativeText} title="Copy the tool's command" />
            </UrlBar>
            <FieldLabel className="mt-3 mb-1.5">The same through our CLI, at the repo root</FieldLabel>
            <UrlBar>
              <Code id="tiler-cli" empty={!cliText}>{cliText || 'Enter an input first'}</Code>
              <CopyButton id="tiler-cli-copy" text={cliText} title="Copy the command" />
            </UrlBar>
            {!host && <p className="m-0 mt-3 text-xs text-muted-foreground">Running a tiler needs the desktop app; in a plain browser this card only shows the tools and the command.</p>}
          </Advanced>
        </>
      )}
    </Card>
  );
}

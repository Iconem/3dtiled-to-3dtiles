/**
 * The aggregate sets of this app: manifests in the folder the tile-server reads its local sets from
 * (AGGREGATE_SETS_DIR: `%LOCALAPPDATA%\3D Tiled\aggregate-sets` in an installed app, `.local/aggregate-sets` in a
 * checkout). A set named `<name>` there is served as `/aggregate/tileset.json?set=<name>`, read again at each request.
 *
 * A shared folder (a NAS) can be added in Settings: its path is written to the small JSON file the tile-server reads
 * at each request (AGGREGATE_SETS_EXTRA, `{ "dirs": [path] }`), so its sets serve at once, by their names, beside the
 * app's own (a name in the app's folder wins). Its sets are listed and baked here, never removed from it.
 *
 * Import copies a manifest (a file on this machine, or one fetched from a URL) into the app's folder under a name of
 * its own; list says what each holds (datasets, how many with baked bounds); remove deletes one. A manifest's URLs
 * are often share links: nothing here logs them, and what goes back to the view is counts and names only.
 */
import type { AggregateSetInfo, AggregateSetsResult, SetPlacement } from "../shared/rpc-schema";

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const MAX_BYTES = 20 * 1024 * 1024;

/** A manifest's entries (`{ entries: [...] }` or a bare array), or a message saying why it is not one. */
function entriesOf(m: unknown): { entries?: Array<Record<string, unknown>>; error?: string } {
	const entries = Array.isArray(m) ? m : (m as { entries?: unknown })?.entries;
	if (!Array.isArray(entries) || !entries.length) return { error: "not a set manifest: expected { entries: [{ url, format }, …] } or a bare array of entries" };
	const bad = entries.findIndex((e) => !e || typeof (e as { url?: unknown }).url !== "string" || !/^https?:\/\//.test((e as { url: string }).url));
	if (bad >= 0) return { error: `not a set manifest: entry ${bad} has no absolute http(s) url` };
	return { entries: entries as Array<Record<string, unknown>> };
}

const bounded = (e: Record<string, unknown>) => {
	const s = (e["bounds"] as { sphere?: unknown } | undefined)?.sphere;
	return Array.isArray(s) && s.length === 4;
};

/** `dir`: the app's own folder; `extraFile`: the JSON file naming the shared folder, read by the tile-server too. */
export function createAggregateSets(dir: string, extraFile: string) {
	async function sharedDir(): Promise<string | null> {
		const { readFile } = await import("node:fs/promises");
		try {
			const d = JSON.parse(await readFile(extraFile, "utf8"))?.dirs?.[0];
			return typeof d === "string" && d ? d : null;
		} catch { return null; }
	}

	async function setShared(folder: string | null): Promise<string | null> {
		const { writeFile, mkdir, rm, stat } = await import("node:fs/promises");
		const path = await import("node:path");
		const f = folder?.trim().replace(/^"(.*)"$/, "$1") ?? "";
		if (!f) { await rm(extraFile, { force: true }); return null; }
		if (!path.isAbsolute(f)) return "the shared folder is given by its full path";
		try { if (!(await stat(f)).isDirectory()) return "not a folder"; } catch { return "this folder cannot be read from here"; }
		if (path.resolve(f).toLowerCase() === path.resolve(dir).toLowerCase()) return "that is the app's own sets folder";
		await mkdir(path.dirname(extraFile), { recursive: true });
		await writeFile(extraFile, JSON.stringify({ dirs: [f] }, null, 1), "utf8");
		return null;
	}

	async function listDir(d: string, shared: boolean): Promise<AggregateSetInfo[]> {
		const { readdir, readFile } = await import("node:fs/promises");
		let files: string[] = [];
		try { files = (await readdir(d)).filter((f) => f.toLowerCase().endsWith(".json")); } catch { return []; }
		const sets: AggregateSetInfo[] = [];
		for (const f of files.sort()) {
			const name = f.replace(/\.json$/i, "");
			try {
				const m = JSON.parse(await readFile(`${d}/${f}`, "utf8"));
				const { entries, error } = entriesOf(m);
				if (error || !entries) continue;
				sets.push({
					name, label: (!Array.isArray(m) && typeof m.label === "string" ? m.label : name),
					count: entries.length, bounded: entries.filter(bounded).length,
					unlisted: !Array.isArray(m) && m.unlisted === true, file: `${d}/${f}`, shared,
				});
			} catch { /* unreadable: the server skips it too */ }
		}
		return sets;
	}

	/** The app's sets, then the shared folder's that the app's do not hide (the server's rule: the app's name wins). */
	async function list(): Promise<AggregateSetInfo[]> {
		const own = await listDir(dir, false);
		const s = await sharedDir();
		if (!s) return own;
		const names = new Set(own.map((x) => x.name));
		return [...own, ...(await listDir(s, true)).filter((x) => !names.has(x.name))];
	}

	async function importSet(src: string, wanted?: string): Promise<{ name: string } | { error: string }> {
		const { readFile, writeFile, mkdir } = await import("node:fs/promises");
		const path = await import("node:path");
		const from = src.trim().replace(/^"(.*)"$/, "$1");
		let text: string;
		try {
			if (/^https?:\/\//i.test(from)) {
				const r = await fetch(from, { signal: AbortSignal.timeout(30_000) });
				if (!r.ok) return { error: `the manifest answered HTTP ${r.status}` };
				text = await r.text();
			} else {
				if (!path.isAbsolute(from)) return { error: "a manifest on this machine is given by its full path" };
				text = await readFile(from, "utf8");
			}
		} catch (e) { return { error: `could not read the manifest: ${e instanceof Error ? e.message : e}` }; }
		if (text.length > MAX_BYTES) return { error: "the manifest is over 20 MB" };
		let m: unknown;
		try { m = JSON.parse(text); } catch { return { error: "the manifest is not JSON" }; }
		const { entries, error } = entriesOf(m);
		if (error || !entries) return { error: error ?? "not a set manifest" };

		const stem = (wanted?.trim() || from.split(/[\\/?#]/).filter(Boolean).pop()?.replace(/\.json$/i, "") || "set")
			.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "set";
		await mkdir(dir, { recursive: true });
		const existing = new Set((await listDir(dir, false)).map((s) => s.name));
		// the same file picked from the folder itself, or imported again with the same content: that set, no copy
		const sameAs = async (n: string) => { try { return (await readFile(`${dir}/${n}.json`, "utf8")) === text; } catch { return false; } };
		let name = stem;
		for (let i = 2; existing.has(name) && !(await sameAs(name)); i++) name = `${stem}-${i}`;
		if (!NAME.test(name)) return { error: `"${name}" cannot be a set name: letters, digits, - and _` };
		// a bare array is given the manifest shape the server reads; an object is copied as it was written
		const out = Array.isArray(m) ? JSON.stringify({ label: name, entries }, null, 1) : text;
		if (!(await sameAs(name))) await writeFile(`${dir}/${name}.json`, out, "utf8");
		return { name };
	}

	/** From the app's folder only: a shared folder's manifests belong to whoever keeps that folder. */
	async function remove(name: string): Promise<string | null> {
		if (!NAME.test(name)) return "not a set name";
		const { rm } = await import("node:fs/promises");
		try { await rm(`${dir}/${name}.json`); return null; } catch (e) { return `could not remove it: ${e instanceof Error ? e.message : e}`; }
	}

	/**
	 * The placement fields of the first entry whose url is this one (or a file under it: a Potree share link given with
	 * its cloud.js), in the app's folder then the shared one. Only those fields go back: the rest of the entry, and the
	 * manifest's other links, stay here.
	 */
	async function placementFor(url: string): Promise<SetPlacement | null> {
		const { readdir, readFile } = await import("node:fs/promises");
		const want = url.trim().replace(/\/+$/, "");
		if (!/^https?:\/\//i.test(want)) return null;
		const s = await sharedDir();
		for (const d of s ? [dir, s] : [dir]) {
			let files: string[] = [];
			try { files = (await readdir(d)).filter((f) => f.toLowerCase().endsWith(".json")).sort(); } catch { continue; }
			for (const f of files) {
				let entries: Array<Record<string, unknown>> | undefined;
				try { entries = entriesOf(JSON.parse(await readFile(`${d}/${f}`, "utf8"))).entries; } catch { continue; }
				const e = entries?.find((x) => {
					const u = String(x["url"]).replace(/\/+$/, "");
					return u === want || want.startsWith(`${u}/`);
				});
				if (!e) continue;
				const p: SetPlacement = { format: typeof e["format"] === "string" ? e["format"] : "3dtiles" };
				const shift = e["shift"];
				if (Array.isArray(shift) && shift.length === 16 && shift.every((v) => Number.isFinite(v))) p.shift = shift as number[];
				if (Number.isFinite(e["googleOffset"]) && e["googleOffset"]) p.googleOffset = e["googleOffset"] as number;
				// the server applies a Cesium offset only when it was typed (aggregate-placement.js placementOf)
				if (Number.isFinite(e["cesiumOffset"]) && e["cesiumOffset"] && e["cesiumOffsetSource"] === "manual") p.cesiumOffset = e["cesiumOffset"] as number;
				if (e["epsg"] != null && e["epsg"] !== "") p.epsg = String(e["epsg"]);
				return p;
			}
		}
		return null;
	}

	return {
		dir,
		placementFor,
		async request(p: { action: "list" } | { action: "import"; src: string; name?: string } | { action: "remove"; name: string } | { action: "shared"; folder: string | null }): Promise<AggregateSetsResult> {
			let imported: string | undefined, error: string | undefined;
			if (p.action === "import") {
				const r = await importSet(p.src, p.name);
				if ("error" in r) error = r.error; else imported = r.name;
			}
			if (p.action === "remove") error = (await remove(p.name)) ?? undefined;
			if (p.action === "shared") error = (await setShared(p.folder)) ?? undefined;
			return { dir, shared: await sharedDir(), sets: await list(), ...(imported ? { imported } : {}), ...(error ? { error } : {}) };
		},
	};
}

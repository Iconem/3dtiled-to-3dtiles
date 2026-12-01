/**
 * The aggregate sets of this app: manifests in the folder the tile-server reads its local sets from
 * (AGGREGATE_SETS_DIR: `%LOCALAPPDATA%\3D Tiled\aggregate-sets` in an installed app, `.local/aggregate-sets` in a
 * checkout). A set named `<name>` there is served as `/aggregate/tileset.json?set=<name>`, read again at each request.
 *
 * Import copies a manifest (a file on this machine, or one fetched from a URL) into that folder under a name of its
 * own; list says what each holds (datasets, how many with baked bounds); remove deletes one. A manifest's URLs are
 * often share links: nothing here logs them, and what goes back to the view is counts and names only.
 */
import type { AggregateSetInfo, AggregateSetsResult } from "../shared/rpc-schema";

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

export function createAggregateSets(dir: string) {
	async function list(): Promise<AggregateSetInfo[]> {
		const { readdir, readFile } = await import("node:fs/promises");
		let files: string[] = [];
		try { files = (await readdir(dir)).filter((f) => f.toLowerCase().endsWith(".json")); } catch { return []; }
		const sets: AggregateSetInfo[] = [];
		for (const f of files.sort()) {
			const name = f.replace(/\.json$/i, "");
			try {
				const m = JSON.parse(await readFile(`${dir}/${f}`, "utf8"));
				const { entries, error } = entriesOf(m);
				if (error || !entries) continue;
				sets.push({
					name, label: (!Array.isArray(m) && typeof m.label === "string" ? m.label : name),
					count: entries.length, bounded: entries.filter(bounded).length,
					unlisted: !Array.isArray(m) && m.unlisted === true, file: `${dir}/${f}`,
				});
			} catch { /* unreadable: the server skips it too */ }
		}
		return sets;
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
		const existing = new Set((await list()).map((s) => s.name));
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

	async function remove(name: string): Promise<string | null> {
		if (!NAME.test(name)) return "not a set name";
		const { rm } = await import("node:fs/promises");
		try { await rm(`${dir}/${name}.json`); return null; } catch (e) { return `could not remove it: ${e instanceof Error ? e.message : e}`; }
	}

	return {
		dir,
		async request(p: { action: "list" } | { action: "import"; src: string; name?: string } | { action: "remove"; name: string }): Promise<AggregateSetsResult> {
			let imported: string | undefined, error: string | undefined;
			if (p.action === "import") {
				const r = await importSet(p.src, p.name);
				if ("error" in r) error = r.error; else imported = r.name;
			}
			if (p.action === "remove") error = (await remove(p.name)) ?? undefined;
			return { dir, sets: await list(), ...(imported ? { imported } : {}), ...(error ? { error } : {}) };
		},
	};
}

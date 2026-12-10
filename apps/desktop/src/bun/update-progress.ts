/**
 * How far an update's download is, read from the disk, because Electrobun no longer says.
 *
 * Up to 2.0.2 the updater downloaded in JS and sent `download-progress` events with bytes. Since the native updater
 * (2.0.8 here) the main process only hears `download-starting`, `downloading` and, a minute or two later,
 * `download-complete`: a helper process (`uninstall.exe --prepare-update`, package/src/extractor/prepare_update.zig
 * upstream) streams the .tar.zst straight through zstd into a folder beside the installed bundle,
 * `<bundle>.prepare-<transaction>`, checks every file against its hash, then renames the folder to
 * `<bundle>.prepared-<hash>`. No archive is kept on disk, so the growing thing to watch is that folder.
 *
 * Its size is compared with the size of the tar, which the release publishes (`tarSize` in
 * `<channel>-<os>-<arch>-checksum.json`): each entry weighs a 512-byte header plus its content padded to 512, which
 * lands within 0.2 % of the real tar on this app's bundle (19 000 entries, 909 MB).
 *
 * The walk stops for good at STOP_AT of the total, before the extraction ends: Windows refuses to rename a folder
 * while anything inside it is open, and the helper's rename of the stage must not meet one of these reads. Past that
 * point the step is `verifying` (the helper re-reads and hashes the whole tree), with nothing to measure.
 * Where the total is not known, the walk stops as soon as the folder stops growing, for the same reason.
 *
 * The two steps with nothing to measure (electrobun#642): `preparing`, about 20 s on this app before the stage appears,
 * is the helper rebuilding the installed app's tar in memory as a patch base (prepare_update.zig `patchChain` ->
 * `baseline`, `snapshot` -> archive_recipe.zig `reconstruct`, every file read and SHA-256 hashed) before it even asks
 * whether a patch exists; `verifying`, about 22 s after the last file lands, is `stageIdentityAt` -> `verifyTree`
 * reading and hashing the whole new tree again. Neither writes anything that grows, and the core sends no event.
 */

export type UpdateStep = "preparing" | "downloading" | "verifying";
export interface StageProgress {
	step: UpdateStep;
	/** Tar bytes written so far (0 while preparing). */
	staged: number;
	/** 0 to 1 of the total, or null when the total is not known. */
	fraction: number | null;
}

const STOP_AT = 0.97;
const tarWeight = (size: number) => 512 + Math.ceil(size / 512) * 512;
const pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The tar weight of a folder. Yields to the event loop every few milliseconds: the view's RPC must keep answering. */
export async function stagedBytes(dir: string, alive: () => boolean = () => true): Promise<number> {
	const { readdir, stat } = await import("node:fs/promises");
	let bytes = 0, since = Date.now();
	const dirs = [dir];
	while (dirs.length && alive()) {
		const d = dirs.pop()!;
		const list = await readdir(d, { withFileTypes: true }).catch(() => []);
		const files: string[] = [];
		for (const e of list) {
			if (e.isDirectory()) { dirs.push(`${d}/${e.name}`); bytes += 512; }
			else files.push(`${d}/${e.name}`);
		}
		for (let i = 0; i < files.length && alive(); i += 64) {
			const sizes = await Promise.all(files.slice(i, i + 64).map((f) => stat(f).then((s) => s.size, () => null)));
			for (const s of sizes) if (s != null) bytes += tarWeight(s);
		}
		if (Date.now() - since > 15) { await pause(0); since = Date.now(); }
	}
	return bytes;
}

/** The helper's stage of this bundle, if it has made one: `<bundle>.prepare-<32 hex>`. */
export async function findStage(bundle: string): Promise<string | null> {
	const { readdir } = await import("node:fs/promises");
	const cut = Math.max(bundle.lastIndexOf("/"), bundle.lastIndexOf("\\"));
	const parent = bundle.slice(0, cut), name = bundle.slice(cut + 1);
	const list = await readdir(parent).catch(() => [] as string[]);
	const found = list.find((n) => n.startsWith(`${name}.prepare-`) && /^[0-9a-f]{32}$/.test(n.slice(name.length + 9)));
	return found ? `${parent}/${found}` : null;
}

/**
 * Follows a download until `stop()`: `onChange` gets each new measure. `total` is asked at every pass, as the
 * release's checksum file may answer after the download has started.
 */
export function watchStage(opts: {
	bundle: string;
	total: () => number | null;
	onChange: (p: StageProgress) => void;
	pauseMs?: number;
}): () => void {
	let on = true;
	const alive = () => on;
	void (async () => {
		let last = -1, grew = false;
		opts.onChange({ step: "preparing", staged: 0, fraction: null });
		while (on) {
			const stage = await findStage(opts.bundle);
			if (!on) return;
			if (!stage) {
				// before the stage: the helper looks for a patch first. After it: renamed, the helper is verifying.
				if (grew) { opts.onChange({ step: "verifying", staged: last, fraction: null }); return; }
			} else {
				const staged = await stagedBytes(stage, alive);
				if (!on) return;
				const total = opts.total();
				const fraction = total && total > 0 ? Math.min(1, staged / total) : null;
				if (staged > 0) {
					const still = staged === last;
					if (fraction != null ? fraction >= STOP_AT : grew && still) {
						opts.onChange({ step: "verifying", staged, fraction });
						return;
					}
					if (!still) grew = true;
					opts.onChange({ step: "downloading", staged, fraction });
					last = staged;
				}
			}
			await pause(opts.pauseMs ?? 1000);
		}
	})().catch(() => { /* a measure only: the download goes on without it */ });
	return () => { on = false; };
}

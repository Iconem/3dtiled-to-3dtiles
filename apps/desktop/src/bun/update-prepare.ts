/**
 * Downloading an update past "UpdatePreparationBusy".
 *
 * Electrobun's helper (`uninstall.exe --prepare-update`) takes an operating-system lock on `.electrobun-prepare.lock`
 * in the channel folder and gives up at once when another process holds it. Read in 2.0.8's source and reproduced with
 * its binaries, the holder is one of:
 *  - the helper that installed the last update. It starts the new build, and only then deletes the old one (about 35 s
 *    here for 900 MB), the lock held until the end. The relaunched app looks for an update 4 s after its start: with a
 *    release newer than the one just installed, it always met that lock;
 *  - a download left behind by an app that was killed or crashed. Quitting normally stops the helper with the app
 *    (`updaterShutdown` in Electrobun's core, on every quit path), so nothing has to be stopped here;
 *  - a second instance's download, where single-instance.ts let one start.
 * Two checks in one process are not a cause: the core gives a second download request the first one's operation.
 *
 * Every holder lets go by itself, so the download is asked for again until it runs. A download another helper finished
 * meanwhile is then found ready, and nothing is fetched twice.
 */

/** A stuck transfer ends after 10 minutes (the helper's own deadline); unpacking and checking come on top. */
export const BUSY_LIMIT_MS = 15 * 60_000;
export const BUSY_RETRY_MS = 5000;
/** Busy is answered within a second or two: an attempt that runs longer has the lock. */
const HAS_LOCK_MS = 4000;
export const BUSY_MESSAGE = "Another update is still running. Try again in a few minutes.";

export const isBusy = (error: unknown) => /UpdatePreparationBusy|InstallationBusy/.test(String(error ?? ""));

export type PrepareResult = { ready: true } | { ready: false; message: string };

export async function downloadPastBusy(opts: {
	/** Electrobun's `Updater.downloadUpdate`: it resolves even when the download failed, the outcome being in `info`. */
	download: () => Promise<unknown>;
	info: () => { updateReady: boolean; error?: string | null };
	/** Another process holds the lock: called at every such answer. */
	onBusy?: () => void;
	/** After a Busy answer, this process's own download is now under way. */
	onStart?: () => void;
	retryMs?: number;
	limitMs?: number;
	hasLockMs?: number;
}): Promise<PrepareResult> {
	const retryMs = opts.retryMs ?? BUSY_RETRY_MS, until = Date.now() + (opts.limitMs ?? BUSY_LIMIT_MS);
	let wasBusy = false;
	for (;;) {
		const started = wasBusy ? setTimeout(() => opts.onStart?.(), opts.hasLockMs ?? HAS_LOCK_MS) : undefined;
		try { await opts.download(); } finally { clearTimeout(started); }
		const { updateReady, error } = opts.info();
		if (updateReady) return { ready: true };
		if (!isBusy(error)) return { ready: false, message: error || "The download did not finish." };
		wasBusy = true;
		if (Date.now() + retryMs > until) return { ready: false, message: BUSY_MESSAGE };
		opts.onBusy?.();
		await new Promise((r) => setTimeout(r, retryMs));
	}
}

/** One run at a time: asked again while it runs, the same run is handed back. */
export function singleFlight<T>(run: () => Promise<T>) {
	let current: Promise<T> | null = null;
	const start = () => (current ??= run().finally(() => { current = null; }));
	return Object.assign(start, { running: () => current != null });
}

/**
 * Time left on a download, from measures of the bytes done so far.
 *
 * The speed is an exponential moving average of the speed between two measures, weighted by the time between them
 * (time constant TAU_MS), so one slow or fast second does not swing the estimate. Nothing is said until MIN_SAMPLES
 * measures over at least MIN_SPAN_MS exist. The seconds shown are then rounded, coarser as they grow, so the toast does
 * not flicker between neighbours.
 */

const TAU_MS = 6000;
const MIN_SAMPLES = 3;
const MIN_SPAN_MS = 3000;

export interface EtaEstimator {
	/** One measure: `done` of `total` bytes, at `now` (ms). Returns the seconds left, or null while unsure. */
	push(done: number, total: number | null | undefined, now?: number): number | null;
	reset(): void;
}

export function createEtaEstimator(): EtaEstimator {
	let first = 0, lastT = 0, lastDone = 0, n = 0, rate: number | null = null;
	const estimate = (total: number | null | undefined) =>
		n < MIN_SAMPLES || lastT - first < MIN_SPAN_MS || !rate || rate <= 0 || !total || total <= 0
			? null
			: roundSeconds(Math.max(0, total - lastDone) / rate);
	return {
		push(done, total, now = Date.now()) {
			if (n === 0 || done < lastDone) { first = now; lastT = now; lastDone = done; n = 1; rate = null; return null; }
			const dt = now - lastT;
			// the same measure read again (the view polls faster than the disk is walked): wait for a new one
			if (dt <= 0 || (done === lastDone && dt < 1500)) return estimate(total);
			const r = ((done - lastDone) / dt) * 1000;
			rate = rate == null ? r : rate + (1 - Math.exp(-dt / TAU_MS)) * (r - rate);
			lastT = now; lastDone = done; n++;
			return estimate(total);
		},
		reset() { n = 0; rate = null; },
	};
}

/** 1 s steps up to a minute, 5 s up to five minutes, 15 s after. */
export function roundSeconds(s: number): number {
	const step = s < 60 ? 1 : s < 300 ? 5 : 15;
	return Math.max(0, Math.round(s / step) * step);
}

/** "42 s", "3 min 05 s" */
export function formatSeconds(s: number): string {
	if (s < 120) return `${Math.round(s)} s`;
	const m = Math.floor(s / 60), r = Math.round(s % 60);
	return `${m} min ${String(r).padStart(2, "0")} s`;
}

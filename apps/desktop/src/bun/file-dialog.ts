/**
 * The native file and folder dialogs on Windows, through PowerShell rather than Electrobun's: `Utils.openFileDialog`
 * called from an RPC request handler never answers (its synchronous FFI call blocks the event loop the answer must
 * travel on: blackboardsh/electrobun#156), so neither picker worked. The modern dialogs under pwsh (.NET 5+), the
 * classic ones under Windows PowerShell.
 *
 * The answer is a line of its own, `PICKED <path in base64 UTF-8>`, taken as soon as it is read:
 * - PowerShell writes to a pipe in the machine's old code page: an accent in a path came out as `�`, and the field then
 *   held a file that does not exist;
 * - the dialog runs Explorer's add-ons (thumbnails, previews, sync clients) inside the PowerShell process. One that
 *   crashes or hangs it once the dialog is closed no longer loses the path the user picked.
 */
import type { SpawnFn } from './cli-runner';

/** Electrobun's comma list of extensions, or groups of them for the dialog's type list: `label=ext,ext;label=ext`. */
export function fileTypeGroups(allowedFileTypes: string): { label: string; exts: string[] }[] {
	const clean = (list: string) => list.split(",").map((e) => e.trim().replace(/^\*?\.?/, "")).filter((e) => /^[\w.]+$/.test(e));
	return allowedFileTypes.split(";").map((g) => {
		const eq = g.indexOf("=");
		return eq < 0 ? { label: "Datasets", exts: clean(g) } : { label: g.slice(0, eq).replace(/[^\w ,()-]/g, "").trim() || "Files", exts: clean(g.slice(eq + 1)) };
	}).filter((g) => g.exts.length);
}

export function dialogScript(directory: boolean, allowedFileTypes: string): string {
	// one line per group in the dialog's type list; a long group shows its first extensions only (the filter has them all)
	const shown = (exts: string[]) => exts.slice(0, 8).map((e) => `*.${e}`).join(", ") + (exts.length > 8 ? ", …" : "");
	const filter = [...fileTypeGroups(allowedFileTypes).map((g) => `${g.label} (${shown(g.exts)})|${g.exts.map((e) => `*.${e}`).join(";")}`), "All files (*.*)|*.*"].join("|");
	return "Add-Type -AssemblyName System.Windows.Forms; "
		+ (directory
			? "$d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Pick a dataset folder'; $d.ShowNewFolderButton = $true; "
			: "$d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = 'Pick a dataset file'; "
				+ `$d.Filter = '${filter.replace(/'/g, "''")}'; $d.Multiselect = $false; $d.CheckFileExists = $true; `)
		+ "[Console]::Out.WriteLine('OPEN'); "
		+ "if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { "
		+ `[Console]::Out.WriteLine('PICKED ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($d.${directory ? "SelectedPath" : "FileName"}))) } `
		+ "else { [Console]::Out.WriteLine('CANCELLED') }; [Console]::Out.Flush()";
}

const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));

/**
 * Show the dialog and wait for the user, however long that takes: [the path], or [] when they cancel. `exes` are tried
 * in turn, the next one only when the last could not show a dialog. Throws when no dialog answered.
 */
export async function pickWindows(directory: boolean, allowedFileTypes: string, { spawn, cwd, exes = ["pwsh.exe", "powershell.exe"], lingerMs = 10_000 }:
	{ spawn: SpawnFn; cwd: string; exes?: string[]; lingerMs?: number }): Promise<string[]> {
	const script = dialogScript(directory, allowedFileTypes);
	let failure = "no PowerShell on this machine";
	for (const exe of exes) {
		let out = "";
		try {
			const child = spawn([exe, "-NoProfile", "-NonInteractive", "-STA", "-Command", script], cwd);
			const answer = new Promise<string[]>((resolve) => child.onOutput((chunk) => {
				out += chunk;
				const said = out.match(/^(?:PICKED ([A-Za-z0-9+/=]+)|CANCELLED)\r?\n/m);
				if (said) resolve(said[1] ? [decode(said[1])] : []);
			}));
			const exited = child.exited.then((code) => ({ code }));
			const first = await Promise.race([answer, exited]);
			if (Array.isArray(first)) {
				// answered: a process that stays behind is ended, without holding up the answer
				const timer = setTimeout(() => child.kill(), lingerMs);
				exited.then(() => clearTimeout(timer), () => clearTimeout(timer));
				return first;
			}
			// the last of the output may be read just after the exit
			const late = await Promise.race([answer, new Promise<null>((r) => setTimeout(() => r(null), 200))]);
			if (late) return late;
			failure = `${exe} ended with code ${first.code}${out.replace(/^OPEN\s*/m, "").trim() ? `: ${out.replace(/^OPEN\s*/m, "").trim().slice(0, 300)}` : ""}`;
		} catch (e) {
			failure = `${exe}: ${e instanceof Error ? e.message : e}`;
			continue;
		}
		if (/^OPEN\r?$/m.test(out)) break;       // it was shown: a second dialog would only puzzle
	}
	throw new Error(`The Windows dialog gave no answer (${failure}). Type or paste the path instead.`);
}

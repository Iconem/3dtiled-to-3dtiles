/**
 * One 3D Tiled at a time. A second launch (a second click on the shortcut, a taskbar pin while the app is already
 * open) used to open a second window that started its own servers on the next free ports, with its own streams list
 * fighting the first one over the same library file. Now it brings the running window to the front and quits.
 *
 * Windows: the window title is the lock. Its window exists from the first moments of a launch (it is made before the
 * servers start), so FindWindowW on the exact title finds a running instance; ShowWindow(SW_RESTORE) and
 * SetForegroundWindow bring it back, minimised or behind. Elsewhere: a pid file beside the library, checked with
 * kill(pid, 0); on macOS the system already routes a second open of the .app to the running one, so this rarely acts.
 * TILED_MULTI_INSTANCE=1 turns the check off (a dev build beside the installed app). Best effort: any failure lets the
 * launch go on.
 */
export async function focusRunningInstance(title: string, lockDir: string): Promise<boolean> {
	const proc = (globalThis as any).process;
	if (proc?.env?.TILED_MULTI_INSTANCE === "1") return false;
	try {
		if (proc?.platform === "win32") {
			const { dlopen, FFIType, ptr } = (await import("bun:ffi" as string)) as any;
			const u = dlopen("user32.dll", {
				FindWindowW: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr },
				ShowWindow: { args: [FFIType.ptr, FFIType.i32], returns: FFIType.i32 },
				IsIconic: { args: [FFIType.ptr], returns: FFIType.i32 },
				SetForegroundWindow: { args: [FFIType.ptr], returns: FFIType.i32 },
			}).symbols as any;
			const titleBuf = (globalThis as any).Buffer.from(`${title}\0`, "utf16le");   // kept alive while its pointer is used
			const hwnd = u.FindWindowW(null, ptr(titleBuf));
			if (!hwnd) return false;
			if (u.IsIconic(hwnd)) u.ShowWindow(hwnd, 9 /* SW_RESTORE */);
			u.SetForegroundWindow(hwnd);
			// An update's restart launches the new build while the old window may still be closing: if that window
			// goes away within 2 s, this launch is the one to keep.
			for (let i = 0; i < 8; i++) {
				await new Promise((r) => setTimeout(r, 250));
				if (!u.FindWindowW(null, ptr(titleBuf))) return false;
			}
			return true;
		}
		const fs = await import("node:fs");
		const file = `${lockDir}/instance.pid`;
		const other = Number(fs.existsSync(file) ? fs.readFileSync(file, "utf8").trim() : 0);
		const alive = (pid: number) => { try { proc.kill(pid, 0); return true; } catch { return false; } };
		if (other && other !== proc?.pid && alive(other)) {
			for (let i = 0; i < 8 && alive(other); i++) await new Promise((r) => setTimeout(r, 250));   // an update's restart
			if (alive(other)) return true;
		}
		fs.mkdirSync(lockDir, { recursive: true });
		fs.writeFileSync(file, String(proc?.pid ?? ""));
	} catch (e) {
		console.warn(`[3dtiled-desktop] single-instance check skipped: ${e}`);
	}
	return false;
}

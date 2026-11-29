/**
 * The taskbar pin. Windows groups and pins windows by AppUserModelID, and the window belongs to the runtime process
 * (cottontail.exe, which owns the HWND), so pinning the running app pinned cottontail.exe. Started from that pin,
 * cottontail runs without its main.js and opens nothing: the app "never loads". (Seen on 2026-11-29; Terrain Viewer's
 * desktop app had the same bug and the same fix.)
 *
 * The fix: one id on this process, set before any window exists, and on the Start menu and Desktop shortcuts that
 * target launcher.exe, so that the shell pins the shortcut. The installer writes the shortcuts without that property,
 * so a PowerShell script sets it once per install (System.AppUserModel.ID on the .lnk, through IPropertyStore). The
 * same script repairs a pin made before this fix: a taskbar shortcut to cottontail.exe is pointed at launcher.exe.
 * The id is <identifier>.<channel> from the install path (%LOCALAPPDATA%\com.iconem.3dtiled.desktop\stable\app\bin).
 */
const SET_AUMID_PS1 = String.raw`param([string]$Launcher, [string]$Runtime, [string]$Id, [string]$Marker)
$code = @"
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
[ComImport, Guid("00021401-0000-0000-C000-000000000046")]
public class ShellLinkCo {}
[StructLayout(LayoutKind.Sequential)]
public struct PROPERTYKEY { public Guid fmtid; public uint pid; }
[StructLayout(LayoutKind.Explicit, Size = 24)]
public struct PROPVARIANT { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr p; }
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IPropertyStore {
  [PreserveSig] int GetCount(out uint count);
  [PreserveSig] int GetAt(uint i, out PROPERTYKEY key);
  [PreserveSig] int GetValue(ref PROPERTYKEY key, out PROPVARIANT value);
  [PreserveSig] int SetValue(ref PROPERTYKEY key, ref PROPVARIANT value);
  [PreserveSig] int Commit();
}
public static class Aumid {
  public static int Set(string lnk, string id) {
    var link = new ShellLinkCo();
    var file = (IPersistFile)link;
    file.Load(lnk, 2);
    var store = (IPropertyStore)link;
    var key = new PROPERTYKEY { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
    var v = new PROPVARIANT { vt = 31, p = Marshal.StringToCoTaskMemUni(id) };
    int hr = store.SetValue(ref key, ref v);
    if (hr == 0) hr = store.Commit();
    Marshal.FreeCoTaskMem(v.p);
    if (hr == 0) file.Save(lnk, true);
    return hr;
  }
}
"@
Add-Type -TypeDefinition $code
$sh = New-Object -ComObject WScript.Shell
$done = 0
$pins = "$env:APPDATA\Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar"
foreach ($d in @("$env:APPDATA\Microsoft\Windows\Start Menu\Programs", "$env:USERPROFILE\Desktop", "$env:PUBLIC\Desktop", $pins)) {
  if (-not (Test-Path $d)) { continue }
  foreach ($f in Get-ChildItem -Path $d -Filter *.lnk -ErrorAction SilentlyContinue) {
    try {
      $l = $sh.CreateShortcut($f.FullName)
      if ($d -eq $pins -and $l.TargetPath -ieq $Runtime) {
        $l.TargetPath = $Launcher; $l.Arguments = ""; $l.WorkingDirectory = (Split-Path $Launcher); $l.IconLocation = "$Launcher,0"; $l.Save()
      }
      if ($l.TargetPath -ieq $Launcher) { if ([Aumid]::Set($f.FullName, $Id) -eq 0) { $done++ } }
    } catch {}
  }
}
if ($done -gt 0) { Set-Content -Path $Marker -Value ("{0} shortcut(s) {1}" -f $done, (Get-Date -Format o)) }
`;

export async function applyAppUserModelId(spawn: (cmd: string[], cwd: string) => Promise<unknown>) {
	const proc = (globalThis as any).process;
	if (proc?.platform !== "win32" || !proc.execPath) return;
	try {
		const { basename, dirname, join } = await import("node:path");
		const { existsSync, writeFileSync } = await import("node:fs");
		const bin = dirname(proc.execPath);
		const channelRoot = join(bin, "..", "..");
		const installed = basename(dirname(channelRoot)).startsWith("com.iconem.");   // not a portable copy, not a dev run
		const id = installed ? `${basename(dirname(channelRoot))}.${basename(channelRoot)}` : "Iconem.3DTiled";
		const { dlopen, FFIType, ptr } = (await import("bun:ffi" as string)) as any;
		const shell32 = dlopen("shell32.dll", {
			SetCurrentProcessExplicitAppUserModelID: { args: [FFIType.ptr], returns: FFIType.i32 },
		});
		const idBuf = (globalThis as any).Buffer.from(`${id}\0`, "utf16le");   // kept alive by this variable
		shell32.symbols.SetCurrentProcessExplicitAppUserModelID(ptr(idBuf));
		if (!installed) return;
		const marker = join(channelRoot, "aumid-shortcuts.txt");
		if (existsSync(marker)) return;
		const script = join(channelRoot, "set-aumid.ps1");
		writeFileSync(script, SET_AUMID_PS1);
		await spawn(["powershell.exe", "-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File", script,
			"-Launcher", join(bin, "launcher.exe"), "-Runtime", join(bin, "cottontail.exe"), "-Id", id, "-Marker", marker], channelRoot);
	} catch (e) {
		console.warn("[3dtiled-desktop] app user model id:", e);
	}
}

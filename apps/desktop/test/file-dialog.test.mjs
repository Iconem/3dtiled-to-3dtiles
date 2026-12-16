// node --test apps/desktop/test/file-dialog.test.mjs   (Node 22.18 or later: it reads the .ts as it is)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dialogScript, fileTypeGroups, pickWindows } from '../src/bun/file-dialog.ts';

const PATH = '\\\\server\\projets\\Musée d’Orsay\\modèle.fbx';
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const never = new Promise(() => {});

/** A process that says `out`, in the pieces given, then exits (or not). */
function fake(byExe) {
  const runs = [];
  const spawn = (cmd) => {
    runs.push(cmd[0]);
    const { out = [], exited = Promise.resolve(0), fail } = byExe[cmd[0]];
    if (fail) throw new Error(fail);
    const run = { killed: false };
    runs[cmd[0]] = run;
    return { onOutput: (cb) => { for (const o of out) queueMicrotask(() => cb(o)); }, exited, kill: () => { run.killed = true; } };
  };
  return { spawn, runs, cwd: '.' };
}

test('a network path with accents comes back as it is, whatever the pieces it is read in', async () => {
  const line = `OPEN\r\nPICKED ${b64(PATH)}\r\n`;
  const f = fake({ 'pwsh.exe': { out: [line.slice(0, 20), line.slice(20, 41), line.slice(41)] } });
  assert.deepEqual(await pickWindows(false, '*', f), [PATH]);
  assert.deepEqual([...f.runs], ['pwsh.exe']);
});

test('the path counts even when the process crashes or hangs afterwards', async () => {
  const out = ['OPEN\r\n', `PICKED ${b64(PATH)}\r\n`];
  assert.deepEqual(await pickWindows(false, '*', fake({ 'pwsh.exe': { out, exited: Promise.resolve(3221225477) } })), [PATH]);
  const hung = fake({ 'pwsh.exe': { out, exited: never } });
  assert.deepEqual(await pickWindows(false, '*', { ...hung, lingerMs: 10 }), [PATH]);
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(hung.runs['pwsh.exe'].killed, true);
});

test('Cancel is no path, and no second dialog', async () => {
  const f = fake({ 'pwsh.exe': { out: ['OPEN\r\nCANCELLED\r\n'] } });
  assert.deepEqual(await pickWindows(true, '*', f), []);
  assert.deepEqual([...f.runs], ['pwsh.exe']);
});

test('without pwsh, Windows PowerShell shows the dialog', async () => {
  const f = fake({ 'pwsh.exe': { fail: 'ENOENT' }, 'powershell.exe': { out: [`OPEN\nPICKED ${b64(PATH)}\n`] } });
  assert.deepEqual(await pickWindows(false, '*', f), [PATH]);
});

test('a dialog that was shown and died says so, instead of doing nothing', async () => {
  const f = fake({ 'pwsh.exe': { out: ['OPEN\r\n'], exited: new Promise((r) => setTimeout(() => r(-1), 10)) } });
  await assert.rejects(pickWindows(false, '*', f), /gave no answer \(pwsh\.exe ended with code -1\)/);
  assert.deepEqual([...f.runs], ['pwsh.exe']);
});

test('the type list: one line per group, quotes kept out of the script', () => {
  assert.deepEqual(fileTypeGroups("Point clouds=las,.laz;Me'sh=obj"), [{ label: 'Point clouds', exts: ['las', 'laz'] }, { label: 'Mesh', exts: ['obj'] }]);
  assert.match(dialogScript(false, 'Point clouds=las,laz'), /Point clouds \(\*\.las, \*\.laz\)\|\*\.las;\*\.laz\|All files/);
});

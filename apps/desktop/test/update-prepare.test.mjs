// node --test apps/desktop/test/update-prepare.test.mjs   (Node 22.18 or later: it reads the .ts as it is)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUSY_MESSAGE, downloadPastBusy, isBusy, singleFlight } from '../src/bun/update-prepare.ts';

const BUSY = 'Failed to download update: Native update preparation failed (exited with code 1): error: UpdatePreparationBusy';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** An updater whose downloads end, one after the other, as `outcomes` say: an error text, or true for ready. */
function fakeUpdater(outcomes, ms = 0) {
  let last = { updateReady: false, error: '' }, calls = 0;
  return {
    calls: () => calls,
    download: async () => { const o = outcomes[Math.min(calls++, outcomes.length - 1)]; await wait(ms); last = o === true ? { updateReady: true, error: '' } : { updateReady: false, error: o }; },
    info: () => last,
  };
}

test('the helper\'s Busy answer is told apart from other failures', () => {
  assert.equal(isBusy(BUSY), true);
  assert.equal(isBusy('Failed to download update: UpdateDownloadTimeout'), false);
  assert.equal(isBusy(undefined), false);
});

test('a busy lock is waited out, then the update is ready', async () => {
  const u = fakeUpdater([BUSY, BUSY, true]);
  let busy = 0;
  assert.deepEqual(await downloadPastBusy({ ...u, retryMs: 5, onBusy: () => busy++ }), { ready: true });
  assert.equal(u.calls(), 3);
  assert.equal(busy, 2);
});

test('a lock that never frees ends with a plain message', async () => {
  const u = fakeUpdater([BUSY]);
  assert.deepEqual(await downloadPastBusy({ ...u, retryMs: 10, limitMs: 60 }), { ready: false, message: BUSY_MESSAGE });
  assert.ok(u.calls() > 1 && u.calls() < 8, `${u.calls()} attempts`);
  assert.doesNotMatch(BUSY_MESSAGE, /UpdatePreparationBusy|exited/);
});

test('any other failure is reported at once, as it is', async () => {
  const u = fakeUpdater(['Failed to download update: UpdateHttpStatus', true]);
  assert.deepEqual(await downloadPastBusy({ ...u, retryMs: 5 }), { ready: false, message: 'Failed to download update: UpdateHttpStatus' });
  assert.equal(u.calls(), 1);
  assert.deepEqual(await downloadPastBusy({ ...fakeUpdater(['']), retryMs: 5 }), { ready: false, message: 'The download did not finish.' });
});

test('a failure after a wait is reported too', async () => {
  const u = fakeUpdater([BUSY, 'Failed to download update: UpdateDownloadTimeout']);
  assert.equal((await downloadPastBusy({ ...u, retryMs: 5 })).message, 'Failed to download update: UpdateDownloadTimeout');
});

test('onStart tells when our own download runs after a wait, never on a Busy answer or a first try', async () => {
  let started = 0;
  const onStart = () => started++;
  await downloadPastBusy({ ...fakeUpdater([true], 40), hasLockMs: 10, onStart });
  assert.equal(started, 0);
  await downloadPastBusy({ ...fakeUpdater([BUSY, BUSY, true]), retryMs: 5, hasLockMs: 30, onStart });
  await wait(50);
  assert.equal(started, 0);
  let n = 0;
  const u = fakeUpdater([BUSY, true]);
  await downloadPastBusy({ info: u.info, download: async () => { if (n++) await wait(40); await u.download(); }, retryMs: 5, hasLockMs: 10, onStart });
  assert.equal(started, 1);
});

test('one check at a time: a second request joins the first, a later one starts again', async () => {
  let runs = 0;
  const check = singleFlight(async () => { runs++; await wait(10); return runs; });
  assert.equal(check.running(), false);
  const a = check(), b = check();
  assert.equal(a, b);
  assert.equal(check.running(), true);
  assert.equal(await a, 1);
  assert.equal(check.running(), false);
  assert.equal(await check(), 2);
});

test('a check that throws does not block the next one', async () => {
  let runs = 0;
  const check = singleFlight(async () => { if (!runs++) throw new Error('offline'); return 'ok'; });
  await assert.rejects(check(), /offline/);
  assert.equal(await check(), 'ok');
});

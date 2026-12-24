/**
 * base.mjs — the set files as a commit holds them (round 2 always starts from round 1's commit, so it can be run again).
 */
import { execFileSync } from 'node:child_process';
import { root } from './lib.mjs';

const DIR = 'packages/tile-server/aggregate-sets';
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
export const ROUND1 = '39086771', BEFORE = 'db4f3c7a', ROUND2 = '8951a77e';
export const setNamesAt = (commit) => git('ls-tree', '--name-only', commit, `${DIR}/`).split('\n').filter((f) => f.endsWith('.json')).map((f) => f.slice(DIR.length + 1, -5)).sort();
export const textAt = (commit, set) => git('show', `${commit}:${DIR}/${set}.json`);
export const setAt = (commit, set) => JSON.parse(textAt(commit, set));
export const fileAt = (commit, file) => git('show', `${commit}:${file}`);

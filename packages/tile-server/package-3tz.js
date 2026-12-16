/**
 * package-3tz.js — one file out of a .3tz archive, at a URL (HTTP range requests) or on disk, without downloading or
 * extracting the archive.
 *
 *   await read3tz('https://host/scene.3tz', 'tiles/0/0/0.glb')   // → Buffer, or null for a key the archive lacks
 *
 * What is read, once per archive: its last 64 KB. If they hold the whole central directory, that is the list of files.
 * Else the `@3dtilesIndex1@` entry is read: 24 bytes per file (the MD5 of its path, the offset of its local header),
 * far less than the central directory of a large archive. An archive without that entry (a plain ZIP) has its central
 * directory read instead.
 *
 * Then one range per file. The index gives no sizes, but the files follow each other: the next one's offset bounds the
 * read, which brings the local header and the data at once. Reads of one burst that are close together are merged
 * (range-getter.js). ZIP64, stored, deflated and Zstandard entries.
 *
 * A host that ignores Range is refused (source-fetch.js): the archive is never downloaded whole. An archive replaced
 * while the server runs is read again from its end.
 *
 * Spec: https://github.com/Maxar-Public/3tz-specification
 */
import crypto from 'node:crypto';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { ZIP_LOCAL_SIG, applyZip64Extra, parseCentralDirectory, readCentralEntry, readZipEnd, readZipMember, unpackMember, zipByteSource } from '../core/zip.js';
import { readRange } from './range-getter.js';

export const INDEX_NAME = '@3dtilesIndex1@';
const RECORD = 24;
const MAX_OPEN = Number(process.env.TILED_3TZ_MAX_OPEN) || 16;
// Past this, the gap to the next file is not read on trust: the local header is read first, for the true size.
const MAX_BLIND = 16 * 2 ** 20;
const isHttp = (s) => /^https?:\/\//i.test(s);
const shortName = (src) => src.split('?')[0].slice(-120);
const normalize = (key) => key.replace(/\\/g, '/').replace(/^(\.?\/)+/, '');

/** A hash table over the index's records (MD5 is uniform: its first four bytes are the slot), and the sorted offsets. */
function hashedIndex(buf, end) {
  const n = buf.length / RECORD;
  const size = 2 ** Math.ceil(Math.log2(Math.max(2, n * 2))), table = new Uint32Array(size), offsets = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    let slot = buf.readUInt32LE(i * RECORD) & (size - 1);
    while (table[slot]) slot = (slot + 1) & (size - 1);
    table[slot] = i + 1;
    offsets[i] = Number(buf.readBigUInt64LE(i * RECORD + 16));
  }
  offsets[n] = end;
  offsets.sort();
  return {
    size: n,
    /** The offset of a path's local header and the first byte that is not its own, or null. */
    find(key) {
      const md5 = crypto.createHash('md5').update(key).digest();
      for (let slot = md5.readUInt32LE(0) & (size - 1); table[slot]; slot = (slot + 1) & (size - 1)) {
        const at = (table[slot] - 1) * RECORD;
        if (md5.compare(buf, at, at + 16) !== 0) continue;
        const offset = Number(buf.readBigUInt64LE(at + 16));
        let lo = 0, hi = n;                                  // the first offset past this one
        while (lo < hi) { const mid = (lo + hi) >> 1; if (offsets[mid] > offset) hi = mid; else lo = mid + 1; }
        return { offset, limit: offsets[lo] };
      }
      return null;
    },
  };
}

/** True for the specification's index. This repo's packer wrote another one until 2026-12-16 (see pack.js). */
function isSpecIndex(buf, cdOffset) {
  if (!buf.length || buf.length % RECORD) return false;
  for (let at = 16; at < buf.length; at += RECORD) if (buf.readBigUInt64LE(at) >= BigInt(cdOffset)) return false;
  return true;
}

async function openArchive(src) {
  const raw = await zipByteSource(src);
  const bytes = { ...raw, read: isHttp(src) ? (begin, length) => readRange(src, begin, length) : raw.read };
  try {
    const end = await readZipEnd(raw, src);
    let directory = null;                                    // Promise<name → entry>, read when it is needed
    const entries = () => (directory ??= (async () => parseCentralDirectory(end.directory ?? await raw.read(end.cdOffset, end.cdSize), end.count, src))()
      .catch((e) => { directory = null; throw e; }));
    let index = null;
    if (end.directory) await entries();
    else {
      // the index is the archive's last file, so its directory entry is in the bytes already read
      for (let at = end.tail.lastIndexOf(INDEX_NAME); at >= 0 && !index; at = at > 0 ? end.tail.lastIndexOf(INDEX_NAME, at - 1) : -1) {
        const found = readCentralEntry(end.tail, at - 46);
        if (found?.name !== INDEX_NAME) continue;
        const buf = await readZipMember(raw, found.entry, INDEX_NAME);
        if (isSpecIndex(buf, end.cdOffset)) index = hashedIndex(buf, found.entry.offset);
        break;
      }
      if (!index) await entries();
    }
    console.log(`[3tz] ${shortName(src)}: ${end.size} bytes, ${index ? `${index.size} files in its index` : `${(await entries()).size} files in its central directory`}`);
    return { src, bytes, entries, index, close: raw.close };
  } catch (e) { await raw.close?.(); throw e; }
}

/** The file at `offset`, of which only that and an upper bound of its end are known. Null when the header names another file. */
async function readAt(archive, { offset, limit }, key) {
  const span = limit - offset;
  let buf = await archive.bytes.read(offset, span <= MAX_BLIND ? span : Math.min(span, 4096));
  if (buf.length < 30 || buf.readUInt32LE(0) !== ZIP_LOCAL_SIG) throw Object.assign(new Error(`zip: ${key}: no local header at ${offset}`), { staleZip: true });
  const nameLen = buf.readUInt16LE(26), extraLen = buf.readUInt16LE(28), start = 30 + nameLen + extraLen;
  if (buf.length < start) buf = await archive.bytes.read(offset, start);
  if (normalize(buf.toString('utf8', 30, 30 + nameLen)) !== key) return null;
  const e = applyZip64Extra({ method: buf.readUInt16LE(8), csize: buf.readUInt32LE(18), usize: buf.readUInt32LE(22), offset: 0 }, buf, 30 + nameLen, extraLen);
  if (buf.readUInt16LE(6) & 8 && !e.csize) return null;      // sizes after the data (a streamed archive): only the directory has them
  if (buf.length < start + e.csize) buf = Buffer.concat([buf, await archive.bytes.read(offset + buf.length, start + e.csize - buf.length)]);
  return unpackMember(buf.subarray(start, start + e.csize), e, key);
}

async function readKey(archive, key) {
  if (archive.index) {
    const hit = archive.index.find(key) ?? archive.index.find('/' + key);
    if (!hit) return null;
    const data = await readAt(archive, hit, key);
    if (data) return data;
  }
  const entries = await archive.entries();
  const e = entries.get(key) ?? entries.get('/' + key) ?? entries.get('./' + key);
  return e ? readZipMember(archive.bytes, e, key) : null;
}

const archives = new Map();                                  // URL, or path + size + date → Promise of the open archive, LRU order
function archiveOf(cacheKey, src) {
  let a = archives.get(cacheKey);
  if (a) { archives.delete(cacheKey); archives.set(cacheKey, a); return a; }
  a = openArchive(src);
  archives.set(cacheKey, a);
  a.catch(() => { if (archives.get(cacheKey) === a) archives.delete(cacheKey); });
  while (archives.size > MAX_OPEN) drop(archives.keys().next().value);
  return a;
}
function drop(cacheKey) {
  const a = archives.get(cacheKey);
  archives.delete(cacheKey);
  // a read under way on it may still use the file: closed a little later
  a?.then((x) => { if (x.close) setTimeout(() => x.close().catch(() => {}), 30_000).unref(); }, () => {});
}

/** The file `key` of the archive `src` (an http(s) URL or a local path) → Buffer, or null when the archive lacks it. */
export async function read3tz(src, key) {
  const name = normalize(key);
  if (!name || name.endsWith('/')) return null;
  let cacheKey = src;
  if (!isHttp(src)) {
    src = path.resolve(src);
    const { size, mtimeMs } = await fsp.stat(src).catch((e) => { throw e.code === 'ENOENT' ? Object.assign(new Error(`${path.basename(src)}: no such file`), { status: 404 }) : e; });
    cacheKey = `${src}|${size}|${mtimeMs}`;
  }
  try { return await readKey(await archiveOf(cacheKey, src), name); }
  catch (e) {
    if (!e.staleZip) throw e;
    drop(cacheKey);                                          // the archive was replaced at its URL: its end is read again, once
    return readKey(await archiveOf(cacheKey, src), name);
  }
}

/** Closes every archive (tests: Windows does not delete an open file). */
export async function close3tz() {
  const open = [...archives.values()]; archives.clear();
  for (const a of open) await a.then((x) => x.close?.(), () => {});
}

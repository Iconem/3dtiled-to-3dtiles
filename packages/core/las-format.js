/**
 * las-format.js — the bytes of a LAS 1.4 file (PDRF 7: XYZ + intensity + RGB): its 375-byte header and its 36-byte
 * point records. No imports and no Buffer, so the same code writes a LAS on the server (las-writer.js, which adds the
 * file handling) and in a browser (extract-core.js). And, at the end, where the standard dimensions sit in the records
 * of the other point formats, for the readers of decompressed LAZ (a COPC node, a Potree 1.x LAZ node).
 */
export const LAS_HEADER_SIZE = 375;   // LAS 1.4
export const LAS_RECORD_LEN = 36;
const PDRF = 7;                       // XYZ + intensity + return/classification + GPS time + RGB

const ascii = (u8, text, at) => { for (let i = 0; i < text.length; i++) u8[at + i] = text.charCodeAt(i) & 0xff; };

/**
 * The 375-byte LAS 1.4 header. `count` and `bbox` may be written later: write it first with neither, then again at
 * offset 0 once they are known.
 * @param {{scale:number[], offset:number[], count?:number, bbox?:{min:number[], max:number[]}|null}} o
 * @returns {Uint8Array}
 */
export function lasHeaderBytes({ scale, offset, count = 0, bbox = null }) {
  const u8 = new Uint8Array(LAS_HEADER_SIZE), h = new DataView(u8.buffer);
  ascii(u8, 'LASF', 0);
  h.setUint8(24, 1); h.setUint8(25, 4);                      // version 1.4
  ascii(u8, '3dtiled las-writer', 58);                       // generating software
  h.setUint16(94, LAS_HEADER_SIZE, true);                    // header size
  h.setUint32(96, LAS_HEADER_SIZE, true);                    // offset to point data (no VLRs)
  h.setUint32(100, 0, true);                                 // # VLRs
  h.setUint8(104, PDRF);                                     // point data record format
  h.setUint16(105, LAS_RECORD_LEN, true);                    // point data record length
  // legacy 32-bit count: valid only for PDRF 0–5; PDRF 6–10 → must be 0 (use the 64-bit field).
  h.setUint32(107, 0, true);
  h.setFloat64(131, scale[0], true); h.setFloat64(139, scale[1], true); h.setFloat64(147, scale[2], true);
  h.setFloat64(155, offset[0], true); h.setFloat64(163, offset[1], true); h.setFloat64(171, offset[2], true);
  const b = bbox || { min: [0, 0, 0], max: [0, 0, 0] };
  h.setFloat64(179, b.max[0], true); h.setFloat64(187, b.min[0], true);   // MaxX, MinX
  h.setFloat64(195, b.max[1], true); h.setFloat64(203, b.min[1], true);   // MaxY, MinY
  h.setFloat64(211, b.max[2], true); h.setFloat64(219, b.min[2], true);   // MaxZ, MinZ
  h.setBigUint64(247, BigInt(count), true);                  // 64-bit number of point records
  return u8;
}

let SRGB16 = null;
/**
 * A glTF vertex colour channel (COLOR_0 is linear, 0..1) → the 16-bit value a LAS holds, which is display-encoded (sRGB) as
 * the photographs it came from. The inverse of points-glb.js's srgbToLinear.
 */
export function lasColor(linear) {
  SRGB16 ??= Uint16Array.from({ length: 65536 }, (_, i) => { const v = i / 65535; return Math.round(65535 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
  return SRGB16[linear > 0 ? (linear < 1 ? Math.round(linear * 65535) : 65535) : 0];
}

/** One PDRF-7 record into `view` at byte `o`. Coordinates are already quantized int32; colours 0..65535. */
export function writeLasRecord(view, o, ix, iy, iz, intensity, r, g, b) {
  view.setInt32(o, ix, true); view.setInt32(o + 4, iy, true); view.setInt32(o + 8, iz, true);
  view.setUint16(o + 12, intensity & 0xffff, true);
  view.setUint8(o + 14, 0x11);      // return number 1 / number of returns 1
  view.setUint8(o + 15, 0);         // classification flags / scanner channel / dir / edge
  view.setUint8(o + 16, 0);         // classification
  view.setUint8(o + 17, 0);         // user data
  view.setInt16(o + 18, 0, true);   // scan angle
  view.setUint16(o + 20, 0, true);  // point source id
  view.setFloat64(o + 22, 0, true); // GPS time (PDRF 6+ requires it)
  view.setUint16(o + 30, r & 0xffff, true); view.setUint16(o + 32, g & 0xffff, true); view.setUint16(o + 34, b & 0xffff, true);
}

// ── Reading records ──────────────────────────────────────────────────────────────────────────────────────────────
// Where the standard dimensions sit in a LAS point record, by point format: [byte offset, how it is read, mask, shift].
// The same fields the `copc` library's extractors read (las/extractor.js), for the direct readers below: a view's getter is
// a closure call and a bounds check per value, which is most of the time of a point tile once its LAZ is decompressed.
const LAS_LEGACY = {                                        // formats 0 to 3
  Intensity: [12, 'u16'], ReturnNumber: [14, 'bits', 7, 0], NumberOfReturns: [14, 'bits', 56, 3],
  ScanDirectionFlag: [14, 'bits', 64, 6], EdgeOfFlightLine: [14, 'bits', 128, 7],
  Classification: [15, 'class'], Synthetic: [15, 'bits', 32, 5], KeyPoint: [15, 'bits', 64, 6], Withheld: [15, 'bits', 128, 7],
  Overlap: [15, 'overlap'],                                 // class 12 is the overlap flag there, and reads as class 0
  ScanAngle: [16, 'i8'], UserData: [17, 'bits', 255, 0], PointSourceId: [18, 'u16'],
};
const LAS_FIELDS = {
  0: LAS_LEGACY, 1: { ...LAS_LEGACY, GpsTime: [20, 'f64'] }, 2: LAS_LEGACY, 3: { ...LAS_LEGACY, GpsTime: [20, 'f64'] },
};
LAS_FIELDS[6] = LAS_FIELDS[7] = {
  Intensity: [12, 'u16'], ReturnNumber: [14, 'bits', 15, 0], NumberOfReturns: [14, 'bits', 240, 4],
  Synthetic: [15, 'bits', 1, 0], KeyPoint: [15, 'bits', 2, 1], Withheld: [15, 'bits', 4, 2], Overlap: [15, 'bits', 8, 3],
  ScannerChannel: [15, 'bits', 48, 4], ScanDirectionFlag: [15, 'bits', 64, 6], EdgeOfFlightLine: [15, 'bits', 128, 7],
  Classification: [16, 'bits', 255, 0], UserData: [17, 'bits', 255, 0], ScanAngle: [18, 'i16', 0.006], PointSourceId: [20, 'u16'],
  GpsTime: [22, 'f64'],
};
LAS_FIELDS[8] = { ...LAS_FIELDS[7], Infrared: [36, 'u16'] };
export const LAS_RGB = { 2: 20, 3: 28, 7: 30, 8: 30 };      // byte offset of Red; Green and Blue follow, 16 bits each

/**
 * What reads decompressed point records directly (`records`: { buffer, header, eb? } as the `copc` library has them, `n`
 * records), or null when they are not there or not of a format listed above:
 * { u8, dv, len (bytes per record), pdrf, fields, scale, offset, own (dimension names the file redefines as extra bytes) }.
 */
export function lasRecords(records, n) {
  const header = records?.header, buf = records?.buffer;
  const fields = header && LAS_FIELDS[header.pointDataRecordFormat], len = header?.pointDataRecordLength;
  if (!fields || !buf || !(len > 0) || buf.byteLength !== n * len) return null;
  return { u8: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), dv: new DataView(buf.buffer, buf.byteOffset, buf.byteLength),
    len, pdrf: header.pointDataRecordFormat, fields, scale: header.scale, offset: header.offset, own: new Set((records.eb ?? []).map((e) => e.name)) };
}

/** One standard dimension of every record into `out`; false when this format does not hold it at a fixed place. */
export function readLasField(rec, key, n, out) {
  const f = rec.own.has(key) ? null : rec.fields[key];
  if (!f) return false;
  const { u8, len } = rec, [at, kind, mask, shift] = f;
  if (kind === 'bits') for (let i = 0, o = at; i < n; i++, o += len) out[i] = (u8[o] & mask) >> shift;
  else if (kind === 'u16') for (let i = 0, o = at; i < n; i++, o += len) out[i] = u8[o] | (u8[o + 1] << 8);
  else if (kind === 'class') for (let i = 0, o = at; i < n; i++, o += len) { const c = u8[o] & 31; out[i] = c === 12 ? 0 : c; }
  else if (kind === 'overlap') for (let i = 0, o = at; i < n; i++, o += len) out[i] = (u8[o] & 31) === 12 ? 1 : 0;
  else if (kind === 'i8') for (let i = 0, o = at; i < n; i++, o += len) out[i] = (u8[o] << 24) >> 24;
  else if (kind === 'i16') for (let i = 0, o = at; i < n; i++, o += len) out[i] = (((u8[o] | (u8[o + 1] << 8)) << 16) >> 16) * mask;
  else if (kind === 'f64') for (let i = 0, o = at; i < n; i++, o += len) out[i] = rec.dv.getFloat64(o, true);
  else return false;
  return true;
}

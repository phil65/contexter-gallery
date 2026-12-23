/** Recompresses uncompressed ZIP archives (like formcad's 3MF) with DEFLATE, and writes new ones. */
import { deflateRawSync } from "node:zlib";

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i]!;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function recompressZip(input: Uint8Array): Uint8Array {
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  let eocd = -1;
  for (let i = input.length - 22; i >= Math.max(0, input.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return input;

  const entryCount = view.getUint16(eocd + 10, true);
  let cdOff = view.getUint32(eocd + 16, true);
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (let i = 0; i < entryCount; i++) {
    if (view.getUint32(cdOff, true) !== 0x02014b50) return input;
    const method = view.getUint16(cdOff + 10, true);
    const compSize = view.getUint32(cdOff + 20, true);
    const nameLen = view.getUint16(cdOff + 28, true);
    const extraLen = view.getUint16(cdOff + 30, true);
    const commentLen = view.getUint16(cdOff + 32, true);
    const localOff = view.getUint32(cdOff + 42, true);
    const name = input.subarray(cdOff + 46, cdOff + 46 + nameLen);
    cdOff += 46 + nameLen + extraLen + commentLen;

    if (view.getUint32(localOff, true) !== 0x04034b50) return input;
    const lNameLen = view.getUint16(localOff + 26, true);
    const lExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const raw = input.subarray(dataStart, dataStart + compSize);

    let outMethod = method;
    let outData: Uint8Array = raw;
    const outUncomp = compSize;
    const outCrc = crc32(raw);

    if (method === 0 && raw.length > 64) {
      const deflated = deflateRawSync(raw, { level: 9 });
      if (deflated.length < raw.length) {
        outMethod = 8;
        outData = new Uint8Array(deflated.buffer, deflated.byteOffset, deflated.byteLength);
      }
    } else if (method !== 0) {
      // Keep already-compressed entries untouched
      return input;
    }

    const lfh = new Uint8Array(30 + name.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, outMethod, true);
    lv.setUint32(14, outCrc, true);
    lv.setUint32(18, outData.length, true);
    lv.setUint32(22, outUncomp, true);
    lv.setUint16(26, name.length, true);
    lfh.set(name, 30);

    const cdh = new Uint8Array(46 + name.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, outMethod, true);
    cv.setUint32(16, outCrc, true);
    cv.setUint32(20, outData.length, true);
    cv.setUint32(24, outUncomp, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cdh.set(name, 46);

    localParts.push(lfh, outData);
    cdParts.push(cdh);
    offset += lfh.length + outData.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entryCount, true);
  ev.setUint16(10, entryCount, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + 22;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of [...localParts, ...cdParts, end]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

/** A ZIP of the given files (DEFLATE where it helps, else stored), with a fixed timestamp. */
export function createZip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;
  // 1980-01-01 00:00: the same bytes for the same files
  const dosTime = 0;
  const dosDate = (0 << 9) | (1 << 5) | 1;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const deflated = deflateRawSync(file.data, { level: 9 });
    const useDeflate = deflated.length < file.data.length;
    const data = useDeflate
      ? new Uint8Array(deflated.buffer, deflated.byteOffset, deflated.byteLength)
      : file.data;
    const method = useDeflate ? 8 : 0;

    const lfh = new Uint8Array(30 + name.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, method, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, file.data.length, true);
    lv.setUint16(26, name.length, true);
    lfh.set(name, 30);

    const cdh = new Uint8Array(46 + name.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, file.data.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    cdh.set(name, 46);

    localParts.push(lfh, data);
    cdParts.push(cdh);
    offset += lfh.length + data.length;
  }

  const cdSize = cdParts.reduce((s, p) => s + p.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const out = new Uint8Array(offset + cdSize + 22);
  let pos = 0;
  for (const part of [...localParts, ...cdParts, end]) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

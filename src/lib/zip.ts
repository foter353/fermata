/**
 * ZIP без сжатия (звук и так сжат). Архив собирается из ссылок на файлы, а не из их содержимого,
 * поэтому копия на несколько гигабайт не занимает столько же памяти. Для больших архивов — ZIP64.
 */
export interface ZipEntry { name: string; data: Blob }
type Progress = (bytes: number) => void;

const TABLES = (() => {
  const t = Array.from({ length: 8 }, () => new Uint32Array(256));
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    t[0][i] = c;
  }
  for (let i = 0; i < 256; i++) for (let k = 1; k < 8; k++) t[k][i] = (t[k - 1][i] >>> 8) ^ t[0][t[k - 1][i] & 255];
  return t;
})();

async function crc32(blob: Blob, progress: Progress): Promise<number> {
  let c = 0xffffffff;
  const [t0, t1, t2, t3, t4, t5, t6, t7] = TABLES;
  const step = 4 << 20;
  for (let at = 0; at < blob.size; at += step) {
    const b = new Uint8Array(await blob.slice(at, at + step).arrayBuffer());
    let i = 0;
    for (const end = b.length - 7; i < end; i += 8) {
      c ^= b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
      c = t7[c & 255] ^ t6[(c >>> 8) & 255] ^ t5[(c >>> 16) & 255] ^ t4[c >>> 24] ^ t3[b[i + 4]] ^ t2[b[i + 5]] ^ t1[b[i + 6]] ^ t0[b[i + 7]];
    }
    for (; i < b.length; i++) c = t0[(c ^ b[i]) & 255] ^ (c >>> 8);
    progress(b.length);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const MAX = 0xffffffff;
const bytes = (size: number, fill: (v: DataView) => void) => {
  const v = new DataView(new ArrayBuffer(size));
  fill(v);
  return v.buffer;
};

export async function buildZip(entries: ZipEntry[], progress: Progress): Promise<Blob> {
  const parts: BlobPart[] = [];
  const central: BlobPart[] = [];
  let offset = 0;
  let dirSize = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const { name, data } of entries) {
    const label = new TextEncoder().encode(name);
    const crc = await crc32(data, progress);
    const big = data.size >= MAX || offset >= MAX;
    const common = (v: DataView, at: number) => {
      v.setUint16(at, big ? 45 : 20, true);
      v.setUint16(at + 2, 0x0800, true); // имена в UTF-8
      v.setUint16(at + 6, time, true);
      v.setUint16(at + 8, day, true);
      v.setUint32(at + 10, crc, true);
      v.setUint32(at + 14, big ? MAX : data.size, true);
      v.setUint32(at + 18, big ? MAX : data.size, true);
      v.setUint16(at + 22, label.length, true);
    };
    const head = bytes(30, (v) => { v.setUint32(0, 0x04034b50, true); common(v, 4); v.setUint16(28, big ? 20 : 0, true); });
    const extra = big ? bytes(20, (v) => { v.setUint16(0, 1, true); v.setUint16(2, 16, true); v.setBigUint64(4, BigInt(data.size), true); v.setBigUint64(12, BigInt(data.size), true); }) : new ArrayBuffer(0);
    const at = offset;
    parts.push(head, label, extra, data);
    offset += 30 + label.length + extra.byteLength + data.size;
    const cExtra = big ? bytes(28, (v) => { v.setUint16(0, 1, true); v.setUint16(2, 24, true); v.setBigUint64(4, BigInt(data.size), true); v.setBigUint64(12, BigInt(data.size), true); v.setBigUint64(20, BigInt(at), true); }) : new ArrayBuffer(0);
    central.push(bytes(46, (v) => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 45, true); common(v, 6); v.setUint16(30, cExtra.byteLength, true); v.setUint32(42, big ? MAX : at, true); }), label, cExtra);
    dirSize += 46 + label.length + cExtra.byteLength;
  }
  const n = entries.length;
  const tail64 = bytes(76, (v) => {
    v.setUint32(0, 0x06064b50, true); v.setBigUint64(4, 44n, true); v.setUint16(12, 45, true); v.setUint16(14, 45, true);
    v.setBigUint64(24, BigInt(n), true); v.setBigUint64(32, BigInt(n), true); v.setBigUint64(40, BigInt(dirSize), true); v.setBigUint64(48, BigInt(offset), true);
    v.setUint32(56, 0x07064b50, true); v.setBigUint64(64, BigInt(offset + dirSize), true); v.setUint32(72, 1, true);
  });
  const big = offset >= MAX || n >= 0xffff;
  const tail = bytes(22, (v) => {
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, Math.min(n, 0xffff), true); v.setUint16(10, Math.min(n, 0xffff), true);
    v.setUint32(12, dirSize, true); v.setUint32(16, Math.min(offset, MAX), true);
  });
  return new Blob([...parts, ...central, ...(big ? [tail64] : []), tail], { type: 'application/zip' });
}

/** Читает оглавление архива. Содержимое файлов достаётся по одному, когда понадобится. */
export async function openZip(zip: Blob): Promise<Map<string, () => Promise<Blob>>> {
  const view = async (from: number, to: number) => new DataView(await zip.slice(from, to).arrayBuffer());
  const base = Math.max(0, zip.size - 65_557);
  const end = await view(base, zip.size);
  let i = end.byteLength - 22;
  while (i >= 0 && end.getUint32(i, true) !== 0x06054b50) i--;
  if (i < 0) throw new Error('Это не архив ZIP или он повреждён');
  let count = end.getUint16(i + 10, true);
  let size = end.getUint32(i + 12, true);
  let start = end.getUint32(i + 16, true);
  if (i >= 20 && end.getUint32(i - 20, true) === 0x07064b50) {
    const at = Number(end.getBigUint64(i - 12, true));
    const z = await view(at, at + 56);
    count = Number(z.getBigUint64(32, true));
    size = Number(z.getBigUint64(40, true));
    start = Number(z.getBigUint64(48, true));
  }
  const dir = await view(start, start + size);
  const out = new Map<string, () => Promise<Blob>>();
  let p = 0;
  for (let k = 0; k < count; k++) {
    if (dir.getUint32(p, true) !== 0x02014b50) throw new Error('Архив повреждён');
    const method = dir.getUint16(p + 10, true);
    let packed = dir.getUint32(p + 20, true);
    const real = dir.getUint32(p + 24, true);
    const [nameLen, extraLen, noteLen] = [dir.getUint16(p + 28, true), dir.getUint16(p + 30, true), dir.getUint16(p + 32, true)];
    let at = dir.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, nameLen));
    for (let e = p + 46 + nameLen; e < p + 46 + nameLen + extraLen; e += 4 + dir.getUint16(e + 2, true)) {
      if (dir.getUint16(e, true) !== 1) continue;
      let q = e + 4;
      if (real === MAX) q += 8;
      if (packed === MAX) { packed = Number(dir.getBigUint64(q, true)); q += 8; }
      if (at === MAX) at = Number(dir.getBigUint64(q, true));
    }
    out.set(name, async () => {
      const h = await view(at, at + 30);
      const from = at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
      const raw = zip.slice(from, from + packed);
      if (method === 0) return raw;
      if (method !== 8) throw new Error('Неизвестный способ сжатия');
      return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    });
    p += 46 + nameLen + extraLen + noteLen;
  }
  return out;
}

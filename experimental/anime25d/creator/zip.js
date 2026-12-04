export const limits = Object.freeze({
  archive: 48 * 1024 * 1024,
  png: 12 * 1024 * 1024,
  json: 2 * 1024 * 1024,
  rig: 16 * 1024 * 1024,
  total: 48 * 1024 * 1024,
  entries: 180,
  pixels: 48_000_000
});

export function packageFileLimit(path) {
  if (/(?:^|\/)rig\.json$/i.test(path)) return limits.rig;
  return /\.json$/i.test(path) ? limits.json : limits.png;
}

export function requireInput(condition, message) {
  if (!condition) throw new Error(message);
}

export function packagePath(input) {
  requireInput(typeof input === 'string' && input.length > 0 && input.length <= 240 &&
    !/^[\/]|[\\:*?"<>|\x00-\x1f\x7f]/.test(input) && input.split('/').every(part =>
      part && !/[ .]$/.test(part) && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)),
  'Ein Paketpfad ist ungültig. Verwende relative Dateinamen innerhalb des Pakets.');
  return input.normalize('NFC');
}

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  for (let bit = 0; bit < 8; bit++) byte = (byte >>> 1) ^ ((byte & 1) ? 0xedb88320 : 0);
  return byte;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function endOfDirectory(view) {
  for (let offset = view.byteLength - 22; offset >= Math.max(0, view.byteLength - 65557); offset--) {
    if (view.getUint32(offset, true) === 0x06054b50 && offset + 22 + view.getUint16(offset + 20, true) === view.byteLength) {
      return offset;
    }
  }
  throw new Error('Die ZIP-Datei ist unvollständig oder beschädigt.');
}

async function unpack(blob, entry) {
  const source = blob.slice(entry.start, entry.end);
  if (entry.method === 0) return new Uint8Array(await source.arrayBuffer());
  let stream;
  try {
    stream = source.stream().pipeThrough(new DecompressionStream('deflate-raw'));
  } catch {
    throw new Error('Dieser Browser kann komprimierte ZIPs nicht öffnen. Verwende einen aktuellen Browser oder ein unkomprimiertes ZIP.');
  }
  const output = new Uint8Array(entry.size);
  const reader = stream.getReader();
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      requireInput(offset + value.length <= output.length, 'Die ZIP-Datei entpackt mehr Daten als angegeben.');
      output.set(value, offset);
      offset += value.length;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  requireInput(offset === output.length, 'Eine Datei im ZIP ist abgeschnitten.');
  return output;
}

export async function readZip(blob, policy = { ...limits, file: packageFileLimit }) {
  requireInput(blob.size <= policy.archive, 'Das ZIP überschreitet die zulässige Paketgröße.');
  const binary = await blob.arrayBuffer();
  const view = new DataView(binary);
  const u16 = index => view.getUint16(index, true);
  const u32 = index => view.getUint32(index, true);
  const eocd = endOfDirectory(view);
  const count = u16(eocd + 10);
  const first = u32(eocd + 16);
  requireInput(!u16(eocd + 4) && !u16(eocd + 6) && count === u16(eocd + 8) &&
    count > 0 && count <= policy.entries && first + u32(eocd + 12) === eocd,
  'Erwartet wird ein einzelnes ZIP ohne ZIP64 und mit höchstens 180 Einträgen.');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const names = new Set();
  const entries = [];
  let cursor = first;
  let total = 0;
  for (let i = 0; i < count; i++) {
    requireInput(cursor + 46 <= eocd && u32(cursor) === 0x02014b50, 'Das ZIP-Verzeichnis ist beschädigt.');
    const flags = u16(cursor + 8), method = u16(cursor + 10);
    const compressed = u32(cursor + 20), size = u32(cursor + 24);
    const nameSize = u16(cursor + 28);
    const local = u32(cursor + 42);
    const next = cursor + 46 + nameSize + u16(cursor + 30) + u16(cursor + 32);
    requireInput(next <= eocd && local + 30 <= first && u32(local) === 0x04034b50,
      'Eine ZIP-Dateiangabe liegt außerhalb des Archivs.');
    const rawName = new Uint8Array(binary, cursor + 46, nameSize);
    const original = decoder.decode(rawName);
    const directory = original.endsWith('/');
    const path = packagePath(directory ? original.slice(0, -1) : original);
    const type = (u32(cursor + 38) >>> 28) & 15;
    requireInput((type === 0 || type === 8 || (type === 4 && directory)) &&
      !u16(cursor + 34) && (flags & ~0x80e) === 0 && (method === 0 || method === 8),
    'Das ZIP enthält einen Link, eine verschlüsselte Datei oder ein nicht unterstütztes Kompressionsformat.');
    const start = local + 30 + u16(local + 26) + u16(local + 28);
    const end = start + compressed;
    const key = path.toLowerCase();
    requireInput(!names.has(key), 'Das ZIP enthält einen doppelten Dateipfad: ' + path);
    names.add(key);
    requireInput(end <= first && u16(local + 26) === nameSize && u16(local + 6) === flags &&
      u16(local + 8) === method && rawName.every((byte, index) => byte === view.getUint8(local + 30 + index)),
    'Das ZIP-Verzeichnis widerspricht einem Dateikopf.');
    requireInput((flags & 8) !== 0 || (u32(local + 14) === u32(cursor + 16) &&
      u32(local + 18) === compressed && u32(local + 22) === size), 'Die ZIP-Größen oder Prüfsummen sind widersprüchlich.');
    const fileLimit = policy.file(path);
    total += size;
    requireInput(size <= fileLimit && total <= policy.total && (method !== 0 || size === compressed) &&
      (!directory || size === 0), 'Das ZIP überschreitet die erlaubte entpackte Größe.');
    entries.push({ path, directory, local, start, end, method, size, checksum: u32(cursor + 16) });
    cursor = next;
  }
  requireInput(cursor === eocd, 'Das ZIP-Verzeichnis ist unvollständig.');
  entries.sort((a, b) => a.local - b.local);
  requireInput(entries.every((entry, i) => !i || entries[i - 1].end <= entry.local), 'ZIP-Dateieinträge überlappen sich.');
  const files = new Map();
  for (const entry of entries) {
    if (entry.directory) continue;
    files.set(entry.path, async () => {
      const data = await unpack(blob, entry);
      requireInput(crc32(data) === entry.checksum, 'Die ZIP-Prüfsumme stimmt nicht: ' + entry.path);
      return new Blob([data]);
    });
  }
  return files;
}

export async function writeZip(files, policy = { ...limits, file: packageFileLimit }) {
  requireInput(files.size > 0 && files.size <= policy.entries, 'Das Paket enthält mehr als 180 Dateien.');
  const names = new Set();
  const encoder = new TextEncoder();
  const local = [], directory = [];
  let offset = 0, directorySize = 0, total = 0;
  for (const [name, blob] of files) {
    const path = packagePath(name);
    const key = path.toLowerCase();
    requireInput(!names.has(key), 'Doppelter Paketpfad: ' + path);
    names.add(key);
    const { size } = blob;
    total += size;
    requireInput(size <= policy.file(path) && total <= policy.total,
      'Das fertige Paket überschreitet die Dateigrößengrenze. Kürze oder verkleinere einzelne Ebenen.');
    const fileName = encoder.encode(path);
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const header = new DataView(new ArrayBuffer(30 + fileName.length));
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 0x800, true);
    header.setUint16(12, 0x21, true); // 1980-01-01, the minimum DOS date.
    header.setUint32(14, crc, true);
    header.setUint32(18, size, true);
    header.setUint32(22, size, true);
    header.setUint16(26, fileName.length, true);
    new Uint8Array(header.buffer, 30).set(fileName);
    const record = new DataView(new ArrayBuffer(46 + fileName.length));
    record.setUint32(0, 0x02014b50, true);
    record.setUint16(4, 20, true);
    new Uint8Array(record.buffer, 6, 24).set(new Uint8Array(header.buffer, 4, 24));
    record.setUint32(42, offset, true);
    new Uint8Array(record.buffer, 46).set(fileName);
    local.push(header.buffer, blob);
    directory.push(record.buffer);
    offset += header.byteLength + size;
    directorySize += record.byteLength;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.size, true);
  end.setUint16(10, files.size, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  requireInput(offset + directorySize + end.byteLength <= policy.archive, 'Das fertige ZIP überschreitet die zulässige Paketgröße.');
  return new Blob([...local, ...directory, end.buffer], { type: 'application/zip' });
}

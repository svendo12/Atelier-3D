import { prepareCharacter } from '../character-asset.js';
import { layerRoles, recognizeLayer } from './layers.js';
import { limits, packageFileLimit, packagePath, readZip, requireInput } from './zip.js';

const signature = [137, 80, 78, 71, 13, 10, 26, 10];
export const packageFormat = 'atelier-character-package';
export const extensionNames = ['faceExpressions', 'hairPreview', 'eyeGaze', 'poseCorrections'];

export const plainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

async function readJson(blob, pathname = 'manifest.json') {
  const limit = packageFileLimit(pathname);
  requireInput(blob.size <= limit, `Die JSON-Datei darf höchstens ${limit / (1024 * 1024)} MiB groß sein.`);
  let parsed;
  try { parsed = JSON.parse(await blob.text()); }
  catch { throw new Error('Die JSON-Datei ist beschädigt.'); }
  requireInput(plainObject(parsed), 'Erwartet wird ein JSON-Objekt.');
  return parsed;
}

function folderOf(path) {
  return path.slice(0, path.lastIndexOf('/') + 1);
}

async function selectedFiles(files) {
  if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
    const entries = await readZip(files[0]);
    const roots = [...entries.keys()].filter(path => /^(?:[^/]+\/)?manifest\.json$/i.test(path));
    const manifest = roots.find(path => !path.includes('/')) ?? (roots.length === 1 ? roots[0] : null);
    requireInput(manifest, 'Das ZIP braucht eine manifest.json im Hauptordner oder direkt in einem einzigen Paketordner.');
    const prefix = folderOf(manifest);
    return {
      files: new Map([...entries].filter(([path]) => path.startsWith(prefix)).map(([path, read]) => [path.slice(prefix.length), read])),
      manifest: manifest.slice(prefix.length), name: files[0].name.replace(/\.zip$/i, '')
    };
  }

  requireInput(files.length > 0 && files.length <= 96 && files.every(file => /\.(png|json)$/i.test(file.name)),
    'Wähle ein ZIP oder bis zu 96 PNGs mit höchstens einer optionalen JSON-Datei.');
  requireInput(files.reduce((sum, file) => sum + file.size, 0) <= limits.total, 'Die Dateien dürfen zusammen höchstens 48 MiB groß sein.');
  const entries = new Map();
  const names = new Set();
  let manifest;
  for (const file of files) {
    const path = packagePath(file.name);
    requireInput(!names.has(path.toLowerCase()), 'Doppelter Dateiname: ' + path);
    names.add(path.toLowerCase());
    if (/\.json$/i.test(path)) {
      requireInput(!manifest, 'Wähle höchstens eine JSON-Datei zusammen mit den PNGs.');
      manifest = path;
    }
    entries.set(path, async () => file);
  }
  return { files: entries, manifest, name: 'Neue Animefigur' };
}

function readArtboard(value) {
  const { width, height, originX = width / 2, originY = height } = value ?? {};
  requireInput([width, height].every(n => Number.isInteger(n) && n >= 32 && n <= 4096) &&
    Number.isFinite(originX) && originX >= 0 && originX <= width &&
    Number.isFinite(originY) && originY >= 0 && originY <= height, 'Die Leinwand muss zwischen 32 und 4096 Pixel je Seite groß sein.');
  return { width, height, originX, originY };
}

function recordMap(value, description) {
  requireInput(value === undefined || plainObject(value), description);
  return value ?? {};
}

function readRect(config, bitmap, board, path) {
  const rect = config?.rect;
  if (rect === undefined) {
    requireInput(bitmap.width === board.width && bitmap.height === board.height,
      path + ' hat eine andere Größe als die Leinwand. Gib für zugeschnittene PNGs ein rect im Manifest an.');
    return [0, 0, bitmap.width, bitmap.height];
  }
  requireInput(Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite) &&
    rect[0] >= 0 && rect[1] >= 0 && rect[2] === bitmap.width && rect[3] === bitmap.height &&
    rect[0] + rect[2] <= board.width && rect[1] + rect[3] <= board.height,
  'Der Bildausschnitt passt nicht zur Leinwand oder zur PNG-Größe: ' + path);
  return rect;
}

async function readBitmap(blob, path, budget, alphaCanvas) {
  requireInput(blob.size <= limits.png, 'Die PNG-Datei ist größer als 12 MiB: ' + path);
  const head = new DataView(await blob.slice(0, 33).arrayBuffer());
  requireInput(head.byteLength === 33 && signature.every((byte, i) => byte === head.getUint8(i)) &&
    head.getUint32(8) === 13 && head.getUint32(12) === 0x49484452, 'Keine gültige PNG-Datei: ' + path);
  const width = head.getUint32(16), height = head.getUint32(20);
  requireInput(width >= 1 && height >= 1 && width <= 4096 && height <= 4096 && budget.used + width * height <= limits.pixels,
    'Die PNGs überschreiten die erlaubte Bildgröße: ' + path);
  budget.used += width * height;
  let bitmap;
  try { bitmap = await createImageBitmap(new Blob([blob], { type: 'image/png' })); }
  catch { throw new Error('Diese PNG-Datei konnte nicht gelesen werden: ' + path); }
  try {
    requireInput(bitmap.width === width && bitmap.height === height, 'Die PNG-Abmessungen sind widersprüchlich: ' + path);
    alphaCanvas.width = width;
    alphaCanvas.height = height;
    const ctx = alphaCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let left = width, top = height, right = 0, bottom = 0, hasTransparency = false;
    let minX = width, minY = height, maxX = 0, maxY = 0;
    for (let y = 0, index = 3; y < height; y++) {
      for (let x = 0; x < width; x++, index += 4) {
        const alpha = pixels[index];
        if (alpha < 255) hasTransparency = true;
        if (alpha > 0) {
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x + 1);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y + 1);
        }
        if (alpha <= 16) continue;
        left = Math.min(left, x);
        right = Math.max(right, x + 1);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y + 1);
      }
    }
    requireInput(right > left && bottom > top, 'Die PNG-Datei ist vollständig transparent: ' + path);
    return { bitmap, blob, box: [left, top, right, bottom], alphaBounds: [minX, minY, maxX, maxY], hasTransparency };
  } catch (error) {
    bitmap.close();
    throw error;
  }
}

function manifestPath(path) {
  const parts = packagePath(path).split('/');
  requireInput(/\.json$/i.test(parts.at(-1)), 'Ein Manifestpfad muss auf eine JSON-Datei zeigen.');
  return parts.join('/');
}

async function loadExtensions(spec, read) {
  const extensions = {}, extensionErrors = [];
  for (const [name, value] of Object.entries(recordMap(spec, 'Ungültige Zusatzmanifeste.'))) {
    try {
      requireInput(extensionNames.includes(name), 'Unbekannter Typ für ein Zusatzmanifest.');
      const path = manifestPath(value);
      const data = await read(path);
      requireInput(data.version === 1 && typeof data.model === 'string' && data.model.trim() && (name === 'eyeGaze'
        ? typeof data.atlas === 'string' && plainObject(data.eyes)
        : data.format === 'atelier-anime25d-layer-set' && Array.isArray(data.layers) && data.layers.length <= 96),
      'Ungültiges Zusatzmanifest: ' + path);
      const images = name === 'eyeGaze' ? [data.atlas] : data.layers.map(layer => layer?.image);
      extensions[name] = { data, images: images.map(image => folderOf(path) + packagePath(image)) };
    } catch (error) {
      extensionErrors.push(error.message);
    }
  }
  return { extensions, extensionErrors };
}

function segmentedConfigs(items, files) {
  requireInput(items === undefined || (Array.isArray(items) && items.length <= 96), 'Ungültige Ebenenliste im Manifest.');
  const result = new Map();
  for (const config of items ?? []) {
    const path = packagePath(config?.path);
    requireInput(/\.png$/i.test(path) && files.has(path) && !result.has(path), 'PNG-Ebene fehlt oder ist doppelt eingetragen: ' + path);
    requireInput(config.role === undefined || config.role === '' || layerRoles.has(config.role), 'Unbekannte Ebenenrolle: ' + path);
    requireInput(config.label === undefined || (typeof config.label === 'string' && config.label.length <= 240),
      'Ungültiger Ebenenname: ' + path);
    requireInput(config.order === undefined || (Number.isFinite(config.order) && Math.abs(config.order) <= 1000),
      'Ungültige Ebenenreihenfolge: ' + path);
    result.set(path, config);
  }
  return result;
}

export async function loadDrawing(selection) {
  const { files, manifest: path, name } = await selectedFiles(selection);
  async function readBlob(pathname) {
    const get = files.get(pathname);
    requireInput(get, 'Datei fehlt im Paket: ' + pathname);
    return get();
  }
  const read = async pathname => readJson(await readBlob(pathname), pathname);
  const manifest = path ? await read(path) : {};
  const wrapped = manifest.format === packageFormat;
  const direct = manifest.format === 'atelier-anime25d';
  requireInput(!path || direct || (wrapped && manifest.version === 1 && manifest.view === 'front' &&
    typeof manifest.name === 'string' && manifest.name.trim() && manifest.name.length <= 100),
  'Erwartet wird ein Atelier-Charakterpaket Version 1 in Vorderansicht.');
  const editingSource = manifest.authoring;
  requireInput(editingSource === undefined || (wrapped && plainObject(editingSource) && Array.isArray(editingSource.layers)),
    'Die Quelldaten für die Ebenenbearbeitung sind ungültig.');
  const basePath = direct ? path : editingSource || manifest.bodyManifest === undefined ? null : manifestPath(manifest.bodyManifest);
  const body = direct ? manifest : basePath ? await read(basePath) : null;
  const artboard = body ? readArtboard(body.artboard) : manifest.artboard ? readArtboard(manifest.artboard) : null;
  if (body) prepareCharacter(body, new URL(basePath, 'https://atelier.invalid/'));
  const { extensions, extensionErrors } = await loadExtensions(editingSource ? editingSource.extensions : manifest.extensions, read);
  const extensionImages = new Set(Object.values(extensions).flatMap(ext => ext.images));
  const overrides = body ? new Map() : segmentedConfigs(editingSource?.layers ?? manifest.layers, files);
  const paths = body ? [...new Set(body.layers.map(layer => folderOf(basePath) + layer.image))] :
    editingSource ? [...overrides.keys()] : [...files.keys()].filter(entry => /\.png$/i.test(entry) && !extensionImages.has(entry));
  requireInput(paths.length > 0 && paths.length <= 96, 'Importiere mindestens eine und höchstens 96 Zeichnungsebenen.');
  requireInput(paths.length + extensionImages.size <= limits.entries, 'Das Paket enthält zu viele Bilddateien.');
  const aliases = recordMap(manifest.aliases, 'Ungültige Alias-Zuordnung.');
  requireInput(Object.entries(aliases).length <= 180 && Object.entries(aliases).every(([key, value]) =>
    key.length <= 100 && /[\p{L}0-9]/u.test(key) && layerRoles.has(value)), 'Ungültige Alias-Zuordnung.');

  const decoded = new Map();
  const alphaCanvas = document.createElement('canvas');
  const budget = { used: 0 };
  async function decode(png) {
    requireInput(/\.png$/i.test(png), 'Erwartet wird eine PNG-Datei: ' + png);
    if (!decoded.has(png)) decoded.set(png, await readBitmap(await readBlob(png), png, budget, alphaCanvas));
    return decoded.get(png);
  }
  try {
    for (const png of paths) await decode(png);
    const extensionFiles = new Map();
    for (const [type, { images }] of Object.entries(extensions)) {
      try {
        for (const png of images) await decode(png);
        for (const png of images) extensionFiles.set(png, decoded.get(png).blob);
      } catch (error) {
        extensionErrors.push(error.message);
        delete extensions[type];
      }
    }
    const first = decoded.get(paths[0]).bitmap;
    const board = artboard ?? readArtboard({ width: first.width, height: first.height });
    const layers = body ? body.layers.map(layer => {
      const source = folderOf(basePath) + layer.image;
      const [left, bottom, right, top] = layer.bounds;
      return { path: source, label: layer.id, role: layer.kind, order: layer.order,
        rect: [left + board.originX, board.originY - top, right - left, top - bottom], ...decoded.get(source) };
    }) : paths.map(png => {
      const data = decoded.get(png);
      const config = overrides.get(png);
      return { path: png, label: config?.label || png, role: config?.role ?? recognizeLayer(png, aliases),
        order: config?.order, rect: readRect(config, data.bitmap, board, png), ...data };
    });
    const retained = new Set(paths);
    for (const [png, data] of decoded) if (!retained.has(png)) data.bitmap.close();
    return { name: manifest.name?.trim() || name, artboard: board, layers, native: body,
      manifest, extensions, extensionFiles, extensionErrors, jointsPx: recordMap(manifest.jointsPx, 'Ungültige Gelenkpunkte im Manifest.') };
  } catch (error) {
    for (const { bitmap } of decoded.values()) bitmap.close();
    throw error;
  } finally {
    alphaCanvas.width = alphaCanvas.height = 1;
  }
}

export function releaseDrawing(drawing) {
  for (const bitmap of new Set(drawing?.layers.map(layer => layer.bitmap))) bitmap.close();
}

export async function parseDraft(file) {
  return readJson(file);
}

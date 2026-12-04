import { storageName } from './edition.mjs';
import { assertProjectEnvelope } from './anatomy/project-envelope.mjs';
import { readZip, writeZip, requireInput } from './anime25d/creator/zip.js';

export const vrmLimit = 96 * 1024 * 1024;
const zipLimits = { entries: 3, archive: vrmLimit + 2 * 1024 * 1024, total: vrmLimit + 1024 * 1024,
  file: name => name === 'original.vrm' ? vrmLimit : name === 'original.zip' ? 48 * 1024 * 1024 : 512 * 1024 };
const keyPattern = /^[a-f0-9]{64}$/;
export const styles = new Map([
  ['realistic','Realistisch'], ['semi-realistic-anime','Semi-realistischer Anime'],
  ['classic-anime','Klassischer Anime / Manga'], ['chibi','Chibi']
]);
export const sources = ['template', 'vrm', 'openbone'];
let database;

export async function fingerprint(blob) {
  requireInput(blob instanceof Blob && blob.size > 0 && blob.size <= vrmLimit, 'Die Originaldatei fehlt oder überschreitet 96 MiB.');
  requireInput(crypto.subtle, 'Für die lokale SHA-256-Prüfung wird Live Server auf localhost oder HTTPS benötigt.');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

function db() {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(storageName('atelier3d-personal-library'), 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('characters', { keyPath: 'id' });
      request.result.createObjectStore('assets');
    };
    request.onblocked = () => reject(new Error('Ein anderer Tab blockiert die Charakterbibliothek.'));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const connection = request.result;
      connection.onversionchange = () => { connection.close(); database = null; };
      resolve(connection);
    };
  }).catch(error => { database = null; throw error; });
  return database;
}

async function transaction(names, mode, action) {
  const connection = await db();
  return new Promise((resolve, reject) => {
    const tx = connection.transaction(names, mode);
    const stores = names.map(name => tx.objectStore(name));
    let request;
    tx.onabort = () => reject(tx.error ?? new Error('Die Bibliotheksänderung wurde abgebrochen.'));
    tx.oncomplete = () => resolve(request?.result);
    try { request = action(...stores); }
    catch (error) { tx.abort(); reject(error); }
  });
}

export function readCharacter(input) {
  requireInput(input?.format === 'atelier-personal-character' && input.version === 1 &&
    typeof input.id === 'string' && /^character-[a-f0-9-]{36}$/.test(input.id) &&
    Number.isSafeInteger(input.revision) && input.revision >= 1 && sources.includes(input.source) &&
    styles.has(input.style) && typeof input.name === 'string' && input.name.trim() && input.name.length <= 100,
  'Das Charakterprofil ist ungültig oder stammt aus einer anderen Formatversion.');
  const project = assertProjectEnvelope(input.project);
  const externalModel = project.displayMode === '2.5d' && /^local-25d-[a-f0-9-]{36}$/.test(project.anime25dModel);
  const vrm = project.displayMode === '3d' && project.model === 'imported';
  requireInput(input.source === (vrm ? 'vrm' : externalModel ? 'openbone' : 'template') &&
    (!vrm || keyPattern.test(project.importedModel?.sha256)), 'Die Charakterquelle passt nicht zu den Projekteinstellungen.');
  return { format: input.format, version: 1, id: input.id, revision: input.revision,
    source: input.source, style: input.style, name: input.name.trim(), favorite: input.favorite === true, project };
}

export const readLibrary = () => transaction(['characters'], 'readonly', store => store.getAll());
export const removeCharacter = id => transaction(['characters'], 'readwrite', store => store.delete(id));
export const getOriginal = async hash => keyPattern.test(hash) ? transaction(['assets'], 'readonly', store => store.get(hash)) : null;
export const putCharacter = value => transaction(['characters'], 'readwrite', store => store.put(readCharacter(value)));

export async function keepOriginal(blob, hash, hashAlreadyChecked = false) {
  if (!keyPattern.test(hash) || (!hashAlreadyChecked && await fingerprint(blob) !== hash)) {
    throw new Error('Der SHA-256-Fingerprint der Originaldatei stimmt nicht.');
  }
  // An ID is content-addressed. Removing a library shortcut must never remove an original referenced by a project.
  await transaction(['assets'], 'readwrite', store => store.put(blob, hash));
}

const json = value => new Blob([JSON.stringify(value)], { type: 'application/json' });

export async function makeCreativeArchive(format, settings, original = null) {
  const files = new Map();
  const project = format === 'atelier-personal-package' ? readCharacter(settings).project : assertProjectEnvelope(settings);
  const expected = project.displayMode === '2.5d' ? /^local-25d-[a-f0-9-]{36}$/.test(project.anime25dModel) :
    project.model === 'imported';
  requireInput(expected === Boolean(original), 'Das Projekt benötigt seine ursprüngliche Modelldatei oder sein Figuren-ZIP.');
  let asset = null;
  if (original) {
    const filename = project.displayMode === '2.5d' ? 'original.zip' : 'original.vrm';
    asset = { filename, sha256: await fingerprint(original) };
    if (filename === 'original.vrm') requireInput(asset.sha256 === project.importedModel?.sha256, 'Das VRM passt nicht zum Projekt.');
    files.set(filename, original);
  }
  files.set('atelier.json', json({ format, version: 1, settings, asset }));
  return writeZip(files, zipLimits);
}

export async function openCreativeArchive(file, format) {
  const files = await readZip(file, zipLimits);
  const readManifest = files.get('atelier.json');
  requireInput(readManifest, 'In diesem ZIP fehlt die Atelier-Paketbeschreibung.');
  const { format: actual, version, settings, asset } = JSON.parse(await (await readManifest()).text());
  requireInput(actual === format && version === 1, 'Dieses ZIP ist kein kompatibles Atelier-Paket dieses Typs.');
  const clean = format === 'atelier-personal-package' ? readCharacter(settings) : assertProjectEnvelope(settings);
  const project = format === 'atelier-personal-package' ? clean.project : clean;
  const expected = project.displayMode === '2.5d' ? (/^local-25d-[a-f0-9-]{36}$/.test(project.anime25dModel) ? 'original.zip' : null) :
    project.model === 'imported' ? 'original.vrm' : null;
  requireInput((asset?.filename ?? null) === expected && files.size === (expected ? 2 : 1), 'Das Paket enthält eine fehlende oder unpassende Originaldatei.');
  let original;
  if (expected) {
    requireInput(keyPattern.test(asset.sha256) && files.has(expected), 'Die Originaldatei oder ihr Fingerprint fehlt.');
    original = await files.get(expected)();
    requireInput(await fingerprint(original) === asset.sha256 &&
      (expected !== 'original.vrm' || asset.sha256 === project.importedModel?.sha256), 'Die Originaldatei stimmt nicht mit dem Manifest überein.');
  }
  return { settings: clean, original };
}

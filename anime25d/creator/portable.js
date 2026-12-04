import { ImageLoader, TextureLoader } from 'three';
import { extensionNames, packageFormat } from './package.js';
import { readZip, requireInput, writeZip } from './zip.js';

export const rigRoot = 'https://atelier.invalid/entwurf/';
const manifestFile = 'manifest.json';

const jsonBlob = value => new Blob([JSON.stringify(value)], { type: 'application/json' });
export const rigUrl = path => new URL(path, rigRoot).href;
export function rigPath(url) {
  const value = String(url);
  requireInput(value.startsWith(rigRoot), 'Paketressourcen müssen lokal im Paket liegen.');
  return value.slice(rigRoot.length);
}

export function localRigSource(readJson, readPng) {
  const images = new ImageLoader(), textures = new TextureLoader();
  async function load(url, loader) {
    const blob = await readPng(rigPath(url));
    const objectUrl = URL.createObjectURL(new Blob([blob], { type: 'image/png' }));
    try { return await loader.loadAsync(objectUrl); }
    finally { URL.revokeObjectURL(objectUrl); }
  }
  return {
    readJson: url => readJson(rigPath(url)),
    loadImage: url => load(url, images),
    loadTexture: url => load(url, textures)
  };
}

export async function exportDraftPackage(packageData, id, name, settings) {
  const { manifest, documents, images } = packageData;
  const files = new Map(images);
  const root = { ...manifest, modelId: id, name, settings };
  for (const [path, value] of documents) {
    const data = path === root.bodyManifest ? { ...value, name } : { ...value, model: id };
    files.set(path, jsonBlob(data));
  }
  files.set(manifestFile, jsonBlob(root));
  return { archive: await writeZip(files), manifest: root };
}

export async function readPortablePackage(archive, id) {
  const files = await readZip(archive);
  async function read(path) {
    const get = files.get(path);
    requireInput(get, 'Datei fehlt im Figurenpaket: ' + path);
    return get();
  }
  const readJson = async path => JSON.parse(await (await read(path)).text());
  const manifest = await readJson(manifestFile);
  requireInput(manifest.format === packageFormat && manifest.version === 1 && manifest.modelId === id &&
    manifest.bodyManifest === 'rig.json' && manifest.view === 'front' && files.has('rig.json'),
    'Das gespeicherte Figurenpaket passt nicht zum Katalog.');
  return { manifest, files, source: localRigSource(readJson, read) };
}

export async function exportSavedPackage(archive, id, name, settings) {
  const data = await readPortablePackage(archive, id);
  const files = new Map();
  for (const [path, read] of data.files) {
    if (path !== manifestFile) files.set(path, await read());
  }
  files.set(manifestFile, jsonBlob({ ...data.manifest, name, settings }));
  return writeZip(files);
}

export function portableModel(manifest, label = manifest.name) {
  const options = manifest.rigOptions;
  const model = { label, manifest: rigUrl(manifest.bodyManifest), clothing: manifest.clothing,
    articulatedFeet: options?.articulatedFeet, headMinScale: options?.headMinScale };
  for (const name of extensionNames) {
    const path = manifest.extensions?.[name];
    if (path) model[name] = rigUrl(path);
  }
  return model;
}

import { ImageLoader } from 'three';
import { fetchCharacterJson } from './character-asset.js';

export const DEFAULT_ANIME_GAZE = Object.freeze({ x: 0, y: 0 });

export function readAnimeGaze(input) {
  const axis = value => Number.isFinite(value) ? Math.max(-100, Math.min(100, Math.round(value))) : 0;
  return { x: axis(input?.x), y: axis(input?.y) };
}

function validRect(rect, atlas) {
  if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isInteger)) return false;
  const [x, y, w, h] = rect;
  return x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= atlas.width && y + h <= atlas.height;
}

function validPair(pair, limit) {
  return Array.isArray(pair) && pair.length === 2 &&
    pair.every(value => Number.isFinite(value) && Math.abs(value) <= limit);
}

function createEye(texture, record, atlas) {
  const original = texture.image;
  const { width, height } = original;
  const canvas = document.createElement('canvas');
  const irisLayer = document.createElement('canvas');
  canvas.width = irisLayer.width = width;
  canvas.height = irisLayer.height = height;
  const paint = canvas.getContext('2d', { willReadFrequently: true });
  const iris = irisLayer.getContext('2d');
  if (!paint || !iris) throw new Error('Augentextur konnte nicht vorbereitet werden.');
  const { base, mask, iris: sprite, irisOffset, travel } = record;
  paint.drawImage(original, 0, 0);
  const centerPixels = paint.getImageData(0, 0, width, height).data;
  let lastX, lastY;
  function write(image) {
    texture.image = image;
    texture.needsUpdate = true;
  }
  return (x, y) => {
    if (lastX === x && lastY === y) return;
    lastX = x;
    lastY = y;
    if (x === 0 && y === 0) {
      if (texture.image !== original) write(original);
      return;
    }
    iris.clearRect(0, 0, width, height);
    iris.drawImage(atlas, ...sprite, irisOffset[0] + x * travel[0], irisOffset[1] - y * travel[1], sprite[2], sprite[3]);
    iris.globalCompositeOperation = 'destination-in';
    iris.drawImage(atlas, ...mask, 0, 0, width, height);
    iris.globalCompositeOperation = 'source-over';
    paint.clearRect(0, 0, width, height);
    paint.drawImage(atlas, ...base, 0, 0, width, height);
    paint.drawImage(irisLayer, 0, 0);
    const blend = Math.min(1, Math.hypot(x, y) / .16);
    if (blend < 1) {
      // The near-centre transition keeps the original eye colours at zero.
      const pixels = paint.getImageData(0, 0, width, height);
      for (let i = 0; i < pixels.data.length; i++) {
        pixels.data[i] = centerPixels[i] + blend * (pixels.data[i] - centerPixels[i]);
      }
      paint.putImageData(pixels, 0, 0);
    }
    write(canvas);
  };
}

export async function loadEyeGaze(url, modelId, { presets }, textures, source) {
  const manifest = await (source?.readJson ?? fetchCharacterJson)(url, 'Das Blickrichtungsmanifest konnte nicht geladen werden.');
  if (manifest?.version !== 1 || manifest.model !== modelId ||
      typeof manifest.atlas !== 'string' || !/^[\w-]+\.png$/i.test(manifest.atlas)) {
    throw new Error('Das Blickrichtungsmanifest passt nicht zu dieser Figur.');
  }
  const atlasURL = new URL(manifest.atlas, url).href;
  const atlas = await (source ? source.loadImage(atlasURL) : new ImageLoader().loadAsync(atlasURL));
  if (atlas.width > 2048 || atlas.height > 2048) throw new Error('Der Augenatlas ist zu groß.');
  const slots = ['face-eye-l', 'face-eye-r'];
  const ids = new Set(Object.values(presets).flatMap(parts => slots.map(slot => parts[slot])));
  const eyes = new Map();
  for (const id of ids) {
    const texture = textures.get(id);
    const entry = manifest.eyes?.[id];
    if (!texture || !entry || ![entry.base, entry.mask, entry.iris].every(rect => validRect(rect, atlas)) ||
        ![entry.base, entry.mask].every(rect => rect[2] === texture.image.width && rect[3] === texture.image.height) ||
        !validPair(entry.irisOffset, 256) || !validPair(entry.travel, 32) ||
        !entry.travel.every(value => value > 0)) {
      throw new Error(`Ungültige Blickrichtungstextur für „${id}“.`);
    }
    eyes.set(id, createEye(texture, entry, atlas));
  }
  return (attachments, { x, y }) => {
    if (!attachments) return;
    const limit = Math.max(100, Math.hypot(x, y));
    for (const slot of slots) eyes.get(attachments[slot])?.(x / limit, y / limit);
  };
}

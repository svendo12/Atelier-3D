import { assetUrl } from '../edition.mjs';
import { isLocalAnimeModel } from './local-characters.js';

export const DEFAULT_ANIME_MODEL = 'studio-demo';
const drawingAccessories = Object.freeze({ ribbon: 'Schleife', 'hair-leaf': 'Haarschmuck' });

export const animeModels = {
  [DEFAULT_ANIME_MODEL]: { label: 'Atelier-Demonstrationsfigur', viewportLabel: 'Demonstrationsfigur' },
  aka: { label: 'Aka', manifest: assetUrl('anime25d/models/aka/manifest.json'), clothing: drawingAccessories },
  midori: { label: 'Midori', manifest: assetUrl('anime25d/models/midori/manifest.json'), clothing: drawingAccessories },
  // Add a ready-to-use model with { label, manifest: new URL('./…/manifest.json', import.meta.url) }.
};

export function readAnimeModel(id) {
  return typeof id === 'string' && (Object.hasOwn(animeModels, id) || isLocalAnimeModel(id)) ? id : DEFAULT_ANIME_MODEL;
}

export function readAnimeHiddenLayers(input, model) {
  const layers = model ? Object.keys(model.clothing ?? {}) : Object.keys(input ?? {}).filter(id => /^[a-z][a-z0-9-]{0,63}$/.test(id)).slice(0, 96);
  return Object.fromEntries(layers.filter(layer => input?.[layer] === false).map(layer => [layer, false]));
}

export function readAnimeClothing(input) {
  const settings = {};
  for (const id of Object.keys(input ?? {})) {
    if (!Object.hasOwn(animeModels, id) && !isLocalAnimeModel(id)) continue;
    const hidden = readAnimeHiddenLayers(input[id], animeModels[id]);
    if (Object.keys(hidden).length) settings[id] = hidden;
  }
  return settings;
}

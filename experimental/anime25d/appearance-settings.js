import { animeModels } from './catalog.js';
import { DEFAULT_ANIME_FACE, readAnimeFace } from './face-settings.js';
import { DEFAULT_ANIME_GAZE, readAnimeGaze } from './eye-gaze.js';
import { DEFAULT_HAIR_MOTION, readHairMotionSettings } from './hair-motion.js';
import { isLocalAnimeModel } from './local-characters.js';
import { NO_LIMB_OVERRIDES, readLimbVariantSettings } from './limb-variants.js';

const legacyModel = 'atelier-anime-01';

export const DEFAULT_ANIME_APPEARANCE = Object.freeze({
  showHair: false,
  hairMotion: DEFAULT_HAIR_MOTION,
  face: DEFAULT_ANIME_FACE,
  gaze: DEFAULT_ANIME_GAZE
});

export function readAnimeAppearance(input) {
  const appearance = {};
  const ids = new Set([...Object.keys(animeModels), ...Object.keys(input.animeAppearance ?? {}).filter(isLocalAnimeModel)]);
  for (const id of ids) {
    const model = animeModels[id];
    if (model && !model.hairPreview && !model.faceExpressions && !model.poseCorrections) continue;
    const hasCurrent = Object.hasOwn(input.animeAppearance ?? {}, id);
    const saved = hasCurrent
      ? input.animeAppearance[id]
      : id === legacyModel ? {
        showHair: input.animeHairPreview,
        hairMotion: input.animeHairMotion,
        face: input.animeFace,
        gaze: input.animeGaze
      } : null;
    if (!saved || typeof saved !== 'object') continue;
    const normalized = readAnimeFigureAppearance(saved, model);
    // Legacy files also emitted neutral settings for Anime 01 when it had never been edited.
    if (!hasCurrent && JSON.stringify(normalized) === JSON.stringify(DEFAULT_ANIME_APPEARANCE)) continue;
    appearance[id] = normalized;
  }
  return appearance;
}

export function readAnimeFigureAppearance(saved, model) {
  const limbVariants = !model || model.poseCorrections
    ? readLimbVariantSettings(saved?.limbVariants) : NO_LIMB_OVERRIDES;
  return {
    showHair: Boolean((!model || model.hairPreview) && saved?.showHair === true),
    hairMotion: !model || model.hairPreview ? readHairMotionSettings(saved?.hairMotion) : DEFAULT_HAIR_MOTION,
    face: !model || model.faceExpressions ? readAnimeFace(saved?.face) : DEFAULT_ANIME_FACE,
    gaze: !model || model.eyeGaze ? readAnimeGaze(saved?.gaze) : DEFAULT_ANIME_GAZE,
    ...(Object.keys(limbVariants).length ? { limbVariants } : {})
  };
}

export function legacyAnimeAppearance(appearance) {
  const { showHair, hairMotion, face, gaze } = appearance[legacyModel] ?? DEFAULT_ANIME_APPEARANCE;
  return { animeHairPreview: showHair, animeHairMotion: hairMotion, animeFace: face, animeGaze: gaze };
}

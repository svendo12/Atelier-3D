export const ANIME_FACE_PRESETS = Object.freeze({
  neutral: 'Neutral',
  smile: 'Lächeln',
  sad: 'Traurig',
  angry: 'Wütend',
  surprised: 'Überrascht'
});

export const DEFAULT_ANIME_FACE = Object.freeze({
  preset: 'neutral',
  eyesClosed: false,
  mouthOpen: false
});

export function readAnimeFace(input) {
  const preset = input?.preset;
  return {
    preset: typeof preset === 'string' && Object.hasOwn(ANIME_FACE_PRESETS, preset)
      ? preset : DEFAULT_ANIME_FACE.preset,
    eyesClosed: input?.eyesClosed === true,
    mouthOpen: input?.mouthOpen === true
  };
}

export function faceAttachments(manifest, settings = DEFAULT_ANIME_FACE, blinking = false, movingEyes = false) {
  const { preset, eyesClosed, mouthOpen } = settings;
  // The original neutral head is already drawn in the weighted body layer.
  if (preset === 'neutral' && !eyesClosed && !mouthOpen && !blinking && !movingEyes) return null;
  const { presets, overrides } = manifest;
  return {
    ...presets[preset],
    ...((eyesClosed || blinking) && overrides.eyesClosed),
    ...(mouthOpen && overrides.mouthOpen)
  };
}

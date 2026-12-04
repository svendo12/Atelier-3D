import { drawingLayers } from '../creator/layers.js';
import { detectDrawingPose } from './model-loader.js';

export const modelInfo = Object.freeze({
  model: 'MediaPipe Pose Landmarker Lite', version: 'float16/1', runtime: 'MediaPipe Tasks Vision 0.10.21',
  template: 'Atelier 2.5D Master-Template v1.0'
});

const minVisibility = .55;
const direct = [
  ['leftArm', 12], ['rightArm', 11], ['leftElbow', 14], ['rightElbow', 13],
  ['leftHand', 16], ['rightHand', 15], ['leftThigh', 24], ['rightThigh', 23],
  ['leftKnee', 26], ['rightKnee', 25], ['leftFoot', 28], ['rightFoot', 27]
];
const feet = [['leftToe', 32], ['rightToe', 31]];
const usable = p => p && [p.x, p.y, p.visibility].every(Number.isFinite) &&
  p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && p.visibility >= minVisibility;

function mix(a, b, ratio) {
  if (!usable(a) || !usable(b)) return undefined;
  return { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio,
    visibility: Math.min(a.visibility, b.visibility) };
}

export function mapPoseLandmarks(raw, artboard) {
  const suggestions = new Map();
  if (!raw.length) return { suggestions, front: false, height: artboard.height };
  const shoulder = mix(raw[11], raw[12], .5);
  const hip = mix(raw[23], raw[24], .5);
  const mouth = mix(raw[9], raw[10], .5);
  const head = mix(mouth, shoulder, .2);
  const front = Boolean(shoulder && hip && raw[12].x < raw[11].x && raw[24].x < raw[23].x && hip.y > shoulder.y);
  const length = [raw[0], raw[27], raw[28]].filter(usable).map(p => p.y);
  const height = length.length > 1 ? Math.max(.28, Math.max(...length) - Math.min(...length)) * artboard.height : artboard.height;
  function add(id, rawPoint, kind) {
    if (!usable(rawPoint)) return;
    const { x, y, visibility } = rawPoint;
    suggestions.set(id, { id, kind, position: [x * artboard.width, y * artboard.height].map(n => Math.round(n * 10) / 10),
      visibility: Math.min(1, Math.max(0, visibility)) });
  }
  for (const [id, index] of direct) add(id, raw[index], 'direct');
  for (const [id, index] of feet) add(id, raw[index], 'reference');
  add('head', head, 'derived');
  add('neck', mix(head, shoulder, .65), 'derived');
  add('torso', mix(shoulder, hip, .55), 'derived');
  add('pelvis', mix(shoulder, hip, .78), 'derived');
  return { suggestions, front, height };
}

export async function detectLandmarks(drawing, options) {
  const { width, height } = drawing.artboard;
  const scale = Math.min(1, 768 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width / width, canvas.height / height);
  for (const { bitmap, rect } of drawingLayers(drawing)) ctx.drawImage(bitmap, ...rect);
  const bitmap = await createImageBitmap(canvas);
  canvas.width = canvas.height = 1;
  const result = await detectDrawingPose(bitmap, options);
  return { ...mapPoseLandmarks(result.landmarks, drawing.artboard), elapsedMs: Math.round(result.elapsedMs),
    passes: result.passes, detected: result.landmarks.length };
}

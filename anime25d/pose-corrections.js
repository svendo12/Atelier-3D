import { MathUtils } from 'three';
import { poseLandmarkNames } from './rig-map.js';

export function readPoseConditions(conditions) {
  if (!Array.isArray(conditions) || conditions.length < 1 || conditions.length > 8) {
    throw new Error('Eine Posenregel benötigt zwischen einem und acht Messwerten.');
  }
  for (const condition of conditions) {
    const { metric, space, vectors, fade } = condition ?? {};
    const isAngle = metric === 'angle';
    const signed = metric === 'depthRatio' || metric === 'lateralRatio';
    const max = isAngle ? 180 : 1;
    if ((!isAngle && !signed && metric !== 'projectionRatio') ||
        (isAngle ? !['3d', 'projected'].includes(space) : space !== undefined) ||
        !Array.isArray(fade) || fade.length !== 2 || fade[0] === fade[1] ||
        !fade.every(value => Number.isFinite(value) && value >= (signed ? -1 : 0) && value <= max) ||
        !Array.isArray(vectors) || vectors.length !== (isAngle ? 2 : 1) || !vectors.every(pair =>
          Array.isArray(pair) && pair.length === 2 && pair[0] !== pair[1] &&
          pair.every(point => poseLandmarkNames.has(point)))) {
      throw new Error('Ungültiger Messwert für eine Posenregel.');
    }
  }
  return conditions;
}

export function readPoseCorrectionRules(entries, layerFiles) {
  const rules = new Map();
  if (!Array.isArray(entries) || entries.length !== layerFiles.size) {
    throw new Error('Jede Korrekturebene benötigt genau eine Posenregel.');
  }
  for (const entry of entries) {
    const { layer, opacity = 1, when } = entry ?? {};
    if (!layerFiles.has(layer) || rules.has(layer) || !Number.isFinite(opacity) || opacity < 0 || opacity > 1) {
      throw new Error('Ungültige Posenregel für eine Korrekturebene.');
    }
    rules.set(layer, { opacity, when: readPoseConditions(when) });
  }
  return rules;
}

function measure({ metric, space, vectors }, landmarks) {
  const delta = ([start, end]) => {
    const a = landmarks?.[start], b = landmarks?.[end];
    return a && b && [b.x - a.x, b.y - a.y, space === 'projected' ? 0 : b.z - a.z];
  };
  const first = delta(vectors[0]);
  if (!first) return null;
  const length = Math.hypot(...first);
  if (length < 1e-6) return null;
  if (metric === 'projectionRatio') return Math.min(1, Math.hypot(first[0], first[1]) / length);
  if (metric === 'depthRatio') return first[2] / length;
  if (metric === 'lateralRatio') return first[0] / length;
  const second = delta(vectors[1]);
  if (!second) return null;
  const secondLength = Math.hypot(...second);
  if (secondLength < 1e-6) return null;
  const dot = first[0] * second[0] + first[1] * second[1] + first[2] * second[2];
  return MathUtils.radToDeg(Math.acos(MathUtils.clamp(dot / (length * secondLength), -1, 1)));
}

export function poseRuleStrength(conditions, landmarks) {
  let strength = 1;
  for (const condition of conditions) {
    const value = measure(condition, landmarks);
    if (value === null) return 0;
    const [start, end] = condition.fade;
    strength *= MathUtils.smoothstep((value - start) / (end - start), 0, 1);
    if (!strength) break;
  }
  return strength;
}

export function bindPoseCorrections(slots, rules) {
  if (!rules?.size) return;
  const entries = slots.filter(slot => rules.has(slot.data.id)).map(slot => ({
    slot, ...rules.get(slot.data.id)
  }));
  for (const { slot } of entries) slot.color[3] = 0;
  return landmarks => {
    for (const { slot, opacity, when } of entries) {
      slot.color[3] = opacity * poseRuleStrength(when, landmarks);
    }
  };
}

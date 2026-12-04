import { MathUtils } from 'three';
import { bindLocal } from './rig-map.js';

export const DEFAULT_HAIR_MOTION = Object.freeze({ enabled: false, strength: 55 });

export function readHairMotionSettings(input) {
  return {
    enabled: input?.enabled === true,
    strength: Number.isFinite(input?.strength)
      ? MathUtils.clamp(Math.round(input.strength), 0, 100) : DEFAULT_HAIR_MOTION.strength
  };
}

export function readHairMotionProfile(input, layers, rig) {
  if (input === undefined) return;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Ungültiges Haarprofil.');
  const sections = new Map();
  const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  const uvPair = value => Array.isArray(value) && value.length === 2 && value.every(x => inRange(x, 0, 1));
  for (const [id, section] of Object.entries(input)) {
    const layer = layers.find(item => item.id === id);
    const { root, fade, frequency, limitDegrees, response } = section ?? {};
    if (!layer || layer.bone !== 'head' || !uvPair(root) || !uvPair(fade) ||
        root[1] > fade[0] || fade[0] >= fade[1] ||
        !inRange(frequency, .5, 8) || !inRange(limitDegrees, .1, 8) || !inRange(response, .05, 1)) {
      throw new Error(`Ungültige Haarbewegung für „${id}“.`);
    }
    const [left, bottom, right, top] = layer.bounds;
    const pivot = bindLocal(layer.bone, MathUtils.lerp(left, right, root[0]), MathUtils.lerp(top, bottom, root[1]), rig);
    sections.set(id, { pivot, fade, omega: frequency * 2 * Math.PI,
      limit: MathUtils.degToRad(limitDegrees), response });
  }
  return sections;
}

function updateStrand(section, target, dt) {
  // Analytic solution of an underdamped spring for a held target.
  // This produces the same settling curve at different refresh rates.
  const distance = section.angle - target;
  const decay = .82 * section.omega;
  const wave = Math.sqrt(1 - .82 ** 2) * section.omega;
  const envelope = Math.exp(-decay * dt);
  const sin = Math.sin(wave * dt), cos = Math.cos(wave * dt);
  const { velocity } = section;
  section.angle = target + envelope * (distance * cos + (velocity + decay * distance) / wave * sin);
  section.velocity = envelope * (velocity * cos - (decay * velocity + section.omega ** 2 * distance) / wave * sin);
}

export function bindHairMotion(skeleton, profile) {
  if (!profile?.size) return;
  const strands = [];
  for (const slot of skeleton.drawOrder) {
    const section = profile.get(slot.data.id);
    if (!section) continue;
    const attachment = skeleton.getAttachment(slot, slot.data.attachment);
    if (!attachment?.weights?.every(points => points.length === 1 && points[0].bone === 'head')) continue;
    const weights = [];
    for (let i = 1; i < attachment.uvs.length; i += 2) {
      weights.push(MathUtils.smoothstep(attachment.uvs[i], ...section.fade));
    }
    strands.push({ ...section, slot, attachment, weights, offsets: new Float32Array(attachment.vertices.length),
      angle: 0, velocity: 0, applied: 0 });
  }
  if (!strands.length) return;
  let target;
  let strength = 0;
  function reset() {
    target = undefined;
    for (const strand of strands) {
      strand.slot.deform.delete(strand.attachment.name);
      strand.velocity = 0;
      strand.applied = 0;
    }
  }
  function setTarget(head, facing, acrossHead, visible, settings) {
    if (!visible || !settings.enabled || !settings.strength) {
      if (target !== undefined) reset();
      return;
    }
    strength = settings.strength / 100;
    const value = Math.atan2(-head.b, head.d) + .26 * facing.x - .13 * facing.y + .75 * acrossHead;
    if (target === undefined) {
      target = value;
      for (const strand of strands) strand.angle = target;
    } else {
      target += Math.atan2(Math.sin(value - target), Math.cos(value - target));
    }
  }
  function advance(dt) {
    if (target === undefined || !Number.isFinite(dt) || dt <= 0) return false;
    let changed = false;
    for (const strand of strands) {
      if (strand.angle === target && !strand.velocity && !strand.applied) continue;
      updateStrand(strand, target, dt);
      const settled = Math.abs(strand.angle - target) < .0002 && Math.abs(strand.velocity) < .003;
      if (settled) {
        strand.angle = target;
        strand.velocity = 0;
      }
      const lag = settled ? 0 : MathUtils.clamp((strand.angle - target) * strand.response, -strand.limit, strand.limit);
      const angle = lag * strength;
      if (angle === strand.applied) continue;
      strand.applied = angle;
      changed = true;
      const { slot, attachment, offsets, weights, pivot } = strand;
      if (!angle) {
        slot.deform.delete(attachment.name);
        continue;
      }
      const [cx, cy] = pivot;
      for (let i = 0; i < weights.length; i++) {
        const bend = angle * weights[i];
        const cos = Math.cos(bend) - 1, sin = Math.sin(bend);
        const x = attachment.vertices[2 * i] - cx, y = attachment.vertices[2 * i + 1] - cy;
        offsets[2 * i] = cos * x - sin * y;
        offsets[2 * i + 1] = sin * x + cos * y;
      }
      slot.deform.set(attachment.name, offsets);
    }
    return changed;
  }
  return { setTarget, advance, reset };
}

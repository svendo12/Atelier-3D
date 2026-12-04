import { MathUtils } from 'three';
import { bindJoints, terminalHinges } from '../rig-map.js';
import { requireInput } from './zip.js';

const limbs = [['left', 'r'], ['right', 'l']];
const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const unit = (a, b, fallback = [0, 1]) => {
  const span = length(a, b);
  return span > 1e-6 ? [(b[0] - a[0]) / span, (b[1] - a[1]) / span] : fallback;
};
const copy = id => id.replace(/Forearm$/, 'Elbow').replace(/Shin$/, 'Knee')
  .replace(/Wrist$/, 'Hand').replace(/Ankle$/, 'Foot');

function artCenter(layer) {
  const [left, top, right, bottom] = layer.box;
  return [layer.rect[0] + (left + right) / 2, layer.rect[1] + (top + bottom) / 2];
}

export function rigProfiles(drawing, jointsPx, torsoShoulderRadius = 1) {
  const byRole = new Map(drawing.layers.map(layer => [layer.role, layer]));
  const profiles = new Map();
  const tips = new Map();
  const { pelvis, torso, neck, head } = jointsPx;
  requireInput(length(head, torso) >= 1 && length(torso, pelvis) >= 1,
    'Kopf, Rumpf und Becken brauchen voneinander getrennte Gelenkpunkte.');
  const bone = (role, id, zones, depthSlot) => profiles.set(role, { bone: id, zones, depthSlot });
  function zone(before, after, pivot, previous, next, layers, hinge) {
    const a = length(previous, pivot), b = length(pivot, next);
    const widths = layers.map(id => {
      const [left, top, right, bottom] = byRole.get(id).box;
      return Math.min(right - left, bottom - top);
    });
    const radius = MathUtils.clamp(Math.min(Math.min(a, b) * .43, Math.min(...widths) * .82), 3, 96);
    const distal = unit(pivot, next);
    const proximal = unit(previous, pivot, distal);
    const axis = unit([0, 0], [distal[0] + proximal[0], distal[1] + proximal[1]], distal);
    return { before, after, hinge, pivot, axis, radius };
  }
  const waist = zone('pelvis', 'torso', torso, pelvis, neck, ['pelvis', 'torso']);
  const throat = zone('torso', 'head', head, neck, artCenter(byRole.get('head')), ['neck']);
  bone('pelvis', 'pelvis', [waist]);
  bone('torso', 'torso', [waist, throat]);
  bone('neck', 'torso', [throat]);
  bone('head', 'head', [throat]);

  for (const [side, suffix] of limbs) {
    const arm = side + 'Arm', elbow = side + 'Elbow', forearm = side + 'Forearm', hand = side + 'Hand';
    const thigh = side + 'Thigh', knee = side + 'Knee', shin = side + 'Shin', foot = side + 'Foot';
    const armRole = 'upper-arm-' + suffix, forearmRole = 'forearm-' + suffix, handRole = 'hand-' + suffix;
    const thighRole = 'thigh-' + suffix, shinRole = 'shin-' + suffix, footRole = 'foot-' + suffix;
    const shoulder = jointsPx[arm], elbowPoint = jointsPx[elbow], wrist = jointsPx[hand];
    const hip = jointsPx[thigh], kneePoint = jointsPx[knee], ankle = jointsPx[foot];
    const handEnd = artCenter(byRole.get(handRole)), footEnd = artCenter(byRole.get(footRole));
    requireInput([[shoulder, elbowPoint], [elbowPoint, wrist], [hip, kneePoint], [kneePoint, ankle]]
      .every(([a, b]) => length(a, b) >= 1),
    'Zwei Gelenke eines Arm- oder Beinsegments liegen aufeinander. Verschiebe einen der Punkte.');
    const shoulderZone = zone('torso', arm, shoulder,
      [2 * shoulder[0] - elbowPoint[0], 2 * shoulder[1] - elbowPoint[1]], elbowPoint, [armRole]);
    const elbowZone = zone(arm, forearm, elbowPoint, shoulder, wrist, [armRole, forearmRole], elbow);
    const wristZone = zone(forearm, hand, wrist, elbowPoint, handEnd, [forearmRole, handRole], side + 'Wrist');
    const hipZone = zone('pelvis', thigh, hip,
      [2 * hip[0] - kneePoint[0], 2 * hip[1] - kneePoint[1]], kneePoint, [thighRole]);
    const kneeZone = zone(thigh, shin, kneePoint, hip, ankle, [thighRole, shinRole], knee);
    const ankleZone = zone(shin, foot, ankle, kneePoint, footEnd, [shinRole, footRole], side + 'Ankle');
    profiles.get('torso').zones.push({ ...shoulderZone, radius: shoulderZone.radius * torsoShoulderRadius });
    profiles.get('pelvis').zones.push(hipZone);
    bone(armRole, arm, [shoulderZone, elbowZone], side + '-arm');
    bone(forearmRole, forearm, [elbowZone, wristZone], side + '-arm');
    bone(handRole, hand, [wristZone], side + '-hand');
    bone(thighRole, thigh, [hipZone, kneeZone], side + '-leg');
    bone(shinRole, shin, [kneeZone, ankleZone], side + '-leg');
    bone(footRole, foot, [ankleZone], side + '-shoe');
    for (const [id, start, end] of [[arm, shoulder, elbowPoint], [elbow, shoulder, wrist], [forearm, elbowPoint, wrist],
      [side + 'Wrist', elbowPoint, wrist], [hand, wrist, handEnd], [thigh, hip, kneePoint], [knee, hip, ankle],
      [shin, kneePoint, ankle], [side + 'Ankle', kneePoint, ankle], [foot, ankle, footEnd]]) {
      tips.set(id, { start, end });
    }
  }
  return { profiles, tips };
}

export function toRigPoint([x, y], { originX, originY }) {
  return [x - originX, originY - y];
}

export function buildJoints(drawing, points, tips) {
  const original = drawing.native?.joints;
  const result = {};
  for (const id of original ? Object.keys(original) : [...bindJoints.keys(), ...terminalHinges.keys()]) {
    const source = original?.[id];
    const position = toRigPoint(points[copy(id)], drawing.artboard);
    if (source) {
      const same = length(position, source.position) < 1e-8;
      result[id] = same ? source : { ...source, position };
      continue;
    }
    const segment = tips.get(id);
    result[id] = { position };
    if (segment) {
      const { start, end } = segment;
      result[id].angle = MathUtils.radToDeg(Math.atan2(start[1] - end[1], end[0] - start[0]));
      result[id].length = bindJoints.get(id)?.length ? length(start, end) : 0;
    }
  }
  return result;
}

export function weightsFor({ bone, zones }, x, y) {
  let chosen, distance = Infinity;
  for (const zone of zones) {
    const ratio = Math.hypot(x - zone.pivot[0], y - zone.pivot[1]) / zone.radius;
    if (ratio < distance && ratio < 1.35) { chosen = zone; distance = ratio; }
  }
  if (!chosen) return [{ bone, weight: 1 }];
  const { before, after, hinge, pivot, axis, radius } = chosen;
  const signed = ((x - pivot[0]) * axis[0] + (y - pivot[1]) * axis[1]) / radius;
  const cross = 1 - MathUtils.smoothstep(distance, .66, 1.35);
  const distal = MathUtils.smoothstep(signed, -.82, .82);
  const middle = hinge ? .76 * (1 - MathUtils.smoothstep(Math.abs(signed), 0, .82)) : 0;
  const parts = new Map([[bone, 1 - cross]]);
  for (const [id, weight] of [[before, (1 - middle) * (1 - distal)], [after, (1 - middle) * distal], [hinge, middle]]) {
    if (id && weight > 0) parts.set(id, (parts.get(id) ?? 0) + cross * weight);
  }
  return [...parts].filter(([, weight]) => weight > 0).map(([id, weight]) => ({ bone: id, weight }));
}

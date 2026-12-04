import { MathUtils, Quaternion, Vector3 } from 'three';

export const pixelsPerUnit = 150;
const neutralArm = Math.PI / 15;
const setupY = {
  pelvis: 255, torso: 273, head: 433.5, shoulder: 387, hip: 241.5, knee: 124.5, foot: 16.5
};

function joint(id, parent, x, y, angle = 0, length = 0) {
  return { id, parent, x, y, angle, length };
}

function chain(side, sign) {
  const armAngle = -Math.PI / 2 + sign * neutralArm;
  const dx = Math.cos(armAngle), dy = Math.sin(armAngle);
  const shoulderX = sign * 66.75;
  const elbow = [shoulderX + dx * 85.5, setupY.shoulder + dy * 85.5];
  const wrist = [elbow[0] + dx * 69, elbow[1] + dy * 69];
  return [
    joint(side + 'Arm', 'torso', shoulderX, setupY.shoulder, armAngle, 85.5),
    joint(side + 'Elbow', side + 'Arm', ...elbow, armAngle),
    joint(side + 'Forearm', side + 'Elbow', ...elbow, armAngle, 69),
    joint(side + 'Hand', side + 'Forearm', ...wrist, armAngle, 33),
    joint(side + 'Thigh', 'pelvis', sign * 33, setupY.hip, -Math.PI / 2, 117),
    joint(side + 'Knee', side + 'Thigh', sign * 33, setupY.knee, -Math.PI / 2),
    joint(side + 'Shin', side + 'Knee', sign * 33, setupY.knee, -Math.PI / 2, 108),
    joint(side + 'Foot', side + 'Shin', sign * 33, setupY.foot, -Math.PI / 2, 16)
  ];
}

export const bindJoints = new Map([
  joint('pelvis', null, 0, setupY.pelvis),
  joint('torso', 'pelvis', 0, setupY.torso),
  joint('head', 'torso', 0, setupY.head),
  ...chain('left', -1), ...chain('right', 1)
].map(bone => [bone.id, bone]));

const sides = ['left', 'right'];
export const poseLandmarkNames = new Set(['pelvis', 'torso', 'head', ...sides.flatMap(side =>
  ['Arm', 'Elbow', 'Hand', 'Palm', 'PalmNormal', 'Thigh', 'Knee', 'Foot', 'Toe', 'FootForward'].map(part => side + part))]);
const limbHinges = sides.flatMap(side => [
  ['Elbow', 'Arm', 'Forearm'], ['Wrist', 'Forearm', 'Hand'],
  ['Knee', 'Thigh', 'Shin'], ['Ankle', 'Shin', 'Foot']
].map(parts => parts.map(part => side + part)));

export const terminalHinges = new Map(limbHinges.filter(([id]) => !bindJoints.has(id)).map(([id, parent, tip]) => {
  const { x, y } = bindJoints.get(tip);
  return [id, joint(id, parent, x, y, bindJoints.get(parent).angle)];
}));

export function bindLocal(boneId, x, y, rig = bindJoints) {
  const bone = rig.get(boneId);
  const cos = Math.cos(bone.angle), sin = Math.sin(bone.angle);
  const dx = x - bone.x, dy = y - bone.y;
  return [cos * dx + sin * dy, -sin * dx + cos * dy];
}

export function openBoneSetup(rig = bindJoints) {
  return [...rig.values()].map(({ id, parent, x, y, angle, length }) => {
    const local = parent ? bindLocal(parent, x, y, rig) : [x, y];
    return {
      id, name: id, parent, x: local[0], y: local[1], length,
      rotation: (angle - (rig.get(parent)?.angle ?? 0)) * 180 / Math.PI,
      scaleX: 1, scaleY: 1, shearX: 0, shearY: 0, inherit: 'normal'
    };
  });
}

export function createAssetRetargeter(rig, headMinScale = 0) {
  const restHead = rig.get('head');
  const restTorso = rig.get('torso');
  const modelScale = Math.hypot(restHead.x - restTorso.x, restHead.y - restTorso.y) /
    (bindJoints.get('head').y - bindJoints.get('torso').y);
  const links = [...rig.values()].filter(bone => bindJoints.has(bone.id)).map(bone => ({
    bone, reference: bindJoints.get(bone.id),
    offset: bone.parent && bindLocal(bone.parent, bone.x, bone.y, rig)
  }));
  const correctedHinges = rig.has('leftWrist') ? limbHinges.map(([joint, upper, lower]) =>
    ({ joint: rig.get(joint), upper: rig.get(upper), lower: rig.get(lower) })) : [];
  const mainChains = [['pelvis', 'torso', 'head']];
  const limbChains = ['left', 'right'].flatMap(side => [
    ['head', side + 'Arm', side + 'Elbow', side + 'Hand'],
    ['pelvis', side + 'Thigh', side + 'Knee', side + 'Foot']
  ]);

  return source => {
    const frames = new Map();
    for (const { bone, reference, offset } of links) {
      const pose = source.frames.get(bone.id);
      const parent = frames.get(bone.parent);
      // The transverse axis retains the direction at zero projected length.
      const yaw = Math.atan2(-pose.b, pose.d) - reference.angle + bone.angle;
      const minimum = bone.id === 'head' ? headMinScale : 0;
      const across = Math.max(minimum, Math.hypot(pose.b, pose.d));
      const along = Math.max(minimum, Math.hypot(pose.a, pose.c));
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const x = parent ? parent.x + parent.a * offset[0] + parent.b * offset[1]
        : bone.x + (pose.x - reference.x) * modelScale;
      const y = parent ? parent.y + parent.c * offset[0] + parent.d * offset[1]
        : bone.y + (pose.y - reference.y) * modelScale;
      frames.set(bone.id, { a: cos * along, b: -sin * across, c: sin * along, d: cos * across, x, y });
    }
    for (const { joint, upper, lower } of correctedHinges) {
      const a = frames.get(upper.id);
      const b = frames.get(lower.id);
      const before = Math.atan2(-a.b, a.d) - upper.angle;
      const after = Math.atan2(-b.b, b.d) - lower.angle;
      const alignment = Math.cos(after - before);
      // A true bisector becomes ambiguous when both painted segments overlap.
      // Lean toward the proximal direction so the joint does not flip there.
      const bias = .5 - .07 * (1 - MathUtils.smoothstep(alignment, -1, -.66));
      const yaw = joint.angle + Math.atan2(
        MathUtils.lerp(Math.sin(before), Math.sin(after), bias),
        MathUtils.lerp(Math.cos(before), Math.cos(after), bias)
      );
      const along = MathUtils.lerp(Math.hypot(a.a, a.c), Math.hypot(b.a, b.c), .5);
      const across = MathUtils.lerp(Math.hypot(a.b, a.d), Math.hypot(b.b, b.d), .5) * (1.04 - .04 * alignment);
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      frames.set(joint.id, { a: cos * along, b: -sin * across, c: sin * along, d: cos * across, x: b.x, y: b.y });
    }
    function end(id) {
      const frame = frames.get(id), bone = rig.get(id);
      return { x: frame.x + frame.a * bone.length, y: frame.y + frame.c * bone.length };
    }
    const chains = [
      ...mainChains.map(chain => chain.map(id => frames.get(id))),
      ...limbChains.map(chain => [...chain.map(id => frames.get(id)), end(chain.at(-1))])
    ];
    return { ...source, frames, chains };
  };
}

export function createRigProjection(bones, hips, {
  articulatedFeet = false, stabilizeLimbs = false, trackLandmarks = false, trackVariantAxes = false
} = {}) {
  const world = node => node.getWorldPosition(new Vector3()).multiplyScalar(pixelsPerUnit);
  const local = (node, x, y, z) => node.localToWorld(new Vector3(x, y, z)).multiplyScalar(pixelsPerUnit);
  const front = new Vector3(0, 0, 1);
  const results = new Map();
  let shortened;

  function frame(id, origin, cos, sin, along = 1, across = 1) {
    results.set(id, { a: cos * along, b: -sin * across, c: sin * along, d: cos * across, x: origin.x, y: origin.y });
  }
  function segment(id, origin, end, support) {
    const delta = end.clone().sub(origin);
    const projected = Math.hypot(delta.x, delta.y);
    const rest = bindJoints.get(id);
    const length = Math.max(.01, delta.length());
    const fraction = projected / length;
    shortened ||= fraction < .38;
    let angle = projected > .01 ? Math.atan2(delta.y, delta.x) : rest.angle;
    const projectedScale = projected / rest.length;
    const along = stabilizeLimbs ? Math.min(1, projectedScale) : Math.max(.18, projectedScale);
    let across = 1;
    if (stabilizeLimbs && support !== undefined) {
      across = .92 + .08 * Math.sqrt(along);
      // Stabilize the otherwise ambiguous orientation near the view axis only.
      // The magnitude of this directional aid never affects segment length.
      const guide = support;
      const bias = .16 * (1 - MathUtils.smoothstep(fraction, .02, .22));
      const x = delta.x / length + Math.cos(guide) * bias;
      const y = delta.y / length + Math.sin(guide) * bias;
      angle = Math.hypot(x, y) < .01 ? guide : Math.atan2(y, x);
    }
    frame(id, origin, Math.cos(angle), Math.sin(angle), along, across);
    return angle;
  }
  function hinge(id, point, a, b) {
    const turn = Math.atan2(Math.sin(b - a), Math.cos(b - a));
    const angle = a + turn * .5;
    frame(id, point, Math.cos(angle), Math.sin(angle));
  }
  function upright(id, origin, xAxis, yAxis, referenceWidth, referenceHeight) {
    const angle = Math.atan2(-yAxis.x, yAxis.y);
    const width = Math.max(.45, Math.hypot(xAxis.x, xAxis.y) / referenceWidth);
    const height = Math.max(.55, Math.hypot(yAxis.x, yAxis.y) / referenceHeight);
    frame(id, origin, Math.cos(angle), Math.sin(angle), width, height);
  }

  return () => {
    shortened = false;
    hips.updateWorldMatrix(true, true);
    const hipCenter = world(hips);
    const waist = world(bones.spine);
    const neck = world(bones.head);
    const landmarks = trackLandmarks ? { pelvis: hipCenter, torso: waist, head: neck } : undefined;
    const hipLine = world(bones.rightLeg).sub(world(bones.leftLeg));
    const shoulderLine = world(bones.rightArm).sub(world(bones.leftArm));
    const up = neck.clone().sub(waist);
    upright('pelvis', hipCenter, hipLine, local(hips, 0, 1, 0).sub(hipCenter), 66, 150);
    upright('torso', waist, shoulderLine, up, 133.5, 160.5);
    upright('head', neck, local(bones.head, 1, 0, 0).sub(neck), local(bones.head, 0, 1, 0).sub(neck), 150, 150);

    const order = {};
    const chains = [];
    for (const side of sides) {
      // A nearly transverse support keeps the direction stable through the depth axis.
      const outward = side === 'left' ? -1.22 : 1.22;
      const shoulder = world(bones[side + 'Arm']);
      const elbow = world(bones[side + 'Elbow']);
      const wrist = world(bones[side + 'Hand']);
      const palm = local(bones[side + 'Hand'], 0, -.22, 0);
      const upperAngle = segment(side + 'Arm', shoulder, elbow);
      const armSupport = upperAngle + outward;
      const foreAngle = segment(side + 'Forearm', elbow, wrist, armSupport);
      segment(side + 'Hand', wrist, palm, armSupport);
      hinge(side + 'Elbow', elbow, upperAngle, foreAngle);

      const thigh = world(bones[side + 'Leg']);
      const knee = world(bones[side + 'Knee']);
      const ankle = world(bones[side + 'Foot']);
      const foot = bones[side + 'Foot'];
      const toe = articulatedFeet ? local(foot, 0, -.1067 / foot.scale.y, 0)
        : local(bones[side + 'Knee'], foot.position.x, foot.position.y - .1067, foot.position.z);
      const thighAngle = segment(side + 'Thigh', thigh, knee);
      const legSupport = thighAngle + outward;
      const shinAngle = segment(side + 'Shin', knee, ankle, legSupport);
      segment(side + 'Foot', ankle, toe, legSupport);
      hinge(side + 'Knee', knee, thighAngle, shinAngle);
      if (landmarks) Object.assign(landmarks, {
        [side + 'Arm']: shoulder, [side + 'Elbow']: elbow, [side + 'Hand']: wrist, [side + 'Palm']: palm,
        [side + 'Thigh']: thigh, [side + 'Knee']: knee, [side + 'Foot']: ankle, [side + 'Toe']: toe
      });
      if (landmarks && trackVariantAxes) {
        const footForward = front.clone().applyQuaternion(foot.getWorldQuaternion(new Quaternion()));
        landmarks[side + 'PalmNormal'] = local(bones[side + 'Hand'], 0, 0, 1);
        landmarks[side + 'FootForward'] = ankle.clone().add(footForward);
      }

      const armDepth = (.18 * shoulder.z + .32 * elbow.z + .5 * wrist.z - waist.z) / pixelsPerUnit;
      const legDepth = (.52 * knee.z + .48 * ankle.z - hipCenter.z) / pixelsPerUnit;
      order[side + '-arm'] = armDepth > .16 ? 38 + armDepth * 2 : 16 + armDepth * 2;
      order[side + '-hand'] = armDepth > .16 ? 39 + armDepth * 2 : 17 + armDepth * 2;
      order[side + '-leg'] = legDepth > .26 ? 33 + legDepth * 2 : 5 + legDepth * 2;
      order[side + '-shoe'] = order[side + '-leg'] + .2;
      chains.push([neck, shoulder, elbow, wrist, palm], [hipCenter, thigh, knee, ankle, toe]);
    }

    const headFront = front.clone().applyQuaternion(bones.head.getWorldQuaternion(new Quaternion()));
    const torsoFront = front.clone().applyQuaternion(bones.spine.getWorldQuaternion(new Quaternion()));
    const limitations = [];
    if (headFront.z < .77 || torsoFront.z < .77) limitations.push('Starke Drehung: Die Zeichnung zeigt weiterhin die Vorderseite.');
    if (shortened) limitations.push('Starke Verkürzung: Gelenke können sich in der Vorderansicht überdecken.');
    return { frames: results, order, landmarks, headFacing: headFront,
      chains: [[hipCenter, waist, neck], ...chains], warning: limitations.join(' ') };
  };
}

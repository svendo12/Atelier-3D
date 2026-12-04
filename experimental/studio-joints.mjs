import { oppositeSide } from './pose-sides.mjs';

export const studioJoints = {
  head: { name:'Kopf', fields:['headPitch','headTurn','headTilt'], layer:'head' },
  spine: { name:'Rumpf', fields:['torsoPitch','torsoTurn','torsoTilt'], layer:'torso' }
};
for (const side of ['left','right']) {
  for (const [part, label, fields, layer] of [
    ['UpperArm','Schulter',['ArmForward','ArmTwist','Arm'],'Arm'],
    ['LowerArm','Ellenbogen',['Elbow','ForearmTwist',null],'Forearm'],
    ['Hand','Handgelenk',['WristBend',null,'WristSide'],'Hand'],
    ['UpperLeg','Hüfte',['Leg','HipTwist','LegSpread'],'Thigh'],
    ['LowerLeg','Knie',['Knee','KneeTwist',null],'Shin']
  ]) {
    studioJoints[side+part] = { name:label + (side==='left' ? ' links' : ' rechts'),
      fields:fields.map(key => key && side+key), layer:oppositeSide(side)+layer };
  }
}
export const axes = ['X','Y','Z'];
export const layerJoints = new Map(Object.entries(studioJoints).map(([id,joint]) => [joint.layer,id]));
for (const side of ['left','right']) {
  const anatomy = oppositeSide(side);
  layerJoints.set(side+'Elbow',anatomy+'LowerArm');
  layerJoints.set(side+'Knee',anatomy+'LowerLeg');
  layerJoints.set(side+'Wrist',anatomy+'Hand');
}

export function dominantJoint(influences, minimum = .48) {
  const ranked = [...influences].filter(([key, weight]) => Object.hasOwn(studioJoints,key) && weight > 0)
    .sort((a,b) => b[1]-a[1]);
  if (ranked[0]?.[1] >= minimum && ranked[0][1] - (ranked[1]?.[1] ?? 0) >= .16) return ranked[0][0];
  return null;
}

export function improvePose(start, fields, constrain, error, steps = [28,12,5,2,1], rounds = 2) {
  let pose = constrain({ ...start });
  let score = error(pose);
  for (const step of steps) for (let round=0; round<rounds; round++) {
    let improved = false;
    for (const field of fields) {
      const current = pose[field];
      for (const sign of [-1,1]) {
        const candidate = constrain({ ...pose, [field]:current+sign*step });
        if (candidate[field] === pose[field]) continue;
        const nextScore = error(candidate);
        if (nextScore + 1e-8 < score) { pose = candidate; score = nextScore; improved = true; }
      }
    }
    if (!improved) break;
  }
  return { pose, score };
}

export function createPoseHistory({ key, capture, apply, changed }) {
  const past = [], future = [];
  const matches = entry => entry?.key === key();
  function notify() { changed(matches(past.at(-1)),matches(future.at(-1))); }
  return {
    commit(before) {
      const after = capture();
      if (JSON.stringify(before) === JSON.stringify(after) || !key()) return;
      past.push({ key:key(), before, after });
      if (past.length > 30) past.shift();
      future.length = 0;
      notify();
    },
    undo() { if (matches(past.at(-1))) { const entry=past.pop(); apply(entry.before); future.push(entry); } notify(); },
    redo() { if (matches(future.at(-1))) { const entry=future.pop(); apply(entry.after); past.push(entry); } notify(); },
    clear() { past.length=future.length=0; notify(); }
  };
}

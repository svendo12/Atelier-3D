import { improvePose } from './studio-joints.mjs';

export const detectorInfo = Object.freeze({ name:'MediaPipe Pose Landmarker Lite', weights:'float16/1', runtime:'Tasks Vision 0.10.21' });
export const landmarkJoints = Object.freeze({
  leftUpperArm:11,rightUpperArm:12,leftLowerArm:13,rightLowerArm:14,leftHand:15,rightHand:16,
  leftUpperLeg:23,rightUpperLeg:24,leftLowerLeg:25,rightLowerLeg:26,leftFoot:27,rightFoot:28
});
export const segmentGroups = [
  ['leftUpperArm','leftLowerArm','leftHand'],['rightUpperArm','rightLowerArm','rightHand'],
  ['leftUpperLeg','leftLowerLeg','leftFoot'],['rightUpperLeg','rightLowerLeg','rightFoot']
];
const minimumVisibility = .65;
const norm = vector => Math.hypot(...vector);
const minus = (a,b) => a.map((n,i)=>n-b[i]);
const dot = (a,b) => a.reduce((sum,n,i)=>sum+n*b[i],0);
const normalized = vector => norm(vector) > 1e-10 ? vector.map(n=>n/norm(vector)) : null;
const usable = p=>p && [p.x,p.y,p.visibility].every(Number.isFinite) &&
  p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1 && p.visibility>=minimumVisibility &&
  (p.presence === undefined || (Number.isFinite(p.presence) && p.presence>=minimumVisibility));

function point(p) {
  if (!p || ![p.x,p.y,p.z,p.visibility].every(Number.isFinite)) return null;
  return {x:p.x,y:p.y,z:p.z,visibility:p.visibility,...(Number.isFinite(p.presence)?{presence:p.presence}:{})};
}

export function readReferenceObservation(input) {
  if (input?.version!==1 || !Number.isFinite(input.aspect) || input.aspect<.05 || input.aspect>20 ||
      input.landmarks?.length!==33 || !Array.isArray(input.landmarks)) return null;
  const landmarks = input.landmarks.map(point);
  const world = Array.isArray(input.world) && input.world.length===33 ? input.world.map(point) : [];
  return { version:1, aspect:input.aspect, landmarks, world, mirror:input.mirror===true };
}

export function interpretReference(input) {
  const clean=readReferenceObservation(input);
  if (!clean) return null;
  const {aspect,landmarks,mirror,world}=clean;
  const ids = Object.keys(landmarkJoints);
  const joints = {}, depth = {}, rejected = [];
  for (const id of ids) {
    const from = mirror ? id.replace(/^(left|right)/,side=>side==='left'?'right':'left') : id;
    const index=landmarkJoints[from];
    const p=landmarks[index];
    if (!usable(p)) { rejected.push(id); continue; }
    joints[id]=[(mirror?1-p.x:p.x)*aspect,-p.y];
    const w=world[index];
    if (w && w.visibility>=minimumVisibility && [w.x,w.y,w.z].every(n=>Math.abs(n)<6)) {
      depth[id]=[(mirror?-1:1)*w.x,-w.y,-w.z];
    }
  }
  const arms = joints.leftUpperArm && joints.rightUpperArm;
  const legs = joints.leftUpperLeg && joints.rightUpperLeg;
  if (!arms || !legs) return { rejected, joints, segments:[], reason:'Beide Schultern und Hüften sind für die Ausrichtung erforderlich.' };
  const average = (a,b)=>a.map((n,i)=>(n+b[i])/2);
  const upright = minus(average(joints.leftUpperArm,joints.rightUpperArm),average(joints.leftUpperLeg,joints.rightUpperLeg));
  const shoulderSpan = minus(joints.leftUpperArm,joints.rightUpperArm);
  const hipSpan = minus(joints.leftUpperLeg,joints.rightUpperLeg);
  const height = norm(upright);
  if (height<.04 || shoulderSpan[0]<height*.12 || hipSpan[0]<height*.08 || upright[1]<height*.6) {
    return { rejected,joints,segments:[],reason:'Die Körperausrichtung ist für diese Vorderansichts-Übertragung zu mehrdeutig.' };
  }
  const segments = [];
  for (const group of segmentGroups) for (let i=0;i<group.length-1;i++) {
    const [from,to]=group.slice(i,i+2);
    if (!joints[from] || !joints[to]) continue;
    const delta=minus(joints[to],joints[from]);
    if (norm(delta)<height*.11) continue;
    const plane=normalized(delta);
    let direction;
    if (depth[from] && depth[to]) {
      const delta3=minus(depth[to],depth[from]);
      const depthPlane=normalized(delta3.slice(0,2));
      if (norm(delta3)>.02 && depthPlane && dot(depthPlane,plane)>.78) direction=normalized(delta3);
    }
    segments.push({from,to,plane,direction});
  }
  return { joints,segments,rejected,reason:segments.length?null:'Die erkannten Segmente sind zu kurz oder nicht ausreichend sichtbar.' };
}

function directionalError(observation, points, drawn) {
  if (!points[observation.from] || !points[observation.to]) return 3;
  const segment=minus(points[observation.to],points[observation.from]);
  const direction=normalized(segment);
  const plane=normalized(segment.slice(0,2));
  if (!plane || !direction) return 3;
  const planar = 1-Math.max(-1,Math.min(1,dot(plane,observation.plane)));
  if (drawn || !observation.direction) return planar;
  return .8*planar + .2*(1-dot(direction,observation.direction));
}

export function fitReference(observation,{ start, sample, fields, constrain, drawn }) {
  const interpreted=interpretReference(observation);
  if (!interpreted || interpreted.reason) return {status:'rejected',reason:interpreted?.reason??'Kein verwertbarer Positionsdatensatz.'};
  let pose={...start};
  const accepted=[], skipped=[];
  for (const group of segmentGroups) {
    const segments=interpreted.segments.filter(segment=>group.includes(segment.from));
    const jointFields=fields(group,segments);
    if (!segments.length || !jointFields.length) continue;
    const mismatch=points=>segments.reduce((sum,segment)=>sum+directionalError(segment,points,drawn),0)/segments.length;
    const cost=candidate=>mismatch(sample(candidate)) + .011 * jointFields.reduce((sum,key)=>sum+((candidate[key]-start[key])/90)**2,0);
    const previous=pose;
    const result=improvePose(pose,jointFields,constrain,cost,[36,18,8,3,1]);
    const measured=mismatch(sample(result.pose));
    const initial=mismatch(sample(previous));
    if (measured>.38 || measured>initial+.008) {
      skipped.push(...segments.map(({from,to})=>from+'/'+to));
      continue;
    }
    pose=result.pose;
    accepted.push(...segments.map(segment=>({from:segment.from,to:segment.to,depthHint:!drawn&&Boolean(segment.direction)})));
  }
  return accepted.length ? {status:'partial',pose,accepted,skipped,uncertain:interpreted.rejected,
    limitations:['Ausrichtung und Kontakt unbekannt','Rumpf, axiale Drehung und distale Details bleiben im Ausgangszustand, soweit kein Segment sie ansteuert.']} :
    {status:'rejected',reason:'Für dieses Rig konnte keine ausreichend passende und stabile Teilpose ermittelt werden.'};
}

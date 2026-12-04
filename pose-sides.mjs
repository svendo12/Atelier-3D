// UI and storage use the character's anatomy. The original drawing and
// low-level pose solver use the left/right of an image facing the viewer.
export const poseSideConvention = 'anatomical-v1';
const sidedControl = /^(left|right)(Arm(?:Forward|Twist)?|Elbow|ForearmTwist|Wrist(?:Bend|Side)|Leg(?:Spread)?|HipTwist|Knee(?:Twist)?|(?:Thumb|Index|Middle|Ring|Little)Curl)$/;
export const oppositeSide = side => side === 'left' ? 'right' : 'left';

export function rigPoseKey(key) {
  return key.replace(sidedControl, (_, side, control) => oppositeSide(side) + control);
}

// The conversion is its own inverse. Only pose-control keys are eligible.
export function swapPoseSides(pose) {
  return Object.fromEntries(Object.entries(pose).map(([key, value]) => [rigPoseKey(key), value]));
}

export function readAnatomicalPose(pose, convention) {
  if (convention === poseSideConvention) return pose;
  if (convention === undefined) return swapPoseSides(pose);
  throw new Error('Unbekannte Seitenkonvention für die gespeicherte Pose.');
}

import { bindJoints } from '../rig-map.js';
import { plainObject } from './package.js';
import { requireInput } from './zip.js';

export const markers = [
  ['head', 'Kopf'], ['neck', 'Hals'], ['torso', 'Rumpf'], ['pelvis', 'Becken'],
  ...[['left', 'rechts'], ['right', 'links']].flatMap(([id, label]) =>
    [['Arm', 'Schulter'], ['Elbow', 'Ellbogen'], ['Hand', 'Handgelenk'],
      ['Thigh', 'Hüfte'], ['Knee', 'Knie'], ['Foot', 'Knöchel']].map(([end, joint]) => [id + end, joint + ' ' + label]))
];

const canonical = id => ({ leftForearm: 'leftElbow', rightForearm: 'rightElbow',
  leftShin: 'leftKnee', rightShin: 'rightKnee', leftWrist: 'leftHand', rightWrist: 'rightHand',
  leftAnkle: 'leftFoot', rightAnkle: 'rightFoot' }[id] ?? id);

function parentOf(id) {
  if (id === 'neck') return 'torso';
  if (id === 'head' || id.endsWith('Arm')) return 'neck';
  const parent = bindJoints.get(id).parent;
  const equivalent = canonical(parent);
  return equivalent !== id ? equivalent : canonical(bindJoints.get(parent).parent);
}

export const jointLinks = markers.map(([id]) => [id, parentOf(id)]).filter(([, parent]) => parent);

const center = box => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
const inside = (point, box) => [Math.min(box[2], Math.max(box[0], point[0])), Math.min(box[3], Math.max(box[1], point[1]))];
const rounded = point => point.map(n => Math.round(n * 10) / 10);

function boundary(a, b) {
  if (!a || !b) return;
  const fromA = inside(center(b), a);
  const fromB = inside(center(a), b);
  return [0, 1].map(axis => {
    const start = Math.max(a[axis], b[axis]);
    const end = Math.min(a[axis + 2], b[axis + 2]);
    return start <= end ? (start + end) / 2 : (fromA[axis] + fromB[axis]) / 2;
  });
}

function onBox(layer) {
  const { box, rect, bitmap } = layer;
  return box.map((n, index) => index % 2
    ? rect[1] + n * rect[3] / bitmap.height
    : rect[0] + n * rect[2] / bitmap.width);
}

function fittedTemplate(box, id) {
  const bone = bindJoints.get(id === 'neck' ? 'head' : id);
  const demoWidth = Math.abs(bindJoints.get('rightHand').x) * 2 + 40;
  const demoHeight = bindJoints.get('head').y + 67;
  return [box[0] + (.5 + bone.x / demoWidth) * (box[2] - box[0]),
    box[3] - (bone.y - (id === 'neck' ? 18 : 0)) / demoHeight * (box[3] - box[1])];
}

export function readPoints(data, artboard) {
  requireInput(plainObject(data), 'Erwartet wird eine Liste mit Gelenkpunkten.');
  const result = {};
  for (const [id, point] of Object.entries(data)) {
    requireInput(markers.some(([key]) => key === id) && Array.isArray(point) && point.length === 2 &&
      point.every(Number.isFinite) && point[0] >= 0 && point[1] >= 0 && point[0] <= artboard.width && point[1] <= artboard.height,
    'Ein Gelenkpunkt ist unbekannt oder liegt außerhalb der Leinwand: ' + id);
    result[id] = [...point];
  }
  return result;
}

export function initialPoints(model) {
  const { artboard, native } = model;
  const boxes = new Map(model.layers.filter(layer => layer.role && !['ignore', 'corrections'].includes(layer.role))
    .map(layer => [layer.role, onBox(layer)]));
  const bodyBoxes = native ? model.layers.filter(layer => layer.role === 'body').map(onBox) :
    model.layers.filter(layer => /^(head|neck|torso|pelvis|upper-arm-|forearm-|hand-|thigh-|shin-|foot-)/.test(layer.role)).map(onBox);
  const area = bodyBoxes.length ? bodyBoxes.reduce((a, b) =>
    a.map((value, i) => i < 2 ? Math.min(value, b[i]) : Math.max(value, b[i]))) :
    [0, 0, artboard.width, artboard.height];
  const get = name => boxes.get(name);
  const head = get('head'), neck = get('neck'), pelvis = get('pelvis'), torso = get('torso');
  const imported = readPoints(model.jointsPx, artboard);
  for (const [id] of markers) {
    const joint = native?.joints[id];
    if (joint && !Object.hasOwn(imported, id)) imported[id] = [joint.position[0] + artboard.originX, artboard.originY - joint.position[1]];
  }
  const guessed = {
    head: boundary(head, neck) ?? (head && center(head)),
    neck: boundary(neck, torso),
    torso: boundary(torso, pelvis) ?? (torso && center(torso)),
    pelvis: pelvis && center(pelvis)
  };
  if (native && imported.head && imported.torso) {
    guessed.neck = imported.head.map((n, axis) => n * .87 + imported.torso[axis] * .13);
  }
  for (const [screen, side] of [['left', 'r'], ['right', 'l']]) {
    const arm = get('upper-arm-' + side), forearm = get('forearm-' + side);
    const thigh = get('thigh-' + side), shin = get('shin-' + side);
    guessed[screen + 'Arm'] = boundary(torso, arm);
    guessed[screen + 'Elbow'] = boundary(arm, forearm);
    guessed[screen + 'Hand'] = boundary(forearm, get('hand-' + side));
    guessed[screen + 'Thigh'] = boundary(pelvis, thigh);
    guessed[screen + 'Knee'] = boundary(thigh, shin);
    guessed[screen + 'Foot'] = boundary(shin, get('foot-' + side));
  }
  return Object.fromEntries(markers.map(([id]) => {
    const source = imported[id] ? 'Manifest' : 'Vorschlag';
    const position = imported[id] ?? rounded(inside(guessed[id] ?? fittedTemplate(area, id), [0, 0, artboard.width, artboard.height]));
    return [id, { position, source }];
  }));
}

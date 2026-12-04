import { validateLayers } from '../creator/layers.js';
import { markers } from '../creator/landmarks.js';

const labels = new Map(markers);
const segments = ['left', 'right'].flatMap(side => [
  ['Arm', 'Elbow'], ['Elbow', 'Hand'], ['Thigh', 'Knee'], ['Knee', 'Foot']
].map(parts => parts.map(part => side + part)));

export function analyzeDrawingRules(drawing, points) {
  const { errors, notes } = validateLayers(drawing);
  const { width, height } = drawing.artboard;
  const issues = [...errors.map(text => ({ kind: 'Technik', text })), ...notes.map(text => ({ kind: 'Hinweis', text }))];
  const valid = new Set();
  for (const [id, label] of markers) {
    const p = points[id]?.position;
    if (!p || !p.every(Number.isFinite) || p[0] < 0 || p[0] > width || p[1] < 0 || p[1] > height) {
      issues.push({ kind: 'Technik', text: label + ' fehlt oder liegt außerhalb der Leinwand.' });
    } else valid.add(id);
  }
  if (!issues.some(item => item.kind === 'Technik')) {
    issues.unshift({ kind: 'Technik', text: 'Leinwand, Gelenkpunkte und vorhandene Ebenenzuordnungen sind gültig.' });
  }
  for (const [from, to] of segments) {
    if (!valid.has(from) || !valid.has(to)) continue;
    const a = points[from].position, b = points[to].position;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < height * .018) {
      issues.push({ kind: 'Sichtprüfung', text: 'Sehr kurzer Abstand zwischen ' + labels.get(from) + ' und ' + labels.get(to) + '.' });
    }
  }
  if (!drawing.extensions?.poseCorrections && !drawing.layers.some(layer => layer.role === 'corrections')) {
    issues.push({ kind: 'Hinweis', text: 'Optionale Korrekturzeichnungen können bei starken Beugungen helfen.' });
  }
  return issues;
}

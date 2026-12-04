import { readCameraView } from './anatomy/project-envelope.mjs';

export const defaultFieldOfView = 38;
export const defaultBackground = '#1a1f2c';
const bounded = (value, min, max, fallback) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
const tangent = fov => Math.tan(fov * Math.PI / 360);
export const perspectiveHeight = (distance, fov) => distance * 2 * tangent(fov);
export const perspectiveDistance = (height, fov) => height / (2 * tangent(fov));
export const equivalentFocalLength = fov => 12 / tangent(fov); // 36 × 24 mm
export const readFieldOfView = value => bounded(value, 20, 85, defaultFieldOfView);
export const readOrthographicHeight = value => bounded(value, .1, 120, 5.4);
export const readPan = value => bounded(value, -70, 70, 0);
export const readBackground = value => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value) ? value.toLowerCase() : defaultBackground;

export function readStudioCamera(input) {
  const view = readCameraView(input);
  if (!view) return null;
  const orientation = Array.isArray(input.orientation) && input.orientation.length === 4 &&
    input.orientation.every(Number.isFinite) ? [...input.orientation] : undefined;
  return { ...view, ...(orientation ? { orientation } : {}), projection: input.projection === 'orthographic' ? 'orthographic' : 'perspective',
    fov: readFieldOfView(input.fov), orthoHeight: readOrthographicHeight(input.orthoHeight), locked: input.locked === true };
}

export function viewDirection(azimuth, elevation = 0) {
  const yaw = azimuth * Math.PI / 180;
  const pitch = elevation * Math.PI / 180;
  return [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
}

export function readCameraPresets(input) {
  if (!Array.isArray(input)) return [];
  const presets = [];
  for (const entry of input.slice(0, 100)) {
    const view = readStudioCamera(entry?.view);
    const name = typeof entry?.name === 'string' ? entry.name.trim().slice(0, 60) : '';
    if (!name || !view || presets.some(preset => preset.name.toLocaleLowerCase() === name.toLocaleLowerCase())) continue;
    presets.push({ name, view });
  }
  return presets;
}

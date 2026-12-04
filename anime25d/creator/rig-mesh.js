import { toRigPoint, weightsFor } from './rig-weights.js';
import { requireInput } from './zip.js';

export function layerBounds({ rect: [x, y, w, h] }, artboard) {
  const [left, top] = toRigPoint([x, y], artboard);
  return [left, top - h, left + w, top];
}

function axisGrid(min, max, offset, zones, axis) {
  const positions = new Set([min, max]);
  const span = max - min;
  const resolution = Math.min(24, span);
  for (let i = 1; i < resolution; i++) positions.add(Math.round(min + span * i / resolution));
  for (const { pivot, radius } of zones) {
    for (const step of [-1, -.48, 0, .48, 1]) {
      const coordinate = Math.round(pivot[axis] - offset + step * radius);
      if (coordinate > min && coordinate < max) positions.add(coordinate);
    }
  }
  return [...positions].sort((a, b) => a - b);
}

export function createMeshBuilder(artboard) {
  const canvas = document.createElement('canvas');
  const mask = canvas.getContext('2d', { willReadFrequently: true });
  return {
    generate(layer, profile) {
      const { bitmap, alphaBounds: [left, top, right, bottom], rect } = layer;
      const xs = axisGrid(left, right, rect[0], profile.zones, 0);
      const ys = axisGrid(top, bottom, rect[1], profile.zones, 1);
      const width = right - left, height = bottom - top;
      canvas.width = width;
      canvas.height = height;
      mask.drawImage(bitmap, -left, -top);
      const rgba = mask.getImageData(0, 0, width, height).data;
      const vertices = [], uvs = [], triangles = [], weights = [];
      const ids = new Map();
      function vertex(column, row) {
        const key = row * xs.length + column;
        if (ids.has(key)) return ids.get(key);
        const id = vertices.length / 2;
        ids.set(key, id);
        const x = xs[column], y = ys[row];
        const point = [rect[0] + x, rect[1] + y];
        vertices.push(...toRigPoint(point, artboard));
        uvs.push(x / bitmap.width, y / bitmap.height);
        const influences = weightsFor(profile, ...point);
        const sum = influences.reduce((total, entry) => total + entry.weight, 0);
        weights.push(influences.map(({ bone, weight }) => ({ bone, weight: weight / sum })));
        return id;
      }
      function hasInk(column, row) {
        for (let y = ys[row]; y < ys[row + 1]; y++) {
          for (let x = xs[column]; x < xs[column + 1]; x++) {
            if (rgba[((y - top) * width + x - left) * 4 + 3]) return true;
          }
        }
        return false;
      }
      for (let row = 0; row < ys.length - 1; row++) {
        for (let column = 0; column < xs.length - 1; column++) {
          if (!hasInk(column, row)) continue;
          const a = vertex(column, row), b = vertex(column, row + 1);
          const c = vertex(column + 1, row), d = vertex(column + 1, row + 1);
          triangles.push(a, b, c, c, b, d);
        }
      }
      requireInput(vertices.length / 2 <= 4096 && triangles.length > 0 && triangles.length <= 24576,
        'Für „' + layer.label + '“ konnte kein Mesh innerhalb der OpenBone-Grenzen erzeugt werden.');
      return { vertices, uvs, triangles, weights };
    },
    release() { canvas.width = canvas.height = 1; }
  };
}

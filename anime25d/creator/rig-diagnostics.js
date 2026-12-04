import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments } from 'three';

const sides = [['left', 'r'], ['right', 'l']];
const segmentJoints = sides.flatMap(([side]) => [
  ['Arm', 'Elbow', 'Oberarm'], ['Elbow', 'Hand', 'Unterarm'],
  ['Thigh', 'Knee', 'Oberschenkel'], ['Knee', 'Foot', 'Unterschenkel']
].map(([start, end, name]) => [side + start, side + end, name]));
const seams = [
  ['head', 'head', 'neck', 'torso'],
  ...sides.flatMap(([side, suffix]) => [
    ['Arm', 'torso', 'upper-arm', 'Elbow'],
    ['Elbow', 'upper-arm', 'forearm', 'Hand'],
    ['Hand', 'forearm', 'hand', 'Elbow'],
    ['Thigh', 'pelvis', 'thigh', 'Knee'],
    ['Knee', 'thigh', 'shin', 'Foot'],
    ['Foot', 'shin', 'foot', 'Knee']
  ].map(([joint, a, b, other]) =>
    [side + joint, ['torso', 'pelvis'].includes(a) ? a : a + '-' + suffix, b + '-' + suffix, side + other]))
];
const boneJoints = new Map([
  ['head', ['head']],
  ['torso', ['torso', 'head', 'leftArm', 'rightArm']],
  ['pelvis', ['pelvis', 'leftThigh', 'rightThigh']],
  ...sides.flatMap(([side]) => [
    ['Arm', ['Arm', 'Elbow']], ['Elbow', ['Elbow']], ['Forearm', ['Elbow', 'Hand']], ['Hand', ['Hand']],
    ['Wrist', ['Hand']], ['Thigh', ['Thigh', 'Knee']], ['Knee', ['Knee']],
    ['Shin', ['Knee', 'Foot']], ['Ankle', ['Foot']], ['Foot', ['Foot']]
  ].map(([bone, joints]) => [side + bone, joints.map(joint => side + joint)]))
]);
const samples = [];
for (let y = -4; y <= 4; y++) {
  for (let x = -4; x <= 4; x++) if (x * x + y * y <= 16) samples.push([x / 4, y / 4]);
}
const percent = value => Math.round(value * 100);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Compare local triangle matrices. Whole-mesh translation and rotation do not affect the result.
export function triangleStretch(rest, posed, i, j, k) {
  const ax = rest[j] - rest[i], ay = rest[j + 1] - rest[i + 1];
  const bx = rest[k] - rest[i], by = rest[k + 1] - rest[i + 1];
  const ux = posed[j] - posed[i], uy = posed[j + 1] - posed[i + 1];
  const vx = posed[k] - posed[i], vy = posed[k + 1] - posed[i + 1];
  const area = ax * by - ay * bx;
  if (!Number.isFinite(area) || Math.abs(area) < .05) return;
  const gain = (ux * vy - uy * vx) / area;
  const trace = ((ux * by - vx * ay) ** 2 + (vx * ax - ux * bx) ** 2 +
    (uy * by - vy * ay) ** 2 + (vy * ax - uy * bx) ** 2) / (area * area);
  const stretch = Math.sqrt((trace + Math.sqrt(Math.max(0, trace * trace - 4 * gain * gain))) / 2);
  return { area: Math.abs(area), stretch, inverted: gain < -.02, finite: Number.isFinite(stretch) };
}

function closestJoint(attachment, indices, points, x, y) {
  let best, smallest = Infinity;
  for (const index of indices) {
    for (const { bone, weight } of attachment.weights?.[index] ?? []) {
      if (weight < .15) continue;
      for (const id of boneJoints.get(bone) ?? []) {
        const point = points.get(id);
        const d = (point.x - x) ** 2 + (point.y - y) ** 2;
        if (d < smallest) { smallest = d; best = id; }
      }
    }
  }
  return best ?? boneJoints.get(attachment.bone)?.[0] ?? 'torso';
}

function meshFindings(rows, baseline, frames) {
  const areas = new Map();
  for (const { attachment, vertices } of rows) {
    const { triangles, vertices: bindVertices } = attachment;
    const neutral = baseline?.meshes.get(attachment) ?? bindVertices;
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
      const measured = triangleStretch(neutral, vertices, a * 2, b * 2, c * 2);
      const bind = neutral === bindVertices ? measured : triangleStretch(bindVertices, vertices, a * 2, b * 2, c * 2);
      if (!measured && !bind) continue;
      const x = (vertices[a * 2] + vertices[b * 2] + vertices[c * 2]) / 3;
      const y = (vertices[a * 2 + 1] + vertices[b * 2 + 1] + vertices[c * 2 + 1]) / 3;
      const joint = closestJoint(attachment, [a, b, c], frames, x, y);
      if (!areas.has(joint)) areas.set(joint, { total: 0, stretched: 0, flipped: 0, invalid: 0, peak: 0 });
      const stats = areas.get(joint);
      const area = measured?.area ?? bind.area;
      stats.total += area;
      if (!(measured?.finite ?? bind.finite)) stats.invalid++;
      if (measured?.stretch > 1.55) {
        stats.stretched += area;
        stats.peak = Math.max(stats.peak, measured.stretch);
      }
      if (bind?.inverted) stats.flipped += area;
    }
  }
  const findings = [];
  for (const [joint, stats] of areas) {
    if (stats.invalid) findings.push({ joint, kind: 'technical', text: 'Das Mesh enthält ungültige Koordinaten.' });
    if (stats.flipped / stats.total >= .018) findings.push({
      joint, kind: 'technical',
      text: `Umgeklappte Mesh-Dreiecke auf etwa ${percent(stats.flipped / stats.total)} % der geprüften Ausgangsfläche am Gelenk. Mesh-Kanten und Gelenkpunkt prüfen.`
    });
    if (stats.stretched / stats.total >= .06) findings.push({
      joint, kind: 'technical',
      text: `Starke lokale Streckung in etwa ${percent(stats.stretched / stats.total)} % der geprüften Fläche am Gelenk. Spitze ×${stats.peak.toLocaleString('de-DE', { maximumFractionDigits: 1 })}. Gelenkpunkt, Gewichte und Bedarf einer Korrekturzeichnung prüfen.`
    });
  }
  return findings;
}

function limbLength(frames, landmarks) {
  const lengths = new Map();
  for (const [start, end, name] of segmentJoints) {
    const a = landmarks[start], b = landmarks[end];
    const real = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (real < 1e-6) continue;
    lengths.set(end, { name, visible: distance(frames.get(start), frames.get(end)), projection: distance(a, b) / real });
  }
  return lengths;
}

function lengthFindings(lengths, baseline) {
  const findings = [];
  for (const [joint, { name, visible, projection }] of lengths) {
    const rest = baseline.lengths.get(joint);
    if (projection < .4) findings.push({
      joint, kind: 'projection', text: `${name} zeigt in die Tiefe. Rund ${percent(projection)} % seiner räumlichen Länge sind in Vorderansicht sichtbar.`
    });
    if (!rest || rest.visible < 1 || rest.projection < .1) continue;
    const expected = projection / rest.projection;
    const actual = visible / rest.visible;
    if (Math.abs(actual - expected) > .3) findings.push({
      joint, kind: 'technical',
      text: `${name} erreicht ${percent(actual)} % seines Gelenkabstands in Neutralpose. Die 3D-Projektion lässt etwa ${percent(expected)} % erwarten. Gelenkposition oder Rig-Übertragung prüfen.`
    });
  }
  return findings;
}

function alphaMask(image) {
  const scale = Math.min(1, 320 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(image.width * scale));
  canvas.height = Math.max(1, Math.ceil(image.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { width, height } = canvas;
  const bytes = ctx.getImageData(0, 0, width, height).data;
  const alpha = Uint8Array.from({ length: width * height }, (_, i) => bytes[i * 4 + 3]);
  return (u, v) => alpha[Math.min(height - 1, Math.max(0, Math.floor(v * height))) * width +
    Math.min(width - 1, Math.max(0, Math.floor(u * width)))] >= 32;
}

function nearJointInk({ attachment, vertices }, center, radius, mask) {
  const local = [];
  const { triangles, uvs } = attachment;
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i] * 2, b = triangles[i + 1] * 2, c = triangles[i + 2] * 2;
    const px = vertices[a], py = vertices[a + 1];
    const qx = vertices[b], qy = vertices[b + 1];
    const rx = vertices[c], ry = vertices[c + 1];
    const left = Math.min(px, qx, rx), right = Math.max(px, qx, rx);
    const bottom = Math.min(py, qy, ry), top = Math.max(py, qy, ry);
    if (right < center.x - radius || left > center.x + radius ||
        top < center.y - radius || bottom > center.y + radius) continue;
    const ax = qx - px, ay = qy - py, bx = rx - px, by = ry - py;
    const det = ax * by - ay * bx;
    if (!Number.isFinite(det) || Math.abs(det) < .001) continue;
    local.push({ a, b, c, px, py, ax, ay, bx, by, det, left, right, bottom, top });
  }
  return (x, y) => local.some(({ a, b, c, px, py, ax, ay, bx, by, det, left, right, bottom, top }) => {
    if (x < left || x > right || y < bottom || y > top) return false;
    const dx = x - px, dy = y - py;
    const u = (dx * by - dy * bx) / det, v = (ax * dy - ay * dx) / det;
    if (u < -1e-5 || v < -1e-5 || u + v > 1.00001) return false;
    const w = 1 - u - v;
    return mask(w * uvs[a] + u * uvs[b] + v * uvs[c],
      w * uvs[a + 1] + u * uvs[b + 1] + v * uvs[c + 1]);
  });
}

function measureSeam(first, second) {
  let shared = 0, aCount = 0, bCount = 0, center = 0, covered = 0;
  for (const [x, y] of samples) {
    const a = first(x, y), b = second(x, y);
    aCount += a; bCount += b; shared += a && b;
    if (x * x + y * y <= .26) {
      center++;
      covered += a || b;
    }
  }
  return { aCount, bCount, shared, coverage: covered / center, overlap: shared / Math.max(1, Math.min(aCount, bCount)) };
}

function seamFindings(seamCoverage, baseline) {
  const findings = [];
  for (const [joint, data] of seamCoverage) {
    const { aCount, bCount, shared, coverage, overlap } = data;
    const rest = baseline?.seams.get(joint);
    let text;
    if (coverage < .5) {
      text = `Mögliche Lücke. Die Segmente decken ${percent(coverage)} % der Stichproben nahe dem Gelenk ab.`;
      if (rest) {
        text += rest.coverage < .5 ? ' Schon in Neutralpose ist die Abdeckung gering.' :
          ` In Neutralpose lagen ${percent(rest.coverage)} % der Stichproben unter einem Segment.`;
      }
      text += ' Gelenkposition und Überlappung der Zeichnungen prüfen.';
    } else if (shared <= 4 && Math.min(aCount, bCount) >= 3 && overlap <= .23) {
      text = 'Wenig Überlappung der gezeichneten Segmente nahe dem Gelenk. Bei Bewegung kann die Naht aufgehen.';
    } else if (rest && overlap >= .72 && overlap - rest.overlap > .35 && shared >= 9) {
      text = 'Die Segmente überdecken sich hier stärker als in der Neutralpose. Silhouette und Ebenenreihenfolge visuell prüfen.';
    }
    if (text) findings.push({ joint, kind: 'visual', text });
  }
  return findings;
}

export function createRigDiagnostics(figure, textures, layerRoles, scene) {
  const masks = new Map();
  const rows = () => figure.skeleton.drawList().filter(({ slot }) => layerRoles.has(slot.data.id));
  const wire = new LineSegments(new BufferGeometry(), new LineBasicMaterial({
    color: '#b6eaf2', opacity: .45, transparent: true, depthTest: false, depthWrite: false
  }));
  wire.frustumCulled = false;
  wire.renderOrder = 99;
  wire.visible = false;
  scene.add(wire);
  const edgeCache = new WeakMap();

  function coverage(entries, frames, neutral) {
    const byRole = new Map(entries.map(entry => [layerRoles.get(entry.slot.data.id), entry]));
    const results = new Map();
    function ink(entry, point, radius) {
      const { image } = entry.attachment;
      if (!masks.has(image)) masks.set(image, alphaMask(textures.get(image).image));
      const test = nearJointInk(entry, point, radius, masks.get(image));
      return (x, y) => test(point.x + x * radius, point.y + y * radius);
    }
    for (const [joint, a, b, other] of seams) {
      if (!byRole.has(a) || !byRole.has(b)) continue;
      const point = frames.get(joint);
      // Use a stable neighborhood size across poses so changes reflect the artwork rather than the sampling window.
      const reference = neutral ?? frames;
      const width = Math.min(46, Math.max(6, distance(reference.get(joint), reference.get(other)) * .12));
      results.set(joint, measureSeam(ink(byRole.get(a), point, width), ink(byRole.get(b), point, width)));
    }
    return results;
  }

  function edges(attachment) {
    if (edgeCache.has(attachment)) return edgeCache.get(attachment);
    const list = new Map();
    const add = (a, b) => list.set(Math.min(a, b) + ':' + Math.max(a, b), [a, b]);
    const { triangles } = attachment;
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
      add(a, b); add(b, c); add(a, c);
    }
    const result = [...list.values()];
    edgeCache.set(attachment, result);
    return result;
  }

  return {
    setWireframe(visible) {
      wire.visible = visible;
      if (!visible) return;
      const entries = rows();
      const count = entries.reduce((sum, row) => sum + edges(row.attachment).length * 2, 0);
      let vertices = wire.geometry.getAttribute('position');
      if (!vertices || vertices.count < count) {
        wire.geometry.dispose();
        wire.geometry = new BufferGeometry();
        vertices = new Float32BufferAttribute(new Float32Array(count * 3), 3);
        wire.geometry.setAttribute('position', vertices);
      }
      let index = 0;
      for (const entry of entries) {
        for (const pair of edges(entry.attachment)) {
          for (const point of pair) {
            vertices.setXYZ(index++, entry.vertices[point * 2], entry.vertices[point * 2 + 1], 1);
          }
        }
      }
      wire.geometry.setDrawRange(0, index);
      vertices.needsUpdate = true;
    },
    neutral(frames, landmarks) {
      const entries = rows();
      return {
        meshes: new Map(entries.map(({ attachment, vertices }) => [attachment, Float32Array.from(vertices)])),
        frames, lengths: limbLength(frames, landmarks), seams: coverage(entries, frames)
      };
    },
    analyze(frames, landmarks, baseline, isNeutral) {
      const entries = rows();
      const seamCoverage = coverage(entries, frames, baseline?.frames);
      return {
        findings: [
          ...meshFindings(entries, isNeutral ? null : baseline, frames),
          ...lengthFindings(limbLength(frames, landmarks), baseline),
          ...seamFindings(seamCoverage, isNeutral ? null : baseline)
        ],
        checkedSeams: seamCoverage.size
      };
    },
    dispose() {
      wire.geometry.dispose();
      wire.material.dispose();
      masks.clear();
    }
  };
}

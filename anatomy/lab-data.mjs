export const landmarkIds = Object.freeze([
  ...['SIAS', 'SIPS', 'SIAI', 'cristaIliaca', 'tuberIschiadicum', 'hipCenter', 'trochanterMajor']
    .flatMap(id => [id + '.L', id + '.R']),
  'symphysisPubica', 'sacrum', 'lumbosacral'
]);

export function createLandmarkDraft() {
  return {
    format: 'atelier-anatomy-calibration', version: 1, frame: 'anatomical-neutral-metres',
    points: landmarkIds.map(id => ({
      id, kind: id.startsWith('hipCenter') ? 'joint-center' : 'bony-landmark',
      status: 'uncalibrated', position: null
    }))
  };
}

export function validateCalibration(data) {
  if (data?.format !== 'atelier-anatomy-calibration' || data.version !== 1 ||
      data.frame !== 'anatomical-neutral-metres' || !Array.isArray(data.points)) {
    throw new Error('Unsupported calibration format or frame');
  }
  const ids = new Set();
  for (const point of data.points) {
    if (!point || typeof point.id !== 'string' || !point.id.trim() || ids.has(point.id) ||
        !['joint-center', 'bony-landmark', 'rig-anchor', 'surface-reference'].includes(point.kind)) {
      throw new Error('Invalid or duplicate calibration point');
    }
    ids.add(point.id);
    if (point.status === 'uncalibrated' && point.position === null) continue;
    if (!['estimated', 'calibrated'].includes(point.status) || !Array.isArray(point.position) ||
        point.position.length !== 3 || !point.position.every(Number.isFinite) ||
        typeof point.source !== 'string' || !point.source.trim()) {
      throw new Error('Invalid position, calibration status or missing provenance: ' + point.id);
    }
  }
}

// Input is normalized by an adapter. No assumptions about Blender export keys.
export function buildHierarchy(bones) {
  if (!Array.isArray(bones) || bones.length === 0) throw new Error('Missing bone inventory');
  const byName = new Map();
  for (const bone of bones) {
    if (!bone || typeof bone.name !== 'string' || !bone.name.trim() || byName.has(bone.name) ||
        !(bone.parent === null || typeof bone.parent === 'string')) throw new Error('Invalid or duplicate bone');
    byName.set(bone.name, { ...bone, children: [] });
  }
  const roots = [];
  for (const node of byName.values()) {
    const seen = new Set([node.name]);
    let parent = node.parent;
    while (parent !== null) {
      if (seen.has(parent)) throw new Error('Bone cycle: ' + parent);
      if (!byName.has(parent)) throw new Error('Missing parent: ' + parent);
      seen.add(parent);
      parent = byName.get(parent).parent;
    }
    if (node.parent === null) roots.push(node);
    else byName.get(node.parent).children.push(node);
  }
  return { format: 'atelier-rig-hierarchy', version: 1, boneCount: byName.size, roots };
}

const knownSource = new Set(['Manifest', 'Vorschlag']);
export const adoptedSource = 'KI übernommen';

export function readAiAdoptions(input, points, { width, height }) {
  if (!Array.isArray(input)) return [];
  const ids = new Set();
  const validPoint = point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) &&
    point[0] >= 0 && point[0] <= width && point[1] >= 0 && point[1] <= height;
  return input.filter(entry => {
    if (!entry || typeof entry.id !== 'string' || !Object.hasOwn(points, entry.id) || ids.has(entry.id) ||
        !['direct', 'derived'].includes(entry.kind) || !knownSource.has(entry.previousSource) ||
        !validPoint(entry.previous) || !validPoint(entry.position) ||
        !entry.position.every((value, i) => value === points[entry.id].position[i]) ||
        !Number.isFinite(entry.visibility) || entry.visibility < 0 || entry.visibility > 1 ||
        ![entry.model, entry.version, entry.runtime, entry.template].every(s => typeof s === 'string' && s.length > 0 && s.length <= 100) ||
        entry.acceptedByUser !== true) return false;
    ids.add(entry.id);
    return true;
  }).map(entry => {
    const { id, kind, previous, previousSource, position, visibility, model, version, runtime, template } = entry;
    return { id, kind, previous, previousSource, position, visibility, model, version, runtime, template, acceptedByUser: true };
  });
}

export function proposalComparison(proposal, current, result) {
  if (!proposal || !current || !result) return {};
  const distance = Math.hypot(proposal.position[0] - current.position[0], proposal.position[1] - current.position[1]);
  const differs = distance / result.height > .05;
  const low = proposal.visibility < .75;
  const allowed = result.front && proposal.kind !== 'reference' && knownSource.has(current.source);
  return { distance, differs, low, allowed, bulk: allowed && !differs && !low &&
    proposal.kind === 'direct' && current.source === 'Vorschlag' };
}

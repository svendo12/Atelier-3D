const directions = { r: 'rechts', l: 'links' };

export const bodyRoles = [
  { id: 'head', label: 'Kopf', aliases: ['head_base', 'kopf'] },
  { id: 'neck', label: 'Hals', aliases: ['hals'] },
  { id: 'torso', label: 'Oberkörper', aliases: ['chest', 'oberkoerper', 'oberkörper', 'rumpf'] },
  { id: 'pelvis', label: 'Becken', aliases: ['hips', 'becken'] },
  ...Object.entries(directions).flatMap(([side, label]) => [
    ['upper-arm', 'Oberarm', ['upper_arm', 'oberarm']],
    ['forearm', 'Unterarm', ['lower_arm', 'unterarm']],
    ['hand', 'Hand', ['hand']],
    ['thigh', 'Oberschenkel', ['upper_leg', 'oberschenkel']],
    ['shin', 'Unterschenkel', ['lower_leg', 'calf', 'unterschenkel']],
    ['foot', 'Fuß', ['fuss', 'fuß']]
  ].map(([id, part, synonyms]) => ({
    id: id + '-' + side,
    label: part + ' ' + label,
    aliases: [id, ...synonyms].flatMap(name =>
      [side, label, side === 'r' ? 'right' : 'left'].map(token => name + '_' + token))
  })))
];

export const optionalRoles = [
  { id: 'face', label: 'Gesicht' }, { id: 'hair', label: 'Haare' },
  { id: 'clothing', label: 'Kleidung' }, { id: 'corrections', label: 'Korrekturzeichnung' },
  { id: 'ignore', label: 'Ausblenden' }
];

const normalize = value => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  .replace(/ß/g, 'ss').replace(/[^a-z0-9]/g, '');
const aliasDefaults = new Map(bodyRoles.flatMap(({ id, aliases }) => [id, ...aliases].map(alias => [normalize(alias), id])));
export const layerRoles = new Set([...bodyRoles, ...optionalRoles].map(role => role.id));

export function recognizeLayer(path, aliases) {
  const name = path.split('/').at(-1).replace(/\.png$/i, '');
  const key = normalize(name);
  const explicit = Object.entries(aliases).find(([alias]) => normalize(alias) === key)?.[1];
  if (explicit) return explicit;
  const folder = path.toLowerCase().split('/').slice(0, -1)
    .find(part => ['face', 'hair', 'clothing', 'corrections'].includes(part));
  if (folder) return folder;
  if (/^(elbow_bent|knee_bent|shoulder_raised)[_-][lr]$/i.test(name)) return 'corrections';
  return aliasDefaults.get(key) ?? '';
}

export function validateLayers(model) {
  if (model.native) return { errors: [], notes: [] };
  const counts = new Map();
  for (const { role } of model.layers) counts.set(role, (counts.get(role) ?? 0) + 1);
  const missing = bodyRoles.filter(({ id }) => !counts.has(id)).map(({ label }) => label);
  const duplicate = bodyRoles.filter(({ id }) => counts.get(id) > 1).map(({ label }) => label);
  const errors = [];
  const notes = [];
  if (missing.length) errors.push('Fehlende Ebenen: ' + missing.join(', ') + '.');
  if (duplicate.length) errors.push('Doppelt zugeordnet: ' + duplicate.join(', ') + '.');
  if (counts.has('')) notes.push(counts.get('') + ' Ebenen ohne Zuordnung bleiben ausgeblendet.');
  if (model.layers.some(layer => layer.role && layer.role !== 'ignore' && !layer.hasTransparency)) {
    notes.push('Einige PNGs sind vollständig deckend. Prüfe, ob der Bildausschnitt die Umgebung überdeckt.');
  }
  return { errors, notes };
}

export function visibleLayers(model) {
  if (!model) return [];
  return model.layers.filter(({ role }) => role && role !== 'ignore' && role !== 'corrections')
    .sort((a, b) => (a.order ?? defaultOrder(a.role)) - (b.order ?? defaultOrder(b.role)));
}

export function drawingLayers(model) {
  const visible = visibleLayers(model);
  if (!visible.length && model?.layers.length === 1 && model.layers[0].role === '') return model.layers;
  return visible;
}

export function defaultOrder(role) {
  if (role === 'hair') return 70;
  if (role === 'face') return 65;
  if (role === 'clothing') return 60;
  if (/^upper-arm|^thigh/.test(role)) return 10;
  if (/^forearm|^shin/.test(role)) return 15;
  if (/^hand|^foot/.test(role)) return 20;
  return { neck: 22, pelvis: 26, torso: 28, head: 35 }[role] ?? 0;
}

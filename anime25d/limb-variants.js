import { readPoseConditions, poseRuleStrength } from './pose-corrections.js';

const idPattern = /^[a-z][a-z0-9-]{0,63}$/;
const validId = id => typeof id === 'string' && idPattern.test(id);
const modes = new Set(['auto', 'base']);
export const NO_LIMB_OVERRIDES = Object.freeze({});

export function readLimbVariantSettings(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return NO_LIMB_OVERRIDES;
  return Object.fromEntries(Object.entries(input).slice(0, 24).filter(([id, selection]) =>
    validId(id) && validId(selection) && selection !== 'auto'));
}

export function readLimbVariantGroups(entries, layers, baseSlots) {
  if (entries === undefined) return [];
  if (!Array.isArray(entries) || entries.length > 24) throw new Error('Ungültige Perspektivgruppen.');
  const groupIds = new Set(), slots = new Set(), usedLayers = new Set();
  const byId = new Map(layers.map(layer => [layer?.id, layer]));
  const targets = new Map(baseSlots.filter(slot => /^(left|right)(Hand|Foot)$/.test(slot.bone))
    .map(slot => [slot.id, slot]));
  const validLabel = label => typeof label === 'string' && label.trim() && label.length <= 80;
  return entries.map(entry => {
    const { id, label, target, options } = entry ?? {};
    const base = targets.get(target);
    if (!validId(id) || modes.has(id) || groupIds.has(id) || !validLabel(label) || !base || slots.has(target) ||
        !Array.isArray(options) || options.length < 1 || options.length > 12) {
      throw new Error('Eine Perspektivgruppe benötigt einen eindeutigen Hand- oder Fußslot.');
    }
    groupIds.add(id);
    slots.add(target);
    return { id, label, target, options: options.map(option => {
      const { layer, label, when } = option ?? {};
      const candidate = byId.get(layer);
      if (!validId(layer) || modes.has(layer) || usedLayers.has(layer) || !validLabel(label) ||
          candidate?.bone !== base.bone || candidate.depthSlot !== undefined) {
        throw new Error('Die Perspektivzeichnung muss zum Knochen und Slot der Basis passen.');
      }
      usedLayers.add(layer);
      return { layer, label, when: when === undefined ? undefined : readPoseConditions(when) };
    }) };
  });
}

export function bindLimbVariants(slots, groups) {
  if (!groups.length) return;
  const byId = new Map(slots.map(slot => [slot.data.id, slot]));
  const bindings = groups.map(group => ({ ...group, slot: byId.get(group.target), automatic: null }));
  return (landmarks, settings) => {
    for (const binding of bindings) {
      const { id, options, slot } = binding;
      const requested = Object.hasOwn(settings, id) && settings[id];
      const manual = options.find(option => option.layer === requested);
      if (requested === 'base' || manual) {
        binding.automatic = null;
        slot.attachmentName = manual?.layer ?? slot.data.attachment;
        continue;
      }
      // Retain a fitting active drawing through small changes at the switching threshold.
      if (!binding.automatic || poseRuleStrength(binding.automatic.when, landmarks) < .42) {
        binding.automatic = options.find(option => option.when && poseRuleStrength(option.when, landmarks) >= .82) ?? null;
      }
      slot.attachmentName = binding.automatic?.layer ?? slot.data.attachment;
    }
  };
}

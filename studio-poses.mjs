import { poseSideConvention, readAnatomicalPose } from './pose-sides.mjs';

const storageKey = 'atelier3d-personal-poses-v1';

export function readPersonalPoses(input, fields, readBookmark) {
  if (input?.version !== 1 || !Array.isArray(input.poses)) return [];
  if (input.poseSideConvention !== undefined && input.poseSideConvention !== poseSideConvention) return [];
  const ids = new Set();
  const poses = [];
  for (const pose of input.poses) {
    if (typeof pose?.id !== 'string' || !pose.id || ids.has(pose.id) ||
        typeof pose.rig !== 'string' || !pose.rig || typeof pose.name !== 'string' || !pose.name.trim()) continue;
    const values = {};
    const savedValues = readAnatomicalPose(pose.values ?? {}, input.poseSideConvention);
    for (const { key, min, max } of fields) {
      const value = savedValues[key];
      if (Number.isFinite(value)) values[key] = Math.min(max, Math.max(min, value));
    }
    if (Object.keys(values).length !== fields.length) continue;
    ids.add(pose.id);
    poses.push({ id: pose.id, name: pose.name.trim().slice(0, 60), rig: pose.rig, values,
      preset: typeof pose.preset === 'string' ? pose.preset : 'custom', bookmark: readBookmark(pose.bookmark) });
  }
  return poses;
}

export function bindPersonalPoses(panel, { fields, readBookmark, rig, capture, apply }) {
  const select = panel.querySelector('select');
  const name = panel.querySelector('input');
  const status = panel.querySelector('[role=status]');
  const actions = Object.fromEntries([...panel.querySelectorAll('button')].map(button => [button.dataset.poseAction, button]));
  let poses = [];
  try { poses = readPersonalPoses(JSON.parse(localStorage.getItem(storageKey)), fields, readBookmark); }
  catch { status.textContent = 'Gespeicherte Posen konnten nicht gelesen werden.'; }
  let currentRig;

  function refresh(selected = select.value) {
    const nextRig = rig();
    const available = poses.filter(pose => pose.rig === nextRig);
    if (currentRig !== nextRig) {
      name.value = '';
      status.textContent = nextRig ? '' : 'Eigene Posen benötigen hier eine eindeutig zugeordnete Figuren-Version.';
    }
    currentRig = nextRig;
    select.replaceChildren(new Option('Gespeicherte Pose auswählen', ''),
      ...available.map(pose => new Option(pose.name, pose.id)));
    select.value = available.some(pose => pose.id === selected) ? selected : '';
    select.disabled = !available.length;
    name.disabled = !currentRig;
    actions.save.disabled = !currentRig;
    for (const action of ['apply', 'overwrite', 'remove']) actions[action].disabled = !select.value;
  }

  function commit(next, selected, message) {
    try { localStorage.setItem(storageKey, JSON.stringify({ version: 1, poseSideConvention, poses: next })); }
    catch { status.textContent = 'Die Pose konnte in diesem Browser nicht gespeichert werden.'; return; }
    poses = next;
    refresh(selected);
    status.textContent = message;
  }
  select.addEventListener('change', () => {
    name.value = poses.find(pose => pose.id === select.value)?.name ?? '';
    refresh();
  });
  panel.addEventListener('click', event => {
    const action = event.target.dataset.poseAction;
    const activeRig = rig();
    if (!action || !activeRig || activeRig !== currentRig) return;
    const existing = poses.find(pose => pose.id === select.value && pose.rig === activeRig);
    if (action === 'apply' && existing) {
      apply(existing);
      status.textContent = `${existing.name} angewendet.`;
    } else if (action === 'remove' && existing) {
      if (!confirm(`Pose „${existing.name}“ löschen?`)) return;
      name.value = '';
      commit(poses.filter(pose => pose !== existing), '', 'Pose gelöscht.');
    } else if (action === 'save' || (action === 'overwrite' && existing)) {
      const label = name.value.trim();
      if (!label) { name.focus(); status.textContent = 'Gib der Pose einen Namen.'; return; }
      const replacing = action === 'overwrite' ? existing : null;
      if (poses.some(pose => pose !== replacing && pose.rig === activeRig &&
          pose.name.toLocaleLowerCase() === label.toLocaleLowerCase())) {
        status.textContent = 'Diesen Namen gibt es bereits. Wähle die vorhandene Pose zum Überschreiben aus.';
        return;
      }
      const snapshot = capture();
      if (!snapshot) { status.textContent = 'Übernimm zuerst den gewünschten Moment aus der Bewegungsvorschau.'; return; }
      const saved = { ...snapshot, id: replacing?.id ?? crypto.randomUUID(), name: label, rig: activeRig };
      const next = replacing ? poses.map(pose => pose === replacing ? saved : pose) : [...poses, saved];
      commit(next, saved.id, 'Pose gespeichert.');
    }
  });
  return { refresh };
}

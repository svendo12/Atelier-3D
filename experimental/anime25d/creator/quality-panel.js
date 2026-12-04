import { markers } from './landmarks.js';

const descriptions = {
  technical: 'Messbefund',
  visual: 'Sichtprüfung',
  projection: 'Projektionshinweis'
};
const symbols = { technical: '!', visual: '?', projection: 'i' };
const jointNames = new Map(markers);
const count = (result, kind) => result.findings.filter(entry => entry.kind === kind).length;

export function createQualityPanel(presets, actions) {
  const get = name => document.getElementById('rigQuality' + name);
  const panel = get('Panel');
  const poses = get('Pose');
  const summary = get('Summary');
  const findings = get('Findings');
  const markerArea = get('Markers');
  const edit = get('Edit');
  const run = get('Run');
  let lastResults, lastSummary;
  poses.querySelector('optgroup').replaceChildren(...[...presets].map(([id, { label }]) => new Option(label, id)));
  poses.addEventListener('change', () => actions.pose(poses.value));
  run.addEventListener('click', actions.run);
  get('Joints').addEventListener('change', event => actions.joints(event.target.checked));
  get('Mesh').addEventListener('change', event => actions.mesh(event.target.checked));
  get('Compare').addEventListener('change', event => actions.compare(event.target.checked));
  edit.addEventListener('click', actions.edit);
  findings.addEventListener('click', event => {
    const target = event.target.closest('[data-joint]');
    if (target) actions.select(target.dataset.joint);
  });
  markerArea.addEventListener('click', event => {
    const target = event.target.closest('[data-joint]');
    if (target) actions.select(target.dataset.joint, true);
  });

  function button(text, className = '') {
    const item = document.createElement('button');
    item.className = className;
    item.textContent = text;
    item.type = 'button';
    return item;
  }

  function listItem(content) {
    const item = document.createElement('li');
    item.append(content);
    return item;
  }

  function drawResults(result) {
    const entries = [], pins = new Map();
    for (const kind of Object.keys(descriptions)) {
      for (const entry of result?.findings ?? []) {
        if (entry.kind !== kind) continue;
        const { joint, text } = entry;
        const jointLabel = jointNames.get(joint) ?? joint;
        const row = button('');
        row.dataset.joint = joint;
        const heading = document.createElement('strong');
        heading.textContent = descriptions[kind] + ' · ' + jointLabel;
        row.append(heading, text);
        entries.push(listItem(row));
        if (pins.has(joint)) continue;
        const pin = button(symbols[kind], 'rig-quality-marker');
        pin.dataset.joint = joint;
        pin.dataset.kind = kind;
        pin.title = jointLabel + ' · ' + descriptions[kind];
        pin.setAttribute('aria-label', pin.title);
        pins.set(joint, pin);
      }
    }
    findings.replaceChildren(...entries);
    markerArea.replaceChildren(...pins.values());
  }

  function drawSummary(results) {
    const entries = [];
    for (const [id, { label }] of presets) {
      const result = results?.get(id);
      if (!result) continue;
      const item = button(label);
      item.dataset.pose = id;
      const total = document.createElement('small');
      total.textContent = count(result, 'technical') + ' technisch · ' + count(result, 'visual') + ' visuell';
      item.append(total);
      item.addEventListener('click', () => actions.pose(id));
      entries.push(listItem(item));
    }
    summary.replaceChildren(...entries);
    summary.hidden = !entries.length;
  }

  return {
    render(draft) {
      panel.hidden = markerArea.hidden = !draft;
      if (!draft) {
        drawSummary();
        drawResults();
        lastSummary = lastResults = undefined;
        return;
      }
      const { qa } = draft;
      const canCompare = qa.pose !== 'project' && qa.pose !== 'neutral';
      poses.value = qa.pose;
      get('Compare').checked = qa.compare;
      get('Compare').disabled = !canCompare;
      get('Joints').checked = qa.joints;
      get('Mesh').checked = qa.mesh;
      run.disabled = qa.running;
      if (lastSummary !== qa.summary) {
        drawSummary(qa.summary);
        lastSummary = qa.summary;
      }
      if (lastResults !== qa.result) {
        drawResults(qa.result);
        lastResults = qa.result;
      }
      for (const btn of summary.querySelectorAll('[data-pose]')) {
        btn.setAttribute('aria-pressed', String(btn.dataset.pose === qa.pose));
      }
      for (const btn of [...findings.querySelectorAll('[data-joint]'), ...markerArea.querySelectorAll('[data-joint]')]) {
        btn.setAttribute('aria-pressed', String(btn.dataset.joint === qa.selected));
      }
      edit.hidden = !qa.selected || !qa.result?.findings.some(entry => entry.joint === qa.selected);
      const status = get('Status');
      if (qa.error) status.textContent = qa.error;
      else if (qa.running) status.textContent = 'Die sechs Testposen werden ausgewertet …';
      else if (!qa.result) status.textContent = 'Wähle eine Testpose oder prüfe alle sechs Posen in einem Durchlauf.';
      else {
        const poseLabel = presets.get(qa.pose).label + (qa.testPose?.preset === 'custom' ? ' (angepasst)' : '');
        const text = [
          qa.compare ? 'Neutralvergleich' : poseLabel,
          count(qa.result, 'technical') + ' messbare Befunde',
          count(qa.result, 'visual') + ' Hinweise zur Sichtprüfung'
        ];
        status.textContent = text.join(' · ') + '. ' +
          (qa.result.checkedSeams ? 'Nahtprüfung an ' + qa.result.checkedSeams + ' Gelenken.' :
            'Eine Nahtprüfung braucht getrennt zugeordnete Körpersegmente.');
      }
    },
    placeMarkers(position) {
      for (const pin of markerArea.querySelectorAll('[data-joint]')) {
        const point = position(pin.dataset.joint);
        if (!point) { pin.hidden = true; continue; }
        pin.hidden = false;
        pin.style.left = Math.max(2, Math.min(98, point[0])) + '%';
        pin.style.top = Math.max(2, Math.min(98, point[1])) + '%';
      }
    }
  };
}

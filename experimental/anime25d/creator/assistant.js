import { bodyRoles, optionalRoles, layerRoles, validateLayers } from './layers.js';
import { loadDrawing, parseDraft, releaseDrawing } from './package.js';
import { initialPoints, markers, readPoints } from './landmarks.js';
import { createPreview } from './preview.js';
import { requireInput } from './zip.js';
import { adoptedSource, readAiAdoptions } from '../ai/suggestion-store.js';

const draftFormat = 'atelier-character-draft';
const nativeLabels = { body: 'Körper', hair: 'Haare', clothing: 'Kleidung', face: 'Gesicht', accessory: 'Accessoire' };

export function createCharacterAssistant(dialog, download, showRig) {
  const get = id => dialog.querySelector('#creator-' + id);
  const layerList = get('layers');
  const select = get('joint');
  const pointFields = [get('x'), get('y')];
  const checks = get('checks');
  const status = get('status');
  const fileInput = get('input');
  const draftInput = get('draft-input');
  const aiPanel = get('ai');
  select.append(...markers.map(([id, label]) => new Option(label, id)));
  const preview = createPreview(get('canvas'), movePoint, id => { select.value = id; refreshPoint(); });
  let drawing, baseline, points;
  let step = 0;
  let loading = false;
  let rigRequest;
  let ai, aiPromise, lastQuality;

  function report(message, failed = false) {
    status.textContent = message;
    status.classList.toggle('creator-error', failed);
  }

  function showStep(next) {
    step = next;
    dialog.querySelectorAll('[data-creator-step]').forEach(node => {
      node.hidden = Number(node.dataset.creatorStep) !== step;
    });
    dialog.querySelectorAll('[data-creator-label]').forEach(node => {
      if (Number(node.dataset.creatorLabel) === step) node.setAttribute('aria-current', 'step');
      else node.removeAttribute('aria-current');
    });
    get('preview-actions').hidden = !drawing;
    aiPanel.hidden = !drawing || (step !== 1 && step !== 2);
    if (aiPanel.hidden) ai?.cancel();
    refreshPoint();
  }

  function refreshChecks() {
    const { errors, notes } = validateLayers(drawing);
    if (drawing.native) notes.push('Die bestehende Ebenenreihenfolge wird aus dem Modellmanifest übernommen.');
    const addonCount = Object.keys(drawing.extensions).length;
    if (addonCount) notes.push(addonCount + ' Zusatzmanifeste sind im Paket enthalten.');
    for (const error of new Set(drawing.extensionErrors)) notes.push('Zusatzebenen übersprungen. ' + error);
    if (drawing.layers.some(layer => layer.role === 'corrections')) {
      notes.push('Korrekturzeichnungen bleiben in der Neutralvorschau ausgeblendet.');
    }
    checks.replaceChildren(...[...errors, ...notes].map((message, index) => {
      const line = document.createElement('li');
      line.textContent = message;
      line.classList.toggle('creator-error', index < errors.length);
      return line;
    }));
    get('next').disabled = errors.length > 0;
    get('rig-next').disabled = errors.length > 0;
  }

  function refreshLayers() {
    const fragment = document.createDocumentFragment();
    for (const layer of drawing.layers) {
      const row = document.createElement('label');
      const name = document.createElement('span');
      name.textContent = layer.label;
      name.title = layer.path;
      row.className = 'creator-layer';
      row.append(name);
      if (drawing.native) {
        const type = document.createElement('span');
        type.textContent = nativeLabels[layer.role] ?? layer.role;
        row.append(type);
      } else {
        const choice = document.createElement('select');
        choice.setAttribute('aria-label', 'Ebene ' + layer.path);
        choice.append(new Option('Unzugeordnet', ''), ...[...bodyRoles, ...optionalRoles]
          .map(({ label, id }) => new Option(label, id)));
        choice.value = layer.role;
        choice.addEventListener('change', () => {
          layer.role = choice.value;
          const next = initialPoints(drawing);
          for (const [id] of markers) if (!['Bearbeitet', adoptedSource].includes(points[id].source)) points[id] = next[id];
          baseline = next;
          refreshChecks();
          ai?.layersChanged();
          refreshPoint();
        });
        row.append(choice);
      }
      fragment.append(row);
    }
    layerList.replaceChildren(fragment);
    refreshChecks();
  }

  function refreshPoint() {
    const point = points?.[select.value];
    if (point) {
      for (const [index, field] of pointFields.entries()) {
        if (document.activeElement !== field) field.value = point.position[index];
      }
      get('source').textContent = point.source;
    }
    const overlay = !aiPanel.hidden && aiPanel.open ? ai?.overlay() : undefined;
    const showExisting = overlay?.showExisting ?? (step === 2 && get('show-joints').checked);
    preview.show(drawing, points, select.value, showExisting, step === 2, overlay);
  }

  function movePoint(id, position) {
    const { width, height } = drawing.artboard;
    points[id] = {
      position: position.map((value, axis) => Math.round(Math.max(0, Math.min(axis ? height : width, value)) * 10) / 10),
      source: 'Bearbeitet'
    };
    drawing.aiAdoptions = drawing.aiAdoptions.filter(entry => entry.id !== id);
    ai?.pointsChanged();
    refreshPoint();
  }

  function restorePoint(id) {
    points[id] = baseline[id];
    drawing.aiAdoptions = drawing.aiAdoptions.filter(entry => entry.id !== id);
    ai?.pointsChanged();
    refreshPoint();
  }

  function restoreAdoptions(input, manual) {
    const manualIds = new Set(Array.isArray(manual) ? manual.filter(id => typeof id === 'string' && Object.hasOwn(points, id)) : []);
    drawing.aiAdoptions = readAiAdoptions(input, points, drawing.artboard).filter(entry => !manualIds.has(entry.id));
    for (const { id } of drawing.aiAdoptions) points[id] = { ...points[id], source: adoptedSource };
    for (const id of manualIds) points[id] = { ...points[id], source: 'Bearbeitet' };
  }

  aiPanel.addEventListener('toggle', async () => {
    if (!aiPanel.open) { ai?.cancel(); refreshPoint(); return; }
    try {
      aiPromise ??= import('../ai/ai-controller.js');
      const { createAiController } = await aiPromise;
      if (!aiPanel.open || aiPanel.hidden) return;
      ai ??= createAiController(aiPanel, {
        points: () => points,
        selected: () => select.value,
        set(id, point) { points[id] = point; },
        refresh: refreshPoint,
        open(id) {
          if (!points[id]) return;
          select.value = id;
          showStep(2);
          select.focus();
        }
      });
      ai.setDrawing(drawing);
      ai.setQuality(lastQuality);
    } catch {
      aiPromise = undefined;
      get('ai-status').textContent = 'Atelier AI konnte nicht geöffnet werden. Der Gelenkeditor bleibt verfügbar.';
    }
  });

  async function load(chosen, editing) {
    if (!chosen.length || loading) return;
    loading = true;
    fileInput.disabled = true;
    report('Zeichnung wird geprüft und geladen …');
    let candidate;
    try {
      candidate = await loadDrawing(chosen);
      if (editing) {
        candidate.editing = editing;
        candidate.name = editing.name;
      }
      const freshPoints = initialPoints(candidate);
      releaseDrawing(drawing);
      drawing = candidate;
      baseline = freshPoints;
      points = { ...baseline };
      restoreAdoptions(candidate.manifest.aiAdoptions, candidate.manifest.manualJoints);
      lastQuality = undefined;
      ai?.setDrawing(drawing);
      const { width, height } = drawing.artboard;
      pointFields[0].max = width;
      pointFields[1].max = height;
      get('summary').textContent = drawing.name + ' · ' + width + ' × ' + height + ' px';
      get('resume').hidden = false;
      select.value = 'head';
      refreshLayers();
      showStep(1);
      report('Zeichnung geladen.');
      get('next').disabled ? get('choose-again').focus() : get('next').focus();
    } catch (error) {
      if (candidate !== drawing) releaseDrawing(candidate);
      report(error.message || 'Die Zeichnung konnte nicht geladen werden.', true);
    } finally {
      fileInput.disabled = false;
      loading = false;
    }
  }

  fileInput.addEventListener('change', () => {
    const chosen = Array.from(fileInput.files);
    fileInput.value = '';
    load(chosen);
  });

  select.addEventListener('change', refreshPoint);
  pointFields.forEach((field, axis) => field.addEventListener('change', () => {
    const current = points[select.value].position;
    if (Number.isFinite(field.valueAsNumber)) {
      const target = [...current];
      target[axis] = field.valueAsNumber;
      movePoint(select.value, target);
    }
    field.value = points[select.value].position[axis];
  }));

  get('next').addEventListener('click', () => { showStep(2); select.focus(); });
  get('resume').addEventListener('click', () => showStep(1));
  get('back').addEventListener('click', () => { showStep(1); get('next').focus(); });
  get('choose-again').addEventListener('click', () => { showStep(0); fileInput.focus(); });
  get('show-joints').addEventListener('change', () => {
    get('ai-existing').checked = get('show-joints').checked;
    refreshPoint();
  });
  get('joint-reset').addEventListener('click', () => restorePoint(select.value));
  get('joints-reset').addEventListener('click', () => {
    points = { ...baseline };
    drawing.aiAdoptions = [];
    ai?.pointsChanged();
    refreshPoint();
  });
  get('rig-next').addEventListener('click', () => {
    get('rig-description').textContent = drawing.native
      ? 'Das Paket liefert bereits Meshes und Gewichte. Bearbeitete Gelenkpunkte werden beim Binden übernommen.'
      : 'Atelier erstellt gewichtete Meshes aus den sichtbaren Körpersegmenten und den bearbeiteten Gelenkpunkten.';
    report('');
    showStep(3);
    get('build').focus();
  });
  get('rig-back').addEventListener('click', () => {
    rigRequest?.abort();
    report('');
    showStep(2);
    select.focus();
  });
  get('build').addEventListener('click', async () => {
    const request = new AbortController();
    rigRequest = request;
    get('build').disabled = true;
    report('Das Rig wird vorbereitet …');
    try {
      const { prepareDraftRig } = await import('./rig.js');
      if (request.signal.aborted || !dialog.open) return;
      const descriptor = prepareDraftRig(drawing, points);
      await showRig(descriptor, request.signal);
      if (request.signal.aborted || !dialog.open) return;
      report('');
      dialog.close();
    } catch (error) {
      if (!request.signal.aborted && dialog.open) report(error.message || 'Das Rig konnte nicht erstellt werden.', true);
    } finally {
      rigRequest = undefined;
      get('build').disabled = false;
    }
  });
  get('zoom-in').addEventListener('click', () => preview.zoom(1.25));
  get('zoom-out').addEventListener('click', () => preview.zoom(.8));
  get('fit').addEventListener('click', () => preview.fit());

  function layerPaths() {
    return [...new Set(drawing.layers.map(layer => layer.path))].sort();
  }

  get('save').addEventListener('click', () => {
    const draft = {
      format: draftFormat, version: 1, name: drawing.name, artboard: drawing.artboard,
      files: layerPaths(), jointsPx: Object.fromEntries(markers.map(([id]) => [id, points[id].position]))
    };
    if (drawing.aiAdoptions.length) draft.aiAdoptions = drawing.aiAdoptions;
    const manualJoints = markers.filter(([id]) => points[id].source === 'Bearbeitet').map(([id]) => id);
    if (manualJoints.length) draft.manualJoints = manualJoints;
    if (!drawing.native) draft.roles = Object.fromEntries(drawing.layers.map(layer => [layer.path, layer.role]));
    download('atelier-25d-entwurf.json', new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }));
    report('Gelenkpunkte und Ebenenzuordnung als Entwurf gespeichert.');
  });

  draftInput.addEventListener('change', async () => {
    const file = draftInput.files[0];
    draftInput.value = '';
    if (!file || loading) return;
    const target = drawing;
    try {
      const draft = await parseDraft(file);
      if (drawing !== target) return;
      requireInput(draft.format === draftFormat && draft.version === 1 &&
        Object.keys(drawing.artboard).every(key => draft.artboard?.[key] === drawing.artboard[key]) &&
        Array.isArray(draft.files) && JSON.stringify(draft.files) === JSON.stringify(layerPaths()),
      'Der Entwurf gehört zu einem anderen Ebenenpaket.');
      const edits = readPoints(draft.jointsPx, drawing.artboard);
      if (!drawing.native) {
        requireInput(draft.roles && typeof draft.roles === 'object' &&
          drawing.layers.every(layer => draft.roles[layer.path] === '' || layerRoles.has(draft.roles[layer.path])),
        'Die Ebenenzuordnung im Entwurf ist unvollständig oder ungültig.');
        for (const layer of drawing.layers) layer.role = draft.roles[layer.path];
      }
      baseline = initialPoints(drawing);
      points = { ...baseline };
      for (const [id, position] of Object.entries(edits)) {
        if (position.every((value, index) => value === baseline[id].position[index])) continue;
        points[id] = { position, source: 'Bearbeitet' };
      }
      restoreAdoptions(draft.aiAdoptions, draft.manualJoints);
      ai?.layersChanged();
      refreshLayers();
      showStep(get('next').disabled ? 1 : 2);
      report('Entwurf geladen.');
    } catch (error) {
      report(error.message, true);
    }
  });

  get('load').addEventListener('click', () => draftInput.click());
  get('close').addEventListener('click', () => { rigRequest?.abort(); ai?.cancel(); dialog.close(); });
  dialog.addEventListener('cancel', () => { rigRequest?.abort(); ai?.cancel(); });
  dialog.addEventListener('close', () => { rigRequest?.abort(); ai?.cancel(); });
  return { loadPackage(file, editing) { return load([file], editing); }, open(next = step, joint, quality) {
    if (joint && markers.some(([id]) => id === joint)) select.value = joint;
    if (quality) {
      lastQuality = quality;
      ai?.setQuality(quality);
    }
    dialog.showModal();
    showStep(next);
    if (next === 2) select.focus();
    preview.fit();
  } };
}

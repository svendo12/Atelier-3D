import { markers } from '../creator/landmarks.js';
import { detectLandmarks, modelInfo } from './landmark-detector.js';
import { analyzeDrawingRules } from './rules.js';
import { adoptedSource, proposalComparison } from './suggestion-store.js';

const labels = new Map([...markers, ['leftToe', 'Fußspitze rechts'], ['rightToe', 'Fußspitze links']]);
const kindLabel = { direct: 'Modell-Landmarke', derived: 'Berechneter Vorschlag', reference: 'Fußreferenz' };
const progressText = {
  runtime: 'Lokale KI-Runtime wird geladen …',
  initialize: 'CPU-/WASM-Modell wird vorbereitet …',
  detect: 'Die KI sucht eine frontale Pose auf der Zeichnung …'
};

export function createAiController(panel, editor) {
  const get = id => panel.querySelector('#creator-ai-' + id);
  let target, result, quality, request, selected, ruleReport = false;
  let lastBatch = [];
  const rejected = new Set();

  function status(message, failed = false) {
    get('status').textContent = message;
    get('status').classList.toggle('creator-error', failed);
  }

  function adopted(id) {
    return target?.aiAdoptions?.find(entry => entry.id === id);
  }

  function shown() {
    return new Map([...result?.suggestions ?? []].filter(([id]) => !rejected.has(id)));
  }

  function renderRules() {
    const output = get('rules-output');
    output.replaceChildren();
    if (ruleReport && target) {
      for (const { kind, text } of analyzeDrawingRules(target, editor.points())) {
        const li = document.createElement('li');
        li.textContent = kind + ' · ' + text;
        output.append(li);
      }
    }
    get('quality').hidden = !quality?.length;
    if (quality?.length) {
      const notes = get('quality-output');
      notes.replaceChildren(...quality.map(({ label, findings }) => {
        const item = document.createElement('li');
        item.textContent = label + ' · ' + findings.filter(f => f.kind === 'technical').length + ' Messbefunde · ' +
          findings.filter(f => f.kind === 'visual').length + ' Hinweise zur Sichtprüfung';
        const note = findings.find(f => f.kind === 'technical') ?? findings.find(f => f.kind === 'visual');
        if (note) item.append(' · ' + (labels.get(note.joint) ?? note.joint) + ' · ' + note.text);
        return item;
      }));
    }
  }

  function renderDetails() {
    const available = shown();
    const choices = [...new Set([...available.keys(), ...(target?.aiAdoptions?.map(entry => entry.id) ?? [])])];
    if (!choices.includes(selected)) selected = choices.includes(editor.selected()) ? editor.selected() : choices[0];
    const select = get('joint');
    select.replaceChildren(...choices.map(id => new Option(labels.get(id), id)));
    select.value = selected ?? '';
    const proposal = available.get(selected);
    const entry = proposal ?? adopted(selected);
    const current = editor.points()?.[selected];
    const compare = proposalComparison(proposal, current, result);
    get('result').hidden = !choices.length;
    get('apply').disabled = !compare.allowed;
    get('reject').disabled = !proposal || Boolean(adopted(selected));
    get('undo').disabled = !adopted(selected);
    get('undo-batch').disabled = !lastBatch.some(id => adopted(id));
    get('editor').disabled = !current;
    get('apply-all').disabled = ![...available.values()].some(p => proposalComparison(p, editor.points()[p.id], result).bulk);
    get('reject-all').disabled = ![...available.keys()].some(id => !adopted(id));
    if (!entry) return;
    const difference = Number.isFinite(compare.distance) ? Math.round(compare.distance) + ' px Abweichung' : '';
    const visibility = 'Modellsichtbarkeit ' + Math.round(entry.visibility * 100) + ' %';
    get('detail').textContent = [kindLabel[entry.kind], visibility, current?.source, difference].filter(Boolean).join(' · ');
    const warnings = [];
    if (current?.source === 'Bearbeitet') warnings.push('Die manuelle Position hat Vorrang.');
    if (adopted(selected)) warnings.push('Dieser Punkt wurde übernommen.');
    if (compare.low) warnings.push('Das Modell meldet eine geringere Sichtbarkeit.');
    if (compare.differs) warnings.push('Der Vorschlag weicht deutlich vom vorhandenen Punkt ab.');
    if (result && !result.front) warnings.push('Die frontale Seitenzuordnung ist unsicher.');
    if (entry.kind === 'reference') warnings.push('Dieser Punkt dient als visuelle Referenz für den Fuß.');
    get('notice').textContent = warnings.join(' ');
  }

  function render() {
    get('run').disabled = Boolean(request);
    get('cancel').hidden = !request;
    renderRules();
    renderDetails();
    editor.refresh();
  }

  function cancel(message = 'Die Analyse wurde abgebrochen.') {
    if (!request) return;
    const task = request;
    request = undefined;
    task.abort();
    status(message);
    render();
  }

  get('rules').addEventListener('click', () => { ruleReport = true; renderRules(); });
  get('run').addEventListener('click', async () => {
    if (!target || request) return;
    const task = new AbortController();
    request = task;
    result = undefined;
    rejected.clear();
    status('Die Zeichnung wird für die lokale Analyse vorbereitet …');
    render();
    try {
      const detected = await detectLandmarks(target, {
        signal: task.signal,
        onProgress(progress) {
          if (request !== task) return;
          status(progress.stage === 'weights' ? 'Modelldatei wird gelesen · ' + progress.percent + ' %' :
            progressText[progress.stage]);
        }
      });
      if (request !== task) return;
      result = detected;
      const count = detected.suggestions.size;
      const direct = [...detected.suggestions.values()].filter(point => point.kind === 'direct').length;
      status(count ? `${count} Punkte zur Prüfung · ${direct} von 12 Gelenken an Armen und Beinen · ${detected.elapsedMs} ms Modelllauf.${detected.front ? '' :
        ' Die Seitenzuordnung ist unsicher. Die Punkte dienen zur visuellen Kontrolle.'}` :
        'Das Modell hat keine geeigneten Punkte gefunden. Die geometrischen Vorschläge und der Gelenkeditor stehen weiter zur Verfügung.');
    } catch (error) {
      if (request === task) status(error.message || 'Die lokale Bilderkennung ist fehlgeschlagen.', true);
    } finally {
      if (request === task) { request = undefined; render(); }
    }
  });

  function apply(ids, bulk) {
    lastBatch = [];
    for (const id of ids) {
      const candidate = shown().get(id);
      const current = editor.points()[id];
      const eligibility = proposalComparison(candidate, current, result);
      if (!(bulk ? eligibility.bulk : eligibility.allowed)) continue;
      const record = { id, kind: candidate.kind, previous: [...current.position], previousSource: current.source,
        position: [...candidate.position], visibility: candidate.visibility, ...modelInfo, acceptedByUser: true };
      target.aiAdoptions = [...(target.aiAdoptions ?? []).filter(entry => entry.id !== id), record];
      editor.set(id, { position: [...record.position], source: adoptedSource });
      lastBatch.push(id);
    }
    if (lastBatch.length) status(lastBatch.length === 1 ? 'Ein Vorschlag übernommen.' : lastBatch.length + ' Vorschläge übernommen.');
    render();
  }

  function undo(ids) {
    let count = 0;
    for (const id of ids) {
      const record = adopted(id);
      if (!record || editor.points()[id].source !== adoptedSource) continue;
      editor.set(id, { position: [...record.previous], source: record.previousSource });
      target.aiAdoptions = target.aiAdoptions.filter(entry => entry.id !== id);
      count++;
    }
    if (count) status(count === 1 ? 'Eine Übernahme rückgängig gemacht.' : count + ' Übernahmen rückgängig gemacht.');
    render();
  }

  get('cancel').addEventListener('click', () => cancel());
  for (const name of ['existing', 'suggestions']) get(name).addEventListener('change', () => editor.refresh());
  get('joint').addEventListener('change', event => {
    selected = event.target.value;
    renderDetails();
    editor.refresh();
  });
  get('apply').addEventListener('click', () => apply([selected], false));
  get('reject').addEventListener('click', () => { rejected.add(selected); render(); });
  get('apply-all').addEventListener('click', () => apply(shown().keys(), true));
  get('reject-all').addEventListener('click', () => {
    for (const id of shown().keys()) if (!adopted(id)) rejected.add(id);
    render();
  });
  get('undo').addEventListener('click', () => undo([selected]));
  get('undo-batch').addEventListener('click', () => undo(lastBatch));
  get('editor').addEventListener('click', () => editor.open(selected));

  return {
    cancel,
    setDrawing(drawing) {
      if (target !== drawing) {
        cancel('');
        target = drawing;
        result = quality = selected = undefined;
        lastBatch = [];
        rejected.clear();
        ruleReport = false;
        status('');
      }
      render();
    },
    setQuality(entries) { quality = entries; renderRules(); },
    pointsChanged() { renderRules(); renderDetails(); },
    layersChanged() {
      const hadAnalysis = Boolean(result || request);
      result = undefined;
      rejected.clear();
      cancel('Die Zeichnung hat sich geändert. Starte die Analyse erneut.');
      if (hadAnalysis) status('Die Zeichnung hat sich geändert. Starte die Analyse erneut.');
      render();
    },
    overlay() {
      return { showExisting: get('existing').checked, suggestions: get('suggestions').checked ? shown() : new Map(), selected };
    }
  };
}

import { makeCreativeArchive, openCreativeArchive, putCharacter, readLibrary, removeCharacter, styles } from './personal-characters.mjs';

export function bindCharacterLibrary(panel, { capture, apply, original, restoreOriginal, download }) {
  const find = id => panel.querySelector('#' + id);
  const list = find('personalCharacterSelect');
  const filter = find('personalCharacterFilter');
  const name = find('personalCharacterName');
  const style = find('personalCharacterStyle');
  const favorite = find('personalCharacterFavorite');
  const favorites = find('personalCharacterFavoritesOnly');
  const status = find('personalCharacterStatus');
  const file = find('personalCharacterBackup');
  let records = [], busy = false;
  style.replaceChildren(...Array.from(styles, ([id, label]) => new Option(label, id)));

  function refresh(id = list.value) {
    const query = filter.value.trim().toLocaleLowerCase();
    const available = records.filter(record => (!favorites.checked || record.favorite) &&
      (record.name.toLocaleLowerCase().includes(query) || styles.get(record.style).toLocaleLowerCase().includes(query)));
    list.replaceChildren(new Option('Charakter auswählen', ''),
      ...available.map(record => new Option(record.name + (record.favorite ? ' ★' : ''), record.id)));
    list.value = available.some(record => record.id === id) ? id : '';
  }
  const current = () => records.find(record => record.id === list.value);
  function show(record) {
    if (!record) return;
    name.value = record.name;
    style.value = record.style;
    favorite.checked = record.favorite;
  }
  function message(value) { status.textContent = value; }
  async function run(action) {
    if (busy) return;
    busy = true;
    panel.setAttribute('aria-busy', 'true');
    try { message(await action() ?? ''); }
    catch (error) { message(error?.name === 'QuotaExceededError' ? 'Der Browserspeicher ist voll. Sichere benötigte Originaldateien separat.' : error.message); }
    finally { busy = false; panel.removeAttribute('aria-busy'); }
  }
  list.addEventListener('change', () => show(current()));
  filter.addEventListener('input', () => refresh());
  favorites.addEventListener('change', () => refresh());
  panel.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.characterAction;
    if (!action) return;
    if (action === 'import') { file.click(); return; }
    run(async () => {
      records = await readLibrary();
      const record = current();
      const fields = { name: name.value.trim(), style: style.value, favorite: favorite.checked };
      const nextId = () => 'character-' + crypto.randomUUID();
      if (action === 'save' || (record && ['rename','duplicate'].includes(action))) {
        if (!fields.name) { name.focus(); return 'Gib der Figur einen Namen.'; }
        const payload = action === 'save' ? { ...capture(), format:'atelier-personal-character',version:1,id:nextId(),revision:1 } :
          action === 'duplicate' ? { ...record, id: nextId(), revision:1, favorite:false } :
          { ...record, revision: record.revision + 1 };
        Object.assign(payload, fields);
        await putCharacter(payload);
        records = await readLibrary();
        refresh(payload.id);
        return 'Charakter gespeichert.';
      }
      if (!record) return 'Wähle einen gespeicherten Charakter.';
      if (action === 'load') { await apply(record); return record.name + ' geladen.'; }
      if (action === 'export') {
        const archive = await makeCreativeArchive('atelier-personal-package', record, await original(record.project));
        download('atelier-charakter.zip', archive);
        return 'Charakterpaket gesichert.';
      }
      if (action === 'delete' && confirm('Bibliothekseintrag entfernen? Originaldateien bleiben für gespeicherte Projekte erhalten.')) {
        await removeCharacter(record.id);
        records = await readLibrary();
        refresh('');
        return 'Bibliothekseintrag entfernt.';
      }
    });
  });
  file.addEventListener('change', async () => {
    const input = file.files[0];
    file.value = '';
    if (!input) return;
    await run(async () => {
      const { settings, original } = await openCreativeArchive(input, 'atelier-personal-package');
      await restoreOriginal(settings.project, original);
      const record = { ...settings, id: 'character-' + crypto.randomUUID(), revision: 1 };
      await putCharacter(record);
      records = await readLibrary();
      refresh(record.id);
      show(record);
      return 'Charakterpaket importiert.';
    });
  });
  run(async () => { records = await readLibrary(); refresh(); });
  return { async refresh() { records = await readLibrary(); refresh(); } };
}

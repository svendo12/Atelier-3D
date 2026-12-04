import { storageName } from '../edition.mjs';
const database = storageName('atelier3d-2-5d-figures');
const metadata = 'figures';
const packages = 'packages';
let connection;

export function isLocalAnimeModel(id) {
  return typeof id === 'string' && /^local-25d-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
}

function openDatabase() {
  if (connection) return connection;
  connection = new Promise((resolve, reject) => {
    let blocked = false;
    const request = indexedDB.open(database, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(metadata, { keyPath: 'id' });
      request.result.createObjectStore(packages);
    };
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Ein anderer Tab blockiert die Figurenbibliothek. Schließe ihn und lade die Seite neu.'));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => { db.close(); connection = undefined; };
      resolve(db);
    };
  }).catch(error => {
    connection = undefined;
    throw error;
  });
  return connection;
}

async function requestFrom(store, operation) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store);
    const request = operation(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error ?? request.error);
  });
}

export async function listLocalCharacters() {
  return (await requestFrom(metadata, store => store.getAll())).filter(entry =>
    isLocalAnimeModel(entry?.id) && typeof entry.name === 'string' && Number.isSafeInteger(entry.revision));
}

export async function readLocalCharacter(id) {
  const archive = await requestFrom(packages, store => store.get(id));
  if (!(archive instanceof Blob)) throw new Error('Das gespeicherte Figurenpaket fehlt.');
  return archive;
}

async function editCharacter(id, revision, change) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([metadata, packages], 'readwrite');
    const index = tx.objectStore(metadata), files = tx.objectStore(packages);
    const request = index.get(id);
    let result, failure;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(failure ?? tx.error ?? new Error('Die Figurenbibliothek konnte nicht geändert werden.'));
    request.onsuccess = () => {
      const previous = request.result;
      if (previous?.revision !== revision) {
        failure = new Error('Die Figur wurde in einem anderen Tab geändert. Lade die Bibliothek neu und versuche es erneut.');
        tx.abort();
        return;
      }
      try {
        result = change(previous, files);
        if (result) index.put(result);
        else index.delete(id);
      } catch (error) {
        failure = error;
        tx.abort();
      }
    };
  });
}

export function saveLocalCharacter(entry, archive, revision) {
  return editCharacter(entry.id, revision, (previous, files) => {
    files.put(archive, entry.id);
    return { ...entry, revision: (previous?.revision ?? 0) + 1 };
  });
}

export function renameLocalCharacter(id, revision, name) {
  return editCharacter(id, revision, previous => ({ ...previous, name, revision: previous.revision + 1 }));
}

export function deleteLocalCharacter(id, revision) {
  return editCharacter(id, revision, (_, files) => { files.delete(id); });
}

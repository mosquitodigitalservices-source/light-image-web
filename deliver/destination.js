// Optional export folder (File System Access API, Chromium only). The chosen folder handle is
// remembered in IndexedDB, next to the other local data of this site.
const DEST_KEY = 'compressor.destination';
export const folderSupported = typeof window.showDirectoryPicker === 'function';

function idb(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('lightimage', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      let tx, request;
      try {
        tx = db.transaction('kv', mode);
        request = run(tx.objectStore('kv'));
      } catch (error) {
        db.close();
        reject(error);
        return;
      }
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  });
}

export async function restoreFolder() {
  if (!folderSupported) return null;
  try {
    const handle = await idb('readonly', store => store.get(DEST_KEY));
    return handle ? { handle, name: handle.name, permission: await handle.queryPermission({ mode: 'readwrite' }) } : null;
  } catch {
    return null;
  }
}

// Resolves with the folder, or rejects. A cancelled picker rejects with AbortError.
export async function chooseFolder() {
  const handle = await window.showDirectoryPicker({ id: 'deliver', mode: 'readwrite', startIn: 'desktop' });
  try { await idb('readwrite', store => store.put(handle, DEST_KEY)); } catch {}
  return { handle, name: handle.name, permission: 'granted' };
}

export async function ensurePermission(folder) {
  let permission = await folder.handle.queryPermission({ mode: 'readwrite' });
  if (permission !== 'granted') permission = await folder.handle.requestPermission({ mode: 'readwrite' });
  return permission;
}

// Names of every entry already in the folder, so new files never overwrite old ones.
export async function listNames(folder) {
  const names = new Set();
  for await (const entry of folder.handle.values()) names.add(entry.name);
  return names;
}

export async function writeFile(folder, name, blob) {
  const handle = await folder.handle.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await writable.write(blob);
  await writable.close();
}

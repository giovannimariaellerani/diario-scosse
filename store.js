// Memoria del telefono (IndexedDB). Se manca, l'app lavora in memoria e lo segnala.
let db = null;
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open('diario-scosse', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('recs', {keyPath: 'id'}); r.result.createObjectStore('meta'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('bloccato'));
});
const run = (stores, mode, fn) => new Promise((ok, no) => {
  const tx = db.transaction(stores, mode); const out = fn(tx);
  tx.oncomplete = () => ok(out?.result); tx.onerror = tx.onabort = () => no(tx.error);
});
export async function init(memoryOnly) { if (memoryOnly) return false; try { db = await open(); return true; } catch { db = null; return false; } }
export const all = async () => db ? await run('recs', 'readonly', t => t.objectStore('recs').getAll()) : [];
export const put = async rows => { if (db && rows.length) await run('recs', 'readwrite', t => { const s = t.objectStore('recs'); rows.forEach(r => s.put(r)); }); };
export const get = async k => db ? await run('meta', 'readonly', t => t.objectStore('meta').get(k)) : undefined;
export const set = async (k, v) => { if (db) await run('meta', 'readwrite', t => { t.objectStore('meta').put(v, k); }); };
export const clear = async () => { if (db) await run(['recs', 'meta'], 'readwrite', t => { t.objectStore('recs').clear(); t.objectStore('meta').clear(); }); };

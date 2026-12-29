// Archivio online. Ogni voce è cifrata sul telefono (AES-GCM) prima di partire:
// la chiave sta solo nel link condiviso, quindi l'archivio vede soltanto testo illeggibile.
import {PROJECT, ENDPOINT} from './config.js';

const te = new TextEncoder(), td = new TextDecoder();
export const b64 = u => { let s = ''; for (const b of u) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const newSecret = () => b64(crypto.getRandomValues(new Uint8Array(32)));
export const validSecret = s => /^[A-Za-z0-9_-]{43}$/.test(s || '');
export const online = () => !!PROJECT;

export async function keys(secret) {
  const base = await crypto.subtle.importKey('raw', unb64(secret), 'HKDF', false, ['deriveBits', 'deriveKey']);
  const alg = info => ({name: 'HKDF', hash: 'SHA-256', salt: te.encode('diario-scosse-1'), info: te.encode(info)});
  return {id: b64(new Uint8Array(await crypto.subtle.deriveBits(alg('id'), base, 256))),
    key: await crypto.subtle.deriveKey(alg('key'), base, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt'])};
}
export async function seal(k, rec) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({name: 'AES-GCM', iv, additionalData: te.encode(rec.id)}, k.key, te.encode(JSON.stringify(rec))));
  const out = new Uint8Array(12 + c.length); out.set(iv); out.set(c, 12); return b64(out);
}
export async function unseal(k, id, text) {
  const u = unb64(text);
  return JSON.parse(td.decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: u.slice(0, 12), additionalData: te.encode(id)}, k.key, u.slice(12))));
}

const root = `projects/${PROJECT}/databases/(default)/documents`;
const call = async (path, body) => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
  try {
    const r = await fetch(`${ENDPOINT}/v1/${path}`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body), signal: c.signal, cache: 'no-store'});
    if (!r.ok) throw Object.assign(new Error('archivio ' + r.status), {status: r.status});
    return await r.json();
  } finally { clearTimeout(t); }
};
export async function push(k, recs) {
  for (let i = 0; i < recs.length; i += 100) {
    const writes = await Promise.all(recs.slice(i, i + 100).map(async r => ({
      update: {name: `${root}/diari/${k.id}/voci/${r.id}`, fields: {c: {stringValue: await seal(k, r)}}},
      updateTransforms: [{fieldPath: 's', setToServerValue: 'REQUEST_TIME'}]})));
    await call(`${root}:commit`, {writes});
  }
}
// Scarica le voci cambiate dall'ultima volta (con due minuti di margine).
export async function pull(k, since) {
  const out = []; let last = since || '', from = since ? new Date(Date.parse(since) - 120e3).toISOString() : '1970-01-01T00:00:00Z', bad = 0, op = 'GREATER_THAN_OR_EQUAL';
  for (;;) {
    const rows = (await call(`${root}/diari/${k.id}:runQuery`, {structuredQuery: {from: [{collectionId: 'voci'}],
      where: {fieldFilter: {field: {fieldPath: 's'}, op, value: {timestampValue: from}}},
      orderBy: [{field: {fieldPath: 's'}, direction: 'ASCENDING'}], limit: 400}})).filter(r => r.document);
    for (const {document: d} of rows) {
      const id = d.name.split('/').pop();
      try { const r = await unseal(k, id, d.fields.c.stringValue); if (r.id === id) out.push(r); else bad++; } catch { bad++; }
      const s = d.fields.s.timestampValue; if (s > last || !last) last = s;
    }
    if (rows.length < 400) break;
    const next = rows.at(-1).document.fields.s.timestampValue;
    if (next === from) op = 'GREATER_THAN'; else { op = 'GREATER_THAN_OR_EQUAL'; from = next; }
  }
  return {recs: out, last, bad};
}
export async function wipe(k, ids) {
  for (let i = 0; i < ids.length; i += 200) await call(`${root}:commit`, {writes: ids.slice(i, i + 200).map(id => ({delete: `${root}/diari/${k.id}/voci/${id}`}))});
}

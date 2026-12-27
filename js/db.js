// Almacén local (IndexedDB). Es la fuente principal: la app funciona entera sin internet.
// Registro: { id, kind: 'order'|'photo'|'settings', orderId, data, updatedAt, deleted, dirty, sample }
import { normalizeOrder, validId, DEFAULT_SETTINGS } from './model.js';

let dbp;
const wrap = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const done = (tx) => new Promise((ok, no) => { tx.oncomplete = () => ok(); tx.onabort = tx.onerror = () => no(tx.error || new Error('Error al guardar')); });

export function open() {
  dbp ||= new Promise((ok, no) => {
    const r = indexedDB.open('decoiluzions', 1);
    r.onupgradeneeded = () => {
      const s = r.result.createObjectStore('records', { keyPath: 'id' });
      s.createIndex('kind', 'kind'); s.createIndex('orderId', 'orderId'); s.createIndex('dirty', 'dirty');
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  return dbp;
}
async function store(name, mode = 'readonly') { const tx = (await open()).transaction(name, mode); return { tx, s: tx.objectStore(name) }; }

export const newId = () => crypto.randomUUID();
const PHOTO = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;

// Devuelve un registro limpio o null si no es válido.
export function cleanRecord(r) {
  if (!r || !validId(r.id) || !Number.isFinite(r.updatedAt)) return null;
  const base = { id: r.id, kind: r.kind, orderId: validId(r.orderId) ? r.orderId : '', updatedAt: r.updatedAt, deleted: r.deleted === true };
  if (r.kind === 'order') return { ...base, data: base.deleted ? null : normalizeOrder(r.data) };
  if (r.kind === 'photo') {
    if (base.deleted) return { ...base, data: null };
    const src = r.data?.src;
    return base.orderId && typeof src === 'string' && src.length < 950000 && PHOTO.test(src) ? { ...base, data: { src } } : null;
  }
  if (r.kind === 'settings' && r.id === 'settings') {
    const m = r.data?.maxPerDay;
    return { ...base, deleted: false, data: { maxPerDay: Number.isInteger(m) && m > 0 && m < 100 ? m : DEFAULT_SETTINGS.maxPerDay, ...Object.fromEntries(['phone', 'email', 'instagram'].map((k) => [k, typeof r.data?.[k] === 'string' ? r.data[k].slice(0, 100) : DEFAULT_SETTINGS[k]])) } };
  }
  return null;
}

export async function getMeta(k) { const { s } = await store('meta'); return wrap(s.get(k)); }
export async function setMeta(k, v) { const { tx, s } = await store('meta', 'readwrite'); s.put(v, k); return done(tx); }

export async function byKind(kind) { const { s } = await store('records'); return (await wrap(s.index('kind').getAll(kind))).filter((r) => !r.deleted); }
export async function photosOf(orderId) { const { s } = await store('records'); return (await wrap(s.index('orderId').getAll(orderId))).filter((r) => r.kind === 'photo' && !r.deleted).sort((a, b) => a.updatedAt - b.updatedAt); }
export async function dirtyRecords() { const { s } = await store('records'); return wrap(s.index('dirty').getAll(1)); }
export async function dirtyCount() { const { s } = await store('records'); return wrap(s.index('dirty').count(1)); }

// Guarda un cambio hecho por la persona. `dirty: 1` = pendiente de subir.
export async function save(kind, id, data, extra = {}) {
  const { tx, s } = await store('records', 'readwrite');
  const old = await wrap(s.get(id));
  const sample = extra.sample ?? old?.sample ?? false;
  const rec = {
    ...cleanRecord({ id, kind, orderId: extra.orderId || old?.orderId || '', data, updatedAt: Math.max(Date.now(), (old?.updatedAt || 0) + 1), deleted: false }),
    dirty: sample ? 0 : 1, sample,
  };
  if (!rec.id) { tx.abort(); throw new Error('Datos no válidos'); }
  s.put(rec); await done(tx); return rec;
}

const tombstone = (r) => ({ ...r, data: null, deleted: true, updatedAt: Math.max(Date.now(), r.updatedAt + 1), dirty: 1 });
export async function removeOrder(id) {
  const { tx, s } = await store('records', 'readwrite');
  const list = [await wrap(s.get(id)), ...(await wrap(s.index('orderId').getAll(id)))].filter(Boolean);
  for (const r of list) r.sample ? s.delete(r.id) : s.put(tombstone(r));
  return done(tx);
}
export async function removePhoto(id) {
  const { tx, s } = await store('records', 'readwrite');
  const r = await wrap(s.get(id));
  if (r) r.sample ? s.delete(id) : s.put(tombstone(r));
  return done(tx);
}
export async function removeSamples() {
  const { tx, s } = await store('records', 'readwrite');
  for (const r of await wrap(s.getAll())) if (r.sample) s.delete(r.id);
  return done(tx);
}

// Llega algo de la nube: gana el cambio más reciente.
export async function applyRemote(raw) {
  const r = cleanRecord(raw); if (!r) return false;
  const { tx, s } = await store('records', 'readwrite');
  const old = await wrap(s.get(r.id));
  const wins = !old || r.updatedAt > old.updatedAt;
  if (wins) s.put({ ...r, dirty: 0, sample: false });
  await done(tx); return wins;
}
// Solo se marca como subido si no se ha vuelto a editar mientras subía.
export async function markClean(id, updatedAt) {
  const { tx, s } = await store('records', 'readwrite');
  const r = await wrap(s.get(id));
  if (r && r.updatedAt === updatedAt) s.put({ ...r, dirty: 0 });
  return done(tx);
}
export async function wipe() {
  const tx = (await open()).transaction(['records', 'meta'], 'readwrite');
  tx.objectStore('records').clear(); tx.objectStore('meta').clear();
  return done(tx);
}

/* ---------- Copia en archivo ---------- */
export async function exportBackup() {
  const { s } = await store('records');
  const records = (await wrap(s.getAll())).filter((r) => !r.sample && !r.deleted).map(({ dirty, sample, ...r }) => r);
  return { app: 'decoiluzions-agenda', version: 1, createdAt: new Date().toISOString(), records };
}
export async function importBackup(json) {
  if (json?.app !== 'decoiluzions-agenda' || json.version !== 1 || !Array.isArray(json.records)) throw new Error('Este archivo no es una copia de la agenda.');
  const { tx, s } = await store('records', 'readwrite');
  const res = { restored: 0, kept: 0, invalid: 0 };
  for (const raw of json.records) {
    const r = cleanRecord(raw);
    if (!r || r.deleted) { res.invalid++; continue; }
    const old = await wrap(s.get(r.id));
    if (old && !old.deleted && old.updatedAt >= r.updatedAt) { if (r.kind === 'order') res.kept++; continue; }
    // Restaurar algo borrado cuenta como un cambio nuevo.
    const updatedAt = old?.deleted ? Math.max(Date.now(), old.updatedAt + 1) : r.updatedAt;
    s.put({ ...r, updatedAt, dirty: 1, sample: false });
    if (r.kind === 'order') res.restored++;
  }
  await done(tx); return res;
}

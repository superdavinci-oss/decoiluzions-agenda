// Sincronización con la nube: primero baja lo nuevo, después sube lo pendiente.
import * as db from './db.js';
import { firebaseConfig } from './config.js';

const listeners = new Set();
export const state = { enabled: false, user: null, ready: false, busy: false, error: '', wrongUser: false, dirty: 0, lastSync: 0 };
export const onChange = (fn) => listeners.add(fn);
const emit = (changed = false) => listeners.forEach((fn) => fn(state, changed));

let fb, auth, fs, timer, again = false;
const PAGE = 20;
const timeout = (p, ms = 45000) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('timeout')), ms); })]).finally(() => clearTimeout(t)); };

export async function start() {
  state.dirty = await db.dirtyCount();
  state.lastSync = (await db.getMeta('lastSync')) || 0;
  const cfg = globalThis.__TEST_FIREBASE__ || firebaseConfig;
  if (!cfg) { state.ready = true; return emit(); }
  state.enabled = true;
  fb = await import('../vendor/firebase.js');
  const app = fb.initializeApp(cfg);
  auth = fb.getAuth(app); auth.languageCode = 'es';
  fs = fb.getFirestore(app);
  if (cfg.emulator) { fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); fb.connectFirestoreEmulator(fs, '127.0.0.1', 8080); }
  fb.onAuthStateChanged(auth, async (user) => {
    state.user = user ? { uid: user.uid, email: user.email } : null;
    const owner = await db.getMeta('owner');
    state.wrongUser = !!(user && owner && owner.uid !== user.uid);
    state.ready = true; emit(); sync();
  });
  addEventListener('online', () => sync());
  addEventListener('offline', () => emit());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync());
  setInterval(() => document.visibilityState === 'visible' && sync(), 5 * 60000);
}

export async function signIn(testCredential) {
  state.error = '';
  if (testCredential) return fb.signInWithCredential(auth, fb.GoogleAuthProvider.credential(testCredential));
  const p = new fb.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
  return fb.signInWithPopup(auth, p);
}
export const signOut = () => fb.signOut(auth);

export async function touched() { state.dirty = await db.dirtyCount(); emit(); clearTimeout(timer); timer = setTimeout(sync, 1200); }

export async function sync() {
  if (!state.user || state.wrongUser || !navigator.onLine) return;
  if (state.busy) { again = true; return; }
  state.busy = true; state.error = ''; emit();
  const uid = state.user.uid; let changed = false;
  try {
    changed = await pull(uid);
    // La cuenta queda ligada a este móvil solo cuando la nube la ha aceptado.
    if (!(await db.getMeta('owner'))) await db.setMeta('owner', state.user);
    await push(uid);
    state.lastSync = Date.now(); await db.setMeta('lastSync', state.lastSync);
  } catch (e) {
    console.error('sync', e);
    state.error = e?.code === 'permission-denied' ? 'Esta cuenta no tiene permiso para usar la agenda.' : e?.code === 'resource-exhausted' ? 'Se ha alcanzado el límite gratuito de hoy. Se reintentará.' : 'No se ha podido conectar con la nube. Se reintentará.';
    clearTimeout(timer); timer = setTimeout(sync, 60000);
  }
  state.busy = false; state.dirty = await db.dirtyCount(); emit(changed);
  if (again) { again = false; sync(); }
}

async function pull(uid) {
  const col = fb.collection(fs, 'users', uid, 'records');
  let cursor = (await db.getMeta('cursor')) || 0, changed = false, last = null;
  // Se repasan unos segundos por si dos subidas se cruzaron.
  const from = fb.Timestamp.fromMillis(Math.max(0, cursor - 10000));
  for (;;) {
    const q = fb.query(col, fb.where('syncedAt', '>', from), fb.orderBy('syncedAt'), ...(last ? [fb.startAfter(last)] : []), fb.limit(PAGE));
    const snap = await timeout(fb.getDocs(q));
    for (const d of snap.docs) {
      const r = d.data();
      if (await db.applyRemote({ ...r, id: d.id })) changed = true;
      cursor = Math.max(cursor, r.syncedAt.toMillis()); last = d;
    }
    await db.setMeta('cursor', cursor);
    if (snap.docs.length < PAGE) return changed;
    if (changed) emit(true);
  }
}
async function push(uid) {
  for (const r of await db.dirtyRecords()) {
    await timeout(fb.setDoc(fb.doc(fs, 'users', uid, 'records', r.id), {
      kind: r.kind, orderId: r.orderId, data: r.data, updatedAt: r.updatedAt, deleted: r.deleted, syncedAt: fb.serverTimestamp(),
    }));
    await db.markClean(r.id, r.updatedAt);
    state.dirty = await db.dirtyCount(); emit();
  }
}

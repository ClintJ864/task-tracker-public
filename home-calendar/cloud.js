// Stands in for Claude's storage: Firebase when signed in, this device only otherwise.
import { firebaseConfig } from './firebase-config.js';
const A = window.hcAccount = { mode: '', email: '', owner: false, emails: [] };
const el = document.getElementById('login'), msg = t => { document.getElementById('lmsg').textContent = t; };
let done; const ready = new Promise(r => done = r);
const cache = new Map();
let readBlob, writeBlob, dropBlob;
window.hcBlob = async id => { if (!cache.has(id)) { const p = readBlob(id); cache.set(id, p); p.catch(() => cache.delete(id)); } return cache.get(id); };
async function squeeze(blob) {
  if (!blob.type.startsWith('image/')) throw { message: 'This version takes photos only, not videos.' };
  const b = await createImageBitmap(blob); let side = 1600, q = .82;
  for (let i = 0; i < 8; i++) {
    const s = Math.min(1, side / Math.max(b.width, b.height)), c = document.createElement('canvas');
    c.width = Math.max(1, b.width * s); c.height = Math.max(1, b.height * s); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
    const u = c.toDataURL('image/jpeg', q); if (u.length < 850000) return u; side *= .8; q = Math.max(.6, q - .05);
  }
  throw { message: 'That photo is too big to save.' };
}
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const assets = {
  async upload(b) { const d = await squeeze(b), id = uid(); cache.set(id, Promise.resolve(d)); await writeBlob(id, d); return { id }; },
  async delete(id) { cache.delete(id); await dropBlob(id); }
};
window.claude = { use: async n => n === 'db' ? ready : n === 'assets' ? (await ready, assets) : null };
new MutationObserver(() => document.querySelectorAll('img[data-b]').forEach(i => { const id = i.dataset.b; i.removeAttribute('data-b'); window.hcBlob(id).then(u => { if (u) i.src = u; }).catch(() => {}); })).observe(document.body, { childList: true, subtree: true });

/* this device only */
function local() {
  const open = new Promise((ok, no) => { const r = indexedDB.open('home-calendar', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const run = async (m, f) => { const d = await open; return new Promise((ok, no) => { const t = d.transaction('kv', m), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no({ code: 'quota_exceeded' }); }); };
  readBlob = id => run('readonly', s => s.get('blob/' + id)); writeBlob = (id, d) => run('readwrite', s => s.put(d, 'blob/' + id)); dropBlob = id => run('readwrite', s => s.delete('blob/' + id));
  const subs = {}, data = {};
  const load = c => data[c] ??= run('readonly', s => s.get('col/' + c)).then(x => x || {});
  const tell = async c => { const o = await load(c), q = { docs: Object.entries(o).map(([id, v]) => ({ id, data: () => v })) }; (subs[c] || []).forEach(f => f(q)); };
  const edit = async (c, f) => { const o = await load(c); f(o); await run('readwrite', s => s.put(o, 'col/' + c)); tell(c); };
  A.mode = 'local'; el.hidden = true;
  done({ collection: c => ({ onSnapshot(f) { (subs[c] ??= []).push(f); tell(c); }, doc: id => ({ set: v => edit(c, o => { o[id] = v; }), delete: () => edit(c, o => { delete o[id]; }) }) }) });
}

/* family sync */
async function cloud() {
  const fb = await import('./firebase.js'), app = fb.initializeApp(firebaseConfig), auth = fb.getAuth(app);
  const fs = fb.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) });
  // A write waits for the server; offline it is queued, so do not hold the page up for it.
  const soon = p => { p.catch(() => {}); return Promise.race([p, new Promise(r => setTimeout(r, 2500))]); };
  A.signOut = async () => { await fb.signOut(auth); location.reload(); };
  document.getElementById('gin').onclick = async () => {
    msg(''); try { await fb.signInWithPopup(auth, new fb.GoogleAuthProvider()); }
    catch (e) { msg(e.code === 'auth/popup-blocked' ? 'The browser blocked the sign-in window. Allow pop-ups for this page and try again.' : e.code === 'auth/unauthorized-domain' ? 'This web address is not allowed in Firebase yet (Authentication, Settings, Authorised domains).' : e.code === 'auth/network-request-failed' ? 'No internet connection.' : 'Sign-in did not finish. Try again.'); }
  };
  // A pass to read the calendars of the Google account already signed in here. It cannot switch accounts.
  A.googleCalendar = async () => {
    const u = auth.currentUser, p = new fb.GoogleAuthProvider(); p.addScope('https://www.googleapis.com/auth/calendar.readonly'); p.setCustomParameters({ login_hint: u.email });
    try { return fb.GoogleAuthProvider.credentialFromResult(await fb.reauthenticateWithPopup(u, p)).accessToken; }
    catch (e) { throw { code: e.code === 'auth/popup-blocked' ? 'popup' : e.code === 'auth/user-mismatch' ? 'account' : 'cancelled' }; }
  };
  let on = false;
  fb.onAuthStateChanged(auth, async u => {
    if (!u) { el.hidden = false; return; }
    if (on) return; on = true; msg('Opening your calendar…');
    const email = (u.email || '').toLowerCase();
    try {
      // The owner's own record first: if this is refused, the new rules are not live.
      const mine = fb.doc(fs, 'families', u.uid), own = await fb.getDoc(mine);
      const kept = localStorage.getItem('hc_fid_' + u.uid); let fid = '', cached = false;
      try {
        const found = await fb.getDocs(fb.query(fb.collection(fs, 'families'), fb.where('emails', 'array-contains', email), fb.limit(1)));
        fid = found.docs[0]?.id || ''; cached = found.metadata.fromCache;
      } catch (e) { if (e.code !== 'permission-denied') throw e; A.note = 'The check for calendars shared with you was refused, so this is your own calendar.'; if (kept && kept !== u.uid) throw { code: 'share-check' }; }
      if (!fid && kept && cached) fid = kept;
      if (!fid) { fid = u.uid; if (!own.exists()) await fb.setDoc(mine, { emails: [] }); A.emails = own.data()?.emails || []; }
      try { localStorage.setItem('hc_fid_' + u.uid, fid); } catch {}
      Object.assign(A, { mode: 'cloud', email, owner: fid === u.uid });
      A.save = async list => { await fb.setDoc(fb.doc(fs, 'families', fid), { emails: list }); A.emails = list; };
      const at = (c, id) => fb.doc(fs, 'families', fid, c, id);
      readBlob = async id => (await fb.getDoc(at('blobs', id))).data()?.d; writeBlob = (id, d) => soon(fb.setDoc(at('blobs', id), { d })); dropBlob = id => soon(fb.deleteDoc(at('blobs', id)));
      el.hidden = true;
      done({ collection: c => ({ onSnapshot: (f, e) => fb.onSnapshot(fb.collection(fs, 'families', fid, c), f, e), doc: id => ({ set: v => soon(fb.setDoc(at(c, id), v)), delete: () => soon(fb.deleteDoc(at(c, id))) }) }) });
    } catch (e) { on = false; el.hidden = false; msg(e.code === 'permission-denied' ? 'Firebase is still using the old rules. Check they are published, wait a minute, then reload this page. (Code R1)' : e.code === 'share-check' ? 'The family sharing check was refused. (Code R2)' : 'Could not open the calendar. Check the internet connection and reload. (' + (e.code || e.message || 'unknown') + ')'); }
  });
}
document.getElementById('here').onclick = () => { try { localStorage.setItem('hc_local', '1'); } catch {} local(); };
A.leaveLocal = () => { try { localStorage.removeItem('hc_local'); } catch {} location.reload(); };
let lo = false; try { lo = localStorage.getItem('hc_local') === '1'; } catch {}
if (lo || !firebaseConfig?.apiKey || firebaseConfig.apiKey === 'REPLACE_ME') local();
else cloud().catch(() => { el.hidden = false; msg('Could not load sign-in. Check the internet connection and reload.'); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});

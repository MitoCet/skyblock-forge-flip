'use strict';

// ---------- the same settings on every device (Mito, 2026-12-31) ----------
// Settings, the "Geçmiş" copy and the corpse records are kept as files in Mito's own PRIVATE GitHub repo. Every
// device has a token that reaches only that repo, pasted once; it stays in this browser and only goes to api.github.com.
// Never synced: the Hypixel key, the pairing with the mod, notifications and which view is open.
//   state.json     { v, keys: { <setting>: { v, at } }, ops: [changes on Geçmiş not yet in the mod], done: { <op n>: time } }
//   history.json   { cur, books } as in js/history.js, without the running session
//   corpses.json   as in js/corpses.js
// Each setting carries the time it was changed: the later change stays. Loaded before app.js, whose helpers are
// only used once the page runs.
const SYNC_API = 'https://api.github.com/repos/MitoCet/skyblock-sync';
const SYNC_KEY = 'forgeflip-sync'; // { token, ops: [n seen in the queue], done, cur, okAt }
const SYNC_LOCAL = new Set(['apiKey', 'apiKeySetAt', 'apiKeyRejected', 'apiKeyRemovedAt', 'keyPair', 'forgeNotify', 'forgeNotified', 'mineView', 'npcView']);
const SYNC_WAIT_MS = 3 * 1000; // after a change, so a series of clicks becomes one save
const SYNC_POLL_MS = 2 * 60 * 1000;
const SYNC_DONE_MS = 90 * 86400 * 1000; // delivered changes are remembered this long, for a device that was away
const MOD_SEEN_KEY = 'forgeflip-mod'; // set once the mod has answered in this browser

const syncJson = (v) => JSON.stringify(v ?? null);
function syncRead() {
  try { return JSON.parse(localStorage.getItem(SYNC_KEY)) || {}; } catch { return {}; }
}
function syncWrite(patch) {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify({ ...syncRead(), ...patch })); return true; } catch { return false; }
}

// Phones and tablets have no game: the page there never looks for the mod (the browser would ask for permission).
const noGameHere = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const modSeen = () => { try { return !!localStorage.getItem(MOD_SEEN_KEY); } catch { return false; } };
const setModSeen = () => { try { localStorage.setItem(MOD_SEEN_KEY, '1'); } catch { /* blocked */ } };

// ---------- when each setting was changed ----------
const syncKeys = () => Object.keys(DEFAULTS).filter((k) => !SYNC_LOCAL.has(k));
let syncSnap = null; // setting -> JSON as last saved or taken over by this page
function syncTakeSnap() { syncSnap = Object.fromEntries(syncKeys().map((k) => [k, syncJson(S[k])])); }
/** Called by save(), before S is written: stamps what changed. The times live in S, so they are stored together with the values. */
function syncStamp() {
  if (!syncSnap) return; // still loading
  let changed = false;
  for (const k of syncKeys()) {
    const now = syncJson(S[k]);
    if (now === syncSnap[k]) continue;
    syncSnap[k] = now;
    S.syncAt = { ...S.syncAt, [k]: Math.max(Date.now(), (S.syncAt?.[k] || 0) + 1) };
    changed = true;
  }
  if (changed) syncSoon();
}

/** Read anew from the profile: newest on every device, also what came out the same as this device had. save() follows. */
function syncFresh(keys) {
  for (const k of keys) syncSnap[k] = '';
}

// ---------- GitHub ----------
class SyncError extends Error {
  constructor(status, text) { super(text); this.status = status; }
}
async function syncCall(path, { token = syncRead().token, raw = false, ...init } = {}) {
  const res = await fetch(SYNC_API + path, {
    cache: 'no-store', signal: AbortSignal.timeout(30_000), ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' },
  });
  if (!res.ok) throw new SyncError(res.status, `GitHub ${res.status}`);
  return raw ? res.text() : res.json();
}
function syncBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
const syncFiles = {}; // name -> { sha, data }: what was last read or written by this page
/** Reads the files that changed since the last look (one small list request when nothing did). */
async function syncPull() {
  let list;
  try { list = await syncCall('/contents/'); } catch (err) {
    if (err.status !== 404) throw err;
    await syncCall(''); // the repo itself is out of reach: throws; otherwise it is only empty
    list = [];
  }
  for (const name of ['state.json', 'history.json', 'corpses.json']) {
    const f = list.find((x) => x.name === name);
    if (!f) delete syncFiles[name];
    else if (syncFiles[name]?.sha !== f.sha) syncFiles[name] = { sha: f.sha, data: JSON.parse(await syncCall(`/git/blobs/${f.sha}`, { raw: true })) };
  }
}
/** Refused (409/422) when another device wrote in between: syncNow then starts over. */
async function syncPut(name, data) {
  const { content } = await syncCall(`/contents/${name}`, {
    method: 'PUT', body: JSON.stringify({ message: `Update ${name}`, content: syncBase64(JSON.stringify(data)), sha: syncFiles[name]?.sha }),
  });
  syncFiles[name] = { sha: content.sha, data };
}

// ---------- merging ----------
/** Takes over the later settings; true = something here changed. */
function syncMergeSettings(remote) {
  let changed = false;
  for (const k of syncKeys()) {
    const r = remote.keys?.[k];
    if (!r || r.at <= (S.syncAt?.[k] || 0)) continue;
    S.syncAt = { ...S.syncAt, [k]: r.at };
    if (syncJson(r.v) === syncJson(S[k])) continue;
    S[k] = r.v;
    changed = true;
  }
  syncTakeSnap();
  save();
  return changed;
}
/** Changes on Geçmiş waiting for the mod, from every device. One that the mod took (or a newer one replaced) goes into 'done'. */
function syncMergeOps(remote) {
  const mem = syncRead(), local = histOps(), here = new Set(local.map((o) => o.n));
  const done = { ...remote.done };
  for (const [n, at] of Object.entries(mem.done || {})) done[n] = Math.min(at, done[n] || at);
  for (const n of mem.ops || []) if (!here.has(n)) done[n] ||= Date.now();
  for (const [n, at] of Object.entries(done)) if (at < Date.now() - SYNC_DONE_MS) delete done[n];
  const all = [...local, ...(remote.ops || []).filter((o) => !here.has(o.n))].filter((o) => !done[o.n]).sort((a, b) => a.at - b.at || (a.n < b.n ? -1 : 1));
  const changed = syncJson(all.map((o) => o.n)) !== syncJson(local.map((o) => o.n));
  if (changed) histStoreOps(all);
  syncWrite({ ops: all.map((o) => o.n), done });
  return { ops: all, done, changed };
}
const syncBook = ({ live, running, ...b }) => b; // the running session changes every few seconds
const syncBookSig = (b) => syncJson({ ...syncBook(b), at: 0 });
/** The copy the mod confirmed last wins, per game profile. Returns the file to write, or null. */
function syncMergeHistory(remote) {
  const h = histLoad(), books = { ...remote?.books };
  let took = false, send = false;
  for (const b of Object.values(books)) {
    const mine = h.books[b.id];
    if (mine && (mine.at || 0) >= b.at) continue;
    if (!mine || syncBookSig(mine) !== syncBookSig(b)) took = true;
    h.books[b.id] = { ...b, ...(mine?.live && { live: mine.live, running: mine.running }) };
  }
  // A device without the game follows the profile that was played last.
  if (remote?.cur && h.books[remote.cur] && (!h.books[h.cur] || (!h.on && remote.cur !== syncRead().cur))) {
    if (h.cur !== remote.cur) took = true;
    h.cur = remote.cur;
  }
  if (took) histStore(h);
  for (const b of Object.values(h.books)) {
    if (!books[b.id] || syncBookSig(books[b.id]) !== syncBookSig(b)) { books[b.id] = syncBook(b); send = true; }
  }
  const cur = h.on || remote?.cur || h.cur;
  if (cur !== remote?.cur && Object.keys(books).length) send = true;
  syncWrite({ cur });
  return { changed: took, file: send ? { cur, books } : null };
}
function syncMergeCorpses(remote) {
  if (remote && (!mcData || (remote.at || 0) > (mcData.at || 0))) { mcStore(remote); return { changed: true, file: null }; }
  return { changed: false, file: mcData && syncJson(mcData) !== syncJson(remote) ? mcData : null };
}

// ---------- running it ----------
let syncBusy = false, syncAgain = false, syncTimer = 0, syncDraw = false;
let syncState = { level: 'wait', text: '' };

function syncSoon() {
  if (!syncRead().token) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, SYNC_WAIT_MS);
}
// A typed value is only in S once the field is left: until then nothing is taken over, it would be drawn away.
let syncTyping = false;
const syncField = (el) => !!el?.closest?.('main select, main textarea, main input:not([type=checkbox], [type=radio], [type=search])');
// Nor are new values drawn under the user's hands, while a field or a window is in use.
const syncInUse = () => syncField(document.activeElement) || !!document.querySelector('dialog[open]');
function syncRedraw() {
  if (!syncDraw || syncTyping || syncInUse()) return;
  syncDraw = false;
  const y = scrollY;
  syncBound();
  $('#scCalcQty').value = S.scCalcQty;
  if (latest) refreshAll(); else renderSettings();
  if (!$('.sack-btn:disabled')) renderSackStatus(); // not over a pull that is running
  if ($('#tab-shaft').classList.contains('active')) renderShaft();
  renderHistory();
  requestAnimationFrame(() => scrollTo(0, y));
}

async function syncNow() {
  if (!syncRead().token) return;
  if (syncBusy) { syncAgain = true; return; }
  if (syncTyping) { // focusout calls again
    syncAgain = true;
    return;
  }
  clearTimeout(syncTimer);
  syncTimer = 0;
  syncBusy = true; syncAgain = false;
  try {
    for (let left = 4; ; left--) {
      try { await syncRound(); break; } catch (err) {
        if (![409, 422].includes(err.status) || left <= 1) throw err;
        await new Promise((r) => { setTimeout(r, 500 + Math.random() * 1000); });
      }
    }
    syncWrite({ okAt: Date.now() });
    syncState = { level: 'ok' };
  } catch (err) {
    if (err.status === 401) syncState = { level: 'bad', text: 'GitHub token\'ı geçersiz ya da süresi dolmuş.' };
    else if (err.status === 404) syncState = { level: 'bad', text: 'Token skyblock-sync repo\'suna ulaşamıyor.' };
    else if (err.status === 403) syncState = { level: 'bad', text: 'Token\'ın bu repo\'ya yazma izni yok (Contents: Read and write) ya da GitHub kısa süreliğine sınırladı.' };
    else syncState = { level: 'wait', text: 'GitHub\'a ulaşılamadı, birazdan tekrar denenecek.' };
    console.warn('Eşitleme olmadı:', err);
  } finally { syncBusy = false; }
  renderSync();
  if (syncAgain && syncState.level === 'ok') { syncAgain = false; syncSoon(); }
}
async function syncRound() {
  await syncPull();
  if (!syncRead().token) return; // disconnected meanwhile
  if (syncTyping) { syncAgain = true; return; }
  // Nothing is awaited between reading and storing here, so no change made on the page is lost.
  const remote = syncFiles['state.json']?.data || {};
  const settings = syncMergeSettings(remote);
  const ops = syncMergeOps(remote);
  const hist = syncMergeHistory(syncFiles['history.json']?.data);
  const corpses = syncMergeCorpses(syncFiles['corpses.json']?.data);
  if (settings || ops.changed || hist.changed || corpses.changed) { syncDraw = true; syncRedraw(); }
  if (ops.changed) syncHistory(); // on the computer with the game: hand them to the mod
  // Settings this version doesn't know (a newer page on another device) are kept as they are.
  const keys = { ...remote.keys };
  for (const k of syncKeys()) keys[k] = { v: S[k], at: S.syncAt?.[k] || keys[k]?.at || 1 };
  const state = { v: 1, keys, ops: ops.ops, done: ops.done };
  // The history goes first: other devices must not see a change leave the queue before its result.
  if (hist.file) await syncPut('history.json', hist.file);
  if (corpses.file) await syncPut('corpses.json', corpses.file);
  if (syncJson(state) !== syncJson({ v: 1, keys: remote.keys, ops: remote.ops, done: remote.done })) await syncPut('state.json', state);
}

// ---------- the card on "Profil ve ayarlar" and the banner ----------
function renderSync() {
  const { token, okAt } = syncRead();
  const bad = !!token && syncState.level === 'bad';
  $('#syncOff').hidden = !!token && !bad; // a token that ran out is replaced without disconnecting
  $('#syncOn').hidden = !token;
  $('#syncBanner').hidden = !bad;
  if (bad) $('#syncBanner').innerHTML = `<b>Cihazlar arası eşitleme durdu.</b> ${esc(syncState.text)} <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">GitHub'da</a> token'a girip <b>Regenerate token</b>'a bas, sonra yenisini her cihazda <a href="#" data-sync-go>Profil ve ayarlar</a> → <b>Cihazlar arası eşitleme</b>'ye yapıştır. Bu cihazdaki değişiklikler kaybolmaz.`;
  if (!token) return;
  const at = okAt ? ` Son eşitleme: ${new Date(okAt).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}.` : '';
  $('#syncStatus').innerHTML = syncState.level === 'ok' ? `<b class="pos">✓ Eşitleniyor.</b>${at}`
    : bad ? `<b class="neg">${esc(syncState.text)}</b>${at}` : `<span class="muted">${esc(syncState.text || 'Eşitleniyor…')}${at}</span>`;
}

/** First connection of this device. Settings kept from another device win, unless the user picks this device's. */
async function syncConnect(token) {
  const say = (html) => { $('#syncStatus').innerHTML = html; };
  $('#syncChoice').hidden = true;
  if (!token) { say('Önce token\'ı yapıştır.'); return; }
  const btn = $('#syncConnect');
  btn.disabled = true;
  say('<span class="muted">Bağlanılıyor…</span>');
  try {
    const repo = await syncCall('', { token });
    if (!repo.private) { say('<b class="neg">skyblock-sync repo\'su herkese açık.</b> Ayarların görünmesin diye bağlanmadım. GitHub\'da repo\'yu private yapıp tekrar dene.'); return; }
    if (syncRead().token) { // a new token for a device already connected: its changes meanwhile are kept
      syncWrite({ token });
      $('#syncToken').value = '';
      syncState = { level: 'wait' };
      syncTyping = false;
      renderSync();
      syncNow();
      return;
    }
    let remote = null;
    try { remote = JSON.parse(await syncCall('/contents/state.json', { token, raw: true })); } catch (err) { if (err.status !== 404) throw err; }
    const differs = remote ? syncKeys().filter((k) => remote.keys?.[k] && syncJson(remote.keys[k].v) !== syncJson(S[k]) && !['null', '{}', '[]', syncJson(DEFAULTS[k])].includes(syncJson(S[k]))) : [];
    const start = (mine) => {
      $('#syncChoice').hidden = true;
      // Times from before the connection don't count: either all of the saved ones win, or all of these.
      S.syncAt = mine && remote ? Object.fromEntries(syncKeys().map((k) => [k, Math.max(Date.now(), (remote.keys?.[k]?.at || 0) + 1)])) : {};
      save();
      if (!syncWrite({ token, ops: [], done: {}, cur: '', okAt: 0 })) { say('<b class="neg">Tarayıcı token\'ı saklayamadı</b> (gizli pencere olabilir).'); return; }
      $('#syncToken').value = '';
      syncState = { level: 'wait' };
      syncTyping = false;
      renderSync();
      syncNow();
    };
    // An untouched device has nothing to lose: no question.
    if (!differs.length) { start(false); return; }
    say('<b>Bu cihazdaki ayarlar eşitlenenlerden farklı.</b> Hangileri kalsın?');
    $('#syncChoice').hidden = false;
    $('#syncTheirs').onclick = () => start(false);
    $('#syncMine').onclick = () => start(true);
  } catch (err) {
    say(`<b class="neg">Bağlanamadı.</b> ${err.status === 401 ? 'Token yanlış ya da süresi dolmuş. Tamamını kopyaladığından emin ol.'
      : [403, 404].includes(err.status) ? 'Token skyblock-sync repo\'suna ulaşamıyor. Token\'ı oluştururken bu repo\'yu seçtiğinden emin ol.' : 'GitHub\'a ulaşılamadı, internetini kontrol edip tekrar dene.'}`);
  } finally { btn.disabled = false; }
}

function syncEvents() {
  $('#syncForm').addEventListener('submit', (ev) => { ev.preventDefault(); syncConnect($('#syncToken').value.trim()); });
  $('#syncNow').addEventListener('click', () => { syncState = { level: 'wait' }; renderSync(); syncNow(); });
  $('#syncStop').addEventListener('click', () => {
    if (!confirm('Bu cihaz artık eşitlenmesin mi? Ayarlar bu cihazda kalır, token silinir.')) return;
    try { localStorage.removeItem(SYNC_KEY); } catch { /* blocked */ }
    clearTimeout(syncTimer);
    $('#syncStatus').textContent = 'Eşitleme kapatıldı.';
    renderSync();
  });
  $('#syncBanner').addEventListener('click', (ev) => {
    if (!('syncGo' in ev.target.dataset)) return;
    ev.preventDefault();
    document.querySelector('.tab[data-tab=settings]').click();
  });
  document.addEventListener('input', (ev) => { if (syncField(ev.target)) syncTyping = true; });
  document.addEventListener('change', () => { syncTyping = false; });
  const left = () => setTimeout(() => { if (!syncField(document.activeElement)) syncTyping = false; syncRedraw(); if (syncAgain && !syncBusy) syncNow(); }, 300);
  document.addEventListener('focusout', left);
  document.addEventListener('close', left, true); // a dialog
  // Looked at again: take what the other devices changed. Left: send what is still waiting.
  document.addEventListener('visibilitychange', () => { if (!document.hidden || syncTimer) syncNow(); });
  setInterval(() => { if (!document.hidden) syncNow(); }, SYNC_POLL_MS);
  renderSync();
  syncNow();
}

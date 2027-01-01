'use strict';

// ---------- Geçmiş: the mod's saved sessions (/kazanc gecmis) on the site ----------
// The mod's file is the original. This page keeps a copy of it in the browser, so the history can be
// looked at while the game is closed, and a list of changes made here (S-independent, own storage keys).
// A change shows at once, waits until the mod answers, and is only then taken off the list: nothing is
// lost when either side is closed. If the same thing was changed in the game later than here, the game's
// stays (HistorySync in the mod decides) and the page says so.
// Loaded before app.js; uses its helpers ($, esc, coins, fmtInt, modFetch, modAccess) only when called.
const HIST_MS = 10 * 1000;
const HIST_HEADER = 'MPC-HISTORY 1';
const HIST_KEY = 'forgeflip-history'; // { cur: shown, on: the game's last answer, books: { id: { id, game, rev, at, tags, set, sessions, live, running, checkable } } }
const HIST_OPS_KEY = 'forgeflip-history-ops'; // [{ n, book, at, type, … }], oldest first
const HIST_BATCH = 100; // changes per request (the mod takes small bodies only)
const HIST_PAID = ['TUNGSTEN', 'UMBER', 'VANGUARD'];
const HIST_SWITCHES = ['keys', 'autoFix', 'food']; // the other settings are paid corpse types
const HIST_KEYED = 'Corpse Loot (anahtarlı)';
const HIST_UNITS = ['', 'Block', 'Enchanted', 'Enchanted Block', 'Rough', 'Flawed', 'Fine', 'Flawless'];

const histView = { tag: null, fiesta: '', chosen: null, note: '', tagsOpen: false }; // tag: null = all, '' = untagged
let histMem = null; // the copy, when the browser's storage is full or blocked
let histBusy = false;
let histAgain = false;
let histState = noGameHere ? 'cloud' : 'wait'; // cloud (no game on this device, js/sync.js) | wait | ok | closed | old | blocked | error

function histLoad() {
  if (histMem) return histMem;
  try {
    const h = JSON.parse(localStorage.getItem(HIST_KEY) || 'null');
    if (h && h.books) return h;
  } catch { /* blocked or broken */ }
  return { cur: '', books: {} };
}
function histStore(h) {
  try {
    localStorage.setItem(HIST_KEY, JSON.stringify(h));
    histMem = null;
  } catch { histMem = h; } // full: keeps working until the page is closed, the mod has the original
}
// The waiting changes are read again each time: another tab of the site may have added or sent some.
let histOpsMem = null;
function histOps() {
  if (histOpsMem) return histOpsMem;
  try { return JSON.parse(localStorage.getItem(HIST_OPS_KEY) || '[]'); } catch { return []; }
}
function histStoreOps(ops) {
  try { localStorage.setItem(HIST_OPS_KEY, JSON.stringify(ops)); histOpsMem = null; } catch { histOpsMem = ops; }
}

/** A change made on this page: kept until the mod has it. A newer one of the same thing replaces the older. */
function histChange(op) {
  const h = histLoad();
  const same = (o) => o.book === h.cur && o.type === op.type && ['tag', 'fiesta', 'hand', 'fix', 'set'].includes(op.type)
    && o.start === op.start && o.fam === op.fam && o.key === op.key;
  const n = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  histStoreOps([...histOps().filter((o) => !same(o)), { n, book: h.cur, at: Date.now(), ...op }]);
  histView.note = '';
  renderHistory();
  syncHistory();
  syncSoon(); // js/sync.js: to the other devices
}

// ---------- what a session earned, with the paid corpse and key settings (as Breakdown.java) ----------
const histTitle = (id) => id.toLowerCase().split('_').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const histPaidCat = (type) => `Corpse Loot (${histTitle(type)})`;
const histRowsTotal = (rows) => Object.values(rows || {}).reduce((t, r) => t + r.coins, 0);
function histCounts(cat, set) {
  if (cat === HIST_KEYED) return HIST_PAID.every((t) => set.paid.includes(t));
  const type = HIST_PAID.find((t) => cat === histPaidCat(t));
  return !type || set.paid.includes(type);
}
function histKeyCost(b, set) {
  if (!set.keys) return 0;
  if (HIST_PAID.every((t) => set.paid.includes(t))) return b.keyCoins || 0;
  return set.paid.reduce((t, type) => t + (b.paidKeys?.[type]?.coins || 0), 0);
}
function histNet(s, set) {
  const hidden = Object.entries(s.bd.cats || {}).reduce((t, [cat, rows]) => t + (histCounts(cat, set) ? 0 : histRowsTotal(rows)), 0);
  return s.coins - hidden - histKeyCost(s.bd, set) - (set.food ? histFood(s.bd) : 0);
}
/** What the mining food and potions used cost (Mito, 2027-01-01; /kazanc yemek). Sessions from before the mod kept them have none. */
const histFood = (b) => histRowsTotal(b.used);
const histPerHour = (c, ms) => (ms < 60000 ? 0 : c / (ms / 3600000));

/** Corpse Loot per corpse type: Lapis, the paid ones that count, then old loot without a type. */
function histCorpses(b, set) {
  const out = [];
  const add = (cat, type, name) => {
    if (!histCounts(cat, set)) return;
    const rows = b.cats?.[cat] || {};
    let keys = {}, keyCoins = 0;
    if (set.keys && type) { keys = b.paidKeys?.[type]?.counts || {}; keyCoins = b.paidKeys?.[type]?.coins || 0; }
    else if (set.keys && cat === HIST_KEYED) {
      keys = { ...(b.keys || {}) }; keyCoins = b.keyCoins || 0;
      for (const r of Object.values(b.paidKeys || {})) {
        for (const [k, n] of Object.entries(r.counts)) { keys[k] = (keys[k] || 0) - n; if (keys[k] <= 1e-9) delete keys[k]; }
        keyCoins = Math.max(0, keyCoins - r.coins);
      }
      if (!Object.keys(keys).length) keyCoins = 0;
    }
    if (histRowsTotal(rows) <= 0 && !Object.keys(keys).length) return;
    out.push({ name, opened: b.corpses?.[type] || 0, rows, keys, keyCoins, coins: histRowsTotal(rows) - keyCoins });
  };
  add('Corpse Loot', 'LAPIS', 'Lapis');
  for (const t of HIST_PAID) add(histPaidCat(t), t, histTitle(t));
  add(HIST_KEYED, null, 'Türü bilinmeyen (eski)');
  return out;
}

// ---------- Mining Fiesta (as History.java) ----------
function histFiestaAuto(s) {
  if (s.fiestaMs == null || s.fiestaMs < 0) return histRowsTotal(s.bd.cats?.Fiesta) > 0 ? 1 : 0;
  if (s.ms <= 0) return s.fiestaMs > 0 || s.fiestaBy ? 1 : 0;
  return Math.min(1, s.fiestaMs / s.ms);
}
const histFiesta = (s) => (s.fiestaHand != null ? (s.fiestaHand ? 1 : 0) : histFiestaAuto(s));
const histFiestaMark = (f) => (f <= 0 ? '' : f >= 0.95 ? 'Fiesta' : `Fiesta %${Math.max(1, Math.round(f * 100))}`);

// ---------- the copy with the waiting changes on top ----------
function histNow() {
  const h = histLoad();
  const book = h.books[h.cur];
  if (!book) return null;
  const v = { ...book, tags: [...book.tags], set: { ...book.set, paid: [...book.set.paid] }, sessions: book.sessions.map((s) => ({ ...s })), live: book.live && { ...book.live } };
  const ops = histOps().filter((o) => o.book === book.id);
  const find = (start) => (v.live?.start === start ? v.live : v.sessions.find((s) => s.start === start));
  const all = () => (v.live ? [...v.sessions, v.live] : v.sessions);
  for (const o of ops) {
    const s = o.start && find(o.start);
    if (s) s.waits = true;
    if (o.type === 'tag' && s) {
      s.tag = o.value; s.tagAsk = false;
      if (o.value && !v.tags.includes(o.value)) v.tags.push(o.value);
    } else if (o.type === 'fiesta' && s) s.fiestaHand = o.value;
    else if (o.type === 'fix' && s) s.fixWaits = true;
    else if (o.type === 'hand' && s) s.handWaits = { ...s.handWaits, [o.fam]: o.off };
    else if (o.type === 'delete') v.sessions = v.sessions.filter((x) => !o.starts.includes(x.start));
    else if (o.type === 'tagAdd') { if (!v.tags.includes(o.name)) v.tags.push(o.name); }
    else if (o.type === 'tagRename') {
      v.tags = v.tags.map((t) => (t === o.old ? o.name : t));
      for (const x of all()) if (x.tag === o.old) x.tag = o.name;
    } else if (o.type === 'tagRemove') {
      v.tags = v.tags.filter((t) => t !== o.name);
      for (const x of all()) if (x.tag === o.name) x.tag = null;
    } else if (o.type === 'set') {
      if (HIST_SWITCHES.includes(o.key)) v.set[o.key] = o.on;
      else v.set.paid = o.on ? [...new Set([...v.set.paid, o.key])] : v.set.paid.filter((t) => t !== o.key);
    }
  }
  v.waiting = ops.length;
  v.open = h.on === h.cur; // the game answering now has this history
  v.sessions.sort((a, b) => b.start - a.start);
  return v;
}

// ---------- talking to the mod ----------
/** Sends the waiting changes and takes over what changed in the game. */
async function syncHistory() {
  if (histBusy) { histAgain = true; return; }
  const open = $('#tab-history').classList.contains('active');
  // Without the tab ever opened (nothing kept) the browser is not made to ask for permission.
  // A copy that came from another device (no 'on') is no reason either, and a phone has no game to ask.
  if (noGameHere) return;
  if (!open && !histLoad().on) return;
  histBusy = true;
  const h = histLoad();
  const on = h.on || '';
  const book = h.books[on];
  const ops = histOps().filter((o) => o.book === on).slice(0, HIST_BATCH);
  let more = false;
  // No answer yet: the browser may be asking for permission right now. Refused at once = the game is closed.
  let slow = false;
  const waiting = setTimeout(async () => { slow = true; if (await histBlocked(true)) renderHistory(); }, 1500);
  try {
    const { ok, text } = await modFetch('history', `${HIST_HEADER}\n${JSON.stringify({ id: book?.id || '', rev: book?.rev || '', ops })}`);
    if (!ok) histState = text === 'not found' ? 'old' : 'error';
    else {
      const m = JSON.parse(text.slice(text.indexOf('\n') + 1));
      const now = histLoad();
      const was = now.books[m.id];
      // No list in the answer: nothing changed since the copy (only the running session is sent again).
      if (m.sessions || was) {
        now.books[m.id] = { ...was, ...m, at: Date.now() };
        delete now.books[m.id].skipped;
        delete now.books[m.id].took;
        // Another game profile (its own history) was opened: show that one.
        if (now.on !== m.id) { now.on = m.id; now.cur = m.id; }
        histStore(now);
      }
      if (m.took) {
        const sent = new Set(ops.map((o) => o.n));
        histStoreOps(histOps().filter((o) => !sent.has(o.n)));
        more = histOps().some((o) => o.book === m.id);
      } else more = m.id !== on && histOps().some((o) => o.book === m.id);
      if (m.sessions || m.took) syncSoon();
      if (m.skipped?.length) histView.note = [...new Set(m.skipped)].join(' ');
      histState = 'ok';
    }
  } catch {
    if (!(await histBlocked(slow))) histState = 'closed';
  } finally {
    clearTimeout(waiting);
    histBusy = false;
  }
  if ($('#tab-history').classList.contains('active')) renderHistory();
  if (histAgain || (more && histState === 'ok')) { histAgain = false; syncHistory(); }
}
async function histBlocked(slow) {
  const state = await modAccess();
  if (state !== 'denied' && !(slow && state === 'prompt')) return false;
  histState = 'blocked';
  return true;
}

// ---------- drawing ----------
const HIST_MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const histClock = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
function histDate(t) {
  const d = new Date(t), y = d.getFullYear();
  return `${d.getDate()} ${HIST_MONTHS[d.getMonth()]}${y !== new Date().getFullYear() ? ` ${y}` : ''} ${histClock(t)}`;
}
function histTime(ms) {
  const min = Math.floor(Math.max(0, ms) / 60000);
  return min >= 60 ? `${Math.floor(min / 60)}sa ${String(min % 60).padStart(2, '0')}dk` : min ? `${min}dk` : `${Math.floor(Math.max(0, ms) / 1000)}sn`;
}
const histMoney = (v, cls = 'pos') => `<span class="${Math.round(v) < 0 ? 'neg' : cls}">${coins(v)}</span>`;

function histStatus(v) {
  const wait = v?.waiting ? ` <b>${v.waiting} değişiklik</b> oyunun açılmasını bekliyor, kaybolmaz.` : '';
  const at = v?.at ? ` Son güncelleme: ${histDate(v.at)}.` : '';
  const text = {
    ok: v && !v.open ? `<b>Bu oyun profili şu an açık değil.</b> Kopyasını görüyorsun, değişiklik yapabilirsin.${at}${wait}` : `<b class="pos">✓ Modla bağlı.</b> Burada ya da oyunda yaptığın değişiklik öbürüne kendiliğinden geçer.${v?.waiting ? ' Gönderiliyor…' : ''}`,
    cloud: v ? `<b>Bilgisayardan eşitlenen geçmiş.</b> Süren session burada görünmez.${at}${v.waiting ? ` <b>${v.waiting} değişiklik</b> bilgisayarda site ve oyun birlikte açılınca moda geçecek, kaybolmaz.` : ''}`
      : 'Geçmiş, bilgisayarından eşitlenince burada görünür: <b>Profil ve ayarlar</b> → <b>Cihazlar arası eşitleme</b>.',
    wait: '<span class="muted">Moda bağlanılıyor…</span>',
    closed: `<b>Oyun kapalı.</b>${v ? ' Tarayıcıdaki kopyayı görüyorsun, değişiklik yapabilirsin.' : ''}${at}${wait}`,
    old: `<b class="neg">Moddaki sürüm eski, geçmişi gönderemiyor.</b> Oyunda <b>/kazanc update</b> yaz.${at}${wait}`,
    blocked: `<b class="neg">Tarayıcı moda bağlanmaya izin vermiyor.</b> Sorarsa <b>kararımı hatırla</b>'yı işaretleyip <b>İzin ver</b>'e bas; sormuyorsa adres çubuğunun solundaki izin simgesinden bu cihazdaki uygulamalara erişim engelini kaldırıp sayfayı yenile.${at}${wait}`,
    error: `<b class="neg">Mod cevap veremedi, birazdan tekrar denenecek.</b>${at}${wait}`,
  }[histState];
  return text + (histView.note ? `<br><span class="warn">${esc(histView.note)}</span>` : '');
}

function histOption(value, text, chosen) {
  return `<option value="${esc(value)}"${value === chosen ? ' selected' : ''}>${esc(text)}</option>`;
}

function histRowText(name, r) {
  const rank = (u) => { const i = HIST_UNITS.indexOf(u); return i < 0 ? HIST_UNITS.length : i; };
  const parts = Object.entries(r.counts || {}).filter(([, n]) => n > 0).sort((a, b) => rank(a[0]) - rank(b[0])).map(([u, n]) => `${fmtInt(n)}${u ? ` ${u}` : ''}`);
  return `<div class="h-line sub"><span>${esc(name)}: ${esc(parts.join(', '))}</span><span>${coins(r.coins)}</span></div>`;
}
const histRows = (rows) => Object.entries(rows || {}).filter(([, r]) => r.coins > 0).sort((a, b) => b[1].coins - a[1].coins).map(([n, r]) => histRowText(n, r)).join('');

function histEarned(s, set) {
  const groups = histCorpses(s.bd, set);
  const cats = Object.entries(s.bd.cats || {}).filter(([c]) => !c.startsWith('Corpse Loot')).map(([c, rows]) => [histRowsTotal(rows), c, histRows(rows)]);
  if (groups.length) {
    cats.push([groups.reduce((t, g) => t + g.coins, 0), 'Corpse Loot', groups.map((g) => `<div class="h-line type"><span>${esc(g.name)}${g.opened ? ` (${fmtInt(g.opened)} corpse)` : ''}</span>${histMoney(g.coins, '')}</div>${histRows(g.rows)}`
      + (Object.keys(g.keys).length ? `<div class="h-line sub neg"><span>Anahtar: ${esc(Object.entries(g.keys).map(([k, n]) => `${fmtInt(n)} ${k}`).join(', '))}</span><span>-${coins(g.keyCoins)}</span></div>` : '')).join('')]);
  }
  const shown = cats.filter(([t, c]) => t > 0 || c === 'Corpse Loot').sort((a, b) => b[0] - a[0]);
  if (!shown.length) return '<p class="muted">Kazanç yok.</p>';
  return shown.map(([t, c, rows]) => `<div class="h-line cat"><b>${esc(c)}</b>${histMoney(t)}</div>${rows}`).join('');
}

/** Food and potions used, each with its cost; gray while they are not taken off. */
function histUsed(b, set) {
  const used = Object.entries(b.used || {}).sort((x, y) => y[1].coins - x[1].coins);
  if (!used.length) return '';
  return `<div class="h-line cat${set.food ? '' : ' h-muted'}"><b>Yemek ve pot${set.food ? '' : ' (düşülmüyor)'}</b><span class="${set.food ? 'neg' : 'h-muted'}">-${coins(histFood(b))}</span></div>`
    + used.map(([name, r]) => `<div class="h-line sub"><span>${fmtInt(r.counts?.[''] || 0)} ${esc(name)}</span><span>-${coins(r.coins)}</span></div>`).join('');
}

/** The sack check: its lines come ready from the mod (the same as in its menu); a family with hand-put items is a button. */
function histCheck(s, v) {
  const c = s.check;
  if (!c) return '<p class="muted">Kontrol yapılmadı (API anahtarı yoktu ya da Hypixel henüz güncellemedi).</p>';
  return c.lines.map((l) => {
    const waits = l.k && s.handWaits && l.k in s.handWaits;
    const body = `<span>${esc(l.t)}${waits ? ' <i>(oyuna geçince hesaplanır)</i>' : ''}</span><span class="h-${l.rc}">${esc(l.r || '')}</span>`;
    const cls = `h-line h-${l.c}`;
    return l.k ? `<button type="button" class="${cls} h-fam" data-h-hand="${esc(l.k)}" data-off="${l.off ? '' : '1'}"${waits ? ' disabled' : ''}>${body}</button>` : `<div class="${cls}" style="padding-left:${Math.min(3, l.in || 0) * 12}px">${body}</div>`;
  }).join('');
}

function histDetail(v) {
  const live = v.live && v.live.start === histView.chosen;
  const s = live ? v.live : v.sessions.find((x) => x.start === histView.chosen);
  if (!s) return '<p class="muted">Soldan bir session seç.</p>';
  const net = histNet(s, v.set);
  const auto = histFiestaMark(histFiestaAuto(s)) || 'yok';
  const missing = s.check?.missing || 0;
  const canCheck = histState === 'ok' && v.open && v.checkable === s.start;
  return `<div class="h-title"><h3>${live ? 'Şu anki session' : `${histDate(s.start)} – ${histClock(s.end)}`}</h3>${s.waits ? '<span class="tag">oyunu bekliyor</span>' : ''}</div>
    ${s.tagAsk && !s.tag ? '<p class="warn">⚠ Bu session\'a etiket koymadın.</p>' : ''}
    <div class="stats"><div class="stat"><div class="k">Kazanç</div><div class="v">${histMoney(net)}</div></div>
      <div class="stat"><div class="k">Saatlik</div><div class="v">${histMoney(histPerHour(net, s.ms), '')}</div></div>
      <div class="stat"><div class="k">Süre</div><div class="v">${histTime(s.ms)}</div></div></div>
    <div class="controls h-edit">
      <label>Yöntem etiketi <select data-h-tag>${histOption('', 'Etiketsiz', s.tag || '')}${v.tags.map((t) => histOption(`t:${t}`, t, s.tag ? `t:${s.tag}` : '')).join('')}<option value="+">+ Yeni etiket…</option></select></label>
      <label>Mining Fiesta <select data-h-fiesta>${histOption('auto', `Otomatik (${auto})`, s.fiestaHand == null ? 'auto' : '')}${histOption('1', 'Evet', s.fiestaHand === true ? '1' : '')}${histOption('0', 'Hayır', s.fiestaHand === false ? '0' : '')}</select></label>
      <button type="button" class="primary" data-h-fix${missing > 0 && !s.fixWaits ? '' : ' disabled'}>${s.fixWaits ? 'Düzelt: oyunu bekliyor' : missing > 0 ? `Düzelt: +${coins(missing)}` : 'Düzelt'}</button>
      <button type="button" class="ghost" data-h-check${canCheck ? '' : ' disabled'} title="Sadece oyun açıkken, süren ya da son biten session için.">Kontrol et</button>
      ${live ? '' : '<button type="button" class="ghost h-del" data-h-delete>Sil</button>'}
    </div>
    <h3>Ne kazandım</h3>${histEarned(s, v.set)}${histUsed(s.bd, v.set)}
    <h3>Sack kontrolü (API)</h3>${histCheck(s, v)}`;
}

function histTagEditor(v) {
  const all = v.live ? [...v.sessions, v.live] : v.sessions;
  return v.tags.map((t) => `<li><span>${esc(t)} <span class="muted small">${all.filter((s) => s.tag === t).length} session</span></span>
    <span><button type="button" class="ghost" data-h-rename="${esc(t)}">Adını değiştir</button> <button type="button" class="ghost" data-h-untag="${esc(t)}">Sil</button></span></li>`).join('')
    || '<li class="muted">Etiket yok.</li>';
}

function renderHistory() {
  if (!$('#tab-history').classList.contains('active')) return;
  const v = histNow();
  $('#histStatus').innerHTML = histStatus(v);
  $('#histBody').hidden = !v;
  $('#histEmpty').hidden = !!v;
  if (!v) return;
  // Not while a list of the page is open or a name is being typed: it would close under the user's hands.
  const el = document.activeElement;
  if (el && el.tagName === 'SELECT' && $('#histBody').contains(el) && histView.busySelect) return;

  if (histView.tag && !v.tags.includes(histView.tag)) histView.tag = null;
  const books = Object.values(histLoad().books);
  $('#histBookWrap').hidden = books.length < 2;
  $('#histBook').innerHTML = books.map((b) => histOption(b.id, `${b.game || 'Minecraft'} (${b.sessions.length} session)`, v.id)).join('');
  const tagValue = histView.tag == null ? '*' : histView.tag === '' ? '' : `t:${histView.tag}`;
  $('#histTag').innerHTML = histOption('*', 'Hepsi', tagValue) + histOption('', 'Etiketsiz', tagValue) + v.tags.map((t) => histOption(`t:${t}`, t, tagValue)).join('');
  $('#histFiesta').value = histView.fiesta;
  for (const c of document.querySelectorAll('[data-h-set]')) {
    const k = c.dataset.hSet;
    c.checked = HIST_SWITCHES.includes(k) ? !!v.set[k] : v.set.paid.includes(k);
    // A mod from before this setting would not know it.
    if (k === 'food') c.closest('label').hidden = v.set.food == null;
    if (k === 'keys') c.disabled = !v.set.paid.length;
  }

  const pass = (s) => (histView.tag == null || (s.tag || '') === histView.tag) && (!histView.fiesta || (histFiesta(s) >= 0.5) === (histView.fiesta === 'var'));
  const list = [...(v.live ? [v.live] : []), ...v.sessions].filter(pass);
  if (!list.some((s) => s.start === histView.chosen)) histView.chosen = (list.find((s) => s.tagAsk && !s.tag) || list[0])?.start ?? null;
  const total = list.reduce((t, s) => t + histNet(s, v.set), 0), ms = list.reduce((t, s) => t + s.ms, 0);
  const filtered = histView.tag != null || histView.fiesta;
  $('#histTotals').innerHTML = [[filtered ? 'Seçilenlerin kazancı' : 'Toplam kazanç', histMoney(total)], ['Saatlik', histMoney(histPerHour(total, ms), '')], ['Süre', histTime(ms)], ['Session', fmtInt(list.length)]]
    .map(([k, x]) => `<div class="stat"><div class="k">${k}</div><div class="v">${x}</div></div>`).join('');
  $('#histList').innerHTML = list.map((s) => {
    const net = histNet(s, v.set), mark = histFiestaMark(histFiesta(s)), c = s.check;
    const name = s === v.live ? `<b class="h-live">${v.running ? 'Şu anki session' : 'Şu anki (durdu)'}</b>` : `<b>${histDate(s.start)}</b>`;
    const tag = s.tag ? `<span class="tag h-tag">${esc(s.tag)}</span>` : s.tagAsk ? '<span class="tag warn">etiket yok!</span>' : '';
    return `<button type="button" class="h-item${s.start === histView.chosen ? ' on' : ''}" data-h-open="${s.start}"><span class="h-top"><span>${name}${mark ? ` <span class="tag h-fiesta">${mark}</span>` : ''} ${tag}</span>${histMoney(net)}</span>
      <span class="h-info"><span>${histTime(s.ms)} · ${histMoney(histPerHour(net, s.ms), '')}/sa</span><span class="h-${c ? c.tone : 'muted'}">${esc(c ? c.status : 'kontrol yok')}</span>${s.waits ? '<span class="warn">oyunu bekliyor</span>' : ''}</span></button>`;
  }).join('') || '<p class="muted h-none">Bu filtrede session yok.</p>';
  $('#histDetail').innerHTML = histDetail(v);
  $('#histTags').innerHTML = histTagEditor(v);
  $('#histDeleteAll').disabled = !v.sessions.length;
}

/** Trimmed, spaces squeezed, 40 letters at most (as in the mod); the saved spelling if the tag is there in another case. */
function histTagName(name, tags) {
  const n = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 40).trim();
  return tags.find((t) => t.toLowerCase() === n.toLowerCase()) || n;
}

function historyEvents() {
  const tab = $('#tab-history');
  tab.addEventListener('focusin', (ev) => { histView.busySelect = ev.target.tagName === 'SELECT'; });
  tab.addEventListener('focusout', () => { histView.busySelect = false; });
  tab.addEventListener('change', (ev) => {
    const el = ev.target, d = el.dataset, v = histNow();
    histView.busySelect = false;
    if (!v) return;
    if (el.id === 'histBook') { const h = histLoad(); h.cur = el.value; histStore(h); histView.chosen = null; renderHistory(); return; }
    if (el.id === 'histTag') { histView.tag = el.value === '*' ? null : el.value.replace(/^t:/, ''); renderHistory(); return; }
    if (el.id === 'histFiesta') { histView.fiesta = el.value; renderHistory(); return; }
    if (d.hSet) { histChange({ type: 'set', key: d.hSet, on: el.checked }); return; }
    if ('hFiesta' in d) { histChange({ type: 'fiesta', start: histView.chosen, value: el.value === 'auto' ? null : el.value === '1' }); return; }
    if ('hTag' in d) {
      let value = el.value.replace(/^t:/, '');
      if (el.value === '+') {
        value = histTagName(prompt('Yeni etiketin adı:') || '', v.tags);
        if (!value) { renderHistory(); return; }
      }
      histChange({ type: 'tag', start: histView.chosen, value: value || null });
    }
  });
  tab.addEventListener('click', (ev) => {
    const el = ev.target.closest('button');
    if (!el) return;
    const d = el.dataset, v = histNow();
    if (!v) return;
    const s = v.sessions.find((x) => x.start === histView.chosen);
    if (d.hOpen) {
      histView.chosen = Number(d.hOpen); renderHistory();
      if (matchMedia('(max-width: 860px)').matches) $('#histDetail').scrollIntoView({ behavior: 'smooth' });
    } else if ('hFix' in d) histChange({ type: 'fix', start: histView.chosen });
    else if (d.hHand) histChange({ type: 'hand', start: histView.chosen, fam: d.hHand, off: d.off === '1' });
    else if ('hCheck' in d) { el.disabled = true; histChange({ type: 'check', start: histView.chosen }); }
    else if ('hDelete' in d && s) {
      if (confirm(`${histDate(s.start)} session'ı silinsin mi? (${histTime(s.ms)}, ${coins(histNet(s, v.set))} coin) Oyundaki geçmişten ve Toplam'dan da silinir, geri alınamaz.`)) histChange({ type: 'delete', starts: [s.start] });
    } else if (el.id === 'histDeleteAll') {
      if (confirm(`Buradaki ${v.sessions.length} session'ın HEPSİ silinsin mi? Oyundaki geçmişten ve Toplam'dan da silinir, geri alınamaz. Süren session kalır.`)) histChange({ type: 'delete', starts: v.sessions.map((x) => x.start) });
    } else if (d.hRename) {
      const name = histTagName(prompt('Etiketin yeni adı:', d.hRename) || '', v.tags.filter((t) => t !== d.hRename));
      if (!name || name === d.hRename) return;
      if (v.tags.includes(name)) { alert(`'${name}' adında bir etiket zaten var.`); return; }
      if (histView.tag === d.hRename) histView.tag = name;
      histChange({ type: 'tagRename', old: d.hRename, name });
    } else if (d.hUntag) {
      if (confirm(`'${d.hUntag}' etiketi silinsin mi? Session'lar silinmez, etiketsiz kalır.`)) histChange({ type: 'tagRemove', name: d.hUntag });
    } else if (el.id === 'histTagAdd') {
      const name = histTagName(prompt('Yeni etiketin adı:') || '', v.tags);
      if (name && !v.tags.includes(name)) histChange({ type: 'tagAdd', name });
    }
  });
  syncHistory();
  setInterval(() => { if (!document.hidden) syncHistory(); }, HIST_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncHistory(); });
}

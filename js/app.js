'use strict';

// Price data is written by the "Collect prices" GitHub Action to the data branch.
// ?data=<url> overrides it (used for local testing).
const DATA_URL = new URLSearchParams(location.search).get('data')
  || 'https://raw.githubusercontent.com/MitoCet/skyblock-forge-flip/data/';
const HYPIXEL = 'https://api.hypixel.net/v2/skyblock';
const COIN = 'SKYBLOCK_COIN';
const HOTM_XP = [0, 3000, 12000, 37000, 97000, 197000, 347000, 557000, 847000, 1247000];
const SERIES = ['--series-1', '--series-2', '--series-3', '--series-4', '--series-5', '--series-6', '--series-7', '--series-8']
  .map((v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim());

// ---------- settings (localStorage) ----------
const DEFAULTS = {
  apiKey: '', username: '', profileId: '',
  apiKeySetAt: 0, apiKeyRejected: false, // when the key was entered; Hypixel said it is invalid
  apiKeyRemovedAt: 0, // when the key was cleared by hand: the mod then brings back only a newer one
  keyPair: '', // code of the pairing with the mod (keeps the key the same in both), '' = not paired
  auto: null, // { slots, qfLevel, hotmTier, profileName, fetchedAt }
  manualMode: false, slots: 2, qfLevel: 0, bzTax: 1.25,
  thinVolume: 1000, thinOrders: 5, // Bazaar items under these are marked "az işlem" (0 turns a limit off)
  oddPct: 5, // a price this many % away from its normal (median of terms without Cole) is marked "düşük/yüksek fiyat" (0 = off)
  market: 'all', sort: 'hour', hideMissing: true, hideLoss: false, showQuick: false,
  buyMode: 'instant', sellMode: 'offer', // Bazaar: instant buy | buy order, sell offer | instant sell
  compare: [], overrides: {}, range: 7,
  liveAh: false,
  npcSort: 'diff', npcOnlyNpc: false, npcOnlyFlip: false, npcView: 'all', farmSort: 'diff',
  craftMarket: 'all', craftSort: 'save', craftDeep: false, craftOnlyCheaper: false, craftHideMissing: true,
  scMarket: 'all', scSort: 'diff', scNpc: true, scOnlyCraft: false, scHideMissing: true,
  scCalcId: '', scCalcQty: 1, scCalcUnit: 'out', gemHold: {}, gemCountLow: false,
  metalOwnPlates: false, moltenForge: false, // moltenForge: Cole's perk is on (forge time −25%)
  refHold: {}, // held crafted/forged forms (Refined, Plate, key, Amalgamation…), shown apart from raw on the Mining cards
  mine: null, mineInTotal: {}, mineView: 'all', mineTotalSort: 'order', // mine: { TUNGSTEN: { raw, ench }, … }; mineTotalSort: 'order' (Varsayılan, as listed) | 'desc' | 'asc' by Kazanç (net)
  sackFetch: null, // { profile, sig, changedAt, items, fetchedAt }: the last pull from the sacks
  forging: null, // [{ id, slot, start }]: mining-route items in the forge at the last sack pull
  forgeAll: null, // every forge job at the last sack pull, for the "done" notifications
  planAllow: null, // Forge planı: item ids the suggestion may use (null = PLAN_FIRST + Glacite Amalgamation)
  forgePlan: { count: null, pick: {}, savedAt: 0 }, // Forge planı: slot count (null = free slots), slot index -> item id ('' = empty); missing = suggestion
  petSkill: 'all', petRarity: 'top', petPick: {}, // petRarity: 'top' | 'best' | tier; petPick: per-pet override
   petSort: 'xp', petHideThin: false, petHideLoss: false, petGrowth: 0, // Pet leveling tab; petGrowth: Pet Growth points
  shaftMin: {}, // Mineshaft tab: least Lapis corpses per mineshaft code (missing or -1 = not worth it)
  shaftInfo: null, // last pasted Mining Cat /shafts message: { at, rows: { CODE: { fine, mh } } }
  vgCrystals: {}, // Vanguard corpse tab: gemstone crystals already found, they leave the loot pool
  vgMod: null, // { xp, xpAt, dropAt, giftAt, … }: times of what was last taken over from the mod (pullMeterFromMod)
  vgKey: 'buy', vgGift: 0, vgOmelette: false, vgMilestone: '0', vgResource: 0, vgMeter: '', vgMeterXp: 0, vgFrom: 'mine', vgPity: 0, vgOtherXp: 0,
  forgeNotify: false, forgeNotified: {}, // notify when a forge is done; keys `${slot}:${start}` already notified
};
let S = load();
// gemHold used to hold one { tier, qty } per gemstone; now it holds an amount per tier.
for (const [t, h] of Object.entries(S.gemHold || {})) if (h && h.tier) S.gemHold[t] = { [h.tier]: h.qty || 0 };
// Route clicks on the Mining cards are no longer saved: the most profitable route is the default.
delete S.mineRoute;
// The metal tab had one amount per metal, in raw or Enchanted pieces.
if (!S.mine) {
  S.mine = {};
  for (const [id, k] of [['TUNGSTEN', 'metalTungsten'], ['UMBER', 'metalUmber']]) {
    if (S[k]) S.mine[id] = { [S.metalUnit === 'raw' ? 'raw' : 'ench']: S[k] };
  }
}
function load() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('forgeflip') || '{}') }; }
  catch { return { ...DEFAULTS }; }
}
function save() {
  syncStamp(); // js/sync.js: remembers when each setting was changed
  try { localStorage.setItem('forgeflip', JSON.stringify(S)); } catch { /* private mode */ }
}
function effective() {
  const a = !S.manualMode && S.auto;
  return { slots: a ? a.slots : S.slots, qfLevel: a ? a.qfLevel : S.qfLevel };
}
// ---------- view state (survives a page refresh) ----------
// The open tab lives in the URL hash (#mine), so a refresh or a shared link opens the same tab.
// Scroll position, search boxes, open rows and the open detail window are kept in sessionStorage:
// they come back on refresh but a new visit starts clean.
const TABS = ['best', 'compare', 'npc', 'craft', 'sellcraft', 'mine', 'plan', 'pets', 'shaft', 'vanguard', 'history', 'settings'];
const SEARCHES = ['search', 'npcSearch', 'craftSearch', 'scSearch'];
let V = { scroll: {}, search: {}, craftOpen: null, scOpen: null, detail: null };
try { V = { ...V, ...JSON.parse(sessionStorage.getItem('forgeflip-view') || '{}') }; } catch { /* blocked */ }
function saveView() {
  try { sessionStorage.setItem('forgeflip-view', JSON.stringify(V)); } catch { /* blocked */ }
}
const tabFromHash = () => (TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'best');
const activeTab = () => document.querySelector('.tab.active')?.dataset.tab || 'best';
// The browser would restore scroll before the tables are filled; it is done by hand after loading.
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

const QUICK_SECONDS = 600; // forges shorter than this are capped by market demand, not time
const qfPercent = (lvl) => (lvl <= 0 ? 0 : lvl >= 20 ? 30 : 10 + lvl * 0.5);
// Cole's Molten Forge perk (mayor or minister): forge time −25%, added to Quick Forge (Mito, 2026-11-15:
// a switch in the settings, off by default). The 25% and the additive stacking are from Hypixel's perk
// text "Decrease the time it takes to forge items by 25%" as read by open-source forge tools.
const MOLTEN_FORGE = 25;
const forgeCut = (lvl) => qfPercent(lvl) + (S.moltenForge ? MOLTEN_FORGE : 0);

// ---------- formatting ----------
const $ = (s) => document.querySelector(s);
function coins(v) {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v), sign = v < 0 ? '-' : '';
  if (a >= 1e9) return sign + (a / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return sign + (a / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return sign + (a / 1e3).toFixed(1) + 'k';
  return sign + a.toFixed(a < 10 ? 1 : 0);
}
function duration(sec) {
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.round((sec % 3600) / 60);
  if (sec < 60) return `${Math.round(sec)}sn`;
  if (d) return h ? `${d}g ${h}s` : `${d}g`;
  if (h) return m ? `${h}s ${m}dk` : `${h}s`;
  return `${m}dk`;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Mineshaft: worth mining? ----------
// Every gemstone Glacite Mineshaft type on the wiki (only gemstones, Mito 2026-12-04; metal, Vanguard
// and Littlefoot's Den shafts are never worth it to the mod) (hypixelskyblock.minecraft.wiki/w/Glacite_Mineshafts): key (the
// first part of the scoreboard code), name, group, and the variant codes it covers. Mito sets per type
// (not per variant, Mito 2026-12-04) the least Lapis corpses that make it worth mining (default: never);
// the mod reads the code and the Lapis corpses on entering and says "Kazmaya değer / değmez".
const SHAFTS = [
  ['JADE', 'Jade', 'Gemstone', 'JADE_1'], ['AMBE', 'Amber', 'Gemstone', 'AMBE_1'], ['TOPA', 'Topaz', 'Gemstone', 'TOPA_1'],
  ['SAPP', 'Sapphire', 'Gemstone', 'SAPP_1'], ['AMET', 'Amethyst', 'Gemstone', 'AMET_1'],
  ['JASP', 'Jasper', 'Gemstone', 'JASP_1, JASP_C (Crystal)'], ['RUBY', 'Ruby', 'Gemstone', 'RUBY_1, RUBY_2, RUBY_C (Crystal)'],
  ['OPAL', 'Opal', 'Gemstone', 'OPAL_1, OPAL_C (Crystal)'], ['ONYX', 'Onyx', 'Gemstone', 'ONYX_1, ONYX_2, ONYX_C (Crystal)'],
  ['PERI', 'Peridot', 'Gemstone', 'PERI_1, PERI_2, PERI_C (Crystal)'], ['CITR', 'Citrine', 'Gemstone', 'CITR_1, CITR_2, CITR_C (Crystal)'],
  ['AQUA', 'Aquamarine', 'Gemstone', 'AQUA_1, AQUA_2, AQUA_C (Crystal)'],
];
const SHAFT_NEVER = -1;
const MOD_PORT = 47231; // same as MineshaftServer.PORT in the mod

/** Has the browser let this site reach the game on this computer: granted / prompt / denied, null = it has no such permission. */
async function modAccess() {
  for (const name of ['loopback-network', 'local-network-access']) {
    try { return (await navigator.permissions.query({ name })).state; } catch { /* not known here: try the older name */ }
  }
  return null;
}
/** What to do when the browser keeps this site from the game; '' = the browser is not the reason. */
async function modAccessHint() {
  const state = await modAccess();
  if (state === 'prompt') return 'Adres çubuğunun altındaki soruda <b>kararımı hatırla</b> kutusunu işaretleyip <b>İzin ver</b>\'e bas; kutu işaretlenmezse izin bir süre sonra biter.';
  if (state === 'denied') return 'Adres çubuğunun solundaki izin simgesinden bu sitenin <b>bu cihazdaki uygulamalara</b> erişim engelini kaldır, sonra sayfayı yenile.';
  return '';
}
let modQueue = Promise.resolve();
/**
 * POST to the mod's listener. One at a time: Firefox (153+) asks before a site may reach this computer, and with two
 * requests at once only the last one hears the answer (bug 2033408). While the browser asks, a request waits for the
 * answer instead of giving up after 4 s, which would take the question away again.
 */
function modFetch(path, body) {
  const call = modQueue.then(async () => {
    const asking = (await modAccess()) === 'prompt';
    const res = await fetch(`http://127.0.0.1:${MOD_PORT}/${path}`, {
      method: 'POST', body, headers: { 'Content-Type': 'text/plain' }, cache: 'no-store', signal: AbortSignal.timeout(asking ? 60_000 : 4000),
    });
    return { ok: res.ok, text: await res.text() };
  });
  modQueue = call.catch(() => {});
  return call;
}
const shaftMin = (code) => (Number.isInteger(S.shaftMin?.[code]) ? S.shaftMin[code] : SHAFT_NEVER);
const shaftOptions = (v) => [[SHAFT_NEVER, 'Değmez'], [0, 'En az 0'], [1, 'En az 1'], [2, 'En az 2'], [3, 'En az 3'], [4, 'En az 4'],
  ...(v > 4 ? [[v, `En az ${v}`]] : [])]
  .map(([n, t]) => `<option value="${n}"${n === v ? ' selected' : ''}>${t}</option>`).join('');

function renderShaft() {
  const t = $('#shaftTable');
  if (!t) return;
  const info = S.shaftInfo?.rows || {};
  let rows = '';
  for (const [code, name, , variants] of SHAFTS) {
    const v = shaftMin(code), i = info[code];
    const cat = i ? `${i.fine != null ? `${fmtInt(i.fine)} Fine/shaft` : ''}${i.fine != null && i.mh != null ? ' · ' : ''}${i.mh != null ? `${i.mh}M/sa` : ''}` : '';
    rows += `<tr${v === SHAFT_NEVER ? ' class="muted"' : ''}><td>${esc(name)}</td><td class="small muted">${esc(variants)}</td>`
      + `<td><select data-shaft="${code}">${shaftOptions(v)}</select></td><td class="small">${esc(cat)}</td></tr>`;
  }
  const set = SHAFTS.filter(([c]) => shaftMin(c) !== SHAFT_NEVER).length;
  const at = S.shaftInfo?.at ? ` Mining Cat değerleri: ${new Date(S.shaftInfo.at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}.` : '';
  t.innerHTML = `<thead><tr><th>Gemstone</th><th>Mineshaft'ler (oyundaki kod)</th><th>En az Lapis corpse</th><th>Mining Cat</th></tr></thead><tbody>${rows}</tbody>`
    + `<tfoot><tr><td colspan="4" class="muted small">${set} / ${SHAFTS.length} gemstone kazmaya değer olarak ayarlı.${at}</td></tr></tfoot>`;
}

// Reads the Mining Cat Discord bot's /shafts message, copied whole (Mito 2026-12-17). Line shapes:
//   "1. Jasper 2L+ · 314 Fine/shaft (63.6M/h at 2L)"  -> worth from 2 Lapis corpses
//   "Jade · even at 4L: 434 Fine/shaft (61.0M/h)"      -> under "Not Worth Mining": never worth it
// Emoji, bold markers and Discord's ":emoji:" text are ignored; a gemstone not in the message keeps its value.
function parseShaftMessage(text) {
  const names = SHAFTS.map(([code, name]) => [code, new RegExp(`\\b${name}\\b`, 'i')]);
  const found = {};
  let notWorth = false;
  // Put each gemstone and each section title on its own line, in case the copy lost the line breaks.
  const gemAlt = SHAFTS.map(([, name]) => name).join('|');
  const lines = String(text).replace(/:[a-z0-9_]+:/gi, ' ')
    .replace(new RegExp(`(Not\\s+Worth\\s+Mining|(?<!Not\\s+)Worth\\s+Mining|\\b(?:${gemAlt})\\b)`, 'g'), '\n$1')
    .split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.replace(/[*_`~|]/g, '').trim();
    if (!line) continue;
    if (/not\s+worth\s+mining/i.test(line)) { notWorth = true; continue; }
    if (/^worth\s+mining/i.test(line)) { notWorth = false; continue; }
    const hit = names.find(([, re]) => re.test(line));
    if (!hit) continue;
    const code = hit[0];
    if (found[code]) continue; // first line naming the gemstone wins
    const fine = line.match(/([\d.,]+)\s*Fine\s*\/\s*shaft/i);
    const mh = line.match(/([\d.,]+)\s*M\s*\/\s*h/i);
    const lapis = line.match(/\b(\d+)\s*L\+?(?![a-z])/i);
    let min;
    if (notWorth || /even\s+at/i.test(line)) min = SHAFT_NEVER;
    else if (lapis) min = Number(lapis[1]);
    else continue;
    found[code] = {
      min,
      fine: fine ? Number(fine[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.')) : null,
      mh: mh ? mh[1].replace('.', ',') : null,
    };
  }
  return found;
}

// What the mod reads (Mineshaft.parse): a header line, then TYPE=n (-1 = never); RUBY covers RUBY_1/_2/_C.
const shaftText = () => ['MPC-MINESHAFT 1', ...SHAFTS.map(([c]) => `${c}=${shaftMin(c)}`)].join('\n');

function shaftEvents() {
  const status = (html) => { $('#shaftStatus').innerHTML = html; };
  $('#tab-shaft').addEventListener('change', (ev) => {
    const el = ev.target;
    if (el.dataset.shaft) {
      S.shaftMin = { ...S.shaftMin, [el.dataset.shaft]: Number(el.value) };
    } else if (el.id === 'shaftAll') {
      if (el.value === '') return;
      const n = Number(el.value);
      S.shaftMin = Object.fromEntries(SHAFTS.map(([c]) => [c, n]));
      el.value = '';
    } else return;
    save(); renderShaft();
    status('<span class="muted">Değişti; moda geçmesi için Moda gönder\'e bas.</span>');
  });
  $('#shaftReset').addEventListener('click', () => {
    S.shaftMin = {}; save(); renderShaft();
    status('<span class="muted">Hepsi Değmez yapıldı; moda geçmesi için Moda gönder\'e bas.</span>');
  });
  $('#shaftCopy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(shaftText());
      status('<b class="pos">✓ Kopyalandı.</b> Oyunda <b>/kazanc mineshaft yukle</b> yaz.');
    } catch {
      status('Panoya kopyalanamadı (tarayıcı izin vermedi). Sayfayı yenileyip tekrar dene.');
    }
  });
  // Sends the current settings to the mod; quiet = called after a paste (no error box when the game is closed).
  const sendToMod = async (quiet, prefix = '') => {
    if (!quiet) status('<span class="muted">Gönderiliyor…</span>');
    try {
      // text/plain keeps it a simple request (no preflight); the mod answers only this site.
      const { ok, text } = await modFetch('mineshaft', shaftText());
      if (!ok) throw new Error(text);
      status(`${prefix}<b class="pos">✓ Moda gönderildi.</b> Oyunda sohbette 'Mineshaft ayarı siteden geldi' yazar.`);
    } catch (e) {
      if (quiet) { status(`${prefix}<span class="muted">Moda gönderilemedi (oyun kapalı olabilir); oyun açıkken <b>Moda gönder</b>'e bas.</span>`); return; }
      status(`<b class="neg">Moda ulaşılamadı.</b> Oyun açık mı, mod güncel mi (Mineshaft özelliği olan sürüm)? Olmazsa <b>Mod için kopyala</b> + oyunda <b>/kazanc mineshaft yukle</b>.${e?.message && !/fetch|abort|timed? ?out|NetworkError/i.test(e.message) ? ` <span class="muted">(${esc(e.message)})</span>` : ''}`);
    }
  };
  $('#shaftSend').addEventListener('click', () => sendToMod(false));

  const applyPaste = (text) => {
    const info = $('#shaftPasteInfo');
    const found = parseShaftMessage(text);
    const codes = Object.keys(found);
    if (!codes.length) {
      info.innerHTML = '<b class="neg">Mesajda gemstone satırı bulunamadı.</b> Mining Cat /shafts mesajının tamamını kopyaladığından emin ol.';
      return;
    }
    const changed = [];
    for (const [code, name] of SHAFTS) {
      if (!found[code] || found[code].min === shaftMin(code)) continue;
      const word = (n) => (n === SHAFT_NEVER ? 'Değmez' : `En az ${n}`);
      changed.push(`${name} ${word(shaftMin(code))} → ${word(found[code].min)}`);
    }
    S.shaftMin = { ...S.shaftMin, ...Object.fromEntries(codes.map((c) => [c, found[c].min])) };
    S.shaftInfo = { at: Date.now(), rows: Object.fromEntries(codes.map((c) => [c, { fine: found[c].fine, mh: found[c].mh }])) };
    save(); renderShaft();
    const missing = SHAFTS.filter(([c]) => !found[c]).map(([, n]) => n);
    info.innerHTML = `<b class="pos">✓ ${codes.length} gemstone okundu.</b> `
      + (changed.length ? `Değişen: ${esc(changed.join(', '))}.` : 'Hiçbiri değişmedi.')
      + (missing.length ? ` <span class="neg">Mesajda yok, eski değer kaldı: ${esc(missing.join(', '))}.</span>` : '');
    $('#shaftPaste').value = '';
    sendToMod(true);
  };
  $('#shaftPaste').addEventListener('paste', (ev) => {
    const text = ev.clipboardData?.getData('text');
    if (!text) return;
    ev.preventDefault();
    applyPaste(text);
  });
  $('#shaftPasteBtn').addEventListener('click', async () => {
    try {
      applyPaste(await navigator.clipboard.readText());
    } catch {
      $('#shaftPasteInfo').innerHTML = 'Tarayıcı panoyu okumaya izin vermedi; kutuya tıklayıp Ctrl+V yap.';
    }
  });
  renderShaft();
}

const safeName = (id) => id.replace(/[^A-Za-z0-9_-]/g, '-');

// ---------- data ----------
let recipes = [], names = {}, latest = null, norm = null;
const histCache = new Map();

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}
async function loadData() {
  const [r, l] = await Promise.all([getJson(DATA_URL + 'recipes.json'), getJson(DATA_URL + 'latest.json')]);
  recipes = r.recipes; names = r.names; latest = l;
  norm = await getJson(DATA_URL + 'norm.json').catch(() => null);
}
function priceHistory(id) {
  if (!histCache.has(id)) {
    histCache.set(id, getJson(`${DATA_URL}history/${safeName(id)}.json`).catch(() => null));
  }
  return histCache.get(id);
}
const nameOf = (id) => names[id] || id;

// Crystals (e.g. Ruby Crystal for Perfect gems) can't be traded, so with no
// market price they count as free instead of blocking the profit.
const isFreeCrystal = (id) => /_CRYSTAL$/.test(id);
// Gemstones: ROUGH_RUBY_GEM … PERFECT_RUBY_GEM. `tier` limits to one quality.
const isGem = (id, tier = '(ROUGH|FLAWED|FINE|FLAWLESS|PERFECT)') => new RegExp(`^${tier}_[A-Z]+_GEM$`).test(id);

// Coins for instantly buying `qty` by walking the sell orders ([price, amount]); past the last known one, its price.
function walkAsks(asks, ask, qty) {
  let left = qty, total = 0;
  for (const [price, amount] of asks || []) {
    const take = Math.min(left, amount);
    total += take * price; left -= take;
    if (left <= 0) break;
  }
  if (left > 0) total += left * (asks?.length ? asks[asks.length - 1][0] : ask);
  return total;
}

// Price to buy `qty` of an input: a buy order just above the best one, or an
// instant buy that walks the Bazaar sell orders.
function buyCost(id, qty) {
  if (id === COIN) return { total: qty, unit: 1, src: 'coin' };
  if (S.overrides[id] != null) return { total: S.overrides[id] * qty, unit: S.overrides[id], src: 'manual' };
  const b = latest.bazaar[id];
  if (b && S.buyMode === 'order' && b.bid) {
    const unit = b.bid + 0.1;
    return { total: unit * qty, unit, src: 'bazaar-order' };
  }
  if (b && b.ask) {
    const total = walkAsks(b.asks, b.ask, qty);
    return { total, unit: total / qty, src: 'bazaar' };
  }
  const a = latest.ah[id];
  if (a) return { total: a.lbin * qty, unit: a.lbin, src: 'ah' };
  if (isFreeCrystal(id)) return { total: 0, unit: 0, src: 'free' };
  return { total: null, unit: null, src: 'missing' };
}

function ahFee(price) {
  const listing = price < 1e7 ? 0.01 : price < 1e8 ? 0.02 : 0.025;
  const claim = price > 1e6 ? 0.01 : 0;
  return price * (listing + claim);
}

// Bazaar unit sale price: a sell offer undercuts the lowest sell order by 0.1,
// an instant sell fills the highest buy order.
const bzSellUnit = (ask, bid) => (S.sellMode === 'instant' ? bid ?? (ask != null ? ask - 0.1 : null) : ask != null ? ask - 0.1 : bid);
const bzBuyUnit = (ask, bid) => (S.buyMode === 'order' && bid != null ? bid + 0.1 : ask);

// Net coins from selling one forge result on the Bazaar or at AH lowest BIN.
function saleValue(id, count) {
  return withNpc(id, saleValueMarket(id, count), count);
}
function saleValueMarket(id, count) {
  const b = latest.bazaar[id];
  const manual = S.overrides[id];
  if (b && (b.ask || b.bid || manual != null)) {
    const unit = manual ?? bzSellUnit(b.ask, b.bid);
    return {
      market: 'bazaar', unit, net: unit * count * (1 - S.bzTax / 100),
      // Sell offers are filled by instant buyers; instant sells need buy orders.
      demand: S.sellMode === 'instant' ? b.sellWeek : b.buyWeek,
      src: manual != null ? 'manual' : S.sellMode === 'instant' ? 'bazaar-instant' : 'bazaar',
    };
  }
  const a = latest.ah[id];
  if (a || manual != null) {
    const unit = manual ?? a.lbin;
    const gross = unit * count;
    return { market: 'ah', unit, net: gross - ahFee(gross), demand: a ? a.n : null, src: manual != null ? 'manual' : 'ah' };
  }
  return { market: 'unknown', unit: null, net: null, demand: null, src: 'missing' };
}

// NPC sell price as one more way to sell (Mito, 2026-12-03: compared like every other method). NPC
// sales are untaxed. Mining cards get their own 'NPC'ye sat' route rows (metalRoutes); single-price
// tables (forge, gemstone tiers, craft or sell) use withNpc: when the NPC pays more than the Bazaar/AH
// net, that price is used and the sale gets npc: true (market stays the Bazaar/AH one, so market filters
// and charts keep working). Off with the 'NPC'ye satmayı da hesaba kat' setting; a hand-typed price is
// never replaced.
const npcUnit = (id) => (S.scNpc && S.overrides[id] == null ? npcData?.npc?.[id] ?? null : null);
function withNpc(id, sale, count = 1) {
  const npc = npcUnit(id);
  if (npc == null || (sale.net != null && npc * count <= sale.net)) return sale;
  return { ...sale, unit: npc, net: npc * count, demand: null, src: 'npc', npc: true, marketNet: sale.net };
}
// Where a sale goes, for labels.
const saleWhere = (s) => (s.npc ? 'NPC' : s.market === 'bazaar' ? 'Bazaar' : s.market === 'ah' ? 'AH' : '?');

// ---------- thin Bazaar markets ----------
// A few orders or little weekly volume make a price easy to skew (one high sell offer
// can inflate a profit), so such items get an "az işlem" tag. Nothing is hidden.
// Hypixel's quick_status: buyMovingWeek / buyOrders are the instant-buy side (sell offers),
// sellMovingWeek / sellOrders the instant-sell side (buy orders).
function bzStats(id) {
  const l = latest?.bazaar?.[id];
  const m = market?.bz?.[id];
  if (!l && !m) return null;
  return {
    buyWeek: l?.buyWeek ?? m?.[2] ?? 0,
    sellWeek: l?.sellWeek ?? m?.[3] ?? 0,
    offers: l?.buyOrders ?? m?.[4] ?? null,
    orders: l?.sellOrders ?? m?.[5] ?? null,
    asks: l?.asks || null,
  };
}
const fmtInt = (n) => (n == null ? 'bilinmiyor' : Math.round(n).toLocaleString('tr-TR'));
function thinInfo(id) {
  const s = bzStats(id);
  if (!s) return null;
  const instant = S.sellMode === 'instant';
  const vol = instant ? s.sellWeek : s.buyWeek;
  const n = instant ? s.orders : s.offers;
  const volName = instant ? 'haftalık anında satış' : 'haftalık anında alım';
  const nName = instant ? 'buy order sayısı' : 'sell offer sayısı';
  const why = [];
  if (S.thinVolume > 0 && vol < S.thinVolume) why.push(`${volName} ${fmtInt(vol)} < sınır ${fmtInt(S.thinVolume)}`);
  if (S.thinOrders > 0 && n != null && n < S.thinOrders) why.push(`${nName} ${fmtInt(n)} < sınır ${fmtInt(S.thinOrders)}`);
  if (!why.length) return null;
  const lines = [
    `Neden: ${why.join('; ')}.`,
    `Sell offer: ${fmtInt(s.offers)} · Buy order: ${fmtInt(s.orders)}`,
    `Haftalık anında alım (buyMovingWeek): ${fmtInt(s.buyWeek)}`,
    `Haftalık anında satış (sellMovingWeek): ${fmtInt(s.sellWeek)}`,
  ];
  if (!instant && s.asks?.length) {
    lines.push(`En ucuz sell offerlar: ${s.asks.slice(0, 3).map(([p, a]) => `${coins(p)} ×${fmtInt(a)}`).join(', ')}`);
  }
  if (s.offers == null) lines.push('Order sayıları fiyat toplayıcının bir sonraki çalışmasından sonra görünecek.');
  lines.push(`Sınırlar: haftalık ${fmtInt(S.thinVolume)} adet, ${fmtInt(S.thinOrders)} order (Profil ve ayarlar).`,
    instant ? 'Anında satışta buy orderlara satıyorsun; hacim anında satış tarafından.' : 'Sell offer ile satışta alıcılar anında alımla gelir; hacim anında alım tarafından.');
  return lines.join('\n');
}
// ---------- unusual prices ----------
// The collector writes norm.json: each item's normal price, the median of past terms without
// Cole as mayor or minister (Cole lowers mining prices), else of the last 30 days.
// A current price far from it (a crash, a manipulated sell offer…) gets a
// "düşük fiyat" / "yüksek fiyat" tag, so a profit built on it isn't trusted blindly.
// `buy`: the price is paid for an input (buy mode decides the side), else it is a sale.
const ODD_AH_PCT = 25; // one cheap or dear listing moves the lowest BIN, so small gaps mean nothing there
function oddInfo(id, buy = false) {
  if (!norm || !(S.oddPct > 0) || S.overrides?.[id] != null) return null;
  const l = latest?.bazaar?.[id], m = market?.bz?.[id];
  let cur, base, side, basis, limit = S.oddPct, listings = null;
  if (norm.bz?.[id] && (l || m)) {
    const ask = l?.ask ?? m?.[0], bid = l?.bid ?? m?.[1];
    const useAsk = buy ? S.buyMode === 'instant' : S.sellMode !== 'instant';
    cur = useAsk ? ask : bid;
    base = norm.bz[id][useAsk ? 0 : 1];
    side = useAsk ? 'anında alım / sell offer fiyatı' : 'anında satış / buy order fiyatı';
    basis = norm.bzBasis?.[id];
  } else if (norm.ah?.[id]) {
    cur = latest?.ah?.[id]?.lbin ?? market?.ah?.[id]?.[0];
    base = norm.ah[id];
    side = 'AH lowest BIN';
    basis = norm.ahBasis?.[id];
    limit = Math.max(limit, ODD_AH_PCT);
    listings = latest?.ah?.[id]?.n ?? market?.ah?.[id]?.[1];
  }
  if (!(cur > 0) || !(base > 0)) return null;
  const pct = (cur / base - 1) * 100;
  if (Math.abs(pct) < limit) return null;
  const low = pct < 0;
  const tip = [
    `Şu anki ${side}: ${coins(cur)}`,
    `Normal fiyat: ${coins(base)}`,
    ...(listings != null ? [`AH'de şu an ${listings} ilan var.`] : []),
    `Neye göre: ${norm.basis?.[basis] || `son ${norm.days || 30} gün`}${norm.bzTerms?.[id] && basis != null && basis < norm.basis.length - 1 ? ` (${norm.bzTerms[id]} dönem)` : ''}`,
    ...(norm.mayor ? [`Şu an: Mayor ${norm.mayor}${norm.minister ? `, minister ${norm.minister}` : ''}`
      + (norm.mayor === 'Cole' || norm.minister === 'Cole' ? " (Cole varken mining fiyatları genelde düşük olur)" : '')] : []),
    `Fark: ${low ? '−' : '+'}%${Math.abs(pct).toFixed(0)} (sınır %${limit}, Profil ve ayarlar).`,
    low ? (buy ? 'Almak için iyi an olabilir; ama fiyat yeni bir seviyeye inmiş de olabilir.' : 'Şimdi satmak normalden az getirir; kâr olduğundan düşük görünüyor olabilir.')
      : (buy ? 'Almak normalden pahalı; maliyet olduğundan yüksek görünüyor olabilir.' : 'Kâr bu yüksek fiyata dayanıyor olabilir; fiyat kısa sürede normale dönebilir.'),
  ].join('\n');
  return { low, tip };
}
function oddTag(id, buy = false) {
  const o = oddInfo(id, buy);
  return o ? ` <span class="tag thin ${o.low ? 'odd-low' : 'odd-high'}" tabindex="0" title="${esc(o.tip)}" data-tip="${esc(o.tip)}">${o.low ? '▼ düşük fiyat' : '▲ yüksek fiyat'}</span>` : '';
}
// The tags shown next to a Bazaar item ("az işlem", unusual price); tap or hover shows why.
function thinTag(id, buy = false) {
  const tip = thinInfo(id);
  return (tip ? ` <span class="tag thin" tabindex="0" title="${esc(tip)}" data-tip="${esc(tip)}">⚠ az işlem</span>` : '') + oddTag(id, buy);
}

// Cheapest way to get `qty` of a forge input (Mito, 2027-01-01): bought, or crafted when that is cheaper or
// it is not sold at all (Speckled Belt). Like "Alt tarifleri de hesaba kat" on the craft tab, but for the
// real amount: whole crafts, and order depth where it is known. Needs loadExtra(); until then it is bought.
function buyOrCraft(id, qty, stack = []) {
  let buy = buyCost(id, qty);
  if (buy.total == null && market) {
    const { unit, src } = marketBuy(id);
    const total = unit == null ? null : src === 'bazaar' ? walkAsks(latest.craftAsks?.[id], unit, qty) : unit * qty;
    buy = { total, unit: total == null ? null : total / qty, src };
  }
  if (['coin', 'manual', 'free'].includes(buy.src) || stack.includes(id)) return buy;
  let best = buy;
  for (const c of craftsBy.get(id) || []) {
    const times = Math.ceil(qty / c.count);
    const inputs = [];
    let total = 0;
    for (const i of c.inputs) {
      const count = i.count * times;
      const got = buyOrCraft(i.id, count, [...stack, id]);
      if (got.total == null) { total = null; break; }
      total += got.total;
      inputs.push({ id: i.id, count, ...got });
    }
    if (total != null && (best.total == null || total < best.total)) best = { total, unit: total / qty, src: 'craft', craft: inputs };
  }
  return best;
}
// The bought items a crafted input comes down to.
const craftLeaves = (i) => (i.src === 'craft' ? i.craft.flatMap(craftLeaves) : [i]);

function evaluate(r) {
  const { qfLevel } = effective();
  const time = r.duration * (1 - forgeCut(qfLevel) / 100);
  const inputs = r.inputs.map((i) => ({ ...i, ...buyOrCraft(i.id, i.count) }));
  const missing = inputs.some((i) => i.total == null);
  const cost = missing ? null : inputs.reduce((s, i) => s + i.total, 0);
  const sale = saleValue(r.id, r.count);
  const ok = !missing && sale.net != null;
  const profit = ok ? sale.net - cost : null;
  return {
    r, id: r.id, name: nameOf(r.id), inputs, cost, sale, time, profit,
    perHour: ok ? profit / (time / 3600) : null,
    margin: ok && cost > 0 ? (profit / cost) * 100 : null,
    missing: !ok,
  };
}

// ---------- best table ----------
const demandText = (e) => (e.sale.demand == null ? '—'
  : e.sale.market === 'ah' ? `${e.sale.demand} ilan` : `${coins(e.sale.demand)}/hf`);

function rows() {
  const q = $('#search').value.trim().toLowerCase();
  let list = recipes.map(evaluate);
  if (S.market !== 'all') list = list.filter((e) => e.sale.market === S.market);
  if (S.hideMissing) list = list.filter((e) => !e.missing);
  if (S.sort === 'hour' && !S.showQuick) list = list.filter((e) => e.time >= QUICK_SECONDS);
  if (S.hideLoss) list = list.filter((e) => e.profit == null || e.profit > 0);
  if (q) list = list.filter((e) => e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q));
  const key = { hour: 'perHour', item: 'profit', margin: 'margin', cost: 'cost', time: 'time' }[S.sort];
  const dir = S.sort === 'time' || S.sort === 'cost' ? 1 : -1;
  list.sort((a, b) => {
    if (a[key] == null) return 1;
    if (b[key] == null) return -1;
    return dir * (a[key] - b[key]);
  });
  return list;
}

function renderBest() {
  const tbody = $('#bestTable tbody');
  const list = rows();
  tbody.innerHTML = list.map((e) => {
    const cls = e.profit == null ? '' : e.profit >= 0 ? 'pos' : 'neg';
    const checked = S.compare.includes(e.id) ? 'checked' : '';
    const market = saleWhere(e.sale);
    const demand = demandText(e);
    const quick = e.time < QUICK_SECONDS ? ' <span class="tag" title="Çok kısa forge süresi: saatlik kâr ancak bu kadar alıcı bulursan gerçekleşir.">kısa</span>' : '';
    const manual = e.sale.src === 'manual' || e.inputs.some((i) => i.src === 'manual') ? ' <span class="tag">elle</span>' : '';
    const crafted = e.inputs.filter((i) => i.src === 'craft').map((i) => nameOf(i.id));
    const craft = crafted.length ? ` <span class="tag" title="Craftlamak daha ucuz: ${esc(crafted.join(', '))}. Ayrıntı için satıra tıkla.">craft</span>` : '';
    return `<tr data-id="${esc(e.id)}">
      <td><input type="checkbox" class="cmp" ${checked} aria-label="Karşılaştırmaya ekle"></td>
      <td>${esc(e.name)}${e.r.count > 1 ? ` <span class="muted">×${e.r.count}</span>` : ''}${manual}${craft}${quick}${e.sale.npc ? '' : thinTag(e.id)}</td>
      <td><span class="tag">${market}</span></td>
      <td class="num">${coins(e.cost)}</td>
      <td class="num">${coins(e.sale.net)}</td>
      <td class="num ${cls}">${coins(e.profit)}</td>
      <td class="num">${duration(e.time)}</td>
      <td class="num ${cls}">${coins(e.perHour)}</td>
      <td class="num">${demand}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="9" class="muted">Filtrelere uyan item yok.</td></tr>';
}

// ---------- history helpers ----------
// Unit price series. Bazaar points are [ts, ask, bid]; AH points are [ts, lowestBin, listings].
// `pick` turns a Bazaar (ask, bid) pair into the price wanted.
function priceSeries(h, pick = (ask) => ask) {
  if (!h) return [];
  return h.points
    .map((p) => [p[0], h.market === 'bazaar' ? pick(p[1], p[2]) : p[1]])
    .filter((p) => p[1] != null);
}

// Profit-per-item over time, from snapshots that every ingredient shares.
async function profitSeries(r) {
  // An input that is crafted now is followed through what it is crafted from. Most of those have no price
  // history of their own; they count at today's price.
  const parts = evaluate(r).inputs.flatMap(craftLeaves);
  const crafted = new Set(parts.filter((i) => !r.inputs.some((x) => x.id === i.id)).map((i) => i.id));
  const ids = [...new Set([r.id, ...parts.filter((i) => i.id !== COIN).map((i) => i.id)])];
  const hs = await Promise.all(ids.map(priceHistory));
  if (hs.some((h, k) => !h && !crafted.has(ids[k]))) return [];
  const maps = hs.map((h) => new Map(priceSeries(h, bzBuyUnit)));
  const out = [];
  for (const [ts, outPrice] of priceSeries(hs[0], bzSellUnit)) {
    let cost = 0, ok = true;
    parts.forEach((inp) => {
      if (inp.id === COIN) { cost += inp.count; return; }
      const p = S.overrides[inp.id] ?? maps[ids.indexOf(inp.id)].get(ts) ?? (crafted.has(inp.id) ? inp.unit : null);
      if (p == null) ok = false; else cost += p * inp.count;
    });
    if (!ok) continue;
    const unit = S.overrides[r.id] ?? outPrice;
    const net = hs[0].market === 'bazaar'
      ? unit * r.count * (1 - S.bzTax / 100)
      : unit * r.count - ahFee(unit * r.count);
    const npc = npcUnit(r.id); // NPC pays more: that sale (same as the table)
    out.push([ts, Math.max(net, npc == null ? -Infinity : npc * r.count) - cost]);
  }
  return out;
}

const charts = {};
const GAP_MS = 45 * 60 * 1000;
function drawChart(key, canvas, datasets, rangeDays, gapMs = GAP_MS) {
  charts[key]?.destroy();
  const since = Date.now() / 1000 - rangeDays * 86400;
  const ds = datasets.map((d, i) => ({
    label: d.label,
    data: d.points.filter((p) => p[0] >= since).map((p) => ({ x: p[0] * 1000, y: p[1] })),
    borderColor: SERIES[i % SERIES.length],
    backgroundColor: SERIES[i % SERIES.length],
    borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.15,
    // Snapshots are 15 minutes apart; a longer stretch means missing data, drawn dashed.
    segment: { borderDash: (c) => (c.p1.parsed.x - c.p0.parsed.x > gapMs ? [4, 4] : undefined) },
  }));
  const xs = ds.flatMap((d) => d.data.map((p) => p.x));
  const fmtTime = (ms) => new Date(ms).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  charts[key] = new Chart(canvas, {
    type: 'line',
    data: { datasets: ds },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, parsing: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: ds.length > 1, labels: { color: '#c3c2b7', boxWidth: 12, boxHeight: 2 } },
        tooltip: { callbacks: { title: (it) => fmtTime(it[0].parsed.x), label: (it) => `${it.dataset.label}: ${coins(it.parsed.y)}` } },
      },
      scales: {
        // Axis spans the data only, so it never runs past the latest snapshot.
        x: { type: 'linear', min: xs.length ? Math.min(...xs) : undefined, max: xs.length ? Math.max(...xs) : undefined, ticks: { color: '#8f8e86', maxTicksLimit: 7, callback: (v) => fmtTime(v) }, grid: { color: '#2a2a27' } },
        y: { ticks: { color: '#8f8e86', callback: (v) => coins(v) }, grid: { color: '#2a2a27' } },
      },
    },
  });
  return ds.reduce((n, d) => n + d.data.length, 0);
}

function rangeButtons(el, onChange) {
  el.innerHTML = [[1, '1 gün'], [7, '7 gün'], [30, '30 gün']]
    .map(([d, t]) => `<button data-days="${d}" class="${S.range === d ? 'active' : ''}">${t}</button>`).join('');
  el.onclick = (ev) => {
    const d = Number(ev.target.dataset.days);
    if (!d) return;
    S.range = d; save();
    document.querySelectorAll('.range button').forEach((b) => b.classList.toggle('active', Number(b.dataset.days) === d));
    onChange();
  };
}

function stability(points) {
  const vals = points.map((p) => p[1]);
  if (vals.length < 4) return null;
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
  return { mean, min: Math.min(...vals), max: Math.max(...vals), cv: mean ? (sd / Math.abs(mean)) * 100 : null };
}

// ---------- detail dialog ----------
let detailId = null;
async function openDetail(id) {
  detailId = id;
  const r = recipes.find((x) => x.id === id);
  const e = evaluate(r);
  const { slots } = effective();
  $('#detailTitle').textContent = e.name + (r.count > 1 ? ` ×${r.count}` : '');
  const stat = (k, v, cls = '') => `<div class="stat"><div class="k">${k}</div><div class="v ${cls}">${v}</div></div>`;
  const cls = e.profit == null ? '' : e.profit >= 0 ? 'pos' : 'neg';
  $('#detailSummary').innerHTML = [
    stat('Maliyet', coins(e.cost)),
    stat(`Satış (${saleLabel(e)}, net)`, coins(e.sale.net)),
    stat('Kâr / item', coins(e.profit), cls),
    stat('Forge süresi', duration(e.time)),
    stat('Kâr / saat (1 slot)', coins(e.perHour), cls),
    stat(`Günlük kâr (${slots} slot)`, coins(e.perHour == null ? null : e.perHour * 24 * slots), cls),
  ].join('');

  const overrideCell = (id2) => `<input class="override" type="number" min="0" placeholder="elle" data-ov="${esc(id2)}" value="${S.overrides[id2] ?? ''}">`;
  $('#detailInputs').innerHTML = `<thead><tr><th>Malzeme</th><th class="num">Adet</th><th class="num">Birim fiyat</th><th class="num">Toplam</th><th>Kaynak</th><th>Elle fiyat</th></tr></thead><tbody>
    ${e.inputs.map((i) => `<tr><td>${esc(nameOf(i.id))}${i.src === 'craft' ? `<br><span class="muted small">${esc(craftText(i))}</span>` : ''}</td><td class="num">${i.count.toLocaleString('tr-TR')}</td>
      <td class="num">${coins(i.unit)}</td><td class="num">${coins(i.total)}</td>
      <td><span class="tag">${{ coin: 'coin', bazaar: 'Bazaar anında alım', 'bazaar-order': 'Bazaar buy order', ah: 'AH lowest BIN', manual: 'elle', free: 'satılamaz, 0 sayıldı', missing: 'fiyat yok', craft: 'craftlanır' }[i.src]}</span></td>
      <td>${i.id === COIN ? '' : overrideCell(i.id)}</td></tr>`).join('')}
    <tr><td><b>Çıktı:</b> ${esc(e.name)}</td><td class="num">${r.count}</td><td class="num">${coins(e.sale.unit)}</td><td class="num">${coins(e.sale.net)}</td>
      <td><span class="tag">${e.sale.src === 'manual' ? 'elle' : saleLabel(e)}</span></td><td>${overrideCell(r.id)}</td></tr>
  </tbody>`;

  const sel = $('#detailSeries');
  sel.innerHTML = `<option value="__profit">Kâr / item</option><option value="${esc(r.id)}">${esc(e.name)} (çıktı)</option>`
    + r.inputs.filter((i) => i.id !== COIN).map((i) => `<option value="${esc(i.id)}">${esc(nameOf(i.id))} (malzeme)</option>`).join('');
  sel.onchange = drawDetail;
  rangeButtons(document.querySelector('.range[data-target=detail]'), drawDetail);
  if (!$('#detail').open) $('#detail').showModal();
  V.detail = id; saveView();
  await drawDetail();
}

// "128 Emerald + 32 Diamond", with the sub-crafts opened up.
const craftText = (i) => i.craft.map((c) => `${c.count.toLocaleString('tr-TR')} ${anyName(c.id)}${c.src === 'craft' ? ` (${craftText(c)})` : ''}`).join(' + ');

const saleLabel = (e) => (e.sale.npc ? 'NPC satış (vergisiz)' : e.sale.market === 'ah' ? 'AH lowest BIN' : S.sellMode === 'instant' ? 'Bazaar anında satış' : 'Bazaar sell offer');

async function drawDetail() {
  const r = recipes.find((x) => x.id === detailId);
  const which = $('#detailSeries').value;
  let datasets;
  if (which === '__profit') datasets = [{ label: 'Kâr / item', points: await profitSeries(r) }];
  else {
    const h = await priceHistory(which);
    datasets = h?.market === 'bazaar'
      ? [
        { label: 'Anında alım fiyatı (en düşük satış emri)', points: priceSeries(h, (ask) => ask) },
        { label: 'Anında satış fiyatı (en yüksek alış emri)', points: priceSeries(h, (ask, bid) => bid) },
      ]
      : [{ label: `${nameOf(which)} lowest BIN`, points: priceSeries(h) }];
  }
  const { label, points } = datasets[0];
  const n = drawChart('detail', $('#detailChart'), datasets, S.range);
  const since = Date.now() / 1000 - S.range * 86400;
  const inRange = points.filter((p) => p[0] >= since);
  const st = stability(inRange);
  $('#detailNote').textContent = n === 0
    ? 'Bu aralıkta henüz kayıtlı fiyat yok. Fiyatlar 15 dakikada bir kaydediliyor, grafik zamanla dolacak.'
    : st ? `${label}: ortalama ${coins(st.mean)}, en düşük ${coins(st.min)}, en yüksek ${coins(st.max)}, dalgalanma %${st.cv?.toFixed(1)} (${inRange.length} kayıt).`
      : `${inRange.length} kayıt var, istatistik için daha fazla veri gerekiyor.`;
}

// ---------- compare ----------
async function renderCompare() {
  $('#compareCount').textContent = S.compare.length;
  const list = S.compare.map((id) => recipes.find((r) => r.id === id)).filter(Boolean).map(evaluate);
  $('#compareEmpty').hidden = list.length > 0;
  $('#compareBody').hidden = list.length === 0;
  if (!list.length) return;
  const { slots } = effective();
  const best = (f, max = true) => {
    const vals = list.map(f).filter((v) => v != null);
    return vals.length ? (max ? Math.max(...vals) : Math.min(...vals)) : null;
  };
  const row = (label, f, fmt = coins, max = true) => {
    const b = best(f, max);
    return `<tr><th>${label}</th>${list.map((e) => {
      const v = f(e);
      return `<td class="num">${v != null && v === b && list.length > 1 ? `<b>${fmt(v)}</b>` : fmt(v)}</td>`;
    }).join('')}</tr>`;
  };
  $('#compareTable').innerHTML = `<thead><tr><th></th>${list.map((e) => `<th class="num">${esc(e.name)} <button class="ghost small" data-rm="${esc(e.id)}" aria-label="Çıkar">✕</button></th>`).join('')}</tr></thead><tbody>
    <tr><th>Pazar</th>${list.map((e) => `<td class="num">${saleWhere(e.sale)}</td>`).join('')}</tr>
    ${row('Maliyet', (e) => e.cost, coins, false)}
    ${row('Satış (net)', (e) => e.sale.net)}
    ${row('Kâr / item', (e) => e.profit)}
    ${row('Kâr oranı', (e) => e.margin, (v) => (v == null ? '—' : `%${v.toFixed(1)}`))}
    ${row('Forge süresi', (e) => e.time, duration, false)}
    ${row('Kâr / saat (1 slot)', (e) => e.perHour)}
    ${row(`Günlük kâr (${slots} slot)`, (e) => (e.perHour == null ? null : e.perHour * 24 * slots))}
    <tr><th>Talep</th>${list.map((e) => `<td class="num">${demandText(e)}${e.sale.npc ? '' : thinTag(e.id)}</td>`).join('')}</tr>
  </tbody>`;
  $('#compareTable').onclick = (ev) => {
    const id = ev.target.dataset.rm;
    if (!id) return;
    S.compare = S.compare.filter((x) => x !== id); save();
    renderCompare(); renderBest();
  };
  rangeButtons(document.querySelector('.range[data-target=compare]'), drawCompare);
  await drawCompare();
}

async function drawCompare() {
  const list = S.compare.map((id) => recipes.find((r) => r.id === id)).filter(Boolean);
  const shown = list.slice(0, 8);
  const datasets = await Promise.all(shown.map(async (r) => ({ label: nameOf(r.id), points: await profitSeries(r) })));
  const n = drawChart('compare', $('#compareChart'), datasets, S.range);
  $('#compareNote').textContent = (n === 0 ? 'Bu aralıkta henüz kayıtlı fiyat yok, grafik zamanla dolacak. ' : '')
    + (list.length > 8 ? 'Grafikte ilk 8 item gösteriliyor. ' : '')
    + 'Kâr, her kayıt anındaki Bazaar/AH fiyatlarıyla yeniden hesaplanır.';
}

// ---------- market-wide data (NPC, craft and craft-or-sell tabs) ----------
// market.json: every Bazaar product [ask, bid, buyWeek, sellWeek, sellOffers, buyOrders] and every AH item [lowestBin, listings].
let market = null, npcData = null, craftData = null;
const craftsBy = new Map();
let extraPromise = null, npcPromise = null;
// NPC sell prices alone (the forge tab compares them too, without the rest of the market data).
function loadNpc() {
  npcPromise ??= getJson(DATA_URL + 'npc.json').catch(() => null).then((n) => {
    // Hypixel's item list has no NPC price for it; the wiki says 100,000 (read 2026-12-24).
    if (n?.npc) n.npc.DEAD_MANS_CHESTPLATE ??= 100000;
    npcData = n;
    return n;
  });
  return npcPromise;
}
function loadExtra() {
  extraPromise ??= Promise.all([
    getJson(DATA_URL + 'market.json'),
    loadNpc(),
    getJson(DATA_URL + 'crafts.json').catch(() => null),
  ]).then(([m, n, c]) => {
    market = m; craftData = c;
    for (const cr of c?.crafts || []) {
      if (!craftsBy.has(cr.id)) craftsBy.set(cr.id, []);
      craftsBy.get(cr.id).push(cr);
    }
  });
  extraPromise.catch(() => { extraPromise = null; });
  return extraPromise;
}
const anyName = (id) => craftData?.names[id] || npcData?.names[id] || names[id] || id;

// Ensures market data is loaded; shows a message in the table while it is not.
async function needMarket(tbody, cols) {
  if (market) return true;
  tbody.innerHTML = `<tr><td colspan="${cols}" class="muted">Fiyatlar yükleniyor…</td></tr>`;
  try { await loadExtra(); return true; } catch (err) {
    console.error(err);
    tbody.innerHTML = `<tr><td colspan="${cols}" class="muted">Bu bölümün verisi henüz yok. Fiyat toplayıcı bir sonraki çalışmasında (15 dakikada bir) oluşturacak.</td></tr>`;
    return false;
  }
}

// ---------- live prices (forge, NPC, craft and metal tabs) ----------
// "Güncel fiyatları çek" reads Hypixel directly and only replaces `market` and `latest` in memory:
// nothing is written to the data branch, history or charts.
const roundP = (v) => (v == null ? null : Math.round(v * 10) / 10);
let liveAt = null, liveBusy = false;

function loadScript(src) {
  return new Promise((ok, fail) => {
    const el = document.createElement('script');
    el.src = src; el.onload = ok; el.onerror = () => fail(new Error(`${src} yüklenemedi`));
    document.head.appendChild(el);
  });
}

// Minimal NBT reader for AH item_bytes (same logic as scripts/nbt.mjs).
function readNbt(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  let pos = 0;
  const str = () => { const n = v.getUint16(pos); pos += 2; const t = dec.decode(bytes.subarray(pos, pos + n)); pos += n; return t; };
  const payload = (type) => {
    switch (type) {
      case 1: return v.getInt8(pos++);
      case 2: { const x = v.getInt16(pos); pos += 2; return x; }
      case 3: { const x = v.getInt32(pos); pos += 4; return x; }
      case 4: pos += 8; return null;
      case 5: pos += 4; return null;
      case 6: pos += 8; return null;
      case 7: { const n = v.getInt32(pos); pos += 4 + n; return null; }
      case 8: return str();
      case 9: { const t = v.getInt8(pos++); const n = v.getInt32(pos); pos += 4; const out = []; for (let i = 0; i < n; i++) out.push(payload(t)); return out; }
      case 10: { const o = {}; for (;;) { const t = v.getInt8(pos++); if (t === 0) return o; const k = str(); o[k] = payload(t); } }
      case 11: { const n = v.getInt32(pos); pos += 4 + 4 * n; return null; }
      case 12: { const n = v.getInt32(pos); pos += 4 + 8 * n; return null; }
      default: throw new Error(`NBT ${type}`);
    }
  };
  const type = v.getInt8(pos++);
  str();
  return payload(type);
}
// NEU pet tier index; Phoenix is SPECIAL / VERY SPECIAL since SkyBlock 0.27.2 (SkyHanni PR 6575 did the same).
const PET_TIERS = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC', 'DIVINE', 'SPECIAL', 'VERY_SPECIAL'];
// Base64 gzip NBT (AH item_bytes and the profile's inventory blobs) -> list of item compounds in "i".
function nbtList(b64) {
  const bin = atob(b64);
  const raw = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
  return readNbt(window.pako.ungzip(raw))?.i || [];
}
function auctionItem(b64) {
  const item = nbtList(b64)[0];
  const ea = item?.tag?.ExtraAttributes;
  if (!ea?.id) return null;
  let id = ea.id;
  let pet = null;
  if (id === 'PET' && ea.petInfo) {
    try {
      const p = JSON.parse(ea.petInfo);
      id = `${p.type};${PET_TIERS.indexOf(p.tier)}`;
      pet = { heldItem: p.heldItem || null, candyUsed: p.candyUsed || 0 };
    } catch { return null; }
  }
  return { id, count: item.Count || 1, pet };
}

async function fetchLive(withAh, status) {
  await loadExtra();
  status('Bazaar fiyatları alınıyor…');
  const res = await getJson(`${HYPIXEL}/bazaar`);
  const bz = {};
  for (const [id, p] of Object.entries(res.products || {})) {
    const q = p.quick_status || {};
    const ask = roundP(p.buy_summary?.[0]?.pricePerUnit ?? null);
    const bid = roundP(p.sell_summary?.[0]?.pricePerUnit ?? null);
    if (ask == null && bid == null) continue;
    bz[id] = [ask, bid, q.buyMovingWeek ?? 0, q.sellMovingWeek ?? 0, q.buyOrders ?? 0, q.sellOrders ?? 0];
  }
  // Forge items and their inputs, in the latest.json shape (same as scripts/collect.mjs).
  const tracked = new Set();
  for (const r of recipes) {
    tracked.add(r.id);
    for (const i of r.inputs) if (i.id !== COIN) tracked.add(i.id);
  }
  const bazaar = {};
  for (const id of tracked) {
    const p = res.products?.[id];
    if (!p) continue;
    const q = p.quick_status || {};
    bazaar[id] = {
      ask: roundP(p.buy_summary?.[0]?.pricePerUnit ?? q.buyPrice),
      bid: roundP(p.sell_summary?.[0]?.pricePerUnit ?? q.sellPrice),
      buyWeek: q.buyMovingWeek ?? 0,
      sellWeek: q.sellMovingWeek ?? 0,
      buyOrders: q.buyOrders ?? 0,
      sellOrders: q.sellOrders ?? 0,
      asks: (p.buy_summary || []).slice(0, 15).map((o) => [roundP(o.pricePerUnit), o.amount]),
    };
  }
  let forgeAh = latest?.ah || {};
  let ah = market.ah;
  if (withAh) {
    if (!window.pako) await loadScript('https://cdn.jsdelivr.net/npm/pako@2.1.0/dist/pako.min.js');
    ah = {}; forgeAh = {}; livePets = {};
    const first = await getJson(`${HYPIXEL}/auctions?page=0`);
    const total = first.totalPages || 1;
    const pages = [first];
    let done = 1;
    status(`AH ilanları alınıyor… 1/${total}`);
    const rest = [...Array(total).keys()].slice(1);
    for (let i = 0; i < rest.length; i += 8) {
      pages.push(...await Promise.all(rest.slice(i, i + 8).map((n) => getJson(`${HYPIXEL}/auctions?page=${n}`)
        .catch(() => null).finally(() => status(`AH ilanları alınıyor… ${++done}/${total}`)))));
    }
    status('AH ilanları işleniyor…');
    await new Promise((r) => setTimeout(r)); // let the status paint
    for (const page of pages) {
      for (const a of page?.auctions || []) {
        if (!a.bin || a.claimed) continue;
        let info;
        try { info = auctionItem(a.item_bytes); } catch { continue; }
        if (!info || bz[info.id]) continue;
        // Pets at Lvl 1/100/200, same rules as the collector (scripts/collect.mjs).
        const lvl = info.pet && Number(/^\[Lvl (\d+)\]/.exec(a.item_name || '')?.[1]);
        if ((lvl === 1 || lvl === 100 || lvl === 200) && info.pet.heldItem !== 'PET_ITEM_TIER_BOOST' && !info.pet.candyUsed) {
          const byLvl = livePets[info.id] || (livePets[info.id] = {});
          const p = byLvl[lvl] || (byLvl[lvl] = [a.starting_bid, 0]);
          p[0] = Math.min(p[0], a.starting_bid);
          p[1]++;
        }
        const unit = a.starting_bid / info.count;
        const cur = ah[info.id] || (ah[info.id] = [unit, 0]);
        cur[0] = Math.min(cur[0], unit);
        cur[1]++;
        if (!tracked.has(info.id) || bazaar[info.id]) continue;
        const f = forgeAh[info.id] || (forgeAh[info.id] = { lbin: unit, n: 0 });
        f.lbin = Math.min(f.lbin, unit);
        f.n++;
      }
    }
    for (const v of Object.values(ah)) v[0] = roundP(v[0]);
    for (const v of Object.values(forgeAh)) v.lbin = roundP(v.lbin);
  }
  const ts = Math.floor((res.lastUpdated || Date.now()) / 1000);
  market = { ...market, ts, bz, ah, live: true, liveAh: withAh || market.liveAh };
  // Same items as the collector (scripts/collect.mjs).
  const craftAsks = {};
  for (const id of Object.keys(latest.craftAsks || {})) {
    const orders = res.products?.[id]?.buy_summary;
    if (orders?.length) craftAsks[id] = orders.slice(0, 15).map((o) => [roundP(o.pricePerUnit), o.amount]);
  }
  latest = { ...latest, ts, bazaar, ah: forgeAh, craftAsks };
  if (withAh && petData) petData.prices = livePets;
  liveAt = new Date();
}

function renderLiveStatus(text) {
  const time = liveAt?.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  document.querySelectorAll('.live-status').forEach((el) => {
    el.classList.toggle('on', !text && !!liveAt);
    el.textContent = text || (liveAt
      ? `Anlık fiyatlar (${time}, Bazaar${market.liveAh ? ' + AH' : ''}). Kaydedilmez; yeni 15 dakikalık kayıt gelince ya da sayfa yenilenince ona döner.`
      : '');
  });
}

async function liveClick(ev) {
  if (liveBusy) return;
  const mode = ev?.currentTarget?.dataset.ah;
  const withAh = mode === 'on' || (S.liveAh && mode !== 'off'); // Pet leveling: pets are only on the AH
  liveBusy = true;
  document.querySelectorAll('.live-btn').forEach((b) => { b.disabled = true; });
  try {
    await fetchLive(withAh, renderLiveStatus);
    renderLiveStatus();
    refreshAll();
  } catch (err) {
    console.error(err);
    renderLiveStatus(err instanceof TypeError
      ? 'Hypixel\'e bağlanılamadı. İnternet bağlantını kontrol edip tekrar dene.'
      : `Fiyatlar alınamadı: ${err.message}`);
  } finally {
    liveBusy = false;
    document.querySelectorAll('.live-btn').forEach((b) => { b.disabled = false; });
  }
}

// ---------- auto refresh ----------
// While the tab is open, the collector's new data (every ~15 min) is loaded without a reload.
// latest.json is small, so it is checked every 3 minutes (and when the tab becomes visible again);
// only when its timestamp changed are the tables re-drawn. Live prices ("Güncel fiyatları çek")
// stay until newer collector data arrives.
const AUTO_CHECK_MS = 3 * 60 * 1000;
let autoBusy = false, autoPending = false;

function renderDataAge() {
  if (!latest) return;
  const age = Math.round((Date.now() / 1000 - latest.ts) / 60);
  $('#dataAge').textContent = `${recipes.length} forge tarifi · fiyatlar ${age < 1 ? 'az önce' : `${age} dk önce`} güncellendi (15 dakikada bir yenilenir, sayfa açıkken kendiliğinden güncellenir)`;
}

// Typing into a field would be lost if the table were re-drawn now: wait until the user leaves it.
const editing = () => !!document.activeElement?.closest?.('main input, main select, main textarea');

async function autoRefresh() {
  if (autoBusy || liveBusy || document.hidden || !latest) return;
  autoBusy = true;
  try {
    if (!autoPending) {
      const l = await getJson(DATA_URL + 'latest.json');
      if (!(l?.ts > latest.ts)) return;
      // Market data is only re-read if a tab already loaded it.
      const m = market ? await getJson(DATA_URL + 'market.json') : null;
      latest = l;
      if (m) market = m;
      norm = await getJson(DATA_URL + 'norm.json').catch(() => norm);
      histCache.clear();
      liveAt = null;
      petData = null; petPromise = null; // pets.json is re-read with the new snapshot
      autoPending = true;
    }
    if (editing()) return; // re-drawn on the next check or when the field loses focus
    autoPending = false;
    const y = scrollY;
    renderLiveStatus();
    refreshAll();
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    scrollTo(0, y);
  } catch (err) {
    console.warn('Otomatik fiyat yenileme başarısız, sonra tekrar denenecek:', err);
  } finally {
    autoBusy = false;
    renderDataAge();
  }
}

function startAutoRefresh() {
  setInterval(autoRefresh, AUTO_CHECK_MS);
  setInterval(renderDataAge, 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) autoRefresh(); });
  document.addEventListener('focusout', () => { if (autoPending) setTimeout(autoRefresh, 300); });
}

// ---------- NPC vs Bazaar ----------
async function renderNpc() {
  const farm = S.npcView === 'farm';
  $('#npcAll').hidden = farm;
  $('#npcFarm').hidden = !farm;
  if (farm) return renderFarm();
  const tbody = $('#npcTable tbody');
  if (!await needMarket(tbody, 8)) return;
  if (!npcData) {
    tbody.innerHTML = '<tr><td colspan="8" class="muted">NPC fiyatları henüz toplanmadı. Fiyat toplayıcı bir sonraki çalışmasında ekleyecek.</td></tr>';
    return;
  }
  const q = $('#npcSearch').value.trim().toLowerCase();
  let list = [];
  for (const [id, [ask, bid, buyWeek, sellWeek]] of Object.entries(market.bz)) {
    const npc = npcData.npc[id];
    if (!npc) continue;
    const sellUnit = bzSellUnit(ask, bid);
    const sell = sellUnit == null ? null : sellUnit * (1 - S.bzTax / 100);
    const buy = bzBuyUnit(ask, bid);
    const flip = buy == null ? null : npc - buy;
    list.push({
      id, name: anyName(id), npc, sell, buy, flip,
      diff: sell == null ? npc : npc - sell,
      flipPct: flip == null || !buy ? null : (flip / buy) * 100,
      volume: S.sellMode === 'instant' ? sellWeek : buyWeek,
    });
  }
  if (q) list = list.filter((e) => e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q));
  if (S.npcOnlyNpc) list = list.filter((e) => e.diff > 0);
  if (S.npcOnlyFlip) list = list.filter((e) => e.flip > 0);
  const key = S.npcSort;
  list.sort((a, b) => (a[key] == null ? 1 : b[key] == null ? -1 : b[key] - a[key]));
  tbody.innerHTML = list.map((e) => {
    const toNpc = e.diff > 0;
    const fcls = e.flip == null ? '' : e.flip > 0 ? 'pos' : 'neg';
    return `<tr>
      <td>${esc(e.name)}${thinTag(e.id)}</td>
      <td class="num">${coins(e.npc)}</td>
      <td class="num">${coins(e.sell)}</td>
      <td><span class="tag">${toNpc ? 'NPC' : 'Bazaar'}</span></td>
      <td class="num ${toNpc ? 'pos' : 'neg'}">${coins(e.diff)}</td>
      <td class="num">${coins(e.buy)}</td>
      <td class="num ${fcls}">${coins(e.flip)}${e.flipPct != null && e.flip > 0 ? ` <span class="muted small">%${e.flipPct.toFixed(1)}</span>` : ''}</td>
      <td class="num">${coins(e.volume)}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="8" class="muted">Filtrelere uyan item yok.</td></tr>';
  $('#npcNote').textContent = `${list.length} item. NPC'ye satışta vergi yoktur; Bazaar satışından %${S.bzTax} vergi düşüldü (ayarlardan değişir). NPC fiyatları Hypixel'in item listesinden günde bir kez alınır.`;
}

// ---------- farming view (inside NPC vs Bazaar) ----------
// The farming items Mito wants compared, nothing else.
const FARM_ITEMS = [
  'ENCHANTED_HAY_BALE', 'ENCHANTED_GOLDEN_CARROT', 'ENCHANTED_BAKED_POTATO', 'ENCHANTED_HUGE_MUSHROOM_1',
  'ENCHANTED_HUGE_MUSHROOM_2', 'MUTANT_NETHER_STALK', 'ENCHANTED_SUGAR_CANE', 'ENCHANTED_CACTUS',
  'ENCHANTED_COOKIE', 'BOX_OF_SEEDS', 'ENCHANTED_MELON_BLOCK', 'POLISHED_PUMPKIN',
  'COMPACTED_MOONFLOWER', 'COMPACTED_SUNFLOWER', 'COMPACTED_WILD_ROSE', 'FERMENTO', 'CROPIE', 'HELIANTHUS',
];

async function renderFarm() {
  const tbody = $('#farmTable tbody');
  if (!await needMarket(tbody, 7)) return;
  if (!npcData) {
    tbody.innerHTML = '<tr><td colspan="7" class="muted">NPC fiyatları henüz toplanmadı.</td></tr>';
    return;
  }
  const list = FARM_ITEMS.map((id) => {
    const b = market.bz[id];
    const npc = npcData.npc[id] ?? null;
    const unit = b ? bzSellUnit(b[0], b[1]) : null;
    const bz = unit == null ? null : unit * (1 - S.bzTax / 100);
    const best = npc == null && bz == null ? null : (bz ?? -Infinity) >= (npc ?? -Infinity) ? 'bz' : 'npc';
    const lo = Math.min(npc ?? Infinity, bz ?? Infinity);
    const diff = npc != null && bz != null ? Math.abs(bz - npc) : null;
    return {
      id, name: anyName(id), npc, bz, best, diff,
      diffPct: diff != null && lo > 0 ? (diff / lo) * 100 : null,
      volume: b ? (S.sellMode === 'instant' ? b[3] : b[2]) : null,
    };
  });
  if (S.farmSort === 'name') list.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  else list.sort((a, b) => (b.diffPct ?? -1) - (a.diffPct ?? -1));
  tbody.innerHTML = list.map((e) => `<tr>
      <td>${esc(e.name)}${thinTag(e.id)}</td>
      <td class="num${e.best === 'npc' ? ' best' : ''}">${coins(e.npc)}</td>
      <td class="num${e.best === 'bz' ? ' best' : ''}">${coins(e.bz)}</td>
      <td>${e.best ? `<span class="tag pos">${e.best === 'npc' ? 'NPC' : 'Bazaar'}</span>` : '—'}</td>
      <td class="num pos">${coins(e.diff)}</td>
      <td class="num">${e.diffPct == null ? '—' : `%${e.diffPct.toFixed(1)}`}</td>
      <td class="num">${coins(e.volume)}</td>
    </tr>`).join('');
  $('#farmNote').textContent = `Daha iyi olan fiyat yeşil çerçeveli. NPC'ye satışta vergi yoktur; Bazaar satışından %${S.bzTax} vergi düşüldü (ayarlardan değişir).`;
}

// ---------- craft vs buy ----------
// Unit price of buying a ready item: Bazaar (by buy mode), else AH lowest BIN.
function marketBuy(id) {
  if (S.overrides[id] != null) return { unit: S.overrides[id], src: 'manual' };
  const b = market.bz[id];
  if (b) {
    const unit = bzBuyUnit(b[0], b[1]);
    if (unit != null) return { unit, src: S.buyMode === 'order' && b[1] != null ? 'bazaar-order' : 'bazaar' };
  }
  const a = market.ah[id];
  if (a) return { unit: a[0], src: 'ah' };
  if (isFreeCrystal(id)) return { unit: 0, src: 'free' };
  return { unit: null, src: 'missing' };
}

// Net coins from selling one unit (Bazaar after tax, AH after fees).
function marketSell(id) {
  const manual = S.overrides[id];
  const b = market.bz[id];
  if (b) {
    const unit = manual ?? bzSellUnit(b[0], b[1]);
    return { market: 'bazaar', net: unit == null ? null : unit * (1 - S.bzTax / 100), demand: S.sellMode === 'instant' ? b[3] : b[2] };
  }
  const a = market.ah[id];
  if (a || manual != null) {
    const unit = manual ?? a[0];
    return { market: 'ah', net: unit - ahFee(unit), demand: a ? a[1] : null };
  }
  return { market: 'unknown', net: null, demand: null };
}

// Cheapest way to get one unit of `id`: buy it, or (with sub-recipes on) craft it.
// `stack` holds the items being crafted above this one, to stop recipe loops.
function acquire(id, ctx) {
  const buy = marketBuy(id);
  if (!S.craftDeep || ctx.stack.has(id) || !craftsBy.has(id)) return { unit: buy.unit, src: buy.src };
  if (ctx.memo.has(id)) return ctx.memo.get(id);
  const best = bestCraft(id, ctx);
  const res = best.unit != null && (buy.unit == null || best.unit < buy.unit)
    ? { unit: best.unit, src: 'craft', craft: best } : { unit: buy.unit, src: buy.src };
  ctx.memo.set(id, res);
  return res;
}
function craftCost(c, ctx) {
  const inputs = c.inputs.map((i) => {
    const a = acquire(i.id, ctx);
    return { ...i, ...a, total: a.unit == null ? null : a.unit * i.count };
  });
  const missing = inputs.some((i) => i.total == null);
  return { recipe: c, inputs, unit: missing ? null : inputs.reduce((s, i) => s + i.total, 0) / c.count };
}
function bestCraft(id, ctx) {
  ctx.stack.add(id);
  let best = null;
  for (const c of craftsBy.get(id)) {
    const cc = craftCost(c, ctx);
    if (!best || (cc.unit != null && (best.unit == null || cc.unit < best.unit))) best = cc;
  }
  ctx.stack.delete(id);
  return best;
}

function craftRows() {
  const ctx = { memo: new Map(), stack: new Set() };
  const out = [];
  for (const id of craftsBy.keys()) {
    const mk = market.bz[id] ? 'bazaar' : market.ah[id] ? 'ah' : 'unknown';
    if (mk === 'unknown' && S.overrides[id] == null) continue; // nothing to compare against
    const craft = bestCraft(id, ctx);
    const buy = marketBuy(id);
    const sale = marketSell(id);
    const save = buy.unit != null && craft.unit != null ? buy.unit - craft.unit : null;
    out.push({
      id, name: anyName(id), market: mk, craft, buy: buy.unit, sale, save,
      savePct: save != null && buy.unit > 0 ? (save / buy.unit) * 100 : null,
      profit: sale.net != null && craft.unit != null ? sale.net - craft.unit : null,
      missing: save == null,
    });
  }
  return out;
}

let craftOpen = V.craftOpen;
const SRC_LABEL = { bazaar: 'Bazaar anında alım', 'bazaar-order': 'Bazaar buy order', ah: 'AH lowest BIN', manual: 'elle', craft: 'craftlanır', free: 'satılamaz, 0 sayıldı', missing: 'fiyat yok', coin: 'coin' };

function craftDetail(e) {
  const c = e.craft;
  const line = (i, depth) => {
    const pad = depth ? `<span class="muted">${'— '.repeat(depth)}</span>` : '';
    let html = `<tr><td>${pad}${esc(anyName(i.id))}</td><td class="num">${i.count.toLocaleString('tr-TR')}</td>
      <td class="num">${coins(i.unit)}</td><td class="num">${coins(i.total)}</td><td><span class="tag">${SRC_LABEL[i.src]}</span></td></tr>`;
    if (i.src === 'craft' && depth < 4) {
      // Sub-recipe amounts scaled to how many units this ingredient needs.
      const k = i.count / i.craft.recipe.count;
      html += i.craft.inputs.map((s) => line({ ...s, count: s.count * k, total: s.total == null ? null : s.total * k }, depth + 1)).join('');
    }
    return html;
  };
  return `<tr class="sub"><td colspan="8">
    ${c.recipe.count > 1 ? `<p class="small muted">Bir craft ${c.recipe.count} adet verir; maliyet adet başına bölündü.</p>` : ''}
    ${craftsBy.get(e.id).length > 1 ? `<p class="small muted">Bu itemin ${craftsBy.get(e.id).length} tarifi var; en ucuzu gösteriliyor.</p>` : ''}
    <table><thead><tr><th>Malzeme (1 craft)</th><th class="num">Adet</th><th class="num">Birim</th><th class="num">Toplam</th><th>Nasıl</th></tr></thead>
    <tbody>${c.inputs.map((i) => line(i, 0)).join('')}</tbody></table>
  </td></tr>`;
}

async function renderCraft() {
  const tbody = $('#craftTable tbody');
  if (!await needMarket(tbody, 8)) return;
  if (!craftData) {
    tbody.innerHTML = '<tr><td colspan="8" class="muted">Craft tarifleri henüz oluşturulmadı. Fiyat toplayıcı bir sonraki çalışmasında ekleyecek.</td></tr>';
    return;
  }
  const q = $('#craftSearch').value.trim().toLowerCase();
  let list = craftRows();
  if (S.craftMarket !== 'all') list = list.filter((e) => e.market === S.craftMarket);
  if (S.craftHideMissing) list = list.filter((e) => !e.missing);
  if (S.craftOnlyCheaper) list = list.filter((e) => e.save > 0);
  if (q) list = list.filter((e) => e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q));
  const key = S.craftSort;
  list.sort((a, b) => (a[key] == null ? 1 : b[key] == null ? -1 : b[key] - a[key]));
  const shown = list.slice(0, 500);
  tbody.innerHTML = shown.map((e) => {
    const better = e.save == null ? '—' : e.save > 0 ? '<span class="tag pos">Craftla</span>' : '<span class="tag">Satın al</span>';
    const scls = e.save == null ? '' : e.save > 0 ? 'pos' : 'neg';
    const pcls = e.profit == null ? '' : e.profit > 0 ? 'pos' : 'neg';
    const demand = e.sale.demand == null ? '—' : e.market === 'ah' ? `${e.sale.demand} ilan` : `${coins(e.sale.demand)}/hf`;
    return `<tr data-id="${esc(e.id)}">
      <td>${esc(e.name)}${thinTag(e.id)}</td>
      <td><span class="tag">${e.market === 'ah' ? 'AH' : 'Bazaar'}</span></td>
      <td class="num">${coins(e.buy)}</td>
      <td class="num">${coins(e.craft.unit)}</td>
      <td>${better}</td>
      <td class="num ${scls}">${coins(e.save)}${e.savePct != null && e.save > 0 ? ` <span class="muted small">%${e.savePct.toFixed(1)}</span>` : ''}</td>
      <td class="num ${pcls}">${coins(e.profit)}</td>
      <td class="num">${demand}</td>
    </tr>${craftOpen === e.id ? craftDetail(e) : ''}`;
  }).join('') || '<tr><td colspan="8" class="muted">Filtrelere uyan item yok.</td></tr>';
  $('#craftNote').textContent = `${list.length} item${list.length > shown.length ? `, ilk ${shown.length} tanesi gösteriliyor (aramayla daralt)` : ''}. Malzemeleri görmek için satıra tıkla. `
    + (S.craftDeep ? 'Bir malzemeyi craftlamak daha ucuzsa o da craftlanmış sayılıyor. ' : 'Malzemeler hazır satın alınmış sayılıyor. ')
    + 'Fiyatı olmayan malzemeler (NPC\'den alınan vanilla itemler gibi) eksik sayılır.';
}

// ---------- craft and sell vs sell the materials ----------
// For materials you already have: sell them as they are, or craft them and sell the result.
// Both sides are net: Bazaar tax and AH fees come off, NPC sales are untaxed.
function bestSale(id) {
  const m = withNpc(id, marketSell(id));
  return { net: m.net, where: m.npc ? 'npc' : m.market, market: m.market, demand: m.demand };
}

function sellCraftRow(c) {
  const out = bestSale(c.id);
  const inputs = c.inputs.map((i) => {
    const s = bestSale(i.id);
    return { ...i, unit: s.net, where: s.where, total: s.net == null ? null : s.net * i.count };
  });
  const missing = out.net == null || inputs.some((i) => i.total == null);
  const directNet = inputs.some((i) => i.total == null) ? null : inputs.reduce((t, i) => t + i.total, 0) / c.count;
  const diff = missing ? null : out.net - directNet;
  return {
    id: c.id, recipe: c, inputs, out, directNet, craftNet: out.net, diff, missing,
    diffPct: diff != null && directNet > 0 ? (diff / directNet) * 100 : null,
  };
}

function sellCraftRows() {
  const list = [];
  for (const [id, cs] of craftsBy) {
    const mk = market.bz[id] ? 'bazaar' : market.ah[id] ? 'ah' : 'unknown';
    if (mk === 'unknown' && S.overrides[id] == null && !(S.scNpc && npcData?.npc[id] != null)) continue;
    // With several recipes, show the one whose materials sell for the least: the best one to craft.
    let best = null;
    for (const c of cs) {
      const r = sellCraftRow(c);
      if (!best || (r.diff != null && (best.diff == null || r.diff > best.diff))) best = r;
    }
    list.push({ ...best, name: anyName(id), market: mk, alts: cs.length, demand: best.out.demand });
  }
  return list;
}

const WHERE_LABEL = { bazaar: 'Bazaar', ah: 'AH', npc: 'NPC', unknown: '—' };
let scOpen = V.scOpen;

function sellCraftDetail(e) {
  const c = e.recipe;
  const tax = (w) => (w === 'bazaar' ? `%${S.bzTax} vergi düşüldü` : w === 'ah' ? 'AH ücreti düşüldü' : w === 'npc' ? 'vergisiz' : '');
  return `<tr class="sub"><td colspan="7">
    ${c.count > 1 ? `<p class="small muted">Bir craft ${c.count} adet verir; malzeme değeri adet başına bölündü.</p>` : ''}
    ${e.alts > 1 ? `<p class="small muted">Bu itemin ${e.alts} tarifi var; craftlamanın en kârlı olduğu gösteriliyor.</p>` : ''}
    <table><thead><tr><th>Malzeme (1 craft)</th><th class="num">Adet</th><th class="num">Birim (net)</th><th class="num">Toplam (net)</th><th>Nereye</th></tr></thead>
    <tbody>${e.inputs.map((i) => `<tr><td>${esc(anyName(i.id))}${i.where === 'bazaar' || i.where === 'ah' ? thinTag(i.id, true) : ''}</td><td class="num">${i.count.toLocaleString('tr-TR')}</td>
      <td class="num">${coins(i.unit)}</td><td class="num">${coins(i.total)}</td>
      <td>${i.unit == null ? '<span class="tag">fiyat yok</span>' : `<span class="tag">${WHERE_LABEL[i.where]}</span> <span class="muted small">${tax(i.where)}</span>`}</td></tr>`).join('')}
      <tr><td><b>Çıktı:</b> ${esc(e.name)}</td><td class="num">${c.count}</td><td class="num">${coins(e.out.net)}</td><td class="num">${coins(e.out.net == null ? null : e.out.net * c.count)}</td>
      <td>${e.out.net == null ? '<span class="tag">fiyat yok</span>' : `<span class="tag">${WHERE_LABEL[e.out.where]}</span> <span class="muted small">${tax(e.out.where)}</span>`}</td></tr>
    </tbody></table>
  </td></tr>`;
}

// Calculator: one item and an amount, either of crafted items or of the main material you have.
function renderSellCraftCalc(rows) {
  const dl = $('#scCalcList');
  if (!dl.childElementCount) dl.innerHTML = rows.map((e) => `<option value="${esc(e.name)}"></option>`).join('');
  const body = $('#scCalcBody');
  const e = rows.find((x) => x.id === S.scCalcId);
  if (!e) { body.className = 'muted small'; body.innerHTML = S.scCalcId ? 'Bu item bulunamadı.' : 'Bir item seç ve adet yaz; malzemeleri satmakla craftlayıp satmak arasındaki toplam farkı burada görürsün.'; return; }
  if (document.activeElement !== $('#scCalcItem')) $('#scCalcItem').value = e.name;
  const c = e.recipe;
  const qty = Math.max(1, Math.floor(Number(S.scCalcQty) || 1));
  // Main material: the ingredient used most per craft.
  const main = c.inputs.reduce((a, b) => (b.count > a.count ? b : a));
  const crafts = S.scCalcUnit === 'in' ? Math.floor(qty / main.count) : Math.ceil(qty / c.count);
  const made = crafts * c.count;
  const leftover = S.scCalcUnit === 'in' ? qty - crafts * main.count : 0;
  const mats = e.inputs.map((i) => ({ ...i, n: i.count * crafts }));
  const direct = mats.some((i) => i.unit == null) ? null : mats.reduce((t, i) => t + i.unit * i.n, 0);
  const craft = e.out.net == null ? null : e.out.net * made;
  const diff = direct == null || craft == null ? null : craft - direct;
  const cls = diff == null ? '' : diff > 0 ? 'pos' : 'neg';
  const stat = (k, v, kls = '') => `<div class="stat"><div class="k">${k}</div><div class="v ${kls}">${v}</div></div>`;
  body.className = '';
  body.innerHTML = crafts === 0
    ? `<p class="muted small">1 craft için ${main.count.toLocaleString('tr-TR')} ${esc(anyName(main.id))} gerekiyor; yazdığın adet yetmiyor.</p>`
    : `<div class="stats">
      ${stat(`Malzemeleri sat (${crafts.toLocaleString('tr-TR')} craftlık)`, coins(direct))}
      ${stat(`${made.toLocaleString('tr-TR')} ${esc(e.name)} sat`, coins(craft))}
      ${stat(diff == null ? 'Fark' : diff > 0 ? 'Craftlarsan fazladan kazanırsın' : 'Craftlarsan kaybedersin', coins(diff == null ? null : Math.abs(diff)), cls)}
    </div>
    <div class="table-wrap" style="margin-top:10px"><table><thead><tr><th>Malzeme</th><th class="num">Toplam adet</th><th class="num">Birim (net)</th><th class="num">Toplam (net)</th><th>Nereye</th></tr></thead><tbody>
      ${mats.map((i) => `<tr><td>${esc(anyName(i.id))}</td><td class="num">${i.n.toLocaleString('tr-TR')}</td><td class="num">${coins(i.unit)}</td><td class="num">${coins(i.unit == null ? null : i.unit * i.n)}</td><td><span class="tag">${i.unit == null ? 'fiyat yok' : WHERE_LABEL[i.where]}</span></td></tr>`).join('')}
    </tbody></table></div>
    <p class="muted small">${S.scCalcUnit === 'out' && made !== qty ? `Bir craft ${c.count} adet verdiği için ${made.toLocaleString('tr-TR')} adede yuvarlandı. ` : ''}${leftover > 0 ? `${leftover.toLocaleString('tr-TR')} ${esc(anyName(main.id))} artıyor; iki durumda da satılacağı için farkı değiştirmez. ` : ''}Bazaar fiyatı en iyi tekliften hesaplanır; çok büyük miktarda satışta fiyat düşebilir.</p>`;
}

// Gemstone tiers ranked by what one rough gem is worth when sold at that tier.
// Rough → Flawed → Fine → Flawless take 80 each (crafting table). Perfect (a forge) is left out.
const GEM_TIERS = [['ROUGH', 'Rough', 1], ['FLAWED', 'Flawed', 80], ['FINE', 'Fine', 6400], ['FLAWLESS', 'Flawless', 512000]];
// Selling what you hold of one gemstone. Gems only craft upward (80 of a tier make one of the
// next), never down. `target` is a tier key: everything below it is crafted up to it as far as full
// crafts allow, and tiers at or above it are sold as they are. 'best' picks Fine or Flawless,
// whichever earns more: Rough and Flawed trade too thinly for their prices to hold on a large sale.
const PLAN_TIERS = GEM_TIERS;
const PLAN_STEP = [80, 80, 80]; // from tier i to tier i + 1
const TO_TIER = { FLAWED: "Flawed'a", FINE: "Fine'a", FLAWLESS: "Flawless'a" };
function gemPlanTo(t, target) {
  const h = S.gemHold[t] || {};
  const held = PLAN_TIERS.map(([k]) => Math.max(0, Math.floor(Number(h[k]) || 0)));
  if (!held.some((x) => x > 0)) return null;
  const v = PLAN_TIERS.map(([k]) => bestSale(`${k}_${t}_GEM`).net);
  const last = PLAN_TIERS.length - 1;
  const T = target === 'asis' ? 0 : PLAN_TIERS.findIndex(([k]) => k === target);
  const sell = [], made = [];
  let pool = held[0];
  for (let i = 0; i <= last; i++) {
    if (i < T) {
      made[i + 1] = Math.floor(pool / PLAN_STEP[i]);
      sell[i] = pool - made[i + 1] * PLAN_STEP[i];
      pool = held[i + 1] + made[i + 1];
    } else {
      sell[i] = pool;
      if (i < last) pool = held[i + 1];
    }
  }
  // Rough and Flawed left over when going for Fine or higher are left out unless the box is ticked:
  // their prices don't hold on a large sale.
  const FINE_I = PLAN_TIERS.findIndex(([k]) => k === 'FINE');
  const skip = sell.map((n, i) => n > 0 && !S.gemCountLow && T >= FINE_I && i < FINE_I);
  const missing = sell.some((n, i) => n > 0 && !skip[i] && v[i] == null);
  const total = sell.reduce((a, n, i) => a + (skip[i] ? 0 : n * (v[i] ?? 0)), 0);
  return { held, sell, made, total, missing, target, skip };
}
// Coin amounts the same up to float rounding (equal NPC prices give an exact tie).
const sameCoins = (a, b) => Math.abs(a - b) <= Math.max(Math.abs(a), Math.abs(b)) * 1e-9;
function gemPlan(t, target) {
  if (target !== 'best') return gemPlanTo(t, target);
  const fine = gemPlanTo(t, 'FINE'), flawless = gemPlanTo(t, 'FLAWLESS');
  if (!fine) return null;
  if (flawless.missing) return fine;
  // On an exact tie Flawless is recommended (Mito, 2026-12-04), when at least one Flawless gets made.
  if (sameCoins(flawless.total, fine.total)) return flawless.made[3] > 0 ? flawless : fine;
  return flawless.total > fine.total ? flawless : fine;
}
const fmtN = (n) => n.toLocaleString('tr-TR');
// Name of the tier the best plan goes to; without amounts, compare one Flawless with 80 Fine.
// Fine or Flawless by price alone: one Flawless against the 80 Fine it is made from.
function priceBestTier(t) {
  const fine = bestSale(`FINE_${t}_GEM`).net, flawless = bestSale(`FLAWLESS_${t}_GEM`).net;
  // Equal (e.g. both at NPC price): Flawless (Mito, 2026-12-04).
  return flawless != null && (fine == null || flawless > fine * 80 || sameCoins(flawless, fine * 80)) ? 'FLAWLESS' : 'FINE';
}
// Flawless pays exactly as much as Fine.
function gemTierTie(t) {
  const fine = bestSale(`FINE_${t}_GEM`).net, flawless = bestSale(`FLAWLESS_${t}_GEM`).net;
  return fine != null && flawless != null && sameCoins(flawless, fine * 80);
}
// When Flawless pays more per gem but the amounts don't reach one Flawless, both plans sell the same.
function flawlessShort(t) {
  const fine = gemPlanTo(t, 'FINE');
  if (!fine || priceBestTier(t) !== 'FLAWLESS' || fine.sell[2] >= PLAN_STEP[2]) return 0;
  return PLAN_STEP[2] - fine.sell[2];
}
// ' (NPC)' when that tier sells best to the NPC (Mito, 2026-12-04).
const npcNote = (t, k) => (bestSale(`${k}_${t}_GEM`).where === 'npc' ? ' (NPC)' : '');
function bestTierLabel(t) {
  const p = gemPlan(t, 'best');
  if (p && flawlessShort(t)) return `Fine (${npcNote(t, 'FINE') ? 'NPC, ' : ''}Flawless'a yetmiyor)`;
  const k = p ? p.target : priceBestTier(t);
  return tierLabel(k) + npcNote(t, k);
}
const bestOptionText = (t) => `En kârlı: ${bestTierLabel(t)}`;
function gemPlanText(p, t) {
  const crafts = PLAN_TIERS.map(([, label], i) => (p.made[i] ? `${fmtN(p.made[i])} ${label}` : null)).filter(Boolean);
  const sells = PLAN_TIERS.map(([k, label], i) => (p.sell[i] && !p.skip[i] ? `${fmtN(p.sell[i])} ${label}${npcNote(t, k)}` : null)).filter(Boolean);
  const skipped = PLAN_TIERS.map(([, label], i) => (p.sell[i] && p.skip[i] ? `${fmtN(p.sell[i])} ${label}` : null)).filter(Boolean);
  return (crafts.length ? `Craftla: ${crafts.join(', ')}. ` : '') + `Sat: ${sells.join(', ') || '—'}`
    + (skipped.length ? `. <span class="muted">Hesaba katılmadı: ${skipped.join(', ')}</span>` : '');
}
// The less profitable of the two best-plan options (Fine or Flawless).
function gemOtherPlan(t, best) {
  return gemPlanTo(t, best.target === 'FLAWLESS' ? 'FINE' : 'FLAWLESS');
}
const tierLabel = (k) => PLAN_TIERS.find(([x]) => x === k)?.[1] || k;
function gemHoldHtml(t) {
  const target = S.gemHold[t]?.target || 'best';
  const p = gemPlan(t, target);
  if (!p) return '<span class="muted small">Adet yaz</span>';
  const best = gemPlan(t, 'best'), other = gemOtherPlan(t, best);
  let cmp = '';
  if (target === 'best' || target === best.target) {
    const gain = best.total - other.total;
    const short = flawlessShort(t);
    cmp = gain > 0 ? `<span class="pos">${tierLabel(other.target)} olarak satmaktan +${coins(gain)} daha kârlı</span>`
      : short && gemTierTie(t) ? `<span class="muted">Fine ile Flawless aynı kazandırıyor; 1 Flawless için ${fmtN(short)} Fine daha gerekiyor, o yüzden Fine satılıyor.</span>`
      : short ? `<span class="muted">Fiyata göre Flawless daha kârlı ama 1 Flawless için ${fmtN(short)} Fine daha gerekiyor, o yüzden Fine satılıyor.</span>`
      : best.target === 'FLAWLESS' && gemTierTie(t) ? `<span class="muted">Fine ile aynı kazanç; eşit olunca Flawless öneriliyor</span>`
      : `<span class="muted">${tierLabel(other.target)} ile aynı sonuç</span>`;
  } else if (p.total < best.total) {
    cmp = `<span class="neg">En kârlı seçeneğe (${tierLabel(best.target)}) göre ${coins(p.total - best.total)}</span>`;
  }
  return `<b>${coins(p.total)}</b>${p.missing ? ' <span class="warn">bazı tierların fiyatı yok, 0 sayıldı</span>' : ''}
    <div class="small">${gemPlanText(p, t)}</div>
    <div class="small">${cmp}</div>`;
}
function gemHoldTotal(types) {
  const ideal = types.map((t) => gemPlan(t, 'best')).filter(Boolean);
  if (!ideal.length) return '';
  const chosen = types.map((t) => gemPlan(t, S.gemHold[t]?.target || 'best')).filter(Boolean);
  const others = types.map((t) => { const b = gemPlan(t, 'best'); return b && gemOtherPlan(t, b); }).filter(Boolean);
  const sum = (l) => l.reduce((a, p) => a + p.total, 0);
  const st = (k, v, cls = '') => `<div class="stat"><div class="k">${k}</div><div class="v ${cls}">${coins(v)}</div></div>`;
  const diff = sum(chosen) - sum(ideal);
  const gain = sum(ideal) - sum(others);
  return `<div class="stats">
    ${st('Hepsini en kârlı şekilde satarsan', sum(ideal), 'pos')}
    ${st('Seçtiğin tierlarla', sum(chosen), diff < 0 ? 'neg' : '')}
    ${st('Daha az kârlı olan seçenekle satarsan', sum(others))}
  </div>
  ${gain > 0 ? `<p class="small pos">En kârlı seçenekler, daha az kârlı olanlardan toplam +${coins(gain)} fazla kazandırıyor.</p>` : ''}`;
}

function renderGemRank() {
  const box = $('#gemRank');
  const types = gemTypes();
  const gemName = (t) => anyName(`ROUGH_${t}_GEM`).replace(/^Rough /, '').replace(/ Gemstone$/, '');
  const rows = types.map((t) => {
    const tiers = GEM_TIERS.map(([k, label, eq]) => {
      const s = bestSale(`${k}_${t}_GEM`);
      return { label, id: `${k}_${t}_GEM`, per: s.net == null ? null : (s.net / eq) * 1000, where: s.where };
    // Ties: the higher tier first (Flawless before Fine, Mito 2026-12-04).
    }).map((x, i) => ({ ...x, i })).filter((x) => x.per != null).sort((a, b) => (sameCoins(a.per, b.per) ? b.i - a.i : b.per - a.per));
    return { t, name: gemName(t), tiers, pick: tierLabel(priceBestTier(t)) };
  });
  const n = Math.max(0, ...rows.map((r) => r.tiers.length));
  const holdRow = (t) => {
    const h = S.gemHold[t] || {};
    const target = h.target || 'best';
    return `<tr><td>${esc(gemName(t))}</td>
      ${GEM_TIERS.map(([k]) => `<td class="gem-hold"><input type="number" min="0" step="1" placeholder="0" data-gem="${t}" data-k="${k}" value="${h[k] || ''}"></td>`).join('')}
      <td class="gem-hold"><select data-gem="${t}" data-k="target">
        <option value="best"${target === 'best' ? ' selected' : ''}>${bestOptionText(t)}</option>
        <option value="asis"${target === 'asis' ? ' selected' : ''}>Olduğu gibi sat</option>
        ${PLAN_TIERS.slice(1).map(([k]) => `<option value="${k}"${target === k ? ' selected' : ''}>${TO_TIER[k]} kadar craftla</option>`).join('')}
      </select></td>
      <td id="gemRes-${t}">${gemHoldHtml(t)}</td></tr>`;
  };
  box.innerHTML = `<h3>Gemstone tier sıralaması</h3>
    <p class="muted small">Her gemstone için hangi tierda satmanın en kârlı olduğu. Değerler 1000 ham (Rough) gem başına net coin: Bazaar vergisi düşüldü${S.scNpc ? ', NPC daha iyiyse o sayıldı' : ''}. Yeşil çerçeve Fine ile Flawless'tan daha kârlı olanı gösterir (eşitse Flawless); Rough ve Flawed fiyatları büyük satışta tutmadığı için soluk.</p>
    <div class="table-wrap"><table><thead><tr><th>Gemstone</th>${[...Array(n).keys()].map((i) => `<th>${i + 1}.</th>`).join('')}</tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.name)}</td>${r.tiers.map((x, i) => `<td class="${x.label === r.pick ? 'best' : x.label === 'Fine' || x.label === 'Flawless' ? '' : 'dim'}"><b>${x.label}</b>${x.where === 'npc' ? ' <span class="tag">NPC</span>' : thinTag(x.id)} <span class="muted small">${coins(x.per)}${i > 0 && r.tiers[0].per > 0 ? ` <span class="nowrap">(−%${((1 - x.per / r.tiers[0].per) * 100).toFixed(1)})</span>` : ''}</span></td>`).join('')}${'<td></td>'.repeat(n - r.tiers.length)}</tr>`).join('')}
    </tbody></table></div>
    <h3 id="gemHeld">Elimdeki gemstone'lar</h3>
    <label class="check" title="Fine'a craftlanamayacak kadar az kalan Rough ve Flawed gemler varsayılan olarak toplama katılmaz."><input type="checkbox" id="gemCountLow"${S.gemCountLow ? ' checked' : ''}> Fine'a craftlanamayan Rough/Flawed artıklarını da hesaba kat</label>
    <p class="muted small">Her tierdan kaç tane olduğunu yaz. Gemler sadece yukarı craftlanır (80 tane = 1 üst tier), üst tier aşağı çevrilemez, o yüzden elindeki üst tierlar en az o tierda satılır. Tam craft'a yetmeyen artanlar bulundukları tierda satılır. "En kârlı" seçeneği gemleri Fine'a kadar ya da Flawless'a kadar craftlayıp satmaktan hangisi daha çok kazandırıyorsa onu kullanır, çünkü Rough ve Flawed fiyatları büyük satışta tutmaz (sıralamada yine görünürler). "Ne yapmalı" sütunundan kendi seçtiğin tieri da hesaplatabilirsin.</p>
    <div class="table-wrap"><table><thead><tr><th>Gemstone</th>${GEM_TIERS.map(([, label]) => `<th>${label}</th>`).join('')}<th>Ne yapmalı</th><th>Sonuç (net)</th></tr></thead><tbody>
    ${types.map(holdRow).join('')}
    </tbody></table></div>
    <div id="gemHoldTotal">${gemHoldTotal(types)}</div>`;
  $('#gemCountLow').onchange = (ev) => { S.gemCountLow = ev.target.checked; save(); renderGemRank(); renderMineTotal(); };
  box.oninput = (ev) => {
    const { gem, k } = ev.target.dataset;
    if (!gem) return;
    S.gemHold[gem] = { ...S.gemHold[gem], [k]: k === 'target' ? ev.target.value : Number(ev.target.value) || 0 };
    save();
    $(`#gemRes-${gem}`).innerHTML = gemHoldHtml(gem);
    box.querySelector(`select[data-gem="${gem}"] option[value=best]`).textContent = bestOptionText(gem);
    $('#gemHoldTotal').innerHTML = gemHoldTotal(types);
    renderMineTotal();
  };
}

async function renderSellCraft() {
  const tbody = $('#scTable tbody');
  if (!await needMarket(tbody, 7)) return;
  if (!craftData) {
    tbody.innerHTML = '<tr><td colspan="7" class="muted">Craft tarifleri henüz oluşturulmadı. Fiyat toplayıcı bir sonraki çalışmasında ekleyecek.</td></tr>';
    return;
  }
  const q = $('#scSearch').value.trim().toLowerCase();
  let list = sellCraftRows();
  renderSellCraftCalc(list);
  if (S.scMarket !== 'all') list = list.filter((e) => e.market === S.scMarket);
  if (S.scHideMissing) list = list.filter((e) => !e.missing);
  if (S.scOnlyCraft) list = list.filter((e) => e.diff > 0);
  if (q) list = list.filter((e) => e.name.toLowerCase().includes(q) || e.id.toLowerCase().includes(q));
  const key = S.scSort;
  list.sort((a, b) => (a[key] == null ? 1 : b[key] == null ? -1 : b[key] - a[key]));
  const shown = list.slice(0, 500);
  tbody.innerHTML = shown.map((e) => {
    const better = e.diff == null ? '—' : e.diff > 0 ? '<span class="tag pos">Craftla, sat</span>' : '<span class="tag">Malzemeleri sat</span>';
    const cls = e.diff == null ? '' : e.diff > 0 ? 'pos' : 'neg';
    const where = e.out.where === 'npc' ? 'NPC' : e.market === 'ah' ? 'AH' : e.market === 'bazaar' ? 'Bazaar' : '?';
    const demand = e.demand == null ? '—' : e.market === 'ah' ? `${e.demand} ilan` : `${coins(e.demand)}/hf`;
    return `<tr data-id="${esc(e.id)}">
      <td>${esc(e.name)}${e.out.where === 'bazaar' || e.out.where === 'ah' ? thinTag(e.id) : ''}</td>
      <td><span class="tag">${where}</span></td>
      <td class="num">${coins(e.directNet)}</td>
      <td class="num">${coins(e.craftNet)}</td>
      <td>${better}</td>
      <td class="num ${cls}">${coins(e.diff)}${e.diffPct != null && e.diff > 0 ? ` <span class="muted small">%${e.diffPct.toFixed(1)}</span>` : ''}</td>
      <td class="num">${demand}</td>
    </tr>${scOpen === e.id ? sellCraftDetail(e) : ''}`;
  }).join('') || '<tr><td colspan="7" class="muted">Filtrelere uyan item yok.</td></tr>';
  $('#scNote').textContent = `${list.length} item${list.length > shown.length ? `, ilk ${shown.length} tanesi gösteriliyor (aramayla daralt)` : ''}. Malzemeleri görmek için satıra tıkla. `
    + `Bazaar satışından %${S.bzTax} vergi (ayarlardan değişir), AH satışından ilan ve claim ücreti düşüldü. `
    + (S.scNpc ? 'NPC\'ye satmak daha iyiyse o kullanıldı (NPC\'de vergi yok). ' : '')
    + 'Değerler 1 adet craftlanan item için.';
}

// ---------- Mining profits ----------
// Every mined material in one tab: amounts come from the sacks (or are typed), each material shows
// its routes (sell raw / Enchanted, forge into a key, Refined, Plate…), and the bottom adds up the
// route chosen for every material ticked for the total.
// scripts/mod-values.mjs repeats these rules for the Minecraft mod: change it together with them.
const MINE = [
  // noSell: selling raw or Enchanted isn't realistic in bulk, so only the forge/craft routes are
  // offered, and what is left over after the last full forge stays with you (counted as 0).
  { id: 'TUNGSTEN', noSell: true, name: 'Tungsten', raw: 'TUNGSTEN', ench: 'ENCHANTED_TUNGSTEN', refined: 'REFINED_TUNGSTEN', plate: 'TUNGSTEN_PLATE', key: 'TUNGSTEN_KEY' },
  { id: 'UMBER', noSell: true, name: 'Umber', raw: 'UMBER', ench: 'ENCHANTED_UMBER', refined: 'REFINED_UMBER', plate: 'UMBER_PLATE', key: 'UMBER_KEY' },
  // Glacite is never sold raw or Enchanted (Mito, 2026-11-15): only Glacite Amalgamation.
  { id: 'GLACITE', noSell: true, name: 'Glacite', raw: 'GLACITE', ench: 'ENCHANTED_GLACITE', refined: 'GLACITE_AMALGAMATION', refLabel: 'Glacite Amalgamation', preferRefined: true },
  { id: 'MITHRIL', name: 'Mithril', raw: 'MITHRIL_ORE', ench: 'ENCHANTED_MITHRIL', refined: 'REFINED_MITHRIL' },
  { id: 'TITANIUM', name: 'Titanium', raw: 'TITANIUM_ORE', ench: 'ENCHANTED_TITANIUM', refined: 'REFINED_TITANIUM' },
  { id: 'HARD_STONE', noSell: true, name: 'Hard Stone', raw: 'HARD_STONE', ench: 'ENCHANTED_HARD_STONE', craftUp: 'CONCENTRATED_STONE' },
  // Drops that turn into nothing else: only sold as they are.
  { id: 'REFINED_MINERAL', name: 'Refined Mineral', raw: 'REFINED_MINERAL', simple: true, view: 'OTHER' },
  { id: 'GLOSSY_GEMSTONE', name: 'Glossy Gemstone', raw: 'GLOSSY_GEMSTONE', simple: true, view: 'OTHER' },
  { id: 'SUSPICIOUS_SCRAP', name: 'Suspicious Scrap', raw: 'SUSPICIOUS_SCRAP', simple: true, view: 'OTHER' },
  // Classic ores (Mito, 2026-11-13): only sold as Enchanted Block (`top`; Obsidian has no block, so
  // Enchanted Obsidian). What doesn't make a full block stays with you, like Tungsten/Umber.
  ...[
    ['COAL', 'Coal', 'COAL', 'ENCHANTED_COAL', 'ENCHANTED_COAL_BLOCK'],
    ['IRON', 'Iron', 'IRON_INGOT', 'ENCHANTED_IRON', 'ENCHANTED_IRON_BLOCK'],
    ['GOLD', 'Gold', 'GOLD_INGOT', 'ENCHANTED_GOLD', 'ENCHANTED_GOLD_BLOCK'],
    // Copper Ingot (SkyBlock 0.28, Golemforge; Mining Sack, Bazaar). Raw Copper/Iron/Gold are NPC-only
    // and nearly worthless: not counted (Mito, 2026-12-19).
    ['COPPER', 'Copper', 'COPPER_INGOT', 'ENCHANTED_COPPER_INGOT', 'ENCHANTED_COPPER_BLOCK'],
    ['DIAMOND', 'Diamond', 'DIAMOND', 'ENCHANTED_DIAMOND', 'ENCHANTED_DIAMOND_BLOCK'],
    ['LAPIS', 'Lapis', 'INK_SACK:4', 'ENCHANTED_LAPIS_LAZULI', 'ENCHANTED_LAPIS_LAZULI_BLOCK'],
    ['REDSTONE', 'Redstone', 'REDSTONE', 'ENCHANTED_REDSTONE', 'ENCHANTED_REDSTONE_BLOCK'],
    ['EMERALD', 'Emerald', 'EMERALD', 'ENCHANTED_EMERALD', 'ENCHANTED_EMERALD_BLOCK'],
    ['QUARTZ', 'Quartz', 'QUARTZ', 'ENCHANTED_QUARTZ', 'ENCHANTED_QUARTZ_BLOCK'],
    ['OBSIDIAN', 'Obsidian', 'OBSIDIAN', 'ENCHANTED_OBSIDIAN', null],
  ].map(([id, name, raw, ench, eblock]) => ({ id: `ORE_${id}`, name, noSell: true, ore: true, raw, ench, eblock, top: eblock || ench, view: 'ORE' })),
];
// Coal (Mito, 2026-11-29): never sold as Enchanted Coal Block (it pays ~1 coin per Coal against ~9 for
// Enchanted Coal). Sold as Enchanted Coal or crafted into another item; the card compares them and the
// best one counts. Recipes checked on the wiki (Enchanted Coal / Enchanted Charcoal / Enchanted Coal
// Block pages; Sulphuric Coal takes 12 Enchanted Coal since SkyBlock 0.28, was 16, NEU repo agrees). Only crafts from Enchanted Coal count (Mito: not raw Coal ones like Enchanted Charcoal).
// Items only on the Auction House (Hyper Furnace, Repelling Candle) and non-sellable ones (minions,
// sacks) are left out. `ench`/`raw` = Coal used per craft, `out` = pieces made, `buy` = bought
// ingredients (a list = the cheapest of them, e.g. any wood). Same list in scripts/mod-values.mjs.
const COAL_CRAFTS = [
  { product: 'SULPHURIC_COAL', label: 'Sulphuric Coal craftla', ench: 12, out: 4, buy: [['ENCHANTED_SULPHUR', 1]] },
  { product: 'ENCHANTED_LAVA_BUCKET', label: 'Enchanted Coal Block → Enchanted Lava Bucket', ench: 320, out: 1, buy: [['ENCHANTED_IRON', 3]] },
];
Object.assign(MINE.find((m) => m.id === 'ORE_COAL'), { view: 'COAL', crafts: COAL_CRAFTS, top: 'ENCHANTED_COAL' });
const forgeRecipe = (id) => recipes.find((r) => r.id === id);
const fmtAmt = (n, d = 0) => n.toLocaleString('tr-TR', { maximumFractionDigits: d });
// Raw pieces per Enchanted, from the crafting table recipe (160 for most).
function enchRatio(m) {
  const c = craftsBy.get(m.ench)?.find((x) => x.inputs.length === 1 && x.inputs[0].id === m.raw);
  return c ? c.inputs[0].count / c.count : 160;
}

// Extra ingredients of a forge recipe (everything but `skip`), bought at the chosen buy mode.
function extras(r, skip) {
  return r.inputs.filter((i) => i.id !== skip).map((i) => {
    const b = marketBuy(i.id);
    return { id: i.id, count: i.count, unit: b.unit, total: b.unit == null ? null : b.unit * i.count };
  });
}

// One route: `n` forges of the product, `leftover` Enchanted sold as is.
// `stages` are [jobs, seconds per job] run back to back on the forge slots.
function metalRoute(m, label, product, n, extraCost, leftover, stages, missing, npc = false) {
  const { slots, qfLevel } = effective();
  const k = 1 - forgeCut(qfLevel) / 100;
  const sale = npc ? { net: npcUnit(product), demand: null } : marketSell(product);
  const ok = !missing && sale.net != null && extraCost != null;
  // Enchanted left over after the last full forge is kept, never sold (counted as 0).
  const slotSec = stages.reduce((t, [jobs, sec]) => t + jobs * sec * k, 0);
  const wallSec = stages.reduce((t, [jobs, sec]) => t + Math.ceil(jobs / slots) * sec * k, 0);
  return {
    label, product, n, extraCost, leftover,
    gross: sale.net == null ? null : sale.net * n,
    total: ok ? sale.net * n - extraCost : null,
    slotSec, wallSec, demand: sale.demand, npc, unit: sale.net,
  };
}

// Routes for `enchAmount` whole Enchanted pieces (raw left over is added by the caller).
// Perfect Plate pair of a metal: the other metal, how many of its Plates its held Enchanted makes,
// and what one own Plate is worth on this route (its sale + half the Perfect Plate's gain over
// selling both Plates; Mithril Plate bought), and with the other Plate bought too. Null if the recipe or a price is missing.
function perfectPair(m) {
  const recipe = forgeRecipe('PERFECT_PLATE');
  if (!m.plate || !recipe?.inputs.some((i) => i.id === m.plate)) return null;
  const om = MINE.find((x) => x !== m && x.plate && recipe.inputs.some((i) => i.id === x.plate));
  if (!om) return null;
  const buy = recipe.inputs.filter((i) => i.id !== m.plate && i.id !== om.plate);
  const bought = buy.reduce((t, i) => { const u = marketBuy(i.id).unit; return t == null || u == null ? null : t + u * i.count; }, 0);
  const sale = marketSell('PERFECT_PLATE').net, own = marketSell(m.plate).net, oth = marketSell(om.plate).net;
  const value = [bought, sale, own, oth].some((x) => x == null) ? null : own + (sale * (recipe.count || 1) - bought - own - oth) / 2;
  // With the other metal's Plate bought too (Mito, 2026-11-15, later): only when that beats selling the Plate.
  const othBuy = marketBuy(om.plate).unit;
  const valueBuy = bought == null || sale == null || othBuy == null ? null : sale * (recipe.count || 1) - bought - othBuy;
  const buyOk = valueBuy != null && own != null && valueBuy > own;
  const oh = mineHold(om), oRef = forgeRecipe(om.refined), oPlate = forgeRecipe(om.plate);
  const perE = (oRef?.inputs.find((i) => i.id === om.ench)?.count || 160) * (oPlate?.inputs.find((i) => i.id === om.refined)?.count || 4);
  const other = Math.floor((oh.ench + Math.floor(oh.raw / enchRatio(om))) / perE);
  return { recipe, om, other, value, buy, valueBuy, buyOk };
}

// Every route that sells an item the NPC buys gets a twin selling it to the NPC instead (Mito,
// 2026-12-03: NPC is compared like every other method). Same amounts, costs and forge time; the sale is
// the untaxed NPC price. Perfect Plate rows (split value) and items without an NPC price get none.
const npcLabel = (label) => (/ olarak sat$/.test(label) ? label.replace(/ olarak sat$/, " NPC'ye sat") : `${label} → NPC'ye sat`);
function npcTwin(r) {
  const unit = npcUnit(r.product);
  if (unit == null || r.pair) return null;
  const gross = unit * r.n;
  return { ...r, label: npcLabel(r.label), npc: true, unit, demand: null, gross, total: r.extraCost == null ? null : gross - r.extraCost };
}
function metalRoutes(m, enchAmount, rate = false) {
  const rows = metalRoutesMarket(m, enchAmount, rate);
  return rows.flatMap((r) => [r, npcTwin(r)].filter(Boolean));
}
function metalRoutesMarket(m, enchAmount, rate = false) {
  const ratio = enchRatio(m);
  const rows = [];
  const raw = marketSell(m.raw);
  if (!m.noSell) {
    if (raw.net != null) rows.push(metalRoute(m, 'Ham olarak sat', m.raw, enchAmount * ratio, 0, 0, [], false));
    rows.push(metalRoute(m, 'Enchanted olarak sat', m.ench, enchAmount, 0, 0, [], false));
  }

  // Coal: sold as Enchanted Coal, or crafted into another item (crafting table, no forge time).
  if (m.crafts) {
    rows.push(metalRoute(m, `${anyName(m.ench)} olarak sat`, m.ench, enchAmount, 0, 0, [], false));
    for (const c of m.crafts) {
      const perE = c.ench ?? c.raw / ratio; // Enchanted used per craft
      const k = Math.floor(enchAmount / perE + 1e-9);
      const ex = c.buy.map(([id, count]) => {
        const pick = Array.isArray(id) ? id.reduce((b, x) => { const u = marketBuy(x).unit; return u != null && (b == null || u < marketBuy(b).unit) ? x : b; }, null) || id[0] : id;
        const unit = marketBuy(pick).unit;
        return { id: pick, count, unit, total: unit == null ? null : unit * count };
      });
      const cost = ex.some((e) => e.total == null) ? null : ex.reduce((t, e) => t + e.total, 0) * k;
      const used = c.ench ? `${c.ench} ${anyName(m.ench)}` : `${c.raw} ${anyName(m.raw)}`;
      rows.push({
        // Crafts the held Enchanted Coal makes alone; the rest needs raw Coal crafted into Enchanted first.
        ...metalRoute(m, c.label, c.product, k * c.out, cost, enchAmount - k * perE, [], false), extras: ex, crafts: k,
        heldCrafts: c.ench ? Math.min(k, Math.floor(mineHold(m).ench / perE + 1e-9)) : k,
        recipe: `${used} + ${ex.map((e) => `${e.count} ${anyName(e.id)}`).join(' + ')} → ${c.out} adet`,
      });
    }
    return rows;
  }

  // Ores: one route, sold as Enchanted Block (or Enchanted when there is no block).
  if (m.ore) {
    const per = m.top === m.ench ? 1 : craftsBy.get(m.top)?.find((x) => x.inputs.length === 1 && x.inputs[0].id === m.ench)?.inputs[0].count || 160;
    const n = Math.floor(enchAmount / per);
    rows.push({ ...metalRoute(m, `${anyName(m.top)} olarak sat`, m.top, n, 0, enchAmount - n * per, [], false), per: per > 1 ? per : undefined });
    return rows;
  }

  const keyR = m.key && forgeRecipe(m.key);
  if (keyR) {
    const per = keyR.inputs.find((i) => i.id === m.ench)?.count;
    const n = per ? Math.floor(enchAmount / per) : 0;
    const ex = extras(keyR, m.ench);
    const cost = ex.some((e) => e.total == null) ? null : ex.reduce((t, e) => t + e.total, 0) * n;
    rows.push({ ...metalRoute(m, 'Anahtar', m.key, n, cost, enchAmount - n * (per || 0), [[n, keyR.duration]], !per), extras: ex, per });
  }

  // A crafting table step (no forge time), e.g. Enchanted Hard Stone → Concentrated Stone.
  const upC = m.craftUp && craftsBy.get(m.craftUp)?.find((x) => x.inputs.length === 1 && x.inputs[0].id === m.ench);
  if (upC) {
    const per = upC.inputs[0].count / upC.count;
    const n = Math.floor(enchAmount / per);
    rows.push({ ...metalRoute(m, `${anyName(m.craftUp)} craftla`, m.craftUp, n, 0, enchAmount - n * per, [], false), per });
  }

  const refLabel = m.refLabel || 'Refined';
  const refR = m.refined && forgeRecipe(m.refined);
  const refPer = refR?.inputs.find((i) => i.id === m.ench)?.count;
  if (refR && refPer) {
    const n = Math.floor(enchAmount / refPer);
    const ex = extras(refR, m.ench);
    const cost = ex.some((e) => e.total == null) ? null : ex.reduce((t, e) => t + e.total, 0) * n;
    rows.push({ ...metalRoute(m, refLabel, m.refined, n, cost, enchAmount - n * refPer, [[n, refR.duration]], false), extras: ex, per: refPer });

    const plateR = m.plate && forgeRecipe(m.plate);
    const perPlate = plateR?.inputs.find((i) => i.id === m.refined)?.count;
    if (plateR && perPlate) {
      const p = Math.floor(enchAmount / (refPer * perPlate));
      const ex2 = extras(plateR, m.refined);
      const one = ex2.some((e) => e.total == null) || cost == null ? null : ex2.reduce((t, e) => t + e.total, 0);
      const refCost = ex.reduce((t, e) => t + (e.total ?? 0), 0) * perPlate;
      rows.push({
        ...metalRoute(m, `${refLabel} → Plate`, m.plate, p, one == null ? null : (one + refCost) * p,
          enchAmount - p * refPer * perPlate, [[p * perPlate, refR.duration], [p, plateR.duration]], false),
        extras: ex2, per: refPer * perPlate,
      });

      // One step further: the Plate into a Perfect Plate (Mito, 2026-11-15). Mithril Plate is bought;
      // the other metal's Plate comes from its own held Enchanted first (that gain is split half and half
      // between the Tungsten and Umber cards, so the two cards add up to one Perfect Plate), then bought
      // when that pays more than selling the Plate.
      const pp = perfectPair(m);
      if (pp) {
        // Paired with the other metal's own Plates first; the rest with a bought one when that pays
        // more than selling the Plate (Mito, 2026-11-15), else sold as Plates.
        const own = rate ? (pp.other >= 1 ? p : 0) : Math.min(p, pp.other);
        const nb = pp.buyOk ? p - own : 0;
        const n = own + nb;
        const r = metalRoute(m, `${refLabel} → Plate → Perfect Plate`, m.plate, p, one == null ? null : (one + refCost) * p,
          enchAmount - p * refPer * perPlate, [[p * perPlate, refR.duration], [p, plateR.duration], [n, pp.recipe.duration]], false);
        const gross = pp.value == null || r.gross == null ? null
          : pp.value * own + (nb ? pp.valueBuy * nb : 0) + (r.gross / Math.max(1, p)) * (p - n);
        if (n > 0) rows.push({
          ...r, n, product: 'PERFECT_PLATE', gross, total: gross == null || r.extraCost == null ? null : gross - r.extraCost,
          extras: ex2, per: refPer * perPlate, pair: pp, own, nb, short: p - n,
        });
      }
    }
  }
  return rows;
}

// Amounts held of one material: { raw, ench } as typed or pulled from the sacks.
const mineHold = (m) => ({ raw: Math.max(0, Number(S.mine[m.id]?.raw) || 0), ench: Math.max(0, Number(S.mine[m.id]?.ench) || 0) });

// All routes of one material with what is held, the best one and the chosen one.
function mineCalc(m) {
  const { raw, ench } = mineHold(m);
  if (m.simple) {
    const rows = [metalRoute(m, 'Olduğu gibi sat', m.raw, raw, 0, 0, [], false)];
    const t = npcTwin(rows[0]);
    if (t) rows.push({ ...t, label: "NPC'ye sat" });
    const best = rows.reduce((b, r) => (r.total != null && (!b || r.total > b.total) ? r : b), null) || rows[0];
    const chosen = rows.find((r) => r.label === mineRouteView[m.id]) || best;
    return { raw, ench: 0, whole: 0, rawLeft: 0, rows, best, chosen, has: raw > 0 };
  }
  const ratio = enchRatio(m);
  const whole = ench + Math.floor(raw / ratio);
  const rawLeft = raw - Math.floor(raw / ratio) * ratio;
  // Raw that doesn't make a full Enchanted is kept on every route but "sell raw" (counted as 0).
  // Selling raw: Enchanted can't be made back into raw, so what is held as Enchanted is sold as Enchanted (the mod's
  // sell plan does the same).
  const enchSale = Math.max(marketSell(m.ench).net ?? -Infinity, npcUnit(m.ench) ?? -Infinity);
  const rows = metalRoutes(m, whole).map((r) => {
    if (r.product !== m.raw) return r;
    const total = r.unit == null || (ench && enchSale === -Infinity) ? null : r.unit * raw + (ench ? enchSale * ench : 0);
    return { ...r, n: raw, also: ench, gross: total, total };
  });
  const best = rows.reduce((b, r) => (r.total != null && (r.n > 0 || r.product === m.ench) && (!b || r.total > b.total) ? r : b), null);
  // The selected route is the most profitable one by default (Mito, 2026-11-15: a saved click kept
  // e.g. Tungsten on 'Anahtar' after prices/amounts changed). A click on another route only lasts
  // until the page is reloaded (not saved). preferRefined (Glacite, Mito 2026-11-12): the default
  // is always the forge route (Amalgamation) even when another row is tagged "En kârlı".
  const pick = mineRouteView[m.id];
  const chosen = rows.find((r) => r.label === pick)
    || (m.preferRefined && rows.find((r) => r.product === m.refined && r.total != null && r.n > 0)) || best
    // Not enough for even one: still the forge route (0 coins, all kept), never a sell route.
    || (m.preferRefined && rows.find((r) => r.product === m.refined))
    // Same for the other materials (Tungsten, Umber, Hard Stone, ores): the route that needs the least,
    // so the total says what is missing ('… için yetmiyor') instead of a missing price.
    || rows.filter((r) => r.per && r.n === 0 && r.product !== m.raw && r.product !== m.ench).sort((a, b) => a.per - b.per)[0] || null;
  return { raw, ench, whole, rawLeft, rows, best, chosen, has: raw > 0 || ench > 0 };
}

// Crafted / forged forms of a material that are already held (Refined, Plate, key, Amalgamation,
// Concentrated Stone). Shown on their own line and valued at their own sale price; they never feed
// the routes above, which only use raw and Enchanted (Mito, 2026-11-14).
const craftedIds = (m) => (m.simple || m.ore ? [] : [m.refined, m.plate, m.key, m.craftUp].filter(Boolean));
function craftedCalc(m) {
  const rows = craftedIds(m).map((id) => {
    const n = Math.max(0, Math.floor(Number(S.refHold?.[id]) || 0));
    const unit = marketSell(id).net;
    return { id, n, unit, total: unit == null ? null : unit * n };
  });
  const held = rows.filter((r) => r.n > 0);
  return { rows, held, total: held.some((r) => r.total == null) ? null : held.reduce((t, r) => t + r.total, 0) };
}

// Route clicks, kept only for this page view (never saved).
const mineRouteView = {};

const inTotal = (id) => S.mineInTotal[id] !== false;

// ---------- items in the forge ----------
// Only forges that belong to the routes on this tab: Refined / Plate / key of each metal,
// Glacite Amalgamation, Perfect Plate, Skeleton Key and Perfect gemstones.
function isMineForge(id) {
  if (isGem(id, 'PERFECT') || id === 'PERFECT_PLATE' || id === 'SKELETON_KEY') return true;
  return MINE.some((m) => [m.refined, m.plate, m.key].includes(id));
}
// Hypixel keeps the forge as forge.forge_processes.forge_1 = { "1": { id, startTime, slot }, … }.
function readForge(member, all = false) {
  const out = [];
  for (const group of Object.values(member?.forge?.forge_processes || {})) {
    for (const [slot, p] of Object.entries(group || {})) {
      if (p?.id && (all || isMineForge(p.id))) out.push({ id: p.id, slot: Number(p.slot ?? slot), start: Number(p.startTime) || 0 });
    }
  }
  return out.sort((a, b) => a.slot - b.slot);
}
// One forge job with its value and when it is done (recipe time with the Quick Forge discount).
function forgeJob(f) {
  const r = forgeRecipe(f.id);
  const count = r?.count || 1;
  const net = marketSell(f.id).net;
  const end = r && f.start ? f.start + r.duration * 1000 * (1 - forgeCut(effective().qfLevel) / 100) : null;
  return { ...f, count, value: net == null ? null : net * count, end };
}
const forgeJobs = () => (S.forging || []).map(forgeJob);
function forgeLeft(end) {
  if (end == null) return '—';
  const left = end - Date.now();
  return left <= 0 ? '<span class="tag pos">Hazır</span>' : `${duration(left / 1000)} kaldı`;
}
const forgeEndText = (end) => (end == null ? '' : new Date(end).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }));
// "2× Refined Tungsten, 1× Perfect Plate" for the given jobs.
function forgeSummary(jobs) {
  const by = new Map();
  for (const j of jobs) by.set(j.id, (by.get(j.id) || 0) + j.count);
  return [...by].map(([id, n]) => `${fmtAmt(n)}× ${anyName(id)}`).join(', ');
}

// ---------- forge done notifications ----------
// A static page can't push on its own, so this works while the tab is open (it may be in the
// background). Jobs already done when they are first seen are not announced.
const forgeKey = (f) => `${f.slot}:${f.start}`;
const canNotify = () => 'Notification' in window;
function markDoneForges() {
  const now = Date.now();
  const keep = {};
  for (const j of (S.forgeAll || []).map(forgeJob)) {
    const k = forgeKey(j);
    if (S.forgeNotified[k] || (j.end != null && j.end <= now)) keep[k] = 1;
  }
  S.forgeNotified = keep;
}
function checkForgeDone() {
  if (!S.forgeNotify || !canNotify() || Notification.permission !== 'granted') return;
  const now = Date.now();
  // Jobs ending in the same clock minute go out as one notification: a finished job waits
  // while another one of its minute is still running.
  const minute = (t) => Math.floor(t / 60000);
  const open = (S.forgeAll || []).map(forgeJob).filter((j) => j.end != null && !S.forgeNotified[forgeKey(j)]);
  const done = open.filter((j) => j.end <= now && !open.some((o) => o.end > now && minute(o.end) === minute(j.end)));
  if (!done.length) return;
  for (const j of done) S.forgeNotified[forgeKey(j)] = 1;
  save();
  const body = done.map((j) => `Slot ${j.slot}: ${anyName(j.id)}${j.count > 1 ? ` ×${j.count}` : ''}`).join('\n');
  try {
    const n = new Notification(done.length > 1 ? `${done.length} forge bitti` : 'Forge bitti', { body, tag: 'forge-done' });
    n.onclick = () => { window.focus(); showTab('mine'); n.close(); };
  } catch { /* some mobile browsers only notify through a service worker */ }
  if ($('#tab-mine').classList.contains('active')) renderForging();
}
function nextForgeEnd() {
  const now = Date.now();
  const ends = (S.forgeAll || []).map(forgeJob).map((j) => j.end).filter((e) => e != null && e > now);
  return ends.length ? Math.min(...ends) : null;
}
function forgeNotifyHtml() {
  if (!canNotify()) return '<p class="muted small">Bu tarayıcı bildirimleri desteklemiyor.</p>';
  const perm = Notification.permission;
  const next = nextForgeEnd();
  const state = !S.forgeNotify ? ''
    : perm === 'denied' ? ' <span class="warn">Tarayıcı bildirimlere izin vermiyor; adres çubuğundaki site ayarlarından izin ver.</span>'
      : perm !== 'granted' ? ' <span class="warn">Bildirim izni bekleniyor.</span>'
        : next ? ` Sıradaki: ${forgeEndText(next)}.` : ' Bekleyen forge yok.';
  return `<p class="small"><label class="check"><input type="checkbox" id="forgeNotify"${S.forgeNotify ? ' checked' : ''}> Forge bitince bildirim gönder</label>${state}</p>
    <p class="muted small">Forgedaki her item için (yalnız bu tablodakiler değil) bitiş saatinde bildirim gelir. Bunun için bu sekme açık kalmalı, arka planda olabilir; tarayıcı kapalıyken bildirim gelmez. Yeni bir forge koyunca "Sack'lerden çek" ile listeyi yenile.</p>`;
}
async function setForgeNotify(on) {
  S.forgeNotify = on;
  if (on) {
    markDoneForges();
    if (canNotify() && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch { /* old Safari */ }
    }
  }
  save();
  renderForging();
}

function renderForging() {
  const box = $('#mineForge');
  if (!S.forging) { box.hidden = true; return; }
  box.hidden = false;
  // The card lists every forge job; only the ones on this tab's routes count towards the total.
  const jobs = (S.forgeAll || S.forging).map(forgeJob).map((j) => ({ ...j, mine: isMineForge(j.id) }));
  if (!jobs.length) {
    box.innerHTML = '<h3>Forgede olanlar</h3>' + forgeNotifyHtml() + '<p class="muted small">Son çekimde forge boştu.</p>';
    return;
  }
  const total = jobs.filter((j) => j.mine).reduce((a, j) => a + (j.value ?? 0), 0);
  const other = jobs.some((j) => !j.mine);
  box.innerHTML = `<h3>Forgede olanlar</h3>
    <div class="table-wrap"><table><thead><tr>
      <th>Slot</th><th>Item</th>
      <th class="num" title="Seçili satış yöntemiyle, vergi düşülmüş satış. Malzemeler zaten harcandığı için tamamı kazanç sayılır.">Değer (net)</th>
      <th class="num">Bitiş</th><th class="num">Kalan</th>
    </tr></thead><tbody>
    ${jobs.map((j) => `<tr><td>${j.slot}</td><td>${esc(anyName(j.id))}${j.count > 1 ? ` <span class="muted">×${j.count}</span>` : ''}${j.mine ? '' : ' <span class="tag" title="Bu sekmedeki yollarla ilgili değil; toplama eklenmez.">Toplama dahil değil</span>'}</td>
      <td class="num">${coins(j.value)}</td><td class="num small">${forgeEndText(j.end)}</td><td class="num">${forgeLeft(j.end)}</td></tr>`).join('')}
    </tbody></table></div>
    ${forgeNotifyHtml()}
    <p class="muted small">Madencilik itemleri toplam ${coins(total)} değerinde. "Sack'lerden çek" ile birlikte profilden alındı; bitiş zamanı tarif süresi ve Quick Forge seviyenle hesaplandı. Alttaki toplama "Forgedekiler" olarak eklenir.${other ? ' Bu sekmedeki yollarla ilgili olmayan itemler (ör. Portable Campfire) listede görünür ama toplama eklenmez.' : ''}</p>`;
}

function mineSection(m) {
  const { slots } = effective();
  const c = mineCalc(m);
  // Compared with selling Enchanted, or with the best route when selling isn't an option.
  const base = m.noSell ? c.best?.total : c.rows.find((r) => r.product === m.ench)?.total;
  const tr = c.rows.map((r) => {
    const diff = r.total != null && base != null ? r.total - base : null;
    const perHour = m.noSell ? (r.total != null && r.slotSec > 0 ? r.total / (r.slotSec / 3600) : null)
      : diff != null && r.slotSec > 0 ? diff / (r.slotSec / 3600) : null;
    const hcls = m.noSell ? '' : null;
    const dcls = diff == null || Math.abs(diff) < 0.5 ? '' : diff > 0 ? 'pos' : 'neg';
    // Craft routes (Coal): the whole amount to buy goes under the extra cost (Mito), not in 'Ek:'.
    // Split: what the held Enchanted Coal needs, and what raw Coal needs once crafted into Enchanted.
    const buyAll = r.crafts > 0 ? r.extras.filter((e) => e.count > 0).map((e) => {
      const held = e.count * r.heldCrafts, raw = e.count * (r.crafts - r.heldCrafts);
      return (held > 0 ? `<br><span class="small"><b>${fmtAmt(held)}× ${esc(anyName(e.id))} al</b></span>`
          + `<br><span class="muted small">elindeki ${esc(anyName(m.ench))} için</span>` : '')
        + (raw > 0 ? `<br><span class="small"><b>${held > 0 ? '+ ' : ''}${fmtAmt(raw)}× ${esc(anyName(e.id))} al</b></span><br><span class="muted small">ham ${esc(anyName(m.raw))}'ı önce ${esc(anyName(m.ench))}'a craftlarsan</span>` : '')
        + `<br><span class="muted small">tanesi ${coins(e.unit)}</span>`;
    }).join('') : '';
    const ex = r.crafts != null ? '' : (r.extras || []).filter((e) => e.count > 0)
      .map((e) => `${e.count}× ${esc(anyName(e.id))} (${coins(e.unit)})`).join(', ');
    const what = `${fmtAmt(r.n)}× ${esc(anyName(r.product))}${r.npc ? '' : thinTag(r.product)}${r.also ? ` + ${fmtAmt(r.also)}× ${esc(anyName(m.ench))}` : ''}`
      + (r.per ? ` <span class="muted small">(${r.per} Enchanted/adet)</span>` : '')
      + (r.npc ? `<br><span class="muted small">NPC ${coins(r.unit)}/adet, vergisiz</span>` : '')
      + (r.recipe ? `<br><span class="muted small">Tarif: ${esc(r.recipe)}</span>` : '')
      + (r.leftover > 0.001 ? `<br><span class="muted small">+ ${fmtAmt(r.leftover, 1)} Enchanted artar, sende kalır</span>` : '')
      + (c.rawLeft > 0 && r.product !== m.raw ? `<br><span class="muted small">+ ${fmtAmt(c.rawLeft)} ham artar, sende kalır</span>` : '')
      + (r.pair ? `<br><span class="muted small">${r.pair.buy.map((i) => esc(anyName(i.id))).join(', ')} alınır.`
        + (r.own ? ` ${fmtN(r.own)} tanesinde ${esc(anyName(r.pair.om.plate))} kendi ${esc(r.pair.om.name)}'inden forgelanır; bunların iki Plate'i satmaya göre farkı ${esc(m.name)} ve ${esc(r.pair.om.name)} kartlarına yarı yarıya yazılır.` : '')
        + (r.nb ? ` ${fmtN(r.nb)} tanesi için ${esc(anyName(r.pair.om.plate))} satın alınır (${coins(marketBuy(r.pair.om.plate).unit)}), Plate'i satmaktan kârlı.` : '')
        + (r.short ? ` <span class="warn">${fmtN(r.short)} tane ${esc(anyName(m.plate))} olarak satılır (${esc(r.pair.om.name)} yetmiyor, satın almak kârlı değil).</span>` : '')
        + '</span>' : '');
    const ench = m.simple ? 0 : c.whole + c.rawLeft / enchRatio(m);
    return `<tr>
      <td class="nowrap"><label class="check"><input type="radio" name="route-${m.id}" data-route="${m.id}" value="${esc(r.label)}"${r === c.chosen ? ' checked' : ''}> ${esc(r.label)}</label>${r === c.best ? ' <span class="tag pos">En kârlı</span>' : ''}</td>
      <td>${what}${ex ? `<br><span class="muted small">Ek: ${ex}</span>` : ''}</td>
      <td class="num">${r.extraCost ? coins(r.extraCost) : '—'}${buyAll}</td>
      <td class="num">${coins(r.gross)}</td>
      <td class="num${r === c.best ? ' best' : ''}">${coins(r.total)}</td>
      <td class="num">${ench > 0 && r.total != null ? coins(r.total / ench) : '—'}</td>
      <td class="num ${dcls}">${(r.product === m.ench && !m.crafts && !r.npc) || (m.noSell && r === c.best) ? '—' : coins(diff)}</td>
      <td class="num">${r.slotSec ? duration(r.wallSec) : '—'}</td>
      <td class="num ${hcls ?? dcls}">${coins(perHour)}</td>
      <td class="num">${r.demand == null ? '—' : `${coins(r.demand)}/hf`}</td>
    </tr>`;
  }).join('');
  return `<div class="card calc" data-mine-card="${m.id}">
    <h3>${m.name}${(() => {
      const jobs = forgeJobs().filter((j) => [m.refined, m.plate, m.key].includes(j.id));
      return jobs.length ? ` <span class="tag" title="Son çekimde forgede.">Forgede: ${esc(forgeSummary(jobs))}</span>` : '';
    })()}</h3>
    <div class="controls">
      <label>${m.simple ? 'Adet' : `Ham ${esc(anyName(m.raw))}`} <input type="number" min="0" step="1" data-mine="${m.id}" data-k="raw" value="${c.raw || ''}" placeholder="0"></label>
      ${m.simple ? '' : `<label>${esc(anyName(m.ench))} <input type="number" min="0" step="1" data-mine="${m.id}" data-k="ench" value="${c.ench || ''}" placeholder="0"></label>`}
      <label class="check"><input type="checkbox" data-mine-total="${m.id}"${inTotal(m.id) ? ' checked' : ''}> Toplama kat</label>
      ${m.simple ? '<span class="muted small">Forge ya da craft tarifi yok, olduğu gibi satılır.</span>' : `<span class="muted small">Toplam ${fmtAmt(c.whole + c.rawLeft / enchRatio(m), 1)} Enchanted değerinde (${fmtAmt(enchRatio(m))} ham = 1 Enchanted)</span>`}
    </div>
    ${craftedBox(m)}
    ${c.has ? `<div class="table-wrap"><table>
      <thead><tr>
        <th>Yol</th><th>Ne çıkar</th>
        <th class="num" title="Satın alınan ek malzemelerin toplamı.">Ek maliyet</th>
        <th class="num" title="Çıkan itemlerin seçili satış yöntemiyle, vergi düşülmüş toplamı.">Satış (net)</th>
        <th class="num" title="Satış − ek maliyet + artanların satışı. Hepsi aynı miktardan.">Toplam kazanç</th>
        <th class="num">Enchanted başına</th>
        ${m.noSell ? '<th class="num" title="Bu malzemenin en kârlı yoluna göre fark.">En kârlıya göre</th>'
          : '<th class="num" title="Enchanted olarak satmaya göre fazladan kazanç.">Enchanted satışına göre</th>'}
        <th class="num" title="Seçili slot sayınla ve Quick Forge indirimiyle tüm forgeların bitme süresi.">Forge süresi (${slots} slot)</th>
        ${m.noSell ? '<th class="num" title="Toplam kazanç ÷ harcanan forge slot-saati.">Kazanç / slot-saat</th>'
          : '<th class="num" title="Fazladan kazanç ÷ harcanan forge slot-saati.">Fark / slot-saat</th>'}
        <th class="num" title="Son 7 günde seçili satış yönteminin Bazaar hacmi.">Hacim (7g)</th>
      </tr></thead>
      <tbody>${tr}</tbody>
    </table></div>
    <p class="muted small">Soldaki yuvarlaktan hangi yolu seçersen alttaki toplamda o sayılır (varsayılan en kârlısı; seçimin kaydedilmez, sayfa yenilenince en kârlıya döner).${m.crafts ? ' Coal hiç Enchanted Coal Block olarak satılmaz: Enchanted Coal olarak satılır ya da başka iteme craftlanır (ek malzemeler satın alınmış sayılır). Son craft\'a yetmeyen kısım sende kalır ve toplama katılmaz. Mod da Coal\'ı en kârlı yola göre değerler.' : m.noSell ? ' Ham ya da Enchanted satış büyük miktarda gerçekçi olmadığı için seçenek değil; son forge\'a yetmeyen kısım sende kalır ve toplama katılmaz.' : ' Son forge\'a yetmeyen Enchanted ve ham artıkları satılmaz, sende kalır ve toplama katılmaz.'}</p>`
    : '<p class="muted small">Adet yaz ya da yukarıdan "Sack\'lerden çek".</p>'}
    ${m.id === 'UMBER' || (m.id === 'TUNGSTEN' && S.mineView === 'TUNGSTEN') ? perfectSection() : ''}
    ${m.id === 'GLACITE' ? amalgSection() : ''}
  </div>`;
}

// "Elindeki hazır" box of a card: held crafted forms, typed or pulled, apart from raw/Enchanted.
function craftedBox(m) {
  const h = craftedCalc(m);
  if (!h.rows.length) return '';
  const inputs = h.rows.map((r) => `<label>${esc(anyName(r.id))} <input type="number" min="0" step="1" data-ref-hold="${r.id}" value="${r.n || ''}" placeholder="0"></label>`).join('');
  const list = h.held.map((r) => `${fmtAmt(r.n)}× ${esc(anyName(r.id))}${thinTag(r.id)} → ${coins(r.total)}`).join(' · ');
  return `<div class="held-crafted">
    <div class="controls"><b>↳ ${esc(m.name)}'ten craftlanmış, elindeki hazır</b>${inputs}</div>
    <p class="muted small">${h.held.length ? `${list}${h.held.length > 1 ? ` · toplam ${coins(h.total)}` : ''}. ` : ''}Ayrı sayılır: yukarıdaki ham/Enchanted ${esc(m.name)} hesabına girmez, olduğu gibi satılmış gibi değerlenir; alttaki toplamda ${esc(m.name)}'in hemen altında ayrı satır.</p>
  </div>`;
}

// Gemstone types on the Bazaar, and the totals of what is held.
const gemTypes = () => Object.keys(market.bz).map((id) => id.match(/^ROUGH_([A-Z]+)_GEM$/)?.[1]).filter(Boolean).sort();
function gemTotals() {
  const types = gemTypes();
  const chosen = types.map((t) => gemPlan(t, S.gemHold[t]?.target || 'best')).filter(Boolean);
  const best = types.map((t) => gemPlan(t, 'best')).filter(Boolean);
  return { chosen: chosen.reduce((a, p) => a + p.total, 0), best: best.reduce((a, p) => a + p.total, 0), has: chosen.length > 0 };
}

// Chosen route that can't make even one piece: what is missing (it all stays with you, 0 coins).
function shortText(m, c) {
  const r = c.chosen;
  if (!r || r.n > 0 || !r.per || m.simple) return null;
  const have = c.whole + c.rawLeft / enchRatio(m);
  return `${anyName(r.product)} için yetmiyor: ${fmtAmt(Math.ceil(r.per - have))} ${anyName(m.ench)} eksik, sende kalır`;
}

// ---------- drops sold as they are ----------
// Sellable things from mining that no material card shows, so it is clear what they sell for and where
// (Mito, 2026-12-24: corpse drops, then "hepsi olsun" for the rest). One view and one row in the total per
// group; an item stands in one group only, so nothing is counted twice.
// Sources: hypixelskyblock.minecraft.wiki (Frozen_Corpses, Fossil_Excavator, Crystal_Nucleus, Treasure_Chest and
// the item pages, read 2026-12-24). Items: [id, where it drops, tag]. A tagged row starts unticked, because
// the item is usually kept (forge ingredient, essence shop).
const CORPSE_NAMES = { L: 'Lapis', T: 'Tungsten', U: 'Umber', V: 'Vanguard' };
const corpses = (s) => (s.length === 4 ? 'Hepsi' : [...s].map((k) => CORPSE_NAMES[k]).join(', '));
const KEEP_FORGE = ['forge / anahtar', 'Forge malzemesi: Skeleton Key ya da Vanguard corpse için saklayabilirsin, o yüzden toplama kendiliğinden katılmaz.'];
const KEEP_MIX = ['forge', 'Forge malzemesi: saklayabilirsin, o yüzden toplama kendiliğinden katılmaz.'];
const KEEP_ESS = ['saklanabilir', 'Essence shop ve yıldızlar için saklayabilirsin, dungeon\'dan da gelir; o yüzden toplama kendiliğinden katılmaz.'];
const KEEP_CRAFT = ['craft', 'Altı robot parçasından craftlanır.'];
const DROP_NAMES = {
  ESSENCE_FOSSIL: 'Fossil Essence', ESSENCE_GOLD: 'Gold Essence', ESSENCE_DIAMOND: 'Diamond Essence',
  DYE_FOSSIL: 'Fossil Dye', DYE_JADE: 'Jade Dye', DYE_NYANZA: 'Nyanza Dye',
  'SCATHA;0': 'Scatha Pet (Common)', 'BAL;0': 'Bal Pet (Common)',
  ENCHANTMENT_FORTUNE_4: 'Fortune IV kitabı', ENCHANTMENT_PALEONTOLOGIST_1: 'Paleontologist I kitabı',
};
const dropName = (id) => DROP_NAMES[id] || vgName(id);
const HELD_FROM = 'Adetler "Sack\'lerden çek" ile sack, envanter, ender chest, storage ve personal vault\'tan gelir, elle de yazabilirsin.';
const DROP_GROUPS = [
  { id: 'CORPSE', name: 'Corpse dropları', from: 'Hangi corpse',
    intro: `Corpse'tan çıkan ve başka kartta olmayan itemler: tanesi kaça, nereye satılır. ${HELD_FROM}`,
    foot: 'Diğer corpse dropları kendi yerinde: Enchanted Tungsten/Umber/Glacite, Refined, Plate, Tungsten/Umber Key ve Glacite Amalgamation kendi kartlarında, Suspicious Scrap ve gemstone\'lar kendi görünümlerinde. Crystal\'lar satılamaz.',
    items: [
      ['GLACITE_JEWEL', corpses('L')], ['GOBLIN_EGG', corpses('L')], ['GOBLIN_EGG_GREEN', corpses('L')], ['GOBLIN_EGG_YELLOW', corpses('L')],
      ['GOBLIN_EGG_RED', corpses('L')], ['GOBLIN_EGG_BLUE', corpses('TUV')], ['ENCHANTMENT_ICE_COLD_1', corpses('TUV')],
      ['DWARVEN_OS_METALLIC_MINIS', corpses('TUV')], ['DEAD_MANS_CHESTPLATE', corpses('TUV')], ['FROZEN_SCUTE', corpses('TUV')],
      ['CAGED_WISP', corpses('TUV')], ['SHATTERED_PENDANT', corpses('V')], ['DYE_FROSTBITTEN', corpses('LTUV')],
      ['BEJEWELED_HANDLE', corpses('L'), KEEP_FORGE], ['MITHRIL_PLATE', corpses('TUV'), KEEP_FORGE], ['SKELETON_KEY', corpses('TUV'), KEEP_FORGE],
    ] },
  { id: 'FOSSIL', name: 'Fosil ve Glacite dropları', from: 'Nereden',
    intro: `Fossil Excavator'dan, mineshaft'tan ve Glacite moblarından gelenler. ${HELD_FROM} Essence miktarı profilinden okunur.`,
    foot: 'Glacite Jewel Corpse dropları\'nda, Glacite Amalgamation Glacite kartında, Suspicious Scrap kendi görünümünde. Fosil petlerinin çoğunu forgelamak için HotM VII ve fosili bir kez Dr. Stone\'a bağışlamış olmak gerekir.',
    items: [
      ['ESSENCE_FOSSIL', 'Excavator, mineshaft fosil blokları'],
      ...['FOOTPRINT_FOSSIL', 'WEBBED_FOSSIL', 'SPINE_FOSSIL', 'TUSK_FOSSIL', 'CLUBBED_FOSSIL', 'UGLY_FOSSIL'].map((id) => [id, 'Excavator']),
      ['LITTLEFOOT_FLUFF', 'Littlefoot'], ['GLACITE_SHARD', 'Glacite mobları (mineshaft)'], ['DYE_FOSSIL', 'Excavator (çok nadir)'],
      ['FOSSIL_THE_FISH', 'Excavator'], ['ENCHANTMENT_PALEONTOLOGIST_1', 'Excavator'],
      ['ESSENCE_GOLD', 'Excavator, Crystal Hollows sandıkları, Nucleus', KEEP_ESS], ['ESSENCE_DIAMOND', 'Excavator, Crystal Hollows sandıkları, Nucleus', KEEP_ESS],
    ] },
  { id: 'HOLLOWS', name: 'Crystal Hollows dropları', from: 'Nereden',
    intro: `Crystal Hollows mobları, sandıkları ve Crystal Nucleus ödülleri. ${HELD_FROM} Pet adedini elle yaz.`,
    foot: 'Goblin Egg\'lerin beş rengi de Corpse dropları\'nda, gemstone\'lar Gemstone\'da, Gold/Diamond Essence Fosil ve Glacite dropları\'nda.',
    items: [
      ['WORM_MEMBRANE', 'Stoneworm, Scatha'], ['SCATHA;0', 'Scatha'], ['DWARVEN_OS_BLOCK_BRAN', 'Scatha'],
      ['SLUDGE_JUICE', 'Sludge, Jungle sandıkları'], ['JUNGLE_KEY', 'Key Guardian'], ['JUNGLE_HEART', 'Jungle sandıkları'],
      ['CORLEONITE', 'Boss Corleone'], ['TREASURITE', 'Team Treasurite, Mithril Deposits sandıkları, Nucleus'],
      ...['SYNTHETIC_HEART', 'ELECTRON_TRANSMITTER', 'CONTROL_SWITCH', 'ROBOTRON_REFLECTOR', 'FTX_3070', 'SUPERLITE_MOTOR'].map((id) => [id, 'Automaton']),
      ['PRECURSOR_APPARATUS', '6 robot parçası', KEEP_CRAFT],
      ['YOGGIE', 'Yog, Bal'], ['BAL;0', 'Bal'], ['OIL_BARREL', 'Sandıklar, Nucleus'], ['ASCENSION_ROPE', 'Sandıklar'],
      ['WISHING_COMPASS', 'Sandıklar, Nucleus'], ['PICKONIMBUS', 'Sandıklar, Nucleus'],
      ['DIVAN_ALLOY', 'Nucleus (çok nadir)'], ['DYE_JADE', 'Nucleus (çok nadir)'], ['PET_ITEM_QUICK_CLAW', 'Nucleus (çok nadir)'],
      ['JADERALD', 'Nucleus'], ['PRECIOUS_PEARL', 'Nucleus'], ['DIVAN_FRAGMENT', 'Nucleus'], ['CLAW_FOSSIL', 'Nucleus'], ['HELIX', 'Nucleus'],
      ['RECALL_POTION', 'Nucleus'], ['ENCHANTMENT_FORTUNE_4', 'Nucleus'], ['DWARVEN_OS_GEMSTONE_GRAHAMS', 'Nucleus'], ['BOB_OMB', 'Nucleus'],
      ['GEMSTONE_MIXTURE', 'Nucleus, forge', KEEP_MIX],
    ] },
  { id: 'DWARVEN', name: 'Dwarven Mines dropları', from: 'Nereden',
    intro: `Dwarven Mines ve Deep Caverns'tan gelenler. ${HELD_FROM}`,
    foot: 'Goblin Egg\'lerin beş rengi de Corpse dropları\'nda.',
    items: [
      ['STARFALL', 'Star Sentry, Fallen Star, Treasure Hoarder'], ['PLASMA', 'Ghost, Mithril Grubber'], ['SORROW', 'Ghost'], ['VOLTA', 'Ghost'],
      ['GHOST_BOOTS', 'Ghost'], ['PET_ITEM_PURE_MITHRIL_GEM', 'Diamond Goblin'], ['DYE_NYANZA', 'Commission (çok nadir)'], ['RARE_DIAMOND', 'Diamond Reserve (Deep Caverns)'],
    ] },
];
// Crafts and forges worth comparing with selling the item as it is (Mito, 2026-12-24: the new items' ways to
// sell are compared like every other material's). Only products the item is a real part of; not listed: ones it is
// a tiny ingredient of (e.g. Plasma in drills), and the Powder of the Few chain and Golden Plate (rejected by Mito).
const SELL_VIA = {
  GOBLIN_EGG: ['GOBLIN_OMELETTE'], GOBLIN_EGG_YELLOW: ['GOBLIN_OMELETTE_SUNNY_SIDE'], GOBLIN_EGG_RED: ['GOBLIN_OMELETTE_SPICY'],
  GOBLIN_EGG_GREEN: ['GOBLIN_OMELETTE_PESTO'], GOBLIN_EGG_BLUE: ['GOBLIN_OMELETTE_BLUE_CHEESE'],
  FOOTPRINT_FOSSIL: ['TYRANNOSAURUS;4'], WEBBED_FOSSIL: ['PENGUIN;4'], SPINE_FOSSIL: ['SPINOSAURUS;4'], TUSK_FOSSIL: ['MAMMOTH;4'],
  CLUBBED_FOSSIL: ['ANKYLOSAURUS;4'], UGLY_FOSSIL: ['GOBLIN;4'], CLAW_FOSSIL: ['MOLE;4'], HELIX: ['AMMONITE;4'],
  LITTLEFOOT_FLUFF: ['POCKET_SIZED_IGLOO'],
  WORM_MEMBRANE: ['WORM_BAIT', 'GEMSTONE_CHAMBER'], SLUDGE_JUICE: ['GEMSTONE_MIXTURE'], TREASURITE: ['DRILL_ENGINE', 'ROCK_GEMSTONE'],
  ...Object.fromEntries(['SYNTHETIC_HEART', 'ELECTRON_TRANSMITTER', 'CONTROL_SWITCH', 'ROBOTRON_REFLECTOR', 'FTX_3070', 'SUPERLITE_MOTOR'].map((id) => [id, ['PRECURSOR_APPARATUS']])),
  PRECURSOR_APPARATUS: ['PRECURSOR_DRONE;4'], DIVAN_ALLOY: ['DIVAN_DRILL'],
  DIVAN_FRAGMENT: ['DIVAN_HELMET', 'DIVAN_CHESTPLATE', 'DIVAN_LEGGINGS', 'DIVAN_BOOTS', 'DIVAN_POWDER_COATING'],
  GEMSTONE_MIXTURE: ['GEMSTONE_CHAMBER', 'DIVAN_HELMET', 'DIVAN_CHESTPLATE', 'DIVAN_LEGGINGS', 'DIVAN_BOOTS'],
  STARFALL: ['POWER_CRYSTAL', 'PETRIFIED_STARFALL'], PLASMA: ['ANGUISH_TALISMAN'],
  SORROW: ['SORROW_HELMET', 'SORROW_CHESTPLATE', 'SORROW_LEGGINGS', 'SORROW_BOOTS', 'ANGUISH_TALISMAN'],
  ENCHANTED_SULPHUR: ['ENCHANTED_SULPHUR_CUBE', 'SULPHURIC_COAL'], ENCHANTED_SULPHUR_CUBE: ['IMPLOSION_BELT'],
  ENCHANTED_GLOWSTONE_DUST: ['ENCHANTED_GLOWSTONE', 'ENCHANTED_REDSTONE_LAMP', 'SHINY_PRISM'],
  ENCHANTED_RED_SAND: ['ENCHANTED_RED_SAND_CUBE'], ENCHANTED_RED_SAND_CUBE: ['ANCIENT_CLOAK'],
  ENCHANTED_MYCELIUM: ['ENCHANTED_MYCELIUM_CUBE', 'CORRUPT_SOIL'], ENCHANTED_NETHERRACK: ['SEARING_STONE'],
  ENCHANTED_COBBLESTONE: ['HASTE_TALISMAN', 'COMPACTOR'], ENCHANTED_ICE: ['ENCHANTED_PACKED_ICE'], ENCHANTED_FLINT: ['TARANTULA_SILK'],
};
const VIA_NAMES = { 'TYRANNOSAURUS;4': 'T-Rex Pet', 'PENGUIN;4': 'Penguin Pet', 'SPINOSAURUS;4': 'Spinosaurus Pet', 'MAMMOTH;4': 'Mammoth Pet',
  'ANKYLOSAURUS;4': 'Ankylosaurus Pet', 'GOBLIN;4': 'Goblin Pet', 'MOLE;4': 'Mole Pet', 'AMMONITE;4': 'Ammonite Pet', 'PRECURSOR_DRONE;4': 'Precursor Drone Pet' };
const viaName = (id) => (VIA_NAMES[id] ? `${VIA_NAMES[id]} (Legendary)` : dropName(id));
const VIA_MIN_LISTINGS = 3; // an AH product with fewer listings has no trustworthy price
// Every way to sell `n` of an item: as it is on the Bazaar / AH, to the NPC, or crafted / forged into a product of
// SELL_VIA (other ingredients bought). `per1` = coins per piece, `total` = for all n; pieces that don't make a full
// craft are sold as they are. The best way that n covers is chosen; products that hardly trade are shown but not
// chosen by themselves. A click on another way lasts until reload, like the cards.
function itemRoutes(id, n) {
  const { slots, qfLevel } = effective();
  const sale = marketSell(id), npc = npcUnit(id);
  const rows = [];
  const flat = (label, unit, where) => rows.push({ label, where, product: id, k: 1, per1: unit, crafts: n, total: unit * n, sec: 0, extras: [], ok: true });
  if (sale.net != null) flat(`${WHERE_LABEL[sale.market]}'${sale.market === 'ah' ? 'de' : 'da'} olduğu gibi sat`, sale.net, sale.market);
  if (npc != null) flat("NPC'ye sat", npc, 'npc');
  const asIs = rows.reduce((t, r) => Math.max(t, r.per1), 0);
  for (const out of SELL_VIA[id] || []) {
    const forge = forgeRecipe(out);
    const s = bestSale(out);
    if (s.net == null) continue;
    let r = null;
    for (const c of forge ? [forge] : craftsBy.get(out) || []) {
      const k = c.inputs.reduce((t, i) => t + (i.id === id ? i.count : 0), 0);
      if (!k) continue;
      const ex = extras(c, id).map((e) => (e.id === COIN ? { ...e, unit: 1, total: e.count } : e));
      if (ex.some((e) => e.total == null)) continue;
      const cost = ex.reduce((t, e) => t + e.total, 0), gain = s.net * (c.count || 1) - cost;
      if (!r || gain / k > r.per1) r = { k, extras: ex, cost, gain, per1: gain / k, made: c.count || 1 };
    }
    if (!r) continue;
    const crafts = Math.floor(n / r.k), left = n - crafts * r.k;
    const sec = forge ? forge.duration * (1 - forgeCut(qfLevel) / 100) : 0;
    rows.push({ ...r, label: `${viaName(out)} ${forge ? 'forgela' : 'craftla'}`, forge: !!forge, product: out, where: s.where, crafts, left,
      total: crafts * r.gain + left * asIs, sec, wallSec: Math.ceil(crafts / slots) * sec,
      ok: !(s.where === 'bazaar' && thinInfo(out)) && !(s.where === 'ah' && (s.demand ?? 0) < VIA_MIN_LISTINGS), listings: s.where === 'ah' ? s.demand : null });
  }
  const can = rows.filter((r) => r.ok && (!n || r.crafts > 0));
  const best = can.reduce((b, r) => (!b || (n ? r.total > b.total : r.per1 > b.per1) ? r : b), null);
  const chosen = rows.find((r) => r.label === mineRouteView[`R_${id}`]) || best;
  return { id, n, rows, best, chosen, asIs: asIs || null };
}
const routeOpen = new Set(); // comparisons opened by a click, for this page view
const routeText = (r) => (r ? `${esc(r.label)} <span class="tag">${WHERE_LABEL[r.where] || '—'}</span>${r.where === 'bazaar' || r.where === 'ah' ? thinTag(r.product) : ''}` : '—');
const routeButton = (key, count) => (count > 1 ? `<br><button type="button" class="link small" data-routes="${key}" aria-expanded="${routeOpen.has(key)}">${routeOpen.has(key) ? '▾' : '▸'} ${count} yolu karşılaştır</button>` : '');
// The comparison under a row: one line per way, the most profitable first.
function routeTable(c, unitName = '1 adet') {
  const name = dropName(c.id);
  return `<table class="routes"><thead><tr><th>${esc(name)}: satış yolu</th><th class="num">${unitName} başına</th><th class="num" title="Olduğu gibi satmaya göre, 1 adet başına.">Olduğu gibiye göre</th><th>Gereken (1 craft)</th><th class="num">Forge süresi</th>${c.n ? `<th class="num">Elindeki ${fmtAmt(c.n)} ile</th>` : ''}</tr></thead><tbody>
    ${[...c.rows].sort((a, b) => b.per1 - a.per1).map((r) => {
      const d = r.k === 1 && r.product === c.id ? null : r.per1 - c.asIs;
      return `<tr><td><label class="check"><input type="radio" name="R_${c.id}" data-route="R_${c.id}" value="${esc(r.label)}"${r === c.chosen ? ' checked' : ''}> ${routeText(r)}</label>${r === c.best ? ' <span class="tag pos">En kârlı</span>' : ''}${r.listings != null ? ` <span class="muted small">${r.listings} ilan</span>` : ''}</td>
        <td class="num">${coins(r.per1)}</td><td class="num ${d == null ? '' : d > 0 ? 'pos' : 'neg'}">${d == null ? '—' : coins(d)}</td>
        <td class="small">${r.gain == null ? '—' : [`${fmtAmt(r.k)}× ${esc(name)}`, ...r.extras.map((e) => (e.id === COIN ? `${coins(e.count)} coin` : `${fmtAmt(e.count)}× ${esc(anyName(e.id))} (${coins(e.unit)})`))].join(' + ')}</td>
        <td class="num">${r.sec ? duration(r.sec) : '—'}</td>
        ${c.n ? `<td class="num">${r.crafts ? `<b>${coins(r.total)}</b>${r.gain != null && r.left ? `<br><span class="muted small">${fmtAmt(r.left)} artan olduğu gibi</span>` : ''}` : `<span class="muted small">yetmiyor, ${fmtAmt(r.k)} lazım</span>`}</td>` : ''}</tr>`;
    }).join('')}</tbody></table>`;
}
const dropIds = DROP_GROUPS.flatMap((g) => g.items.map(([id]) => id));
function dropRows(g) {
  return g.items.map(([id, from, tag]) => {
    const n = refHeld(id), c = itemRoutes(id, n), r = c.chosen, bid = market.bz[id]?.[1];
    // Slow sellers (fossils…): what an instant sale pays, when that is far less than the shown price.
    const now = r?.where === 'bazaar' && r.product === id && S.sellMode !== 'instant' && bid != null ? bid * (1 - S.bzTax / 100) : null;
    return { id, from, tag, n, c, r, unit: r?.per1 ?? null, now: now != null && now < r.per1 * 0.6 ? now : null,
      total: r ? r.total : null, best: c.best?.total ?? null, time: r?.wallSec || 0, used: S.mineInTotal[`CD_${id}`] ?? !tag };
  });
}
function dropSection(g) {
  // Most valuable first; without a price last.
  const rows = dropRows(g).sort((a, b) => (b.unit ?? -1) - (a.unit ?? -1));
  const used = rows.filter((r) => r.n > 0 && r.used);
  return `<div class="card calc"><h3>${g.name}</h3>
    <p class="muted small">${g.intro}</p>
    <div class="table-wrap"><table><thead><tr><th>Toplama kat</th><th>Drop</th><th>${g.from}</th><th class="num">Elindeki</th><th title="Bazaar, AH, NPC, craft ve forge yollarının en kârlısı. Ek malzemeler satın alınmış sayılır.">En kârlı satış</th><th class="num" title="Seçili yolla 1 adedin getirdiği; vergi, AH ücreti ve ek malzemeler düşülmüş.">1 adet (net)</th><th class="num">Elindekilerin değeri</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td><input type="checkbox" data-mine-total="CD_${r.id}"${r.used ? ' checked' : ''} aria-label="${esc(dropName(r.id))} toplama kat"></td>
      <td>${esc(dropName(r.id))}${r.tag ? ` <span class="tag" title="${esc(r.tag[1])}">${r.tag[0]}</span>` : ''}</td>
      <td class="small">${esc(r.from)}</td>
      <td class="num gem-hold"><input type="number" min="0" step="1" placeholder="0" data-ref-hold="${r.id}" value="${r.n || ''}" aria-label="${esc(dropName(r.id))} adedi"></td>
      <td>${routeText(r.r)}${routeButton(r.id, r.c.rows.length)}</td>
      <td class="num">${coins(r.unit)}${r.now != null ? `<br><span class="muted small">anında ${coins(r.now)}</span>` : ''}${r.r && r.r.product !== r.id && r.c.asIs ? `<br><span class="muted small">olduğu gibi ${coins(r.c.asIs)}</span>` : ''}</td>
      <td class="num">${r.n ? `<b>${coins(r.total)}</b>` : '—'}</td></tr>${routeOpen.has(r.id) && r.c.rows.length > 1 ? `<tr class="routes-row"><td colspan="7">${routeTable(r.c)}</td></tr>` : ''}`).join('')}
    </tbody><tfoot><tr><td colspan="6"><b>Toplam (tikliler)</b></td><td class="num"><b>${coins(used.reduce((t, r) => t + (r.total ?? 0), 0))}</b></td></tr></tfoot></table></div>
    <p class="muted small">${g.foot} Craft ve forge için ek malzemeler satın alınmış sayılır; bir crafta yetmeyen adet olduğu gibi satılır. ⚠ az işlem gören ürünler ve AH'de ${VIA_MIN_LISTINGS} ilandan azı olanlar karşılaştırmada görünür ama kendiliğinden seçilmez.</p></div>`;
}

// ---------- blocks of the other islands ----------
// Cheap mining blocks (Mito, 2026-12-24), sold as Enchanted or through SELL_VIA (Cube / Block, other crafts),
// whichever pays most. Selling raw is shown in the comparison but never chosen by itself: it isn't realistic in bulk,
// like the ores. Raw that makes no full Enchanted stays with you. Amounts live in S.mine under BLK_<id>:
// raw, ench, block. `also` = other raw forms, in units of `raw`.
const BLOCKS = [
  { id: 'SULPHUR', raw: 'SULPHUR_ORE', ench: 'ENCHANTED_SULPHUR', block: 'ENCHANTED_SULPHUR_CUBE', from: 'Crimson Isle' },
  { id: 'GLOWSTONE', raw: 'GLOWSTONE_DUST', ench: 'ENCHANTED_GLOWSTONE_DUST', block: 'ENCHANTED_GLOWSTONE', from: 'Crimson Isle' },
  { id: 'RED_SAND', raw: 'SAND:1', ench: 'ENCHANTED_RED_SAND', block: 'ENCHANTED_RED_SAND_CUBE', from: 'Crimson Isle' },
  { id: 'MYCELIUM', raw: 'MYCEL', ench: 'ENCHANTED_MYCELIUM', block: 'ENCHANTED_MYCELIUM_CUBE', from: 'Crimson Isle' },
  { id: 'NETHERRACK', raw: 'NETHERRACK', ench: 'ENCHANTED_NETHERRACK', from: 'Crimson Isle' },
  { id: 'END_STONE', raw: 'ENDER_STONE', ench: 'ENCHANTED_ENDSTONE', from: 'The End' },
  { id: 'COBBLESTONE', raw: 'COBBLESTONE', ench: 'ENCHANTED_COBBLESTONE', from: 'Her yer' },
  { id: 'ICE', raw: 'ICE', ench: 'ENCHANTED_ICE', block: 'ENCHANTED_PACKED_ICE', also: { PACKED_ICE: 9 }, from: "Jerry's Workshop" },
  { id: 'SNOW', raw: 'SNOW_BLOCK', ench: 'ENCHANTED_SNOW_BLOCK', from: "Jerry's Workshop" },
  { id: 'SAND', raw: 'SAND', ench: 'ENCHANTED_SAND', from: 'Minion, ada' },
  { id: 'FLINT', raw: 'FLINT', ench: 'ENCHANTED_FLINT', from: "Spider's Den (Gravel)" },
  { id: 'GRAVEL', raw: 'GRAVEL', from: "Spider's Den" }, // no Enchanted form: sold as it is
];
function blockCalc(b) {
  const h = S.mine[`BLK_${b.id}`] || {};
  const num = (v) => Math.max(0, Math.floor(Number(v) || 0));
  const raw = num(h.raw), ench = num(h.ench), held = num(h.block);
  const ratio = b.ench ? enchRatio(b) : 1, whole = b.ench ? ench + Math.floor(raw / ratio) : raw;
  const main = b.ench || b.raw, c = itemRoutes(main, whole);
  if (b.ench) {
    const rs = bestSale(b.raw);
    if (rs.net != null) {
      const r = { label: 'Ham sat', where: rs.where, product: b.raw, k: 1, per1: rs.net * ratio, crafts: whole, total: rs.net * raw + ench * (c.asIs || 0), sec: 0, extras: [], ok: false };
      c.rows.push(r);
      if (mineRouteView[`R_${main}`] === r.label) c.chosen = r;
    }
  }
  const up = held ? itemRoutes(b.block, held) : null;
  const r = c.chosen, parts = [whole && r, up?.chosen].filter(Boolean);
  const text = (x, n, id) => (x.product === id ? `${fmtAmt(n)}× ${anyName(id)}` : x.product === b.raw ? [raw && `${fmtAmt(raw)}× ${anyName(b.raw)}`, b.ench && ench && `${fmtAmt(ench)}× ${anyName(b.ench)}`].filter(Boolean).join(', ') : `${fmtAmt(x.crafts * (x.made || 1))}× ${viaName(x.product)}`);
  return { ...b, n: { raw, ench, block: held }, c, up, r, has: raw + ench + held > 0, used: S.mineInTotal[`BLK_${b.id}`] !== false,
    rawLeft: r?.product === b.raw ? 0 : raw % ratio, perRaw: r ? r.per1 / ratio : null,
    out: [whole && r && text(r, whole, main), up?.chosen && text(up.chosen, held, b.block)].filter(Boolean),
    total: parts.reduce((t, x) => t + x.total, 0), best: (whole ? c.best?.total ?? 0 : 0) + (up?.best?.total ?? 0), time: Math.max(0, ...parts.map((x) => x.wallSec || 0)) };
}
function blockSection() {
  const rows = BLOCKS.map(blockCalc).sort((a, b) => (b.perRaw ?? -1) - (a.perRaw ?? -1));
  const used = rows.filter((r) => r.has && r.used);
  const inp = (r, k, id) => (id ? `<input type="number" min="0" step="1" placeholder="0" data-mine="BLK_${r.id}" data-k="${k}" value="${r.n[k] || ''}" title="${esc(anyName(id))}" aria-label="${esc(anyName(id))} adedi">` : '<span class="muted">—</span>');
  return `<div class="card calc"><h3>Diğer adalar</h3>
    <p class="muted small">Crimson Isle, The End ve diğer adalardaki ucuz bloklar. Enchanted, Cube / Block, craft ve NPC yolları karşılaştırılır. Ham satış da karşılaştırmada görünür, ama büyük miktarda gerçekçi olmadığı için kendiliğinden seçilmez. Adetler "Sack'lerden çek" ile sack'lerden gelir.</p>
    <div class="table-wrap"><table><thead><tr><th>Toplama kat</th><th>Malzeme</th><th>Nereden</th><th class="num">Ham</th><th class="num">Enchanted</th><th class="num">Cube / Block</th><th>En kârlı satış</th><th class="num" title="1 ham blok bu yolla kaç coin ediyor.">Ham başına</th><th class="num">Elindekilerin değeri</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td><input type="checkbox" data-mine-total="BLK_${r.id}"${r.used ? ' checked' : ''} aria-label="${esc(anyName(r.raw))} toplama kat"></td>
      <td>${esc(anyName(r.raw))}</td><td class="small">${esc(r.from)}</td>
      <td class="num gem-hold">${inp(r, 'raw', r.raw)}</td><td class="num gem-hold">${inp(r, 'ench', r.ench)}</td><td class="num gem-hold">${inp(r, 'block', r.block)}</td>
      <td>${r.r?.product === r.ench ? `${esc(anyName(r.ench))}: ` : ''}${routeText(r.r)}${r.rawLeft ? `<br><span class="muted small">${fmtAmt(r.rawLeft)} ham artar, sende kalır</span>` : ''}${routeButton(`BLK_${r.id}`, r.c.rows.length)}</td>
      <td class="num">${r.perRaw == null ? '—' : fmtAmt(r.perRaw, 1)}</td>
      <td class="num">${r.has ? `<b>${coins(r.total)}</b>` : '—'}</td></tr>${routeOpen.has(`BLK_${r.id}`) && r.c.rows.length > 1 ? `<tr class="routes-row"><td colspan="9">${routeTable(r.c, r.ench ? '1 Enchanted' : '1 adet')}${r.up?.rows.length > 1 ? routeTable(r.up) : ''}</td></tr>` : ''}`).join('')}
    </tbody><tfoot><tr><td colspan="8"><b>Toplam (tikliler)</b></td><td class="num"><b>${coins(used.reduce((t, r) => t + (r.total ?? 0), 0))}</b></td></tr></tfoot></table></div>
    <p class="muted small">Nether Quartz ve Obsidian Ore'da, Hard Stone kendi kartında. Ek malzemeler satın alınmış sayılır.</p></div>`;
}

function renderMineTotal() {
  const box = $('#mineTotal');
  const lines = MINE.flatMap((m) => {
    const c = mineCalc(m), h = craftedCalc(m);
    return [
      c.has && { id: m.id, name: m.name, what: shortText(m, c) ?? (c.chosen ? `${c.chosen.label}${c.chosen.n ? `: ${fmtAmt(c.chosen.n)}× ${anyName(c.chosen.product)}${c.chosen.also ? ` + ${fmtAmt(c.chosen.also)}× ${anyName(m.ench)}` : ''}` : ''}` : '—'),
        total: c.chosen?.total ?? null, best: c.best?.total ?? null, time: c.chosen?.wallSec || 0 },
      // Held crafted forms: their own row, sold as they are.
      h.held.length && { id: `HELD_${m.id}`, name: `↳ ${m.name}: elindeki hazır`, sub: true, what: `Olduğu gibi sat: ${h.held.map((r) => `${fmtAmt(r.n)}× ${anyName(r.id)}`).join(', ')}`,
        total: h.total, best: h.total, time: 0 },
    ].filter(Boolean);
  });
  const g = gemTotals();
  if (g.has) lines.push({ id: 'GEM', name: 'Gemstone', what: 'Elimdeki gemstone\'lar tablosunda seçtiğin tierlar', total: g.chosen, best: g.best, time: 0 });
  // One row per drop group, and one for the blocks of the other islands.
  const soldAs = (id, name, rows, what) => {
    if (!rows.length) return;
    const sum = (k) => (rows.some((r) => r[k] == null) ? null : rows.reduce((a, r) => a + r[k], 0));
    lines.push({ id, name, what: `Sat: ${rows.flatMap(what).join(', ')}`, total: sum('total'), best: sum('best'), time: Math.max(0, ...rows.map((r) => r.time)) });
  };
  for (const g of DROP_GROUPS) soldAs(g.id, g.name, dropRows(g).filter((r) => r.n > 0 && r.used), (r) => `${fmtAmt(r.n)}× ${dropName(r.id)}${r.r && r.r.product !== r.id ? ` (${r.r.label})` : ''}`);
  soldAs('BLOCK', 'Diğer adalar', BLOCKS.map(blockCalc).filter((r) => r.used && r.out.length), (r) => r.out);
  const jobs = forgeJobs();
  if (jobs.length) {
    const v = jobs.some((j) => j.value == null) ? null : jobs.reduce((a, j) => a + j.value, 0);
    const left = Math.max(0, ...jobs.map((j) => (j.end == null ? 0 : (j.end - Date.now()) / 1000)));
    lines.push({ id: 'FORGE', name: 'Forgedekiler', what: forgeSummary(jobs), total: v, best: v, time: left });
  }
  if (!lines.length) { box.innerHTML = '<h3>Toplam</h3><p class="muted small">Henüz adet yok. "Sack\'lerden çek" ile ya da bölümlere adet yazarak doldur.</p>'; return; }
  const used = lines.filter((l) => inTotal(l.id));
  const sum = (k) => used.reduce((a, l) => a + (l[k] ?? 0), 0);
  const missing = used.some((l) => l.total == null);
  // Sort by Kazanç (net) when asked (Mito): a material's held row stays right under it and the pair is
  // ranked by their sum (held Titanium counts within Titanium); groups without a price go last.
  const sort = S.mineTotalSort;
  const groups = [];
  for (const l of lines) if (l.sub && groups.length) groups[groups.length - 1].rows.push(l); else groups.push({ rows: [l], i: groups.length });
  for (const g of groups) g.total = g.rows.some((l) => l.total != null) ? g.rows.reduce((a, l) => a + (l.total ?? 0), 0) : null;
  const shown = sort === 'order' ? lines : groups.sort((a, b) => {
    if (a.total == null || b.total == null) return (a.total == null) - (b.total == null) || a.i - b.i;
    return (sort === 'asc' ? a.total - b.total : b.total - a.total) || a.i - b.i;
  }).flatMap((g) => g.rows);
  const st = (k, v, cls = '') => `<div class="stat"><div class="k">${k}</div><div class="v ${cls}">${v}</div></div>`;
  box.innerHTML = `<h3>Seçtiklerimin toplamı</h3>
    <div class="controls"><label>Sırala
      <select data-mine-sort>
        <option value="order"${sort === 'order' ? ' selected' : ''}>Varsayılan</option>
        <option value="desc"${sort === 'desc' ? ' selected' : ''}>Kazanç: en çoktan en aza</option>
        <option value="asc"${sort === 'asc' ? ' selected' : ''}>Kazanç: en azdan en çoka</option>
      </select></label></div>
    <div class="table-wrap"><table><thead><tr><th>Toplama kat</th><th>Malzeme</th><th>Seçilen yol</th><th class="num">Kazanç (net)</th><th class="num" title="Bu malzemenin en kârlı yolundan farkı.">En kârlıya göre</th></tr></thead><tbody>
    ${shown.map((l) => {
      const d = l.total != null && l.best != null ? l.total - l.best : null;
      return `<tr${inTotal(l.id) ? '' : ' class="dim"'}><td><input type="checkbox" data-mine-total="${l.id}"${inTotal(l.id) ? ' checked' : ''} aria-label="${esc(l.name)} toplama kat"></td>
      <td${l.sub ? ' class="sub"' : ''}><button class="link go" type="button" data-mine-go="${l.id}" title="Detayını aç">${esc(l.name)}</button></td><td class="small">${esc(l.what)}</td><td class="num">${coins(l.total)}</td>
      <td class="num ${d != null && d < -0.5 ? 'neg' : ''}">${d == null || Math.abs(d) < 0.5 ? '—' : coins(d)}</td></tr>`;
    }).join('')}
    </tbody></table></div>
    <div class="stats" style="margin-top:12px">
      ${st('Seçtiğin yollarla toplam', coins(sum('total')), 'pos')}
      ${st('Hepsi en kârlı yolla olsaydı', coins(sum('best')))}
      ${st('En uzun forge süresi', (Math.max(0, ...used.map((l) => l.time)) ? duration(Math.max(...used.map((l) => l.time))) : '—'))}
    </div>
    ${missing ? '<p class="small warn">Bazı yolların fiyatı eksik, toplamda 0 sayıldı.</p>' : ''}
    <p class="muted small">Forge süreleri her malzeme için ayrı hesaplandı; hepsini aynı anda forgelarsan slotlar paylaşılacağı için daha uzun sürer.</p>`;
}

// A name in the total table opens that material's own view, at its card (Mito, 2026-12-26).
async function openMineDetail(id) {
  const base = id.replace(/^HELD_/, '');
  const m = MINE.find((x) => x.id === base);
  if (id !== 'FORGE') { // the forge box shows in every view
    S.mineView = m ? m.view || m.id : base;
    save();
    document.querySelectorAll('[data-setting=mineView]').forEach((el) => { el.checked = el.value === S.mineView; });
    await renderMine();
  }
  const card = m && $(`[data-mine-card="${m.id}"]`);
  const to = id === 'FORGE' ? $('#mineForge') : id === 'GEM' ? $('#gemHeld')
    : card ? (id !== base && card.querySelector('.held-crafted')) || card : $('#mineBody');
  to.scrollIntoView({ block: 'start' });
}

function renderGemForge() {
  const tbody = $('#gemForgeTable tbody');
  if (!recipes.length) { tbody.innerHTML = '<tr><td colspan="7" class="muted">Forge tarifleri yükleniyor…</td></tr>'; return; }
  const list = recipes.filter((r) => isGem(r.id, 'PERFECT')).map(evaluate)
    .sort((a, b) => (a.perHour == null ? 1 : b.perHour == null ? -1 : b.perHour - a.perHour));
  tbody.innerHTML = list.map((e) => {
    const cls = e.profit == null ? '' : e.profit >= 0 ? 'pos' : 'neg';
    return `<tr data-id="${esc(e.id)}">
      <td>${esc(e.name)}${e.sale.npc ? ' <span class="tag pos">NPC</span>' : thinTag(e.id)}</td>
      <td class="num">${coins(e.cost)}</td>
      <td class="num">${coins(e.sale.net)}</td>
      <td class="num ${cls}">${coins(e.profit)}</td>
      <td class="num">${duration(e.time)}</td>
      <td class="num ${cls}">${coins(e.perHour)}</td>
      <td class="num">${demandText(e)}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="7" class="muted">Perfect gemstone tarifi bulunamadı.</td></tr>';
}

async function renderMine() {
  const body = $('#mineBody');
  if (!recipes.length) { body.innerHTML = '<div class="empty">Forge tarifleri yükleniyor…</div>'; return; }
  if (!market) {
    body.innerHTML = '<div class="empty">Fiyatlar yükleniyor…</div>';
    try { await loadExtra(); } catch (err) {
      console.error(err);
      body.innerHTML = '<div class="empty">Bu bölümün verisi henüz yok. Fiyat toplayıcı bir sonraki çalışmasında (15 dakikada bir) oluşturacak.</div>';
      return;
    }
  }
  const view = S.mineView;
  body.innerHTML = MINE.filter((m) => view === 'all' || view === (m.view || m.id)).map(mineSection).join('')
    + DROP_GROUPS.filter((g) => view === 'all' || view === g.id).map(dropSection).join('')
    + (view === 'all' || view === 'BLOCK' ? blockSection() : '');
  const gem = view === 'all' || view === 'GEM';
  $('#mineGem').hidden = !gem;
  if (gem) { renderGemForge(); renderGemRank(); }
  renderForging();
  renderMineTotal();
  $('#metalNote').textContent = 'Tarifler NotEnoughUpdates verisinden: anahtar, Refined ve Glacite Amalgamation doğrudan Enchanted malzemeden, Plate ise Refined + Glacite Amalgamation ile forgelanır. Ek malzemeler (Bejeweled Handle, Glacite Amalgamation, Fine gemler…) satın alınmış sayılır. '
    + `Bazaar satışından %${S.bzTax} vergi düşüldü (ayarlardan değişir). ${S.scNpc ? 'NPC\'nin aldığı her ürünün bir de \'NPC\'ye sat\' satırı var (vergisiz), diğer yollar gibi karşılaştırılır. ' : ''}Bir sonraki ürüne yetmeyen miktar satılmaz, sende kalır (toplama katılmaz). `
    + 'Plate süresine önce Refined forgeları, sonra Plate forgeları dahildir.';
}

// Perfect Plate (Mithril + Tungsten + Umber Plate) and Skeleton Key (Perfect Plate + Bejeweled Handle).
// The key is compared bought-Perfect-Plate vs forging the Perfect Plate from the three plates.
const OWN_PLATES = ['TUNGSTEN_PLATE', 'UMBER_PLATE'];
function plateInput(id, count) {
  // With "own plates" on, a Tungsten/Umber Plate costs what selling it would bring.
  const own = S.metalOwnPlates && OWN_PLATES.includes(id);
  const unit = own ? marketSell(id).net : marketBuy(id).unit;
  return { id, count, unit, total: unit == null ? null : unit * count, own };
}
function perfectRoute(label, product, inputs, stages) {
  const k = 1 - forgeCut(effective().qfLevel) / 100;
  const cost = inputs.some((i) => i.total == null) ? null : inputs.reduce((t, i) => t + i.total, 0);
  const sale = marketSell(product);
  return {
    label, product, inputs, cost, sale: sale.net, demand: sale.demand,
    profit: cost != null && sale.net != null ? sale.net - cost : null,
    wallSec: stages.reduce((t, sec) => t + sec * k, 0),
  };
}
// ---------- forge plan ----------
// Suggests what to put into each free forge slot, lets the player change it (any forge recipe),
// keeps the choice in the browser and lists what is needed: held, crafted from held lower forms
// (Rough → Flawed → Fine, raw → Enchanted…), bought. Suggested: a ticked item ("Önerilecek itemler") that needs
// nothing bought (best per hour; Tungsten/Umber follow the card's most profitable route), else Glacite Amalgamation while the held Glacite covers it (Mito). Forge-made inputs (Plate's Refined,
// Amalgamation…) are not forged here: they are held or bought. "Moda gönder" gives the list to
// the Minecraft mod at once; "Mod için kopyala" is the fallback (/kazanc forge yukle reads it from the clipboard).
const PLAN_PREFIX = 'MPC-PLAN1 ';
// Ticked by default in "Önerilecek itemler": Tungsten/Umber Plate, Perfect Plate, Refined Tungsten/Umber (Mito, 2026-11-14),
// Tungsten/Umber Key and Skeleton Key (Mito, 2026-11-15), Refined Diamond/Mithril/Titanium (Mito, 2026-12-04).
// Ticked items are suggested by profit per hour (see forgePlan).
const PLAN_REFINED_MORE = ['REFINED_DIAMOND', 'REFINED_MITHRIL', 'REFINED_TITANIUM'];
const PLAN_FIRST = ['TUNGSTEN_PLATE', 'UMBER_PLATE', 'PERFECT_PLATE', 'REFINED_TUNGSTEN', 'REFINED_UMBER', 'TUNGSTEN_KEY', 'UMBER_KEY', 'SKELETON_KEY', ...PLAN_REFINED_MORE];
// The keys and the other Refined items joined the defaults later: tick them once in a list saved before that.
if (S.planAllow && !S.planKeysAdded) S.planAllow = [...new Set([...S.planAllow, 'TUNGSTEN_KEY', 'UMBER_KEY', 'SKELETON_KEY'])];
S.planKeysAdded = true;
if (S.planAllow && !S.planRefinedAdded) S.planAllow = [...new Set([...S.planAllow, ...PLAN_REFINED_MORE])];
S.planRefinedAdded = true;
// Tungsten/Umber: the suggestion follows the route that pays the most per Enchanted (Mito, 2026-11-15:
// Anahtar, Refined, Plate or Perfect Plate, also when what is held doesn't make a whole Plate yet, since
// more is mined): key → key; Refined → Refined; Plate → Plate when the Refined is held, else Refined;
// Perfect Plate → Perfect Plate when the Plate is held, else Plate, else Refined. A step toward a later
// item says so ("Perfect Plate için"). The metal's other forge items are not suggested. No raw/Enchanted
// held: no limit. Like the card, the route item only needs the metal held (Enchanted, Refined, Plate);
// its extras (Bejeweled Handle, Glacite Amalgamation, the other Plates) are bought.
// `route` maps such an item to the held inputs it needs (one of them), `note` to the item it leads to.
const PLAN_RATE_AMOUNT = 3840; // whole keys (192), Refined (160) and Plates (640), nothing left over
function planRouteBlock() {
  const block = new Set(), route = new Map(), note = new Map();
  const need = (id, input) => route.set(id, [...(route.get(id) || []), input]);
  for (const m of MINE) {
    if (!m.noSell || !m.key || !m.refined) continue;
    const h = mineHold(m);
    if (!h.raw && !h.ench) continue;
    const best = metalRoutes(m, PLAN_RATE_AMOUNT, true).reduce((b, r) => (r.total != null && (!b || r.total > b.total) ? r : b), null);
    if (!best) continue;
    const chain = best.product === m.key ? [m.key] : best.product === m.refined ? [m.refined]
      : best.product === m.plate ? [m.refined, m.plate] : [m.refined, m.plate, 'PERFECT_PLATE'];
    for (const id of [m.key, m.refined, m.plate]) if (!chain.includes(id)) block.add(id);
    const inputOf = { [m.key]: m.ench, [m.refined]: m.ench, [m.plate]: m.refined, PERFECT_PLATE: m.plate };
    for (const id of chain) {
      need(id, inputOf[id]);
      if (id !== best.product) note.set(id, best.product);
    }
  }
  // Skeleton Key: made from a held Perfect Plate, the Bejeweled Handle may be bought.
  need('SKELETON_KEY', 'PERFECT_PLATE');
  return { block, route, note };
}
// Mito ticks which forge items the suggestion may use ("Önerilecek itemler"); the default is the list above plus Amalgamation.
const PLAN_FALLBACK = 'GLACITE_AMALGAMATION';
const planAllowed = () => new Set(S.planAllow || [...PLAN_FIRST, PLAN_FALLBACK]);
// Every forge recipe can be picked by hand (Mito, 2026-11-14); only the suggestion keeps the rules above.
function planIds() {
  return [...new Set(recipes.map((r) => r.id))];
}
// The picker's groups and their order are the in-game forge menu's (Mito, 2026-11-14). Checked against two
// open-source lists of the menu: V5-Client AutoForge.js and hypixelSkyblockForgeProfitCalculator recipe.json.
const PLAN_CATS = [
  ['ref', 'Refining', ['REFINED_DIAMOND', 'REFINED_MITHRIL', 'REFINED_TITANIUM', 'REFINED_TUNGSTEN', 'REFINED_UMBER']],
  ['cast', 'Forging', ['BEJEWELED_HANDLE', 'DRILL_ENGINE', 'FUEL_TANK', 'GEMSTONE_MIXTURE', 'GLACITE_AMALGAMATION', 'GOLDEN_PLATE',
    'MITHRIL_PLATE', 'TUNGSTEN_PLATE', 'UMBER_PLATE', 'PERFECT_PLATE']],
  ['tools', 'Tools', ['MITHRIL_DRILL_1', 'MITHRIL_DRILL_2', 'GEMSTONE_DRILL_1', 'GEMSTONE_DRILL_2', 'GEMSTONE_DRILL_3', 'GEMSTONE_DRILL_4',
    'POLISHED_TOPAZ_ROD', 'TITANIUM_DRILL_1', 'TITANIUM_DRILL_2', 'TITANIUM_DRILL_3', 'TITANIUM_DRILL_4', 'DIVAN_DRILL',
    'REINFORCED_CHISEL', 'GLACITE_CHISEL', 'PERFECT_CHISEL']],
  ['gear', 'Gear', ['MITHRIL_NECKLACE', 'MITHRIL_CLOAK', 'MITHRIL_BELT', 'MITHRIL_GAUNTLET', 'TITANIUM_NECKLACE', 'TITANIUM_CLOAK',
    'TITANIUM_BELT', 'TITANIUM_GAUNTLET', 'TITANIUM_TALISMAN', 'TITANIUM_RING', 'TITANIUM_ARTIFACT', 'TITANIUM_RELIC',
    'DIVAN_POWDER_COATING', 'DIVAN_HELMET', 'DIVAN_CHESTPLATE', 'DIVAN_LEGGINGS', 'DIVAN_BOOTS', 'AMBER_NECKLACE', 'SAPPHIRE_CLOAK',
    'JADE_BELT', 'AMETHYST_GAUNTLET', 'GEMSTONE_CHAMBER', 'DWARVEN_HANDWARMERS', 'DWARVEN_METAL', 'DIVAN_PENDANT', 'POWER_RELIC']],
  ['stone', 'Reforge Stones', ['DIAMONITE', 'POCKET_ICEBERG', 'PETRIFIED_STARFALL', 'PURE_MITHRIL', 'ROCK_GEMSTONE', 'TITANIUM_TESSERACT',
    'GLEAMING_CRYSTAL', 'HOT_STUFF', 'AMBER_MATERIAL', 'FRIGID_HUSK']],
  ['parts', 'Drill Parts', ['STARFALL_SEASONING', 'GOBLIN_OMELETTE', 'GOBLIN_OMELETTE_BLUE_CHEESE', 'GOBLIN_OMELETTE_PESTO',
    'GOBLIN_OMELETTE_SPICY', 'GOBLIN_OMELETTE_SUNNY_SIDE', 'TUNGSTEN_KEYCHAIN', 'MITHRIL_DRILL_ENGINE', 'TITANIUM_DRILL_ENGINE',
    'RUBY_POLISHED_DRILL_ENGINE', 'SAPPHIRE_POLISHED_DRILL_ENGINE', 'AMBER_POLISHED_DRILL_ENGINE', 'MITHRIL_FUEL_TANK',
    'TITANIUM_FUEL_TANK', 'GEMSTONE_FUEL_TANK', 'PERFECTLY_CUT_FUEL_TANK']],
  ['gem', 'Perfect Gemstones', ['PERFECT_AMBER_GEM', 'PERFECT_AMETHYST_GEM', 'PERFECT_JADE_GEM', 'PERFECT_JASPER_GEM', 'PERFECT_OPAL_GEM',
    'PERFECT_RUBY_GEM', 'PERFECT_SAPPHIRE_GEM', 'PERFECT_TOPAZ_GEM', 'PERFECT_AQUAMARINE_GEM', 'PERFECT_CITRINE_GEM',
    'PERFECT_ONYX_GEM', 'PERFECT_PERIDOT_GEM']],
  ['pet', 'Pets', ['BEJEWELED_COLLAR', 'MOLE;4', 'AMMONITE;4', 'PENGUIN;4', 'TYRANNOSAURUS;4', 'SPINOSAURUS;4', 'GOBLIN;4',
    'ANKYLOSAURUS;4', 'MAMMOTH;4']],
  ['other', 'Other', ['BEACON_2', 'BEACON_3', 'BEACON_4', 'BEACON_5', 'FORGE_TRAVEL_SCROLL', 'BASE_CAMP_TRAVEL_SCROLL',
    'CRYSTAL_HOLLOWS_TRAVEL_SCROLL', 'SECRET_RAILROAD_PASS', 'MITHRIL_LANTERN', 'TITANIUM_LANTERN', 'GLACITE_LANTERN', 'WILL_O_WISP',
    'POWER_CRYSTAL', 'TUNGSTEN_KEY', 'UMBER_KEY', 'SKELETON_KEY', 'PORTABLE_CAMPFIRE']],
];
const PLAN_ORDER = new Map(PLAN_CATS.flatMap(([k, , ids], c) => ids.map((id, i) => [id, [k, c * 1000 + i]])));
// A recipe the lists above don't know yet (new in game) lands at the end of Other.
const planCat = (id) => PLAN_ORDER.get(id)?.[0] || (/;\d+$/.test(id) ? 'pet' : 'other');
const planRank = (id) => PLAN_ORDER.get(id)?.[1] ?? 99000;
// Everything held that the plan can use: mined raw/Enchanted, gems in the sacks, crafted forms.
function planPool() {
  const pool = {};
  const add = (id, n) => { n = Math.max(0, Math.floor(Number(n) || 0)); if (id && n) pool[id] = (pool[id] || 0) + n; };
  for (const m of MINE) {
    const { raw, ench } = mineHold(m);
    add(m.raw, raw);
    if (m.ench) add(m.ench, ench);
  }
  for (const [t, h] of Object.entries(S.gemHold || {})) for (const tier of ['ROUGH', 'FLAWED', 'FINE', 'FLAWLESS']) add(`${tier}_${t}_GEM`, h?.[tier]);
  for (const [id, n] of Object.entries(S.refHold || {})) add(id, n);
  return pool;
}
// A crafting-table compression of one input (160 Glacite → 1 Enchanted Glacite, 80 Flawed → 1 Fine).
function planCraft(id) {
  const c = craftsBy.get(id)?.find((x) => x.inputs.length === 1 && x.count === 1 && x.inputs[0].count > 1);
  return c ? { from: c.inputs[0].id, per: c.inputs[0].count } : null;
}
// Takes `want` of `id` from the pool: held first, then crafted from held lower forms; the rest is bought.
function planTake(id, want, pool, depth = 0) {
  const have = Math.min(pool[id] || 0, want);
  pool[id] = (pool[id] || 0) - have;
  const node = { id, count: want, have, made: 0, bought: 0, kids: [], depth };
  const rest = want - have;
  const c = rest && depth < 3 ? planCraft(id) : null;
  if (c) {
    const probe = planTake(c.from, rest * c.per, { ...pool }, depth + 1);
    const made = Math.floor((probe.have + probe.made) / c.per);
    if (made) { node.made = made; node.kids.push(planTake(c.from, made * c.per, pool, depth + 1)); }
  }
  node.bought = rest - node.made;
  return node;
}
function planHeldValue(n) {
  const s = n.have ? marketSell(n.id).net || 0 : 0;
  return s * n.have + n.kids.reduce((t, k) => t + planHeldValue(k), 0);
}
// One slot: the forge recipe's inputs taken from the pool, cost and profit.
function planSlot(id, pool) {
  const r = forgeRecipe(id);
  // Coins in a recipe (pets, travel scrolls) are paid at the forge: cost only, nothing to buy or hold.
  const nodes = r.inputs.filter((i) => i.id !== COIN).map((i) => planTake(i.id, i.count, pool));
  let cash = r.inputs.filter((i) => i.id === COIN).reduce((t, i) => t + i.count, 0), cashOk = true, buys = 0;
  for (const n of nodes) {
    if (!n.bought) continue;
    const u = marketBuy(n.id).unit;
    if (u == null) cashOk = false; else cash += u * n.bought;
    if (!isFreeCrystal(n.id)) buys += n.bought;
  }
  const held = nodes.reduce((t, n) => t + planHeldValue(n), 0);
  const sale = marketSell(id).net;
  const sec = r.duration * (1 - forgeCut(effective().qfLevel) / 100);
  const profit = sale == null || !cashOk ? null : sale * (r.count || 1) - cash - held;
  return { id, nodes, cash: cashOk ? cash : null, held, buys, sec, profit, hour: profit == null ? null : (profit / Math.max(1, sec)) * 3600 };
}
function planFree() {
  const { slots } = effective();
  const now = Date.now();
  const all = S.forgeAll ? S.forgeAll.map(forgeJob) : null;
  const busyJobs = all ? all.filter((j) => j.end == null || j.end > now) : [];
  const freeAuto = Math.max(0, slots - busyJobs.length);
  return { slots, known: !!all, busyJobs, freeAuto, free: S.forgePlan?.count ?? freeAuto };
}
function forgePlan() {
  const fp = S.forgePlan || (S.forgePlan = { count: null, pick: {}, savedAt: 0 });
  const f = planFree();
  const ids = planIds();
  const pool = planPool();
  const allowed = planAllowed();
  const { block, route, note } = planRouteBlock();
  const out = [];
  for (let i = 0; i < f.free; i++) {
    const pick = fp.pick?.[i];
    // The suggestion for this slot, with what the earlier slots already used.
    // Mito: only the ticked items; one made from what is held (nothing bought), best per hour; else Glacite Amalgamation.
    let cands = [...allowed].filter((id) => forgeRecipe(id) && !block.has(id))
      .map((id) => planSlot(id, { ...pool }))
      // Perfect Plate: one metal Plate held is enough, the other Plate and Mithril Plate may be bought (Mito, 2026-11-15).
      .filter((c) => c.profit != null && (c.buys === 0 || (route.has(c.id) && c.nodes.some((n) => route.get(c.id).includes(n.id) && !n.bought))))
      .sort((a, b) => b.hour - a.hour);
    // Plate / Perfect Plate routes: a Plate the held Refined makes comes before more Refined.
    for (const m of MINE) {
      if (note.get(m.refined) && m.plate && cands.some((c) => c.id === m.plate)) cands = cands.filter((c) => c.id !== m.refined);
    }
    // Perfect Plate needs one Tungsten and one Umber Plate: when one metal has more Plates (held, or
    // Refined for them) than the other, the other metal's steps come first, before a Perfect Plate with a
    // bought Plate (Mito, 2026-11-15).
    const pm = MINE.filter((m) => m.plate && note.get(m.plate) === 'PERFECT_PLATE');
    if (pm.length === 2) {
      const plates = (m) => (pool[m.plate] || 0) + Math.floor((pool[m.refined] || 0) / 4);
      const [a, b] = pm;
      const short = plates(a) > plates(b) ? b : plates(b) > plates(a) ? a : null;
      if (short) {
        // A Perfect Plate both held Plates already make (only Mithril Plate bought) still comes first (Mito).
        const ownPerfect = (c) => c.id === 'PERFECT_PLATE' && c.nodes.every((n) => n.id === 'MITHRIL_PLATE' || !n.bought);
        const first = (c) => (ownPerfect(c) ? 0 : c.id === short.plate || c.id === short.refined ? 1 : 2);
        cands = [...cands].sort((x, y) => first(x) - first(y));
      }
    }
    // Amalgamation only while the held Glacite (Enchanted, or raw crafted up) covers it; missing gems are bought (Mito, 2026-11-15).
    let glaciteShort = null;
    if (!cands.length && forgeRecipe(PLAN_FALLBACK)) {
      const amal = planSlot(PLAN_FALLBACK, { ...pool });
      const short = amal.nodes.find((n) => n.bought && /GLACITE/.test(n.id));
      if (short) glaciteShort = { id: short.id, need: short.count, have: short.have + short.made };
      else cands.push(amal);
    }
    const best = cands[0]?.id || '';
    const id = pick == null || (pick && !forgeRecipe(pick)) ? best : pick;
    const before = { ...pool };
    const slot = id ? planSlot(id, pool) : null;
    out.push({ i, id, best, manual: pick != null, slot, pool: before, glaciteShort, goal: id && id === best ? note.get(id) : null });
  }
  return { ...f, ids, slots: out };
}
// Everything the plan needs, one entry per item: needed for the forge, held, crafted, bought.
function planNeeds(plan) {
  const by = new Map();
  const walk = (n, parent) => {
    const e = by.get(n.id) || { id: n.id, need: 0, have: 0, made: 0, bought: 0, top: false, depth: n.depth, parent, from: null };
    if (!parent) { e.need += n.count; e.top = true; }
    e.have += n.have; e.made += n.made; e.bought += n.bought;
    e.depth = Math.max(e.depth, n.depth);
    if (n.kids[0]) e.from = n.kids[0].id;
    by.set(n.id, e);
    for (const k of n.kids) walk(k, n.id);
  };
  for (const s of plan.slots) for (const n of s.slot?.nodes || []) walk(n, null);
  return [...by.values()];
}
function planText(plan, needs) {
  const rows = [];
  const target = (e) => e.have + e.made;
  // Crafts deepest first (Rough → Flawed before Flawed → Fine), then buys, then what is already enough.
  for (const e of [...needs].filter((x) => x.made).sort((a, b) => b.depth - a.depth)) rows.push(['c', e.id, anyName(e.id), e.made, target(e), e.parent || '', '']);
  for (const e of needs.filter((x) => x.bought)) {
    rows.push([isFreeCrystal(e.id) ? 'x' : 'b', e.id, anyName(e.id), e.bought, e.have + e.made + e.bought, '', market.bz[e.id] ? 'bz' : market.ah[e.id] ? 'ah' : '']);
  }
  for (const e of needs.filter((x) => x.top && !x.made && !x.bought)) rows.push(['h', e.id, anyName(e.id), e.have, e.have, '', '']);
  const forge = {};
  for (const s of plan.slots) if (s.id) forge[s.id] = (forge[s.id] || 0) + 1;
  return PLAN_PREFIX + JSON.stringify({ v: 1, at: Date.now(), forge: Object.entries(forge).map(([id, n]) => [id, anyName(id), n]), rows });
}
// The forge plan has its own tab (Mito, 2026-11-15); it needs the recipes and the market data first.
async function renderPlanTab() {
  const box = $('#minePlan');
  if (!recipes.length) { box.innerHTML = '<div class="empty">Forge tarifleri yükleniyor…</div>'; return; }
  if (!market) {
    box.innerHTML = '<div class="empty">Fiyatlar yükleniyor…</div>';
    try { await loadExtra(); } catch (err) {
      console.error(err);
      box.innerHTML = '<div class="empty">Bu bölümün verisi henüz yok. Fiyat toplayıcı bir sonraki çalışmasında (15 dakikada bir) oluşturacak.</div>';
      return;
    }
  }
  renderPlan();
}
function renderPlan() {
  const box = $('#minePlan');
  if (!market) return;
  if (!box) return;
  const plan = forgePlan();
  const fp = S.forgePlan;
  const head = `<h3>Forge planı</h3>
    <p class="small muted">${plan.known
      ? `${effective().slots} slotun ${plan.busyJobs.length} tanesi dolu (son çekim), <b>${plan.freeAuto} boş slot</b>.`
      : `Forge bilgisi henüz çekilmedi, ${effective().slots} slotun hepsi boş sayıldı ("Sack'lerden çek" ile dolu slotlar düşülür).`}
      Öneri sadece <b>önerilecek itemler</b>den yapılır: elindekiyle hiçbir şey satın almadan yapılabilenler (saatlik kâra göre; elindeki malzeme satış değeriyle sayılır). Tungsten ve Umber'de Enchanted başına en kârlı yol önerilir (Anahtar, Refined, Plate ya da Perfect Plate; bir sonraki adım için malzeme yoksa önce o adım, yanında ne için olduğu yazar), Bejeweled Handle ve Amalgamation gibi ekler alınır; Perfect Plate'te öbür Plate önce kendi malzemenden, yetmezse kârlıysa satın alınır; hiçbiri olmuyorsa elindeki Glacite yettiği kadar Glacite Amalgamation (eksik gemler alınır), Glacite yetmeyen slot boş kalır. Değiştirmek için slottaki itemin adına bas: forge'daki her tarif listelenir (Perfect, drill, pet dahil). Seçimin bu tarayıcıda kaydedilir.</p>
    <p><button type="button" class="pick-btn" data-allow-open>⚙ Önerilecek itemler <span class="badge">${planAllowed().size} seçili</span></button></p>
    <div class="controls"><label>Kaç slot için <input type="number" min="0" max="20" step="1" data-plan-count placeholder="${plan.freeAuto}" value="${fp.count ?? ''}"></label>
      <span class="muted small">Boş bırakırsan boş slot sayısı kullanılır.</span></div>`;
  if (!plan.slots.length) { box.innerHTML = head + '<p class="muted small">Boş slot yok.</p>'; return; }
  const rows = plan.slots.map((s) => `<tr><td>${s.i + 1}</td>
      <td><button type="button" class="pick-btn" data-plan-open="${s.i}">${s.id ? esc(anyName(s.id)) : '<span class="muted">— boş —</span>'} <span class="muted">▾</span></button>${!s.id && s.glaciteShort ? ` <span class="warn">Glacite yetmiyor: Glacite Amalgamation için ${fmtN(s.glaciteShort.need)} ${esc(anyName(s.glaciteShort.id))} lazım, kalan Glacite'in ${fmtN(s.glaciteShort.have)} ediyor (${fmtN(s.glaciteShort.need - s.glaciteShort.have)} eksik)</span>` : ''}${s.manual && s.slot?.buys ? ` <span class="warn">elindekiyle yapılamıyor, eksikler alınacak${s.best ? ` (öneri: ${esc(anyName(s.best))})` : ''}</span>` : ''} ${s.id && s.id === s.best ? `<span class="tag pos">öneri</span>${s.goal ? ` <span class="muted small">→ ${esc(anyName(s.goal))} için</span>` : ''}` : s.manual ? '<span class="muted small">elle seçildi</span>' : ''}</td>
      <td class="num">${s.slot ? duration(s.slot.sec) : '—'}</td>
      <td class="num ${s.slot?.profit > 0 ? 'pos' : 'neg'}">${s.slot ? coins(s.slot.profit) : '—'}</td>
      <td class="num">${s.slot?.hour == null ? '—' : coins(s.slot.hour) + '/s'}</td></tr>`).join('');
  const busy = plan.busyJobs.map((j) => `<tr class="muted"><td>${j.slot}</td><td colspan="4">Dolu: ${esc(anyName(j.id))}${j.end ? ` (${forgeLeft(j.end)})` : ''}</td></tr>`).join('');
  const sum = plan.slots.reduce((t, s) => (t == null || (s.slot && s.slot.profit == null) ? null : t + (s.slot?.profit || 0)), 0);
  const needs = planNeeds(plan);
  const top = needs.filter((e) => e.top);
  const kidsOf = (id) => needs.filter((e) => e.parent === id && e.made);
  const craftNote = (e) => {
    if (!e.made || !e.from) return '';
    const sub = kidsOf(e.from).map((k) => `önce ${fmtN(k.made * (planCraft(k.id)?.per || 1))} ${esc(anyName(k.from))} → ${fmtN(k.made)}`).join(', ');
    return ` <span class="muted small">(${fmtN(e.made * planCraft(e.id).per)} ${esc(anyName(e.from))}'dan${sub ? `; ${sub}` : ''})</span>`;
  };
  let cost = 0;
  const needRows = top.map((e) => {
    const u = marketBuy(e.id).unit;
    const c = e.bought ? (u == null ? null : u * e.bought) : 0;
    cost = cost == null || c == null ? null : cost + c;
    const ok = e.have >= e.need;
    return `<tr><td>${esc(anyName(e.id))}</td><td class="num">${fmtN(e.need)}</td>
      <td class="num ${ok ? 'pos' : ''}">${isFreeCrystal(e.id) ? '—' : fmtN(e.have) + (ok ? ' ✓' : '')}</td>
      <td class="num">${e.made ? fmtN(e.made) + craftNote(e) : '—'}</td>
      <td class="num ${e.bought && !isFreeCrystal(e.id) ? 'neg' : ''}">${e.bought ? fmtN(e.bought) + (isFreeCrystal(e.id) ? ' <span class="muted small">(crystal: satılmaz, sende olmalı)</span>' : '') : '—'}</td>
      <td class="num">${e.bought && !isFreeCrystal(e.id) ? coins(c) : '—'}</td></tr>`;
  }).join('');
  box.innerHTML = `${head}
    <div class="table-wrap"><table><thead><tr><th>Slot</th><th>Ne koyulacak</th><th class="num">Süre</th><th class="num">Kâr</th><th class="num">Saatlik</th></tr></thead>
    <tbody>${rows}${busy}<tr><td></td><td><b>Toplam</b></td><td></td><td class="num pos"><b>${coins(sum)}</b></td><td></td></tr></tbody></table></div>
    <p class="small"><button type="button" data-plan-reset>↺ Öneriye dön</button> <span class="muted">${fp.savedAt ? `Plan bu tarayıcıda kaydedildi (${fmtWhen(fp.savedAt)}).` : 'Öneri gösteriliyor; bir slotu değiştirince kaydedilir.'}</span></p>
    <h3>Gerekenler</h3>
    ${top.length ? `<div class="table-wrap"><table><thead><tr><th>Item</th><th class="num">Gerekli</th><th class="num">Sende</th><th class="num">Craftla</th><th class="num">Satın al</th><th class="num">Maliyet</th></tr></thead>
    <tbody>${needRows}<tr><td colspan="5"><b>Satın alma toplamı</b></td><td class="num"><b>${coins(cost)}</b></td></tr></tbody></table></div>` : '<p class="muted small">Plan boş.</p>'}
    <p class="muted small">Sende: sack'ler (gemler, ham ve Enchanted) ve "Sack'lerden çek"in saydığı Refined/Plate/Amalgamation (sack, envanter, ender chest, storage). Eksik önce sendeki alt biçimden craftlanır (160 ham → Enchanted, 80 Rough → Flawed, 80 Flawed → Fine); kalan seçili alış yöntemiyle satın alınır.</p>
    <p><button type="button" class="primary" data-plan-send ${top.length ? '' : 'disabled'}>Moda gönder</button>
      <button type="button" data-plan-copy ${top.length ? '' : 'disabled'}>📋 Mod için kopyala</button>
      <span class="small" id="planModStatus" role="status"><span class="muted">Oyun açıkken <b>Moda gönder</b>'e bas: mod solda alışveriş listesini gösterir. Olmazsa <b>Mod için kopyala</b>, sonra oyunda <b>/kazanc forge yukle</b>.</span></span></p>`;
}
// ---------- forge plan picker ----------
// A dialog with every forge recipe for one slot: search, category, sort, "only what I can make from held".
const pickUI = { slot: 0, q: '', cat: 'all', sort: 'game', held: false };
function planPickOpen(i) {
  Object.assign(pickUI, { slot: i, q: '' });
  $('#pickSearch').value = '';
  renderPick();
  const d = $('#planPick');
  if (!d.open) d.showModal();
  $('#pickSearch').focus();
}
function renderPick() {
  const plan = forgePlan();
  const s = plan.slots[pickUI.slot];
  if (!s) { $('#planPick').close(); return; }
  $('#pickTitle').textContent = `Slot ${s.i + 1}: forge'a ne koyalım?`;
  $('#pickCats').innerHTML = [['all', 'Hepsi'], ...PLAN_CATS].map(([k, label]) => {
    const n = k === 'all' ? plan.ids.length : plan.ids.filter((id) => planCat(id) === k).length;
    return `<button type="button" class="${pickUI.cat === k ? 'active' : ''}" data-pick-cat="${k}">${label} <span class="badge">${n}</span></button>`;
  }).join('');
  document.querySelectorAll('#planPick [data-pick-sort]').forEach((b) => b.classList.toggle('active', b.dataset.pickSort === pickUI.sort));
  $('#pickHeld').checked = pickUI.held;
  const q = pickUI.q.trim().toLocaleLowerCase('tr-TR');
  let list = plan.ids.filter((id) => (pickUI.cat === 'all' || planCat(id) === pickUI.cat)
    && (!q || anyName(id).toLocaleLowerCase('tr-TR').includes(q) || id.toLowerCase().includes(q)))
    .map((id) => ({ ...planSlot(id, { ...s.pool }), cat: planCat(id) }));
  if (pickUI.held) list = list.filter((c) => c.buys === 0);
  const key = { hour: (c) => c.hour, profit: (c) => c.profit, time: (c) => -c.sec }[pickUI.sort];
  const byName = (a, b) => anyName(a.id).localeCompare(anyName(b.id), 'tr');
  list.sort(pickUI.sort === 'name' ? byName : pickUI.sort === 'game' ? (a, b) => planRank(a.id) - planRank(b.id)
    : (a, b) => (key(b) ?? -Infinity) - (key(a) ?? -Infinity) || byName(a, b));
  const cat = (k) => PLAN_CATS.find(([x]) => x === k)[1];
  // In game order each group gets a heading row, like the menu's pages.
  const head = (c, i) => pickUI.sort === 'game' && pickUI.cat === 'all' && (i === 0 || list[i - 1].cat !== c.cat)
    ? `<tr class="pick-group"><th colspan="5">${cat(c.cat)}</th></tr>` : '';
  const rows = list.map((c, i) => `${head(c, i)}<tr data-pick-id="${esc(c.id)}" class="${c.id === s.id ? 'picked' : ''}">
      <td>${esc(anyName(c.id))}${c.id === s.best ? ' <span class="tag pos">öneri</span>' : ''}${c.id === s.id ? ' <span class="tag">seçili</span>' : ''}${pickUI.sort === 'game' && pickUI.cat === 'all' ? '' : `<div class="muted small">${cat(c.cat)}</div>`}</td>
      <td class="num">${duration(c.sec)}</td>
      <td class="num ${c.profit == null ? 'muted' : c.profit > 0 ? 'pos' : 'neg'}">${c.profit == null ? 'fiyat yok' : coins(c.profit)}</td>
      <td class="num">${c.hour == null ? '—' : coins(c.hour) + '/s'}</td>
      <td class="num">${c.buys === 0 ? '<span class="pos">✓ elindekiyle</span>' : c.cash == null ? '<span class="muted">fiyat yok</span>' : `<span class="neg">${coins(c.cash)}</span>`}</td></tr>`).join('');
  $('#pickList').innerHTML = rows || '<tr><td colspan="5" class="muted">Bu filtreyle tarif yok.</td></tr>';
  $('#pickNote').textContent = `${list.length} tarif. Kâr: satış − alınacaklar − elindeki malzemenin satış değeri; önceki slotlarda kullanılanlar düşülür. "Elinde" yalnız sack'teki mining itemleri ve çekilen Refined/Plate/Amalgamation; diğer malzemeler (ör. Drill Motor) alınacak sayılır.`;
}
// ---------- "Önerilecek itemler": which forge items the suggestion may use ----------
const allowUI = { q: '' };
function planAllowOpen() {
  allowUI.q = '';
  $('#allowSearch').value = '';
  renderAllow();
  const d = $('#planAllow');
  if (!d.open) d.showModal();
}
function renderAllow() {
  const allowed = planAllowed();
  const pool = planPool();
  const q = allowUI.q.trim().toLocaleLowerCase('tr-TR');
  const ids = planIds().filter((id) => !q || anyName(id).toLocaleLowerCase('tr-TR').includes(q) || id.toLowerCase().includes(q))
    .sort((a, b) => planRank(a) - planRank(b));
  const groups = PLAN_CATS.map(([k, label]) => [k, label, ids.filter((id) => planCat(id) === k)]).filter((g) => g[2].length);
  $('#allowCount').textContent = `${allowed.size} seçili`;
  $('#allowList').innerHTML = groups.map(([k, label, list]) => {
    const on = list.filter((id) => allowed.has(id)).length;
    return `<section class="allow-group"><div class="allow-head"><b>${label}</b> <span class="muted small">${on}/${list.length}</span>
        <button type="button" class="ghost small" data-allow-all="${k}">${on === list.length ? 'Hepsini kaldır' : 'Hepsini seç'}</button></div>
      <div class="allow-grid">${list.map((id) => {
        const c = planSlot(id, { ...pool });
        return `<label class="check allow-item${allowed.has(id) ? ' on' : ''}"><input type="checkbox" data-allow-id="${esc(id)}"${allowed.has(id) ? ' checked' : ''}>
          <span>${esc(anyName(id))}${id === PLAN_FALLBACK ? ' <span class="tag">yedek</span>' : ''}<span class="muted small"> ${c.hour == null ? 'fiyat yok' : coins(c.hour) + '/s'}${c.buys === 0 ? ' <span class="pos">✓</span>' : ''}</span></span></label>`;
      }).join('')}</div></section>`;
  }).join('') || '<p class="muted">Bu aramayla tarif yok.</p>';
}
function planAllowSet(ids) {
  S.planAllow = [...ids];
  save(); renderAllow(); renderPlan();
}
function planAllowEvents() {
  const d = $('#planAllow');
  d.addEventListener('click', (ev) => {
    if (ev.target === d) return d.close();
    const b = ev.target.closest('button');
    if (!b) return;
    const x = b.dataset;
    if (x.allowAll) {
      const allowed = planAllowed();
      const list = planIds().filter((id) => planCat(id) === x.allowAll);
      const all = list.every((id) => allowed.has(id));
      for (const id of list) all ? allowed.delete(id) : allowed.add(id);
      planAllowSet(allowed);
    } else if ('allowDefault' in x) { S.planAllow = null; save(); renderAllow(); renderPlan(); }
    else if ('allowNone' in x) planAllowSet([]);
    else if ('allowClose' in x) d.close();
  });
  d.addEventListener('change', (ev) => {
    const id = ev.target.dataset.allowId;
    if (id == null) return;
    const allowed = planAllowed();
    ev.target.checked ? allowed.add(id) : allowed.delete(id);
    planAllowSet(allowed);
  });
  $('#allowSearch').addEventListener('input', (ev) => { allowUI.q = ev.target.value; renderAllow(); });
}
function planPickChoose(id) {
  const fp = S.forgePlan;
  fp.pick = { ...fp.pick, [pickUI.slot]: id };
  fp.savedAt = Date.now();
  save(); renderPlan();
  $('#planPick').close();
}
function planPickEvents() {
  const d = $('#planPick');
  d.addEventListener('click', (ev) => {
    if (ev.target === d) return d.close();
    const el = ev.target.closest('button, tr[data-pick-id]');
    if (!el) return;
    const x = el.dataset;
    if (x.pickId != null) planPickChoose(x.pickId);
    else if (x.pickCat) { pickUI.cat = x.pickCat; renderPick(); }
    else if (x.pickSort) { pickUI.sort = x.pickSort; renderPick(); }
    else if ('pickEmpty' in x) planPickChoose('');
    else if ('pickBest' in x) {
      const fp = S.forgePlan, pick = { ...fp.pick };
      delete pick[pickUI.slot];
      fp.pick = pick; fp.savedAt = Date.now();
      save(); renderPlan(); d.close();
    } else if ('pickClose' in x) d.close();
  });
  $('#pickSearch').addEventListener('input', (ev) => { pickUI.q = ev.target.value; renderPick(); });
  $('#pickHeld').addEventListener('change', (ev) => { pickUI.held = ev.target.checked; renderPick(); });
}
function planChange(el) {
  const fp = S.forgePlan;
  if ('planCount' in el.dataset) fp.count = el.value === '' ? null : Math.max(0, Math.min(20, Math.floor(Number(el.value) || 0)));
  else fp.pick = { ...fp.pick, [el.dataset.planSlot]: el.value };
  fp.savedAt = Date.now();
  save(); renderPlan();
}
/** Sends the plan to the game. The tab may be drawn again while it waits, so the status line is looked up each time. */
async function planSend() {
  const status = (html) => { const el = $('#planModStatus'); if (el) el.innerHTML = html; };
  const plan = forgePlan();
  status('<span class="muted">Gönderiliyor…</span>');
  let done = false, slow = false;
  // No answer yet: the browser may be asking for permission right now.
  const waiting = setTimeout(async () => { slow = true; const hint = await modAccessHint(); if (hint && !done) status(hint); }, 1500);
  try {
    const { ok, text } = await modFetch('forge', planText(plan, planNeeds(plan)));
    done = true;
    if (ok) status('<b class="pos">✓ Moda gönderildi.</b> Liste oyunda solda.');
    else if (text === 'not found') status('<b class="neg">Mod eski, planı doğrudan alamıyor.</b> Oyunda <b>/kazanc update</b> yaz ya da şimdilik <b>Mod için kopyala</b>\'yı kullan.');
    else status(`<b class="neg">Mod planı almadı:</b> ${esc(text)}`);
  } catch {
    done = true;
    const hint = await modAccessHint();
    // Refused at once while not blocked = nothing listens there: the game is closed.
    if (hint && (slow || (await modAccess()) === 'denied')) status(`<b class="neg">Tarayıcı moda bağlanmaya izin vermiyor.</b> ${hint}`);
    else status(`<b class="neg">Moda ulaşılamadı.</b> Oyun açık mı? Olmazsa <b>Mod için kopyala</b>, sonra oyunda <b>/kazanc forge yukle</b>.${hint ? ` Oyun açıksa tarayıcı iznine bak: ${hint}` : ''}`);
  } finally {
    clearTimeout(waiting);
  }
}
async function planClick(ev) {
  const el = ev.target;
  if (el.closest('[data-allow-open]')) { planAllowOpen(); return; }
  const open = el.closest('[data-plan-open]');
  if (open) { planPickOpen(Number(open.dataset.planOpen)); return; }
  if ('planReset' in el.dataset) {
    S.forgePlan = { count: S.forgePlan.count, pick: {}, savedAt: 0 };
    save(); renderPlan();
  } else if ('planSend' in el.dataset) {
    await planSend();
  } else if ('planCopy' in el.dataset) {
    const plan = forgePlan();
    const text = planText(plan, planNeeds(plan));
    const status = $('#planModStatus');
    try {
      await navigator.clipboard.writeText(text);
      status.innerHTML = '<b class="pos">✓ Kopyalandı.</b> Oyunda <b>/kazanc forge yukle</b> yaz.';
    } catch {
      status.textContent = 'Panoya kopyalanamadı (tarayıcı izin vermedi). Sayfayı yenileyip tekrar dene.';
    }
  }
}

// ---------- gemstones for Glacite Amalgamation ----------
// Fills every free forge slot with one Glacite Amalgamation: the Fine gems it needs are taken from
// what is held, the shortfall is crafted up from held Flawed (and Rough, 80 → 1 each step) as far as
// full crafts allow, and only the rest is bought. Slots busy in the last pull are not counted.
// Slot count typed in the plan; null = use the free slots. Not saved, so a new visit starts on free slots.
let amalgSlotsManual = null;
function amalgPlan() {
  const r = forgeRecipe('GLACITE_AMALGAMATION');
  if (!r) return null;
  const { slots } = effective();
  // A job whose end time has passed counts as free: it is collected and the slot refilled.
  const now = Date.now();
  const all = S.forgeAll ? S.forgeAll.map(forgeJob) : null;
  const busy = all ? all.filter((j) => j.end == null || j.end > now).length : null;
  const done = all ? all.length - busy : 0;
  const freeAuto = Math.max(0, slots - (busy || 0));
  const free = amalgSlotsManual ?? freeAuto;
  const gems = r.inputs.filter((i) => isGem(i.id, 'FINE')).map((i) => {
    const t = i.id.match(/^FINE_([A-Z]+)_GEM$/)[1];
    const h = S.gemHold[t] || {};
    const fine = Math.max(0, Math.floor(Number(h.FINE) || 0));
    const flawed = Math.max(0, Math.floor(Number(h.FLAWED) || 0));
    const rough = Math.max(0, Math.floor(Number(h.ROUGH) || 0));
    const need = i.count * free;
    const short = Math.max(0, need - fine);
    const canCraft = Math.floor((flawed + Math.floor(rough / 80)) / 80);
    const craft = Math.min(short, canCraft);
    // Held Flawed first; the Flawed still missing for those crafts come from Rough.
    const flawedNeed = craft * 80;
    const fromRough = Math.max(0, flawedNeed - flawed);
    const buy = short - craft;
    const unit = marketBuy(i.id).unit;
    return { id: i.id, per: i.count, need, fine, flawed, rough, craft, useFlawed: flawedNeed - fromRough,
      craftFlawed: fromRough, useRough: fromRough * 80, buy, unit, cost: buy === 0 ? 0 : unit == null ? null : unit * buy };
  });
  const glacite = r.inputs.find((i) => i.id === 'ENCHANTED_GLACITE');
  const g = MINE.find((m) => m.id === 'GLACITE');
  const { raw, ench } = mineHold(g);
  const enchHave = ench + Math.floor(raw / enchRatio(g));
  const cost = gems.some((x) => x.cost == null) ? null : gems.reduce((a, x) => a + x.cost, 0);
  return { slots, busy, done, free, freeAuto, manual: amalgSlotsManual != null, gems, cost, glacitePer: glacite?.count || 0, enchHave };
}

function amalgSection() {
  const p = amalgPlan();
  if (!p) return '';
  const head = `<h3>Amalgamation için gemstone planı</h3>
    <p class="small">${p.busy == null
      ? `Forge bilgisi henüz çekilmedi, ${p.slots} slotun hepsi boş sayıldı. Dolu slotları düşmek için "Sack'lerden çek".`
      : `${p.slots} slotun ${p.busy} tanesi dolu (son çekim${p.done ? `; bitmiş ${p.done} forge boş sayıldı` : ''}), <b>${p.freeAuto} boş slot</b> var.`}</p>
    <div class="controls"><label>Kaç slot için hesaplansın <input type="number" min="0" max="20" step="1" data-amalg-slots placeholder="${p.freeAuto}" value="${p.manual ? p.free : ''}"></label>
      <span class="muted small">${p.manual ? `Elle ${p.free} slot seçili; boş bırakınca boş slot sayısına (${p.freeAuto}) döner.` : 'Boş bırakırsan boş slot sayısı kullanılır.'}</span></div>`;
  if (!p.free) return `<div class="amalg">${head}<p class="muted small">${p.manual ? '0 slot seçili.' : 'Boş slot yok; yukarıdan elle slot sayısı seçebilirsin.'}</p></div>`;
  const gem = (x) => esc(anyName(x.id).replace(/^Fine /, ''));
  // Plain steps first (what is enough, what to craft, what to buy), the full table folded below.
  const enough = p.gems.filter((x) => !x.craft && !x.buy);
  const crafts = p.gems.filter((x) => x.craft);
  const buys = p.gems.filter((x) => x.buy);
  const craftLine = (x) => {
    const steps = [];
    if (x.craftFlawed) steps.push(`${fmtN(x.useRough)} Rough → ${fmtN(x.craftFlawed)} Flawed`);
    steps.push(`${fmtN(x.craft * 80)} Flawed → ${fmtN(x.craft)} Fine`);
    return `<li><b>${fmtN(x.craft)} Fine ${gem(x)}</b> <span class="muted small">(${steps.join(', sonra ')})</span></li>`;
  };
  const glNeed = p.glacitePer * p.free;
  const glOk = p.enchHave >= glNeed;
  const steps = `<ol class="amalg-steps">
      <li><b>Sende olan Fine (sahip/gerekli):</b> ${p.gems.map((x) => `${gem(x)} ${fmtN(x.fine)}/${fmtN(x.need)}${enough.includes(x) ? ' ✓' : ''}`).join(', ')}${glOk ? ` · Enchanted Glacite ${fmtN(p.enchHave)}/${fmtN(glNeed)} ✓` : ''}</li>
      <li><b>Craftla:</b> ${crafts.length ? `<ul>${crafts.map(craftLine).join('')}</ul>` : 'craftlanacak gem yok.'}</li>
      <li><b>Satın al:</b> ${buys.length
        ? `<ul>${buys.map((x) => `<li><b>${fmtN(x.buy)} Fine ${gem(x)}</b> <span class="muted small">(${coins(x.unit)}/adet → ${coins(x.cost)})</span></li>`).join('')}</ul>Toplam: <b>${coins(p.cost)}</b>`
        : 'hiçbir şey almana gerek yok.'}</li>
      ${glOk ? '' : `<li class="warn"><b>Enchanted Glacite yetmiyor:</b> ${fmtN(glNeed)} gerekli, sende ${fmtN(p.enchHave)} var (${fmtN(Math.floor(p.enchHave / p.glacitePer))} Amalgamation'a yeter).</li>`}
    </ol>`;
  const rows = p.gems.map((x) => `<tr><td>${gem(x)}</td><td class="num">${fmtN(x.need)}</td><td class="num">${fmtN(x.fine)}</td>
      <td class="num">${fmtN(x.flawed)}</td><td class="num">${fmtN(x.rough)}</td><td class="num">${x.craft ? fmtN(x.craft) : '—'}</td>
      <td class="num"><b>${x.buy ? fmtN(x.buy) : '—'}</b></td></tr>`).join('');
  return `<div class="amalg">${head}${steps}
    <details><summary class="small">Ayrıntılı tablo</summary>
    <div class="table-wrap"><table><thead><tr>
      <th>Gem</th><th class="num" title="Boş slot × tarifteki adet (Fine).">Gerekli Fine</th><th class="num">Sendeki Fine</th>
      <th class="num">Sendeki Flawed</th><th class="num">Sendeki Rough</th><th class="num">Craftlanacak Fine</th><th class="num">Alınacak Fine</th>
    </tr></thead><tbody>${rows}</tbody></table></div></details>
    <p class="muted small">Eksik Fine önce sendeki Flawed'dan (80 Flawed = 1 Fine), o yetmezse Rough'tan (80 Rough = 1 Flawed) craftlanır; tam craft olmayan kısım satın alınır. Fiyat seçili alış yöntemiyle.</p>
  </div>`;
}

// Held Refined Tungsten/Umber: for each metal separately, sell the Refined or forge it into Plates
// (Glacite Amalgamation bought). Then, for Tungsten and Umber together, whether turning the Plates
// (held + made from Refined) into Perfect Plates (Mithril Plate bought) beats selling the Plates.
const REF_METALS = [
  { name: 'Tungsten', refined: 'REFINED_TUNGSTEN', plate: 'TUNGSTEN_PLATE' },
  { name: 'Umber', refined: 'REFINED_UMBER', plate: 'UMBER_PLATE' },
];
const refHeld = (id) => Math.max(0, Math.floor(Number(S.refHold?.[id]) || 0));
function refinedPlan() {
  const pp = forgeRecipe('PERFECT_PLATE');
  const { slots, qfLevel } = effective();
  const k = 1 - forgeCut(qfLevel) / 100;
  const wall = (jobs, sec) => (jobs ? Math.ceil(jobs / Math.max(1, slots)) * sec * k : 0);
  const sum = (xs) => (xs.some((x) => x == null) ? null : xs.reduce((a, b) => a + b, 0));
  const val = (n, unit) => (n ? (unit == null ? null : n * unit) : 0);
  const finish = (routes) => {
    for (const r of routes) r.total = r.gross == null || r.cost == null ? null : r.gross - r.cost;
    const base = routes[0].total;
    for (const r of routes) r.diff = r === routes[0] || r.total == null || base == null ? null : r.total - base;
    const best = routes.filter((r) => r.total != null).sort((a, b) => b.total - a.total)[0] || null;
    return { routes, best };
  };
  const metals = REF_METALS.map((m) => {
    const r = forgeRecipe(m.plate);
    const per = r?.inputs.find((i) => i.id === m.refined)?.count || 4;
    const ex = r ? r.inputs.filter((i) => i.id !== m.refined).map((i) => ({ id: i.id, count: i.count, unit: marketBuy(i.id).unit })) : [];
    const exUnit = ex.some((i) => i.unit == null) ? null : ex.reduce((t, i) => t + i.unit * i.count, 0);
    const ref = refHeld(m.refined), plates = refHeld(m.plate);
    const make = Math.floor(ref / per), left = ref % per;
    const refNet = marketSell(m.refined).net, plateNet = marketSell(m.plate).net;
    // Extra coins per Plate made instead of selling its Refined.
    const gainPer = plateNet == null || refNet == null || exUnit == null ? null : plateNet - exUnit - per * refNet;
    // Refined only: held Plates are not part of the sell-or-Plate choice.
    const routes = [{
      label: 'Olduğu gibi sat', out: [`${fmtN(ref)}× ${anyName(m.refined)}`], cost: 0, gross: val(ref, refNet), sec: 0, products: [m.refined],
    }];
    if (make) {
      routes.push({
        label: 'Plate yap, sat',
        out: [`${fmtN(make)}× ${anyName(m.plate)}`, left && `${fmtN(left)}× ${anyName(m.refined)} (artan, satılır)`].filter(Boolean),
        buys: ex.map((i) => ({ ...i, count: i.count * make })),
        cost: val(make, exUnit), gross: sum([val(make, plateNet), val(left, refNet)]),
        sec: wall(make, r?.duration || 10800), products: [m.plate],
      });
    }
    return { ...m, r, per, ex, exUnit, ref, plates, make, left, refNet, plateNet, gainPer, ...(ref ? finish(routes) : { routes: [] }) };
  });
  // Perfect Plate: Tungsten and Umber together. Plates = held + made from Refined.
  const [t, u] = metals;
  const nPP = Math.min(t.make + t.plates, u.make + u.plates);
  let perfect = null;
  if (pp && nPP) {
    const others = pp.inputs.filter((i) => i.id !== t.plate && i.id !== u.plate).map((i) => ({ id: i.id, count: i.count * nPP, unit: marketBuy(i.id).unit }));
    const ppNet = marketSell('PERFECT_PLATE').net;
    const extra = metals.map((m) => ({ m, n: m.make + m.plates - nPP }));
    perfect = finish([
      {
        label: "Plate'leri sat",
        out: metals.filter((m) => m.make + m.plates).map((m) => `${fmtN(m.make + m.plates)}× ${anyName(m.plate)}`),
        cost: 0, gross: sum(metals.map((m) => val(m.make + m.plates, m.plateNet))), sec: 0, products: metals.map((m) => m.plate),
      },
      {
        label: 'Perfect Plate yap, sat',
        out: [`${fmtN(nPP)}× Perfect Plate`, ...extra.filter((x) => x.n).map((x) => `${fmtN(x.n)}× ${anyName(x.m.plate)} (artan, satılır)`)],
        buys: others,
        cost: sum(others.map((i) => val(i.count, i.unit))),
        gross: sum([val(nPP, ppNet), ...extra.map((x) => val(x.n, x.m.plateNet))]),
        sec: wall(nPP, pp.duration), products: ['PERFECT_PLATE'],
      },
    ]);
  }
  return { metals, perfect, slots, nPP, has: metals.some((m) => m.ref || m.plates) };
}

function refinedTable(plan, slots, baseTitle) {
  const tr = plan.routes.map((r) => {
    const cls = r.diff == null ? '' : r.diff >= 0 ? 'pos' : 'neg';
    const hours = r.sec / 3600;
    const buys = r.buys?.length ? `<br><span class="muted small">Alınır: ${r.buys.map((i) => `${fmtN(i.count)}× ${esc(anyName(i.id))} (${coins(i.unit)})`).join(', ')}</span>` : '';
    return `<tr>
      <td>${esc(r.label)}${r === plan.best ? ' <span class="tag pos">En kârlı</span>' : ''}${r.products.map(thinTag).join('')}</td>
      <td class="small">${r.out.map(esc).join('<br>')}${buys}</td>
      <td class="num">${r.cost ? coins(r.cost) : '—'}</td>
      <td class="num">${coins(r.gross)}</td>
      <td class="num${r === plan.best ? ' best' : ''}">${coins(r.total)}</td>
      <td class="num ${cls}">${r.diff == null ? '—' : coins(r.diff)}</td>
      <td class="num">${r.sec ? duration(r.sec) : '—'}</td>
      <td class="num ${cls}">${r.diff == null || !hours ? '—' : coins(r.diff / hours)}</td>
    </tr>`;
  }).join('');
  return `<div class="table-wrap"><table>
      <thead><tr>
        <th>Yol</th><th>Ne çıkar</th>
        <th class="num" title="Satın alınan malzemeler, seçili alış yöntemiyle.">Ek maliyet</th>
        <th class="num" title="Çıkan her şeyin seçili satış yöntemiyle, vergi düşülmüş toplamı.">Satış (net)</th>
        <th class="num" title="Satış − ek maliyet.">Toplam kazanç</th>
        <th class="num" title="${esc(baseTitle)}">Fark</th>
        <th class="num" title="Seçili slot sayınla ve Quick Forge indirimiyle bu forgeların bitme süresi.">Forge süresi (${slots} slot)</th>
        <th class="num" title="Fark ÷ forge süresi.">Fark / saat</th>
      </tr></thead>
      <tbody>${tr}</tbody>
    </table></div>`;
}

function refinedSection() {
  const p = refinedPlan();
  const inputs = p.metals.map((m) => `<label>${esc(anyName(m.refined))} <input type="number" min="0" step="1" data-ref-hold="${m.refined}" value="${m.ref || ''}" placeholder="0"></label>
      <label>${esc(anyName(m.plate))} <input type="number" min="0" step="1" data-ref-hold="${m.plate}" value="${m.plates || ''}" placeholder="0"></label>`).join('');
  const head = `<h3>Elimdeki Refined: sat mı, Plate mi?</h3>
    <div class="controls">${inputs}<label>${esc(anyName('MITHRIL_PLATE'))} <input type="number" min="0" step="1" data-ref-hold="MITHRIL_PLATE" value="${refHeld('MITHRIL_PLATE') || ''}" placeholder="0"></label></div>`;
  if (!p.has) return `<div class="refcalc">${head}<p class="muted small">Elindeki Refined ve Plate sayısını yaz ("Sack'lerden çek" sack, envanter, ender chest ve storage'dakileri de sayar).</p></div>`;
  const perMetal = p.metals.filter((m) => m.routes.length).map((m) => {
    const amalg = m.ex.map((i) => `${i.count}× ${esc(anyName(i.id))} ${coins(i.unit)}`).join(', ');
    const note = m.gainPer == null ? '' : `<p class="muted small">Plate yapmak ${m.per} Refined başına <b class="${m.gainPer >= 0 ? 'pos' : 'neg'}">${m.gainPer >= 0 ? '+' : ''}${coins(m.gainPer)}</b> (Plate satışı − ${amalg} − Refined satışı).</p>`;
    return `<h4>${esc(m.name)}: Plate yapmak kârlı mı?</h4>${refinedTable(m, p.slots, 'Refined\'ı olduğu gibi satmaya göre fazladan kazanç.')}${note}`;
  }).join('');
  const perfect = p.perfect
    ? `<h4>Perfect Plate yapmak kârlı mı? (Tungsten + Umber beraber)</h4>${refinedTable(p.perfect, p.slots, "Plate'leri satmaya göre fazladan kazanç.")}
      <p class="muted small">Plate'ler = elindeki Plate'ler + Refined'dan yapılacaklar. Forge süresi sadece Perfect Plate forge'u.</p>`
    : `<p class="muted small">Perfect Plate için hem Tungsten hem Umber Plate gerekir (elindeki ya da Refined'dan yapılacak).</p>`;
  return `<div class="refcalc">${head}${perMetal}${perfect}
    <p class="muted small">Plate için 4 Refined + 1 Glacite Amalgamation gerekir; Amalgamation ve Mithril Plate satın alınmış sayılır. 4'e tamamlanmayan Refined ve Perfect Plate'e eşi olmayan Plate satılmış sayılır. Bazaar satışından %${S.bzTax} vergi düşüldü.</p>
  </div>`;
}

// ---------- is what I hold enough? ----------
// For one of each target (Skeleton Key, Perfect Plate, Tungsten/Umber Plate, Refined), walk the
// recipe: use what is held first, make the rest, and buy only the lowest missing inputs
// (Mito, 2026-11-14). Amalgamation, Mithril Plate and Bejeweled Handle are bought unless held. Each target is checked on its own, from the full holdings.
// Also read from sacks/storage for these cards (Mito, 2026-11-14: Mithril Plate counted, though rarely held).
// Bejeweled Handle is not a sack item: it is counted in the inventory, ender chest, storage and vault (Mito, 2026-11-15).
const NEED_HELD_EXTRA = ['MITHRIL_PLATE', 'PERFECT_PLATE', 'BEJEWELED_HANDLE'];
const NEED_METALS = REF_METALS.map((m) => MINE.find((x) => x.refined === m.refined)).filter(Boolean);
const NEED_STRICT = new Set(NEED_METALS.flatMap((m) => [m.plate, m.refined, m.ench, m.raw]));
function needPool() {
  const pool = { ...Object.fromEntries(Object.entries(S.refHold || {}).map(([k, v]) => [k, Math.max(0, Math.floor(Number(v) || 0))])) };
  for (const m of NEED_METALS) {
    const { raw, ench } = mineHold(m);
    pool[m.raw] = raw; pool[m.ench] = ench;
  }
  return pool;
}
function needRecipe(id) {
  const m = NEED_METALS.find((x) => x.ench === id);
  if (m) return { inputs: [{ id: m.raw, count: enchRatio(m) }], duration: 0, craft: true };
  if (['SKELETON_KEY', 'PERFECT_PLATE', ...NEED_METALS.flatMap((x) => [x.plate, x.refined])].includes(id)) return forgeRecipe(id);
  return null;
}
// Enchanted Tungsten/Umber is crafted from held raw only (raw is never bought). Every other unit
// that isn't held is made when that needs no metal bought; otherwise it is made from bought lower
// inputs or bought itself, whichever is cheaper (held things at their sale value). The card's own
// item is always made, so a missing input shows as the lowest thing to buy, e.g. Enchanted Umber.
function needMerge(list) {
  if (!list.length) return null;
  return list[0].map((k, i) => {
    const xs = list.map((ks) => ks[i]);
    const sub = xs.filter((x) => x.kids).map((x) => x.kids);
    return { ...k, count: xs.reduce((t, x) => t + x.count, 0), have: xs.reduce((t, x) => t + x.have, 0),
      made: xs.reduce((t, x) => t + x.made, 0), bought: xs.reduce((t, x) => t + x.bought, 0),
      kids: sub.length ? needMerge(sub) : null };
  });
}
function needResolve(id, count, pool, force = false) {
  const have = Math.min(pool[id] || 0, count);
  pool[id] = (pool[id] || 0) - have;
  const rest = count - have;
  const r = rest ? needRecipe(id) : null;
  const node = { id, count, have, made: 0, bought: rest, kids: null, craft: !!r?.craft, duration: r?.duration || 0 };
  if (!r) return node;
  if (r.craft) {
    const raw = r.inputs[0];
    const made = Math.min(rest, Math.floor((pool[raw.id] || 0) / raw.count));
    if (made) {
      pool[raw.id] -= made * raw.count;
      node.kids = [{ id: raw.id, count: made * raw.count, have: made * raw.count, made: 0, bought: 0, kids: null, craft: false, duration: 0 }];
    }
    return { ...node, made, bought: rest - made };
  }
  const buy = marketBuy(id).unit;
  const units = [];
  let bought = 0;
  for (let u = 0; u < rest; u++) {
    const trial = { ...pool };
    const ks = r.inputs.map((i) => needResolve(i.id, i.count, trial));
    const t = ks.reduce((acc, k) => needTotals(k, acc), needAcc());
    if (force || !t.missing.length || buy == null || (t.cashOk && t.cash + t.held <= buy)) {
      Object.assign(pool, trial); units.push(ks);
    } else bought++;
  }
  return { ...node, made: units.length, bought, kids: needMerge(units) };
}
const needAcc = () => ({ cash: 0, held: 0, missing: [], extras: [], cashOk: true });
function needTotals(n, acc = needAcc()) {
  if (n.bought) {
    const u = marketBuy(n.id).unit;
    if (u == null) acc.cashOk = false; else acc.cash += u * n.bought;
    (NEED_STRICT.has(n.id) || n.id === 'PERFECT_PLATE' ? acc.missing : acc.extras).push({ id: n.id, n: n.bought, unit: u });
  }
  if (n.have) { const s = marketSell(n.id).net; acc.held += (s || 0) * n.have; }
  for (const k of n.kids || []) needTotals(k, acc);
  return acc;
}
function needWall(n) {
  if (!n.made || n.craft) return Math.max(0, ...(n.kids || []).map(needWall));
  const { slots, qfLevel } = effective();
  const k = 1 - forgeCut(qfLevel) / 100;
  return Math.ceil(n.made / Math.max(1, slots)) * n.duration * k + Math.max(0, ...(n.kids || []).map(needWall));
}
// How many can be made one after another from what is held, without buying any Tungsten/Umber
// (Plate, Refined, Enchanted) or Perfect Plate; bought extras (Mithril Plate, Amalgamation, Handle) don't limit it.
function needCount(id) {
  const pool = needPool();
  pool[id] = 0;
  let n = 0, cash = 0;
  const buys = {};
  for (; n < 500; n++) {
    const t = needTotals(needResolve(id, 1, pool, true));
    if (t.missing.length) break;
    cash += t.cash;
    for (const x of t.extras) buys[x.id] = (buys[x.id] || 0) + x.n;
  }
  return { n, cash, buys: Object.entries(buys).map(([bid, k]) => `${fmtN(k)}× ${esc(anyName(bid))}`).join(', ') };
}
function needPlan(id) {
  // A new one is made: the ones of this item already held are only mentioned, not used.
  const pool = needPool();
  const already = pool[id] || 0;
  pool[id] = 0;
  const root = needResolve(id, 1, pool, true);
  const t = needTotals(root);
  const sale = marketSell(id).net;
  return { id, root, already, can: needCount(id), ...t, sale, sec: needWall(root),
    cashProfit: sale == null || !t.cashOk ? null : sale - t.cash,
    profit: sale == null || !t.cashOk ? null : sale - t.cash - t.held };
}
function needLines(n, depth = 0) {
  const pad = depth ? ` style="margin-left:${depth * 18}px"` : '';
  const name = esc(anyName(n.id));
  const out = [];
  const parts = [];
  if (n.have) parts.push(`<span class="pos">✓ sende ${fmtN(n.have)}</span>`);
  if (n.made) parts.push(`🔨 ${fmtN(n.made)} ${n.craft ? 'craftla' : 'forgela'}`);
  if (n.bought) {
    const u = marketBuy(n.id).unit;
    parts.push(`<span class="${NEED_STRICT.has(n.id) || n.id === 'PERFECT_PLATE' ? 'neg' : ''}">🛒 ${fmtN(n.bought)} al (${coins(u == null ? null : u * n.bought)})</span>`);
  }
  out.push(`<div${pad}>${fmtN(n.count)}× ${name}: ${parts.join(' · ')}</div>`);
  if (n.made) for (const k of n.kids) out.push(...needLines(k, depth + 1));
  return out;
}
// A made Plate is compared to just buying it (held Refined at its sale value).
function needMakeVsBuy(n, acc = []) {
  if (n.made && n.kids && (n.id === 'PERFECT_PLATE' || NEED_METALS.some((m) => m.plate === n.id || m.refined === n.id))) {
    const t = n.kids.reduce((a, k) => needTotals(k, a), needAcc());
    const buy = marketBuy(n.id).unit;
    if (t.cashOk && buy != null) acc.push({ id: n.id, n: n.made, make: (t.cash + t.held), buy: buy * n.made });
  }
  for (const k of n.kids || []) needMakeVsBuy(k, acc);
  return acc;
}
function needCard(p, best) {
  const verdict = p.missing.length
    ? `<b class="neg">✗ Yeterli malzeme yok:</b> ${p.missing.map((x) => `${fmtN(x.n)}× ${esc(anyName(x.id))}`).join(', ')} satın alman lazım.`
    : `<b class="pos">✓ Elindekiyle yapılabilir.</b>`;
  const extras = p.extras.length ? ` <span class="muted small">Ayrıca alınır: ${p.extras.map((x) => `${fmtN(x.n)}× ${esc(anyName(x.id))}`).join(', ')}.</span>` : '';
  const mvb = needMakeVsBuy(p.root).map((x) => {
    const d = x.buy - x.make;
    return `${esc(anyName(x.id))}'i yapmak, satın almaktan <b class="${d >= 0 ? 'pos' : 'neg'}">${coins(Math.abs(d))} ${d >= 0 ? 'ucuz' : 'pahalı'}</b> (yapmak ${coins(x.make)}, elindekiler satış değeriyle; almak ${coins(x.buy)})`;
  });
  const cls = p.profit == null ? '' : p.profit >= 0 ? 'pos' : 'neg';
  return `<div class="need-card${p === best ? ' need-best' : ''}">
    <h4>1× ${esc(anyName(p.id))}${p === best ? ' <span class="tag pos">En kârlı</span>' : ''}${p.already ? ` <span class="tag">sende zaten ${fmtN(p.already)} var</span>` : ''}</h4>
    <div class="need-profit ${cls}">${p.profit == null ? 'Kâr: —' : `${p.profit >= 0 ? 'Kâr' : 'Zarar'}: ${p.profit >= 0 ? '+' : ''}${coins(p.profit)}`}</div>
    <p class="small">${verdict}${extras}</p>
    <p class="small">${p.can.n
      ? `Elindekiyle <b>${fmtN(p.can.n)} tane</b> yapabilirsin${p.can.cash ? ` <span class="muted">(${p.can.n > 1 ? 'hepsi için ' : ''}${coins(p.can.cash)} alım: ${p.can.buys})</span>` : ''}.`
      : 'Elindekiyle <b>hiç</b> yapamazsın.'}</p>
    <div class="small need-tree">${needLines(p.root).join('')}</div>
    <p class="small muted">Satış (net) ${coins(p.sale)} − satın alınacaklar ${coins(p.cash)} − kullandığın malzemelerin satış değeri ${coins(p.held)}${p.sec ? ` · Forge süresi: ${duration(p.sec)}` : ''}</p>
    ${mvb.length ? `<p class="muted small">${mvb.join('<br>')}</p>` : ''}
  </div>`;
}
function needSection() {
  const ids = ['SKELETON_KEY', 'PERFECT_PLATE', ...NEED_METALS.flatMap((m) => [m.plate, m.refined])].filter((id) => forgeRecipe(id));
  const pool = needPool();
  const any = Object.values(pool).some((v) => v > 0);
  const head = '<h3>Elimdeki malzeme yetiyor mu? Ne yapmak kârlı?</h3>';
  if (!any) return `${head}<p class="muted small">"Sack'lerden çek" ya da yukarıya elindeki Refined/Plate sayısını yaz; her tarif için neyin sende olduğu, neyi yapıp neyi alman gerektiği ve kârı burada çıkar.</p>`;
  // Most profitable first; profit counts what you use from your holdings at its sale value.
  const plans = ids.map(needPlan).sort((a, b) => (b.profit ?? -Infinity) - (a.profit ?? -Infinity));
  const best = plans[0]?.profit != null && plans[0].profit > 0 ? plans[0] : null;
  const rank = plans.map((p) => {
    const cls = p.profit == null ? '' : p.profit >= 0 ? 'pos' : 'neg';
    const how = p.missing.length ? `${p.missing.map((x) => esc(anyName(x.id))).join(', ')} alman lazım` : `elindekiyle ${fmtN(p.can.n)} tane yapılır`;
    return `<li><b>${esc(anyName(p.id))}</b> yap → <b class="${cls}">${p.profit == null ? '—' : `${p.profit >= 0 ? '+' : ''}${coins(p.profit)}`}</b> <span class="muted small">(${how}${p.sec ? `, ${duration(p.sec)}` : ''})</span></li>`;
  }).join('');
  const summary = `<div class="need-summary">
      <p>${best
        ? `👉 <b>En kârlısı: 1× ${esc(anyName(best.id))} yapmak</b>, kâr <b class="pos">+${coins(best.profit)}</b>.`
        : '<b class="neg">Hiçbiri kârlı değil</b>; elindekileri olduğu gibi satmak daha iyi.'}</p>
      <ol class="small">${rank}</ol>
    </div>`;
  return `${head}${summary}<div class="need-grid">${plans.map((p) => needCard(p, best)).join('')}</div>
    <p class="muted small">Kâr = satış − satın alacakların − kullandığın malzemelerin satış değeri (yani o malzemeleri satmaya göre ne kadar fazla kazanırsın). Her kart yeni 1 tane yapmak için ve elindeki her şeyden ayrı ayrı hesaplanır (o itemden sende olanlar kullanılmaz). Önce sendeki kullanılır (Mithril Plate ve Perfect Plate de sack/storage'dan sayılır; sende yoksa Mithril Plate satın alınır ve "kaç tane" sayısını sınırlamaz). Eksik bir Plate/Refined, elindekilerle yapılabiliyorsa yapılır; yapılamıyorsa eksik alt malzemeyi (ör. Enchanted Umber) almak ile o itemi direkt almaktan ucuz olanı seçilir. Enchanted Tungsten/Umber sadece elindeki hamdan craftlanır (ham satın alınmaz). "Kaç tane" sayısı Tungsten/Umber tarafında hiç satın alma gerekmeyene kadar sayar. Fiyatlar seçili alış/satış yöntemiyle.</p>`;
}

function perfectSection() {
  const pp = forgeRecipe('PERFECT_PLATE'), sk = forgeRecipe('SKELETON_KEY');
  if (!pp || !sk) return '';
  const ppIn = pp.inputs.map((i) => plateInput(i.id, i.count));
  const skRest = sk.inputs.filter((i) => i.id !== 'PERFECT_PLATE').map((i) => plateInput(i.id, i.count));
  const ppCount = sk.inputs.find((i) => i.id === 'PERFECT_PLATE')?.count || 1;
  const rows = [
    perfectRoute('Perfect Plate forgela, sat', 'PERFECT_PLATE', ppIn, [pp.duration]),
    perfectRoute('Skeleton Key: hazır Perfect Plate ile', 'SKELETON_KEY', [plateInput('PERFECT_PLATE', ppCount), ...skRest], [sk.duration]),
    perfectRoute('Skeleton Key: 3 plate ile (önce Perfect Plate)', 'SKELETON_KEY',
      [...ppIn.map((i) => ({ ...i, count: i.count * ppCount, total: i.total == null ? null : i.total * ppCount })), ...skRest],
      [pp.duration, sk.duration]),
  ];
  const [, viaPerfect, viaPlates] = rows;
  const cheaper = viaPerfect.cost != null && viaPlates.cost != null
    ? (viaPerfect.cost <= viaPlates.cost ? viaPerfect : viaPlates) : null;
  const tr = rows.map((r) => {
    const cls = r.profit == null ? '' : r.profit >= 0 ? 'pos' : 'neg';
    const ins = r.inputs.map((i) => `${i.count}× ${esc(anyName(i.id))} (${coins(i.unit)}${i.own ? ', senin' : ''})`).join('<br>');
    return `<tr>
      <td>${esc(r.label)}${r === cheaper ? ' <span class="tag pos">Daha ucuz</span>' : ''}${thinTag(r.product, true)}</td>
      <td class="small">${ins}</td>
      <td class="num${r === cheaper ? ' best' : ''}">${coins(r.cost)}</td>
      <td class="num">${coins(r.sale)}</td>
      <td class="num ${cls}">${coins(r.profit)}</td>
      <td class="num">${duration(r.wallSec)}</td>
      <td class="num">${r.demand == null ? '—' : `${coins(r.demand)}/hf`}</td>
    </tr>`;
  }).join('');
  const diff = cheaper ? Math.abs(viaPerfect.cost - viaPlates.cost) : null;
  return `${refinedSection()}<h3>Perfect Plate ve Skeleton Key</h3>
    <div class="table-wrap"><table>
      <thead><tr>
        <th>Yol</th><th>Malzemeler</th>
        <th class="num" title="Seçili alış yöntemiyle malzemelerin toplamı.">Maliyet</th>
        <th class="num" title="Seçili satış yöntemiyle, vergi düşülmüş satış.">Satış (net)</th>
        <th class="num">Kâr</th>
        <th class="num" title="Quick Forge indirimiyle forge süresi; 3 plate yolunda iki forge arka arkaya.">Forge süresi</th>
        <th class="num" title="Son 7 günde seçili satış yönteminin Bazaar hacmi.">Hacim (7g)</th>
      </tr></thead>
      <tbody>${tr}</tbody>
    </table></div>
    <p class="muted small">${cheaper ? `Skeleton Key için ${cheaper === viaPlates ? '3 plate ile Perfect Plate\'i kendin forgelamak' : 'hazır Perfect Plate almak'} ${coins(diff)} daha ucuz. ` : ''}`
    + `${S.metalOwnPlates ? 'Tungsten ve Umber Plate senin, maliyetleri satsan alacağın net fiyatla sayıldı. ' : ''}</p>${needSection()}`;
}

// ---------- profile ----------
async function uuidFor(name) {
  try {
    const d = await getJson(`https://playerdb.co/api/player/minecraft/${encodeURIComponent(name)}`);
    if (d?.data?.player?.raw_id) return d.data.player.raw_id;
  } catch { /* try next */ }
  const d = await getJson(`https://api.ashcon.app/mojang/v2/user/${encodeURIComponent(name)}`);
  return d.uuid.replace(/-/g, '');
}

function readMining(member) {
  // Hypixel moved HotM data from mining_core to skill_tree in 2025; read both.
  const st = member.skill_tree, mc = member.mining_core || {};
  const xp = st?.experience?.mining ?? mc.experience ?? 0;
  const nodes = st?.nodes?.mining || mc.nodes || {};
  let tier = 1;
  HOTM_XP.forEach((need, i) => { if (xp >= need) tier = i + 1; });
  const qfLevel = nodes.forge_time ?? nodes.quick_forge ?? 0;
  // Forge slots: 2 at HotM 1-2, +1 at tiers 3, 4 and 5.
  const slots = tier >= 5 ? 5 : tier >= 3 ? tier : 2;
  return { tier, qfLevel, slots };
}

let fetchedProfiles = null;
// Reads the player's Skyblock profiles with their API key (also used for sacks).
async function getProfiles() {
  const uuid = await uuidFor(S.username);
  const res = await fetch(`${HYPIXEL}/profiles?uuid=${uuid}`, { headers: { 'API-Key': S.apiKey } });
  const body = await res.json().catch(() => ({}));
  if (res.status === 403) { S.apiKeyRejected = true; save(); renderKeyBanner(); throw new Error('API anahtarı geçersiz ya da süresi dolmuş. Development Key 3 günde bir yenilenmeli.'); }
  if (S.apiKeyRejected) { S.apiKeyRejected = false; save(); renderKeyBanner(); }
  if (res.status === 429) throw new Error('Hypixel istek sınırına ulaşıldı, biraz bekleyip tekrar dene.');
  if (!res.ok || !body.success) throw new Error(body.cause || `Hypixel hata verdi (${res.status}).`);
  if (!body.profiles?.length) throw new Error('Bu oyuncunun Skyblock profili yok.');
  fetchedProfiles = { uuid, profiles: body.profiles };
  return body;
}

// A fingerprint of the sack and forge contents, to tell whether the profile changed between two pulls.
function sackSig(sacks, forge = []) {
  const s = Object.keys(sacks).filter((k) => sacks[k] > 0).sort().map((k) => `${k}:${sacks[k]}`).join(',');
  return `${s}|${forge.map((f) => `${f.slot}:${f.id}:${f.start}`).join(',')}`;
}

function fmtWhen(t) {
  const d = new Date(t), now = new Date();
  const time = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const day = d.toDateString() === now.toDateString() ? '' : `${d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} `;
  const min = Math.max(0, Math.round((now - d) / 60000));
  const ago = min < 1 ? 'az önce' : min < 60 ? `${min} dk önce` : min < 1440 ? `${Math.floor(min / 60)} sa ${min % 60} dk önce` : `${Math.floor(min / 1440)} gün önce`;
  return `${day}${time}, ${ago}`;
}

// Shows what the last sack pull brought and how fresh it is.
function renderSackStatus() {
  const f = S.sackFetch;
  if (!f) return;
  // Hypixel does not say when it last saved the profile, so the best sign of freshness is
  // whether the contents moved since an earlier pull.
  const same = f.changedAt && f.changedAt < f.fetchedAt
    ? ` · Sack ve forge içeriği ${fmtWhen(f.changedAt)} yapılan çekimden beri değişmedi. Oyunda yeni bir şey koyduysan Hypixel henüz kaydetmemiş olabilir; lobi ya da ada değiştirip birkaç dakika sonra tekrar dene.`
    : '';
  sackStatus(`${f.profile} profilinin sack'lerinden alındı: ${f.items.join(', ') || 'hiçbir şey bulunamadı'}. Çekildi: ${fmtWhen(f.fetchedAt)}${same}`, true);
}
// The "Sack'lerden çek" button is on the Mining and the Forge planı tabs; both show the same status.
function sackStatus(text, live = false) {
  document.querySelectorAll('.sack-status').forEach((el) => { el.dataset.live = live ? '1' : ''; el.textContent = text; });
}

// Counts the given item ids in the profile's inventory, ender chest, storage backpacks and personal vault
// (base64 gzip NBT blobs, same layout NEU's profile viewer and SkyCrypt read). Null when none is readable
// (Inventory API off). Returns per-id totals and where they were found.
const HELD_PLACES = [['envanter', 'inv_contents'], ['ender chest', 'ender_chest_contents'], ['storage', 'backpack_contents'], ['personal vault', 'personal_vault_contents']];
async function readHeld(inv, ids) {
  if (!inv?.inv_contents?.data) return null;
  if (!window.pako) await loadScript('https://cdn.jsdelivr.net/npm/pako@2.1.0/dist/pako.min.js');
  const want = new Set(ids), count = {}, where = {};
  for (const [place, key] of HELD_PLACES) {
    const v = inv[key];
    const blobs = key === 'backpack_contents' ? Object.values(v || {}) : [v];
    for (const b of blobs) {
      if (!b?.data) continue;
      let list;
      try { list = nbtList(b.data); } catch (err) { console.error(place, err); continue; }
      for (const it of list) {
        const ex = it?.tag?.ExtraAttributes;
        let id = ex?.id;
        // A book with one enchantment is its Bazaar item, e.g. ENCHANTMENT_ICE_COLD_1.
        const ench = id === 'ENCHANTED_BOOK' ? Object.entries(ex.enchantments || {}) : [];
        if (ench.length === 1) id = `ENCHANTMENT_${ench[0][0].toUpperCase()}_${ench[0][1]}`;
        if (!want.has(id)) continue;
        const n = it.Count || 1;
        count[id] = (count[id] || 0) + n;
        where[place] = (where[place] || 0) + n;
      }
    }
  }
  return { count, where };
}
// Status piece for the held crafted amounts: how many and where they were found.
function refHoldNote(ids, sacks, held) {
  if (!held) return null;
  const inSacks = ids.reduce((t, id) => t + (sacks[id] || 0), 0);
  const parts = [inSacks && `${fmtN(inSacks)} sack`, ...Object.entries(held.where).map(([p, n]) => `${fmtN(n)} ${p}`)].filter(Boolean);
  return parts.length ? `hazır item (${parts.join(', ')})` : 'hazır item yok (sack, envanter, ender chest, storage)';
}

// Fills the mined amounts and the gemstone holdings from the player's sacks.
async function fetchSacks() {
  const btns = document.querySelectorAll('.sack-btn');
  if (!S.username || !S.apiKey) { sackStatus('Önce "Profil ve ayarlar" sekmesine kullanıcı adını ve API anahtarını gir.'); return; }
  btns.forEach((b) => { b.disabled = true; }); sackStatus('Sack\'ler çekiliyor…');
  try {
    const { profiles } = await getProfiles();
    const p = profiles.find((x) => x.profile_id === S.profileId) || profiles.find((x) => x.selected) || profiles[0];
    const member = p.members[fetchedProfiles.uuid];
    // The forge comes with the same request and doesn't need the Inventory API.
    S.forging = readForge(member);
    S.forgeAll = readForge(member, true);
    markDoneForges();
    vgFromProfile(member);
    save();
    const sacks = member?.inventory?.sacks_counts ?? member?.sacks_counts;
    if (!sacks) { renderMine(); renderPlanTab(); throw new Error('Sack bilgisi gelmedi. Oyunda SkyBlock Menu → Settings → API Settings\'ten Inventory API\'yi aç, birkaç dakika sonra tekrar dene.'); }
    const hold = {};
    let gems = 0;
    for (const [id, n] of Object.entries(sacks)) {
      const m = id.match(/^(ROUGH|FLAWED|FINE|FLAWLESS)_([A-Z]+)_GEM$/);
      if (!m || !(n > 0)) continue;
      (hold[m[2]] ||= {})[m[1]] = n;
      gems += n;
    }
    // Keep each gem's chosen target; replace the amounts.
    for (const t of new Set([...Object.keys(S.gemHold), ...Object.keys(hold)])) {
      S.gemHold[t] = { target: S.gemHold[t]?.target, ...hold[t] };
    }
    // Crafted forms (Refined, Plate, keys, Amalgamation…) often sit outside the sacks: count them in the inventory, ender chest, storage backpacks
    // and personal vault too. If those blobs can't be read, fall back to sacks only (and only when the
    // sacks hold the item at all, so typed amounts aren't wiped).
    const refIds = [...new Set([...MINE.flatMap(craftedIds), ...NEED_HELD_EXTRA, ...dropIds.filter((id) => !/^ESSENCE_|;/.test(id))])];
    const held = await readHeld(member?.inventory, refIds);
    for (const id of refIds) {
      if (held) S.refHold = { ...S.refHold, [id]: (sacks[id] || 0) + (held.count[id] || 0) };
      else if (id in sacks) S.refHold = { ...S.refHold, [id]: sacks[id] || 0 };
    }
    // Essences are a currency of the profile, except Fossil Essence: Hypixel keeps that one as
    // glacite_player_data.fossil_dust. Pets (ids with ';') are typed by hand and left alone.
    const essence = member?.currencies?.essence, glacite = member?.glacite_player_data;
    for (const id of dropIds.filter((x) => x.startsWith('ESSENCE_'))) {
      const n = id === 'ESSENCE_FOSSIL' ? glacite && (glacite.fossil_dust || 0) : essence && (essence[id.slice(8)]?.current || 0);
      if (n != null) S.refHold = { ...S.refHold, [id]: Math.floor(n) };
    }
    const got = [];
    for (const b of BLOCKS) {
      const raw = Object.entries(b.also || {}).reduce((t, [id, n]) => t + (sacks[id] || 0) * n, sacks[b.raw] || 0);
      S.mine[`BLK_${b.id}`] = { raw, ench: sacks[b.ench] || 0, block: sacks[b.block] || 0 };
    }
    for (const m of MINE) {
      const raw = sacks[m.raw] || 0;
      let ench = m.ench ? sacks[m.ench] || 0 : 0;
      // Ores: Enchanted Blocks in the sacks count as the Enchanted they are made of.
      // Not Coal: an Enchanted Coal Block can't be made back into Enchanted Coal for its crafts (Mito).
      if (m.ore && m.eblock && !m.crafts && sacks[m.eblock]) {
        const per = craftsBy.get(m.eblock)?.find((x) => x.inputs.length === 1 && x.inputs[0].id === m.ench)?.inputs[0].count || 160;
        ench += sacks[m.eblock] * per;
      }
      S.mine[m.id] = { raw, ench };
      if (raw || ench) got.push(m.name);
    }
    const sig = sackSig(sacks, S.forgeAll), prev = S.sackFetch, now = Date.now();
    S.sackFetch = {
      profile: p.cute_name,
      sig,
      // When the contents were first seen as they are now (an earlier pull of the same profile).
      changedAt: prev && prev.sig === sig && prev.profile === p.cute_name ? prev.changedAt || prev.fetchedAt : now,
      items: [...got, gems ? `${gems.toLocaleString('tr-TR')} gemstone` : null, refHoldNote(refIds, sacks, held),
        S.forging.length ? `forgede ${S.forging.length} item` : null].filter(Boolean),
      fetchedAt: now,
    };
    syncFresh(['mine', 'gemHold', 'refHold', 'forging', 'forgeAll', 'sackFetch']);
    save();
    renderSackStatus();
    renderMine();
    renderPlanTab();
  } catch (err) {
    sackStatus(err instanceof TypeError ? 'Hypixel\'e bağlanılamadı. İnternet bağlantını kontrol edip tekrar dene.' : err.message);
  } finally {
    btns.forEach((b) => { b.disabled = false; });
  }
}

async function fetchProfile() {
  const btn = $('#fetchProfile'), status = $('#profileStatus');
  S.username = $('#username').value.trim(); setApiKey($('#apiKey').value.trim());
  if (!S.username || !S.apiKey) { status.textContent = 'Kullanıcı adı ve API anahtarı gerekli.'; return; }
  btn.disabled = true; status.textContent = 'Profil çekiliyor…';
  try {
    const body = await getProfiles();
    const sel = $('#profileSelect');
    sel.innerHTML = body.profiles.map((p) => `<option value="${p.profile_id}">${esc(p.cute_name)}${p.selected ? ' (aktif)' : ''}</option>`).join('');
    const chosen = body.profiles.find((p) => p.profile_id === S.profileId) || body.profiles.find((p) => p.selected) || body.profiles[0];
    sel.value = chosen.profile_id;
    $('#profileSelectWrap').hidden = body.profiles.length < 2;
    applyProfile(chosen.profile_id);
  } catch (err) {
    status.textContent = err instanceof TypeError
      ? 'Hypixel\'e bağlanılamadı. İnternet bağlantını kontrol et; sorun sürerse değerleri elle gir.'
      : err.message;
  } finally {
    btn.disabled = false;
  }
}

function applyProfile(profileId) {
  const p = fetchedProfiles.profiles.find((x) => x.profile_id === profileId);
  const member = p.members[fetchedProfiles.uuid];
  const m = readMining(member);
  S.profileId = profileId;
  S.auto = { slots: m.slots, qfLevel: m.qfLevel, hotmTier: m.tier, profileName: p.cute_name, fetchedAt: Date.now() };
  vgFromProfile(member);
  save();
  $('#profileStatus').textContent = `${p.cute_name}: HotM ${m.tier}, Quick Forge ${m.qfLevel}, ${m.slots} forge slotu.`;
  refreshAll();
}

// ---------- API key expiry ----------
// Hypixel Development Keys expire 3 days after they are made. The site remembers when the key was
// entered and warns near the end, or as soon as Hypixel rejects it.
const KEY_LIFE_MS = 3 * 86400 * 1000;
function setApiKey(key, setAt = Date.now()) {
  if (key !== S.apiKey) {
    S.apiKey = key;
    S.apiKeySetAt = key ? setAt : 0;
    S.apiKeyRemovedAt = key ? 0 : Date.now();
    S.apiKeyRejected = false;
  }
  save(); renderKeyBanner();
}
function keyState() {
  if (!S.apiKey) return null;
  const left = S.apiKeySetAt + KEY_LIFE_MS - Date.now();
  if (S.apiKeyRejected) return { level: 'expired', text: 'Hypixel API anahtarını reddetti: geçersiz ya da süresi dolmuş.' };
  if (left <= 0) return { level: 'expired', text: 'API anahtarının süresi dolmuş olmalı (Development Key 3 gün geçerli).' };
  const h = Math.ceil(left / 3600000);
  if (left <= 12 * 3600000) return { level: 'soon', text: `API anahtarının süresi yaklaşık ${h} saat sonra doluyor.` };
  return { level: 'ok', text: `API anahtarı yaklaşık ${h >= 24 ? `${Math.floor(h / 24)} gün ${h % 24} saat` : `${h} saat`} daha geçerli (${new Date(S.apiKeySetAt + KEY_LIFE_MS).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} civarı biter).` };
}
function renderKeyBanner() {
  const st = keyState();
  const el = $('#keyBanner');
  el.hidden = !st || st.level === 'ok';
  if (st && st.level !== 'ok') {
    el.className = `key-banner ${st.level}`;
    el.innerHTML = `<b>${st.text}</b> Yenilemek için <a href="https://developer.hypixel.net/dashboard" target="_blank" rel="noopener">developer.hypixel.net</a> → Dashboard → <b>Regenerate</b>, sonra yeni anahtarı <a href="#" data-go="settings">Profil ve ayarlar</a> sekmesine yapıştır.`;
  }
  const info = $('#apiKeyInfo');
  if (info) info.textContent = st ? st.text : '';
}

// ---------- API key between the site and the mod ----------
// Keeps the key the same in both, by itself, while this page and the game are open on the same computer
// (127.0.0.1). Pairing once: the mod asks in chat [Ver] / [Verme] and remembers this page's random code.
// Then the page says every few seconds how its key stands (a hash and a time, not the key) and the mod
// answers who hands over: a working key beats a missing or refused one, else the newer wins (KeyShare
// in the mod). The key is only ever in a request/answer body, never in an address or a log.
const KEY_SYNC_MS = 10 * 1000;
const KEY_WAIT_MS = 75 * 1000; // a little longer than the mod's question stands (60 s)

async function modKeyCall(path, code, ...lines) {
  const { ok, text } = await modFetch(`key/${path}`, ['MPC-KEY 1', code, ...lines].join('\n'));
  if (ok) return text;
  const known = {
    'not found': 'Moddaki sürüm eski, bu özellik yok. Oyunda <b>/kazanc update</b> yaz.',
    'oyunda degil': 'Mod oyunda soracak ama bir sunucuda değilsin. Hypixel\'e gir, sonra tekrar bas.',
    mesgul: 'Oyunda zaten cevaplanmamış bir soru var. Onu cevapla ya da 1 dk sonra tekrar bas.',
  };
  throw Object.assign(new Error(text), { html: known[text] || esc(text) });
}

const keyShareStatus = (html) => { $('#keyShareStatus').innerHTML = html; };
function renderKeyPair() {
  $('#keyPair').hidden = !!S.keyPair;
  $('#keyUnpair').hidden = !S.keyPair;
}

let keySyncBusy = false;
async function syncKeyWithMod(typed = false) {
  // Not while the key is being typed: the field would change under the user's hands.
  if (!S.keyPair || keySyncBusy || (!typed && document.activeElement === $('#apiKey'))) return;
  keySyncBusy = true;
  const code = S.keyPair, mine = S.apiKey, setAt = S.apiKeySetAt;
  try {
    const st = keyState();
    const state = !mine ? 'none' : S.apiKeyRejected ? 'bad' : st.level === 'expired' ? 'old' : 'ok';
    let hash = '-';
    if (mine) {
      const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(mine));
      hash = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
    const [head, key, at] = (await modKeyCall('sync', code, state, hash, mine ? setAt : S.apiKeyRemovedAt)).split('\n');
    if (S.apiKey !== mine || S.keyPair !== code) return; // changed meanwhile: next round
    if (head === 'ok gonder') {
      await modKeyCall('put', code, mine, setAt);
      keyShareStatus('<b class="pos">✓ Modla eşleşti.</b> Buradaki anahtar moda gönderildi.');
    } else if (head === 'ok anahtar' && key) {
      setApiKey(key, Number(at) || Date.now());
      $('#apiKey').value = S.apiKey;
      keyShareStatus('<b class="pos">✓ Modla eşleşti.</b> Moddaki anahtar buraya geldi.');
    } else {
      if (head === 'ok reddedildi') { S.apiKeyRejected = true; save(); renderKeyBanner(); } // Hypixel refused this very key
      keyShareStatus('<b class="pos">✓ Modla eşleşti.</b> Anahtar kendiliğinden eşitlenir.');
    }
  } catch (err) {
    if (err.message === 'eslesme yok') {
      S.keyPair = ''; save(); renderKeyPair();
      keyShareStatus('Mod bu tarayıcıyı tanımıyor. <b>Modla eşleştir</b>\'e tekrar bas.');
    } else {
      keyShareStatus(`<span class="muted">Modla eşleşti; ${err.html ? err.html : 'oyun açılınca eşitlenir.'}</span>`);
    }
  } finally {
    keySyncBusy = false;
  }
}

async function pairWithMod() {
  const btn = $('#keyPair');
  btn.disabled = true;
  try {
    const code = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    keyShareStatus('<span class="muted">Moda soruluyor…</span>');
    await modKeyCall('pair', code);
    keyShareStatus('<b>Oyuna dön:</b> sohbette <b>[Ver]</b>\'e tıkla (T ile sohbeti aç). 1 dk bekliyor…');
    const end = Date.now() + KEY_WAIT_MS;
    let answer = 'ok bekle';
    while (answer === 'ok bekle' && Date.now() < end) {
      await new Promise((r) => { setTimeout(r, 1000); });
      answer = await modKeyCall('paired', code);
    }
    if (answer === 'ok hayir') { keyShareStatus('Oyunda <b>Verme</b> seçildi, eşleşmedi.'); return; }
    if (answer !== 'ok eslesti') { keyShareStatus('Oyunda 1 dk içinde cevap gelmedi. Tekrar <b>Modla eşleştir</b>\'e bas.'); return; }
    S.keyPair = code; save(); renderKeyPair();
    await syncKeyWithMod();
  } catch (err) {
    keyShareStatus(`<b class="neg">Olmadı.</b> ${err.html || 'Moda ulaşılamadı. Oyun açık mı? Tarayıcı yerel bağlantı izni sorarsa izin ver.'}`);
  } finally {
    btn.disabled = false;
  }
}

function keyShareEvents() {
  $('#keyPair').addEventListener('click', pairWithMod);
  $('#keyUnpair').addEventListener('click', () => {
    modKeyCall('unpair', S.keyPair).catch(() => {}); // game closed: the code is forgotten here, so nobody can use it
    S.keyPair = ''; save(); renderKeyPair();
    keyShareStatus('Eşleşme kaldırıldı, anahtar artık paylaşılmıyor.');
  });
  renderKeyPair();
  syncKeyWithMod();
  setInterval(() => syncKeyWithMod(), KEY_SYNC_MS);
}

// ---------- settings UI ----------
function renderSettings() {
  $('#username').value = S.username;
  $('#apiKey').value = S.apiKey;
  $('#manualMode').checked = S.manualMode;
  const eff = effective();
  $('#slots').value = eff.slots;
  $('#qfLevel').value = eff.qfLevel;
  $('#moltenForge').checked = !!S.moltenForge;
  $('#bzTax').value = S.bzTax;
  $('#thinVolume').value = S.thinVolume;
  $('#thinOrders').value = S.thinOrders;
  $('#oddPct').value = S.oddPct;
  const src = !S.manualMode && S.auto ? `profil (${esc(S.auto.profileName)})` : 'elle girilen değerler';
  $('#effectiveInfo').innerHTML = `Kullanılan: ${eff.slots} slot, Quick Forge ${eff.qfLevel}${S.moltenForge ? ` + Cole Molten Forge %${MOLTEN_FORGE}` : ''} (süre −%${forgeCut(eff.qfLevel)}). Kaynak: ${src}.`
    + (S.auto ? '' : '<br>Profil henüz çekilmedi.');
  $('#playerChip').innerHTML = S.auto && !S.manualMode
    ? `${esc(S.username)} · ${esc(S.auto.profileName)}<br>HotM ${S.auto.hotmTier} · QF ${S.auto.qfLevel} · ${S.auto.slots} slot`
    : `${eff.slots} slot · QF ${eff.qfLevel} (elle)`;
  const ov = Object.entries(S.overrides);
  $('#overrideList').innerHTML = ov.length
    ? ov.map(([id, v]) => `<li><span>${esc(nameOf(id))}: <b>${coins(v)}</b></span><button class="ghost" data-clear="${esc(id)}">Sil</button></li>`).join('')
    : '<li class="muted small">Elle girilmiş fiyat yok.</li>';
}

function refreshAll() {
  renderSettings();
  renderBest();
  $('#compareCount').textContent = S.compare.length;
  if ($('#tab-compare').classList.contains('active')) renderCompare();
  if ($('#tab-npc').classList.contains('active')) renderNpc();
  if ($('#tab-craft').classList.contains('active')) renderCraft();
  if ($('#tab-sellcraft').classList.contains('active')) renderSellCraft();
  if ($('#tab-mine').classList.contains('active')) renderMine();
  if ($('#tab-plan').classList.contains('active')) renderPlanTab();
  if ($('#tab-pets').classList.contains('active')) renderPets();
  if ($('#tab-vanguard').classList.contains('active')) renderVanguard();
}

// ---------- Vanguard corpse: worth the Skeleton Key? ----------
// Loot table, rolls and modifiers: hypixelskyblock.minecraft.wiki/w/Frozen_Corpses (read 2026-12-23).
// [item id, amount, weight]; the weights add up to 3515. Dead Man's Chestplate also drops, but its weight
// is unknown on the wiki, so it is left out and said so on the page.
const VG_KEY = 'SKELETON_KEY', VG_DYE = 'DYE_FROSTBITTEN', VG_DYE_CHANCE = 1 / 10000; // per roll, replaces the roll
const VG_LOOT = [
  ['SHATTERED_PENDANT', 1, 5], ['CAGED_WISP', 1, 10], ['FROZEN_SCUTE', 1, 10], [VG_KEY, 1, 10],
  ['TUNGSTEN_KEY', 4, 20], ['UMBER_KEY', 4, 20], ['TUNGSTEN_PLATE', 1, 30], ['UMBER_PLATE', 1, 30],
  ['GLACITE_AMALGAMATION', 4, 40], ['TUNGSTEN_KEY', 2, 40], ['UMBER_KEY', 2, 40], ['MITHRIL_PLATE', 1, 60],
  ['GOBLIN_EGG_BLUE', 2, 80], ['FLAWLESS_AQUAMARINE_GEM', 2, 80], ['FLAWLESS_CITRINE_GEM', 2, 80],
  ['FLAWLESS_ONYX_GEM', 2, 80], ['FLAWLESS_PERIDOT_GEM', 2, 80], ['GLACITE_AMALGAMATION', 2, 80],
  ['REFINED_TUNGSTEN', 2, 80], ['REFINED_UMBER', 2, 80], ['SUSPICIOUS_SCRAP', 16, 80],
  ['TUNGSTEN_KEY', 1, 80], ['UMBER_KEY', 1, 80], ['DWARVEN_OS_METALLIC_MINIS', 1, 120],
  ['AQUAMARINE_CRYSTAL', 1, 120], ['CITRINE_CRYSTAL', 1, 120], ['ONYX_CRYSTAL', 1, 120], ['OPAL_CRYSTAL', 1, 120], ['PERIDOT_CRYSTAL', 1, 120],
  ['GOBLIN_EGG_BLUE', 1, 160], ['ENCHANTMENT_ICE_COLD_1', 1, 160], ['FLAWLESS_AQUAMARINE_GEM', 1, 160],
  ['FLAWLESS_CITRINE_GEM', 1, 160], ['FLAWLESS_ONYX_GEM', 1, 160], ['FLAWLESS_PERIDOT_GEM', 1, 160],
  ['GLACITE_AMALGAMATION', 1, 160], ['REFINED_TUNGSTEN', 1, 160], ['REFINED_UMBER', 1, 160], ['SUSPICIOUS_SCRAP', 8, 160],
];
const VG_CRYSTALS = VG_LOOT.map(([id]) => id).filter(isFreeCrystal);
const VG_ROLLS = [5, 6, 7, 8]; // equally likely
// Frozen Corpse XP the RNG Meter needs per item (Dead Man's Chestplate needs 12,000; left out, see above).
const VG_METER_XP = 25000; // what one Vanguard corpse adds
const VG_METER = {
  [VG_DYE]: 5000000,
  SHATTERED_PENDANT: 2500000, CAGED_WISP: 1250000, [VG_KEY]: 1250000, FROZEN_SCUTE: 750000,
  TUNGSTEN_PLATE: 300000, UMBER_PLATE: 300000, MITHRIL_PLATE: 150000, TUNGSTEN_KEY: 100000, UMBER_KEY: 100000,
  DWARVEN_OS_METALLIC_MINIS: 75000, AQUAMARINE_CRYSTAL: 75000, CITRINE_CRYSTAL: 75000, ONYX_CRYSTAL: 75000,
  OPAL_CRYSTAL: 75000, PERIDOT_CRYSTAL: 75000, GOBLIN_EGG_BLUE: 60000, ENCHANTMENT_ICE_COLD_1: 60000,
  GLACITE_AMALGAMATION: 60000, REFINED_TUNGSTEN: 60000, REFINED_UMBER: 60000, FLAWLESS_AQUAMARINE_GEM: 60000,
  FLAWLESS_CITRINE_GEM: 60000, FLAWLESS_ONYX_GEM: 60000, FLAWLESS_PERIDOT_GEM: 60000,
};
const VG_NAMES = {
  [VG_DYE]: 'Frostbitten Dye', DEAD_MANS_CHESTPLATE: "Dead Man's Chestplate", SHATTERED_PENDANT: 'Shattered Locket', ENCHANTMENT_ICE_COLD_1: 'Ice Cold I kitabı',
  AQUAMARINE_CRYSTAL: 'Aquamarine Crystal', CITRINE_CRYSTAL: 'Citrine Crystal', ONYX_CRYSTAL: 'Onyx Crystal',
  OPAL_CRYSTAL: 'Opal Crystal', PERIDOT_CRYSTAL: 'Peridot Crystal',
};
const vgName = (id) => VG_NAMES[id] || anyName(id);
const vgNum = (v, max) => Math.min(max, Math.max(0, Number(v) || 0));
const vgSigned = (v) => (v > 0 ? '+' : '') + coins(v);
const vgCls = (v) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const pct = (p, d = 2) => `%${(p * 100).toFixed(d)}`;

// What one corpse gives with these crystals already found: per drop the chance per roll and per corpse and the
// average coins it adds, and the average total (ev).
// Meter XP the page counts with: Mito's own, or 0 to look at it from the start (his own stays saved).
const vgStored = () => (S.vgFrom === 'zero' ? 0 : vgNum(S.vgMeterXp, 1e9));
function vgCalc(found, meter = S.vgMeter, stored = vgStored()) {
  const gift = Math.floor(vgNum(S.vgGift, 100));
  const extra = (gift + (gift && S.vgOmelette ? 1 : 0)) * 0.002 + (S.vgMilestone >= 6 ? 0.2 : S.vgMilestone >= 3 ? 0.1 : 0);
  // Roll count -> chance; the extra roll comes on top of 5-8.
  const rolls = new Map();
  for (const n of VG_ROLLS) {
    rolls.set(n, (rolls.get(n) || 0) + (1 - extra) / VG_ROLLS.length);
    rolls.set(n + 1, (rolls.get(n + 1) || 0) + extra / VG_ROLLS.length);
  }
  const avgRolls = [...rolls].reduce((s, [n, p]) => s + n * p, 0);
  // RNG Meter: weight × (1 + 2 × stored / needed), at most ×3; a full meter makes one roll the item for sure.
  const need = found[meter] ? 0 : VG_METER[meter] || 0;
  const fill = need ? Math.min(1, stored / need) : 0;
  const full = fill === 1;
  const boost = full ? 1 : 1 + 2 * fill; // the full meter is spent on the sure roll, the others are normal
  const pool = VG_LOOT.map(([id, count, weight]) => ({
    id, count, weight: found[id] ? 0 : weight * (id === meter ? boost : 1),
  }));
  const total = pool.reduce((s, x) => s + x.weight, 0);
  const sureTotal = full ? pool.reduce((s, x) => s + (x.id === meter ? x.weight : 0), 0) : 0;
  const dye = VG_DYE_CHANCE * (meter === VG_DYE ? boost : 1);
  const normalRolls = avgRolls - (full ? 1 : 0);
  const drops = [...pool, { id: VG_DYE, count: 1, weight: null }].map((x) => {
    const crystal = isFreeCrystal(x.id);
    const sale = crystal ? { net: 0, where: null } : bestSale(x.id);
    const p = x.weight == null ? dye : (x.weight / total) * (1 - dye);
    const sure = full && x.id === meter ? (x.weight == null ? 1 : x.weight / sureTotal) : 0;
    const value = (sale.net ?? 0) * x.count;
    let none = 0; // chance that no roll gives it
    for (const [n, pn] of rolls) none += pn * (1 - p) ** (n - (full ? 1 : 0));
    return { ...x, crystal, sale, p, sure, value, once: 1 - none * (1 - sure), avg: value * (p * normalRolls + sure) };
  });
  return { rolls, avgRolls, extra, total, full, fill, need, drops, ev: drops.reduce((s, x) => s + x.avg, 0) };
}

// Distribution of the coins from `corpses` corpses on a grid of `bins` steps up to `cap`; what is above the
// cap is left out. A value between two steps is split over both so the average stays right.
function vgDist(c, corpses, cap, bins = 2000) {
  const step = cap / bins;
  const spread = (list) => {
    const out = new Map();
    for (const [v, p] of list) {
      if (!p) continue;
      const at = v / step, i = Math.floor(at), f = at - i;
      if (i <= bins) out.set(i, (out.get(i) || 0) + p * (1 - f));
      if (f && i + 1 <= bins) out.set(i + 1, (out.get(i + 1) || 0) + p * f);
    }
    return [...out];
  };
  const add = (a, sparse) => {
    const out = new Float64Array(bins + 1);
    for (const [j, p] of sparse) for (let i = 0; i + j <= bins; i++) out[i + j] += a[i] * p;
    return out;
  };
  const roll = spread(c.drops.map((x) => [x.value, x.p]));
  const max = Math.max(...c.rolls.keys());
  let cur = new Float64Array(bins + 1); cur[0] = 1;
  if (c.full) cur = add(cur, spread(c.drops.map((x) => [x.value, x.sure])));
  const one = new Float64Array(bins + 1);
  for (let n = c.full ? 1 : 0; n <= max; n++) {
    const p = c.rolls.get(n);
    if (p) for (let i = 0; i <= bins; i++) one[i] += cur[i] * p;
    if (n < max) cur = add(cur, roll);
  }
  let out = null, sq = one;
  const entries = (a) => [...a.entries()].filter(([, p]) => p > 1e-15);
  for (let n = corpses; ; sq = add(sq, entries(sq))) {
    if (n & 1) out = out ? add(out, entries(sq)) : sq;
    n >>= 1;
    if (!n) return { step, p: out };
  }
}
// Chance that `corpses` corpses give at least what their keys cost.
function vgWinChance(c, corpses, cost) {
  const { p } = vgDist(c, corpses, cost * corpses);
  let loss = 0;
  for (let i = 0; i < p.length - 1; i++) loss += p[i];
  return 1 - loss;
}
// The loot value half of all corpses stay under.
function vgMedian(c) {
  let cap = c.ev * 2;
  for (let k = 0; k < 6; k++, cap *= 2) {
    const { step, p } = vgDist(c, 1, cap);
    let sum = 0;
    for (let i = 0; i < p.length; i++) if ((sum += p[i]) >= 0.5) return i * step;
  }
  return null;
}

// ---------- RNG Meter (wiki: RNG_Meters) ----------
// Each corpse adds XP. The selected drop is ×(1 + 2 × stored / needed) as likely; with the meter full it is
// guaranteed and the needed XP is taken off. If it drops before that, the meter goes back to 0. Other drops
// don't touch it, XP is also earned with nothing selected, and it stays when another drop is selected.
// Assumed (not on the wiki): a corpse's XP counts from the next corpse on, and the guaranteed drop takes one roll.
function vgMeterModel(found, id) {
  const base = vgCalc(found, '', 0); // nothing selected
  const need = VG_METER[id], gain = (VG_METER_XP + vgNum(S.vgOtherXp, 1e9)) * (1 + Math.floor(vgNum(S.vgPity, 10)) / 100);
  const isDye = id === VG_DYE;
  let all = 0, w = 0, wv = 0, dyeValue = 0;
  for (const x of base.drops) {
    if (x.weight == null) { dyeValue = x.value; continue; }
    all += x.weight * x.value;
    if (x.id === id) { w += x.weight; wv += x.weight * x.value; }
  }
  const one = isDye ? dyeValue : wv / w; // average coins when it drops (all its amounts by weight)
  // One corpse opened with `stored` XP: average coins and the chance the drop comes.
  const corpse = (stored) => {
    const full = stored >= need - 1e-6;
    const k = full ? 0 : (2 * stored) / need; // extra share of its weight
    const dye = VG_DYE_CHANCE * (isDye ? 1 + k : 1);
    const extra = isDye ? 0 : k;
    const total = base.total + extra * w;
    const roll = ((all + extra * wv) / total) * (1 - dye) + dye * dyeValue;
    const p = isDye ? dye : ((w * (1 + k)) / total) * (1 - dye);
    if (full) return { full, ev: (base.avgRolls - 1) * roll + one, hit: 1 };
    let none = 0;
    for (const [n, pn] of base.rolls) none += pn * (1 - p) ** n;
    return { full, ev: base.avgRolls * roll, hit: 1 - none };
  };
  return { id, need, gain, one, base, corpse, sureEv: corpse(need).ev, hit0: corpse(0).hit };
}

function vgMeterPlan(found, id, cost) {
  const m = vgMeterModel(found, id);
  const start = vgStored();
  // Corpses until the guaranteed one, that one included.
  const n = Math.max(0, Math.ceil((m.need - start) / m.gain - 1e-9)) + 1;
  let alive = 1, wait = 0; // alive: not dropped yet
  for (let i = 0; i < n; i++) {
    wait += alive;
    if (i < n - 1) alive *= 1 - m.corpse(start + i * m.gain).hit;
  }
  // Average coins of those n corpses with it selected all along (after an early drop the meter starts again).
  const step = (states, each) => {
    const next = new Map();
    const put = (x, p) => { const k = Math.round(x * 100) / 100; next.set(k, (next.get(k) || 0) + p); };
    for (const [x, p] of states) {
      const c = m.corpse(x);
      each(c.ev * p);
      if (c.full) put(x - m.need + m.gain, p);
      else { put(m.gain, p * c.hit); put(x + m.gain, p * (1 - c.hit)); }
    }
    return next;
  };
  let loot = 0, states = new Map([[start, 1]]);
  for (let i = 0; i < n; i++) states = step(states, (v) => { loot += v; });
  // Long run, per corpse. Selected all along: average over whole cycles (from one drop to the next).
  // Selected only when full: nothing is lost to early drops, one guaranteed drop per `need` XP.
  let always, every;
  if (m.gain >= m.need) { always = m.sureEv; every = 1; }
  else {
    let starts = new Map([[m.gain, 1]]), sum = 0, len = 0;
    for (let round = 0; round < 60; round++) {
      const next = new Map();
      const put = (x, p) => { if (p > 1e-9) { const k = Math.round(x * 100) / 100; next.set(k, (next.get(k) || 0) + p); } };
      if (round === 30) { sum = 0; len = 0; } // the first rounds only settle the start values
      for (const [a, pa] of starts) {
        let p = pa;
        for (let x = a; ; x += m.gain) {
          const c = m.corpse(x);
          sum += p * c.ev; len += p;
          if (c.full) { put(x - m.need + m.gain, p); break; }
          put(m.gain, p * c.hit);
          p *= 1 - c.hit;
        }
      }
      starts = next;
    }
    always = sum / len; every = len / 30;
  }
  const share = Math.min(1, m.gain / m.need);
  const whenFull = m.base.ev + share * (m.sureEv - m.base.ev);
  return {
    ...m, n, before: 1 - alive, wait, wait0: 1 / m.hit0, every, everyFull: 1 / (share + (1 - share) * m.hit0), keys: n * cost,
    profit: loot - n * cost, profit0: n * (m.base.ev - cost),
    always: always - m.base.ev, whenFull: whenFull - m.base.ev, best: Math.max(always, whenFull) - m.base.ev,
  };
}

function vgMeterCard(found, cost) {
  const plans = Object.keys(VG_METER).filter((id) => !isFreeCrystal(id)).map((id) => vgMeterPlan(found, id, cost))
    .filter((x) => x.one > 0).sort((a, b) => b.best - a.best);
  if (!plans.length) return { html: '', top: null };
  const top = plans[0], base = top.base.ev - cost;
  const sel = plans.find((x) => x.id === S.vgMeter) || top;
  const name = (x) => esc(vgName(x.id));
  const num = (v) => v.toLocaleString('tr-TR', { maximumFractionDigits: v < 100 ? 1 : 0 });
  const stat = (k, v, cl = '', title = '') => `<div class="stat"${title ? ` title="${esc(title)}"` : ''}><div class="k">${k}</div><div class="v ${cl}">${v}</div></div>`;
  const html = `<div class="card calc"><h3>RNG Meter (pity): hangisini seçmeli?</h3>
    <h3>${name(sel)} garantilenene kadar${sel.id === S.vgMeter ? ' (senin seçimin)' : ''}: ${S.vgFrom === 'zero' ? '0 XP\'den' : `senin pity'nden (${fmtInt(vgStored())} XP)`}</h3>
    <div class="stats">
      ${stat('Garantiye kalan', `${fmtInt(sel.n)} corpse`, '', `Son corpse garantili olan. Her Vanguard corpse ${fmtInt(sel.gain)} XP, gereken ${fmtInt(sel.need)} XP.`)}
      ${stat('Anahtarların toplamı', coins(sel.keys))}
      ${stat('Garantiden önce çıkma', pct(sel.before, 1))}
      ${stat('Seçili, ortalama toplam kâr', vgSigned(sel.profit), vgCls(sel.profit))}
      ${stat('Hiç seçmeden, aynı corpse sayısı', vgSigned(sel.profit0), vgCls(sel.profit0))}
      ${stat('Seçmenin farkı', vgSigned(sel.profit - sel.profit0), vgCls(sel.profit - sel.profit0))}
    </div>
    <div class="table-wrap vg-gap"><table class="vg-meter"><thead><tr><th>Meter'da seçilen</th><th class="num">Gereken XP</th>
      <th class="num" title="Garantili corpse dahil, şu anki meter XP'nden başlayarak.">Garantiye kalan corpse</th>
      <th class="num" title="Garantiye kadar açılan corpse'ların anahtar parası.">Anahtar toplamı</th>
      <th class="num" title="Garantiye kadar açılan bütün corpse'ların ortalama kârı, bu drop baştan seçiliyken.">Seçili: toplam kâr</th>
      <th class="num" title="Aynı sayıda corpse, meter'da hiçbir şey seçili değilken.">Seçmeden: toplam kâr</th>
      <th class="num">Fark</th>
      <th class="num" title="İlk çıkışa kadar ortalama corpse: meter'sız → baştan seçili.">Ortalama kaçıncı corpse</th>
      <th class="num" title="Uzun vadede corpse başına fazladan kazanç, drop hep seçiliyken. Dolmadan çıkarsa meter sıfırlanır.">Corpse başı: baştan seçili</th>
      <th class="num" title="Uzun vadede corpse başına fazladan kazanç, drop sadece meter dolunca seçilirse. XP seçim yokken de birikir ve erken çıkıp sıfırlanmaz.">Corpse başı: dolunca seç</th></tr></thead><tbody>
    ${plans.map((x) => `<tr class="${x.id === S.vgMeter ? 'now' : ''}"><td>${name(x)}${x === top ? ' <span class="tag pos">en iyi</span>' : ''}</td>
      <td class="num">${fmtInt(x.need)}</td><td class="num">${fmtInt(x.n)}</td><td class="num">${coins(x.keys)}</td>
      <td class="num ${vgCls(x.profit)}">${vgSigned(x.profit)}</td><td class="num ${vgCls(x.profit0)}">${vgSigned(x.profit0)}</td>
      <td class="num ${vgCls(x.profit - x.profit0)}">${vgSigned(x.profit - x.profit0)}</td>
      <td class="num">${num(x.wait0)} → ${num(x.wait)}</td>
      <td class="num ${vgCls(x.always)}${x.always >= x.whenFull ? ' best' : ''}">${vgSigned(x.always)}</td>
      <td class="num ${vgCls(x.whenFull)}${x.whenFull > x.always ? ' best' : ''}">${vgSigned(x.whenFull)}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="muted small">Meter kuralları (<a href="https://hypixelskyblock.minecraft.wiki/w/RNG_Meters" target="_blank" rel="noopener">wiki</a>): seçili dropun şansı meter doldukça artar (en çok ×3), dolunca garanti çıkar ve gereken XP düşülür. Dolmadan kendiliğinden çıkarsa meter 0'a döner. Başka drop çıkması meter'ı etkilemez. Hiçbir şey seçili değilken de XP birikir.</p>
    <p class="muted small">Wiki'de yazmadığı için kabul edilenler: corpse'un XP'si bir sonraki corpse'tan itibaren sayılır; garantili drop bir roll'un yerini alır ve adedi ağırlıklara göre ortalamadır. Crystal'lar tabloda yok: coin getirmezler, etkileri 'Crystal'ların etkisi'nde. Arada açtığın Lapis/Tungsten/Umber corpse'larda seçili dropun çıkıp meter'ı sıfırlaması hesapta yok (Shattered Locket sadece Vanguard'dan çıkar).</p></div>`;
  return { html, top, base, own: plans.find((x) => x.id === S.vgMeter) };
}

// The answer first: is it worth it in the long run (best drop, better way to use the meter), and which way is
// better: keeping the drop selected, or selecting it only when the meter is full.
function vgLongRun({ top, base, own }, save, next) {
  const net = base + top.best, name = esc(vgName(top.id));
  const full = top.whenFull > top.always;
  const diff = Math.abs(top.whenFull - top.always);
  const num = (v) => v.toLocaleString('tr-TR', { maximumFractionDigits: v < 100 ? 1 : 0 });
  const way = (title, text, gain, every, best) => `<div class="vg-way${best ? ' win' : ''}"><h4>${title}${best ? ' <span class="tag pos">daha kârlı</span>' : ''}</h4>
    <p class="big ${vgCls(base + gain)}">${vgSigned(base + gain)}</p><p class="muted small">corpse başına · 100 corpse'ta ${vgSigned((base + gain) * 100)}</p>
    <p class="small">${text}${every ? ` Ortalama ${num(every)} corpse'ta bir ${name}.` : ''}</p></div>`;
  const ownBest = own && own !== top ? base + own.best : null;
  return `<div class="card vg-verdict ${net > 0 ? 'good' : 'bad'}">
    <p class="big ${vgCls(net)}">Uzun vadede ${net > 0 ? 'değer' : 'değmez'}: corpse başına ortalama ${vgSigned(net)}</p>
    <p>RNG Meter'da en iyi seçim <b>${name}</b>. ${full
    ? `<b>Dolunca seçmek</b>, hep seçili tutmaktan corpse başına <b class="pos">${coins(diff)}</b> daha kârlı`
    : `<b>Hep seçili tutmak</b>, dolunca seçmekten corpse başına <b class="pos">${coins(diff)}</b> daha kârlı`}${diff < Math.abs(top.best) * 0.05 ? ' (fark küçük)' : ''}.</p>
    <div class="vg-ways">
      ${way('Hep seçili', 'Meter doldukça şansı artar (en çok ×3), ama dolmadan çıkarsa meter 0\'a döner.', top.always, top.every, !full)}
      ${way('Dolunca seç', 'Meter seçim yokken de dolar, hiç sıfırlanmaz. Dolunca seç, garantili çıkınca seçimi kaldır.', top.whenFull, top.everyFull, full)}
      ${way('Hiç seçme', 'Meter kullanılmaz, sadece normal şanslar.', 0, top.wait0, false)}
    </div>
    ${ownBest == null ? '' : `<p>Senin seçimin ${esc(vgName(own.id))} ile: hep seçili <b class="${vgCls(base + own.always)}">${vgSigned(base + own.always)}</b>, dolunca seç <b class="${vgCls(base + own.whenFull)}">${vgSigned(base + own.whenFull)}</b>.</p>`}
    <p>Uzun vadede başa baş için Skeleton Key en fazla <b>${coins((top.base.ev + top.best) / (1 - save))}</b> olmalı. ${S.vgFrom === 'zero' ? '0 XP' : 'Şu anki pity\'n'} ile sıradaki corpse: <b class="${vgCls(next)}">${vgSigned(next)}</b>.</p>
  </div>`;
}

function vgKeyCosts() {
  const r = recipes.find((x) => x.id === VG_KEY);
  return { buy: buyCost(VG_KEY, 1).total, forge: r ? evaluate(r).cost : null, own: bestSale(VG_KEY).net };
}

async function renderVanguard() {
  const meter = $('#vgMeter'), body = $('#vgBody');
  if (!market || !npcData) {
    try { await loadExtra(); } catch (err) {
      console.error(err);
      body.innerHTML = '<div class="empty">Fiyatlar yüklenemedi. Sayfayı yenileyip tekrar dene.</div>';
      return;
    }
  }
  const found = S.vgCrystals || {};
  $('#vgCrystals').innerHTML = VG_CRYSTALS.map((id) => `<label class="check"><input type="checkbox" data-vg-crystal="${id}"${found[id] ? ' checked' : ''}> ${esc(vgName(id))}</label>`).join('')
    + '<button class="ghost" type="button" data-vg-all="1">Hepsi var</button><button class="ghost" type="button" data-vg-all="0">Hiçbiri yok</button>';
  meter.innerHTML = '<option value="">Yok / hesaba katma</option>'
    + Object.entries(VG_METER).map(([id, xp]) => `<option value="${id}">${esc(vgName(id))} (${fmtInt(xp)} XP)</option>`).join('');
  meter.value = S.vgMeter;

  $('#vgTop').innerHTML = '';
  renderCorpses();
  const c = vgCalc(found);
  const costs = vgKeyCosts();
  const key = costs[S.vgKey] ?? costs.buy;
  if (key == null) {
    body.innerHTML = '<div class="empty">Skeleton Key fiyatı şu an yok, hesap yapılamıyor.</div>';
    return;
  }
  const save = Math.floor(vgNum(S.vgResource, 5)) / 100;
  const cost = key * (1 - save);
  const net = c.ev - cost;
  const cls = vgCls, signed = vgSigned;
  const pity = vgMeterCard(found, cost);
  const stat = (k, v, cl = '', title = '') => `<div class="stat"${title ? ` title="${esc(title)}"` : ''}><div class="k">${k}</div><div class="v ${cl}">${v}</div></div>`;
  const jackpot = c.drops.filter((x) => x.id === VG_DYE || x.id === 'SHATTERED_PENDANT');
  const jackpotAvg = jackpot.reduce((s, x) => s + x.avg, 0);
  const rare = 1 - jackpot.reduce((s, x) => s * (1 - x.once), 1);
  const plain = net - jackpotAvg;
  const missing = c.drops.filter((x) => !x.crystal && x.sale.net == null).map((x) => vgName(x.id));
  const own = VG_CRYSTALS.filter((id) => found[id]).length;

  const verdict = `<div class="card calc"><h3>${c.need ? 'Sıradaki corpse' : 'Bir corpse, meter\'sız'}: ortalama <span class="${cls(net)}">${signed(net)}</span></h3>
    <p>Bir Vanguard corpse ortalama <b>${coins(c.ev)}</b> verir, anahtar <b>${coins(cost)}</b>. ${net > 0 && plain < 0
    ? `Ama kâr Shattered Locket ve Frostbitten Dye'a bağlı: ikisi çıkmazsa (corpse'ların ${pct(1 - rare, 1)}'i) ortalama <b class="neg">${signed(plain)}</b>.`
    : `Shattered Locket ve Frostbitten Dye'ı hiç saymasan ortalama <b class="${cls(plain)}">${signed(plain)}</b>.`}</p>
    <div class="stats">
      ${stat('Beklenen loot', coins(c.ev))}
      ${stat('Anahtar maliyeti', coins(cost), '', save ? `${coins(key)} × (1 − ${pct(save, 0)} Resourceful)` : '')}
      ${stat('Ortalama kâr', signed(net), cls(net))}
      ${stat('Getiri', `${net < 0 ? '−' : '+'}${pct(Math.abs(net / cost), 1)}`, cls(net))}
      ${stat('Tipik corpse (medyan)', coins(vgMedian(c)), '', 'Corpse\'ların yarısı bundan az, yarısı bundan çok verir.')}
      ${stat('Anahtar en fazla', coins(c.ev / (1 - save)), '', 'Skeleton Key bu fiyatın altındaysa açmak ortalamada kârlı.')}
    </div>
    ${missing.length ? `<p class="warn">Fiyatı bulunamadığı için 0 sayılan: ${esc(missing.join(', '))}.</p>` : ''}
  </div>`;

  const luck = `<div class="card calc"><h3>Kârda kapama ihtimali</h3>
    <p class="muted small">Ortalama uzun vadede doğrudur; az corpse açınca şans belirler. Bu kadar corpse açınca toplam loot'un anahtar parasını çıkarma ihtimali:</p>
    <div class="stats">${[1, 5, 10, 25, 50, 100].map((n) => stat(`${n} corpse`, pct(vgWinChance(c, n, cost), 1), '', `Anahtarlar: ${coins(cost * n)}, beklenen loot: ${coins(c.ev * n)}`)).join('')}</div></div>`;

  // Every crystal has the same weight, so only how many are found matters.
  const byCount = VG_CRYSTALS.map((_, i) => i).concat(VG_CRYSTALS.length).map((n) => {
    const x = n === own ? c : vgCalc(Object.fromEntries(VG_CRYSTALS.filter((id) => id !== S.vgMeter).concat(VG_CRYSTALS.includes(S.vgMeter) ? [S.vgMeter] : []).slice(0, n).map((id) => [id, true])));
    return { n, x, net: x.ev - cost };
  });
  const crystals = `<div class="card calc"><h3>Crystal'ların etkisi</h3>
    <div class="table-wrap"><table><thead><tr><th>Sende olan crystal</th><th class="num">Toplam ağırlık</th><th class="num">Beklenen loot</th><th class="num">Ortalama kâr</th><th class="num">0 crystal'a göre</th></tr></thead><tbody>
    ${byCount.map((r) => `<tr class="${r.n === own ? 'now' : ''}"><td>${r.n} / ${VG_CRYSTALS.length}${r.n === own ? ' (sen)' : ''}</td><td class="num">${fmtInt(r.x.total)}</td><td class="num">${coins(r.x.ev)}</td><td class="num ${cls(r.net)}">${signed(r.net)}</td><td class="num">${r.n ? signed(r.x.ev - byCount[0].x.ev) : '—'}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="muted small">Crystal'lar satılamadığı için 0 coin sayılır. Beşinin ağırlığı aynı (120), o yüzden hangisi olduğu değil kaç tane olduğu önemli.</p></div>`;

  const keys = [['buy', 'Satın al'], ['forge', 'Forgela (malzemeler)'], ['own', 'Elindekini satmak yerine aç']];
  const keyTable = `<div class="card calc"><h3>Anahtar hesabı</h3>
    <div class="table-wrap"><table><thead><tr><th>Skeleton Key</th><th class="num">Maliyet</th>${save ? '<th class="num">Resourceful ile</th>' : ''}<th class="num">Ortalama kâr</th></tr></thead><tbody>
    ${keys.map(([k, label]) => {
    const v = costs[k];
    const n = v == null ? null : c.ev - v * (1 - save);
    return `<tr class="${k === S.vgKey ? 'now' : ''}"><td>${label}${k === 'buy' ? thinTag(VG_KEY, true) : ''}</td><td class="num">${coins(v)}</td>${save ? `<td class="num">${coins(v == null ? null : v * (1 - save))}</td>` : ''}<td class="num ${cls(n)}">${n == null ? '—' : signed(n)}</td></tr>`;
  }).join('')}
    </tbody></table></div></div>`;

  const rows = [...c.drops].sort((a, b) => b.avg - a.avg || (b.weight || 0) - (a.weight || 0)).map((x) => {
    const gone = x.weight === 0;
    const where = x.crystal ? 'satılamaz' : x.sale.where === 'npc' ? 'NPC' : x.sale.where === 'ah' ? 'AH' : x.sale.where === 'bazaar' ? 'Bazaar' : '?';
    return `<tr class="${gone ? 'off' : ''}"><td>${esc(vgName(x.id))}${x.count > 1 ? ` ×${x.count}` : ''}${gone ? ' <span class="tag">sende var, çıkmaz</span>' : ''}${x.sure ? ' <span class="tag pos">meter dolu</span>' : ''}${x.crystal ? '' : thinTag(x.id)}</td>
      <td class="num">${x.weight == null ? '—' : Number.isInteger(x.weight) ? x.weight : x.weight.toFixed(1)}</td>
      <td class="num">${gone ? '—' : pct(x.p, x.p < 0.001 ? 3 : 2)}</td>
      <td class="num">${gone ? '—' : pct(x.once)}</td>
      <td class="num">${x.crystal ? '0' : coins(x.sale.net)}</td>
      <td><span class="tag">${where}</span></td>
      <td class="num">${coins(x.value)}</td>
      <td class="num">${coins(x.avg)}</td>
      <td class="num">${pct(c.ev ? x.avg / c.ev : 0, 1)}</td></tr>`;
  }).join('');
  const table = `<div class="card calc"><h3>Drop drop hesap</h3>
    <div class="table-wrap"><table><thead><tr><th>Drop</th><th class="num" title="Wiki'deki loot ağırlığı.">Ağırlık</th><th class="num" title="Tek roll'da çıkma şansı.">Roll şansı</th><th class="num" title="Bir corpse'ta en az bir kez çıkma şansı.">Corpse şansı</th><th class="num" title="Vergi ve AH ücreti düşülmüş, 1 adet.">Birim fiyat (net)</th><th>Nereye</th><th class="num">Çıkınca</th><th class="num" title="Çıkınca getirdiği × corpse başına ortalama kaç kez çıktığı.">Corpse başına katkı</th><th class="num">Pay</th></tr></thead>
    <tbody>${rows}</tbody><tfoot><tr><td><b>Toplam</b></td><td class="num">${fmtInt(c.total)}</td><td colspan="5"></td><td class="num"><b>${coins(c.ev)}</b></td><td class="num">%100</td></tr></tfoot></table></div></div>`;

  const dec = (v) => v.toLocaleString('tr-TR', { maximumFractionDigits: 3 });
  const perRoll = c.drops.reduce((s, x) => s + x.p * x.value, 0);
  const how = `<div class="card calc"><h3>Hesap nasıl yapılıyor</h3><ol>
    <li>Bir corpse 5–8 roll verir (ortalama 6,5)${c.extra ? `; senin ${pct(c.extra, 1)} fazladan roll ihtimalinle ortalama <b>${dec(c.avgRolls)}</b>` : ''}.</li>
    <li>Bir dropun roll şansı = ağırlığı ÷ toplam ağırlık (<b>${fmtInt(c.total)}</b>; crystal'sız 3.515, ${own} crystal sende). Her roll'un 10.000'de 1 ihtimalle yerini Frostbitten Dye alır.</li>
    <li>Bir roll ortalama <b>${coins(perRoll)}</b> eder. ${c.full
    ? `RNG Meter dolu: bir roll kesin ${esc(vgName(S.vgMeter))}, kalan ${dec(c.avgRolls - 1)} roll normal → <b>${coins(c.ev)}</b>.`
    : `${coins(perRoll)} × ${dec(c.avgRolls)} roll = <b>${coins(c.ev)}</b>.`}</li>
    ${c.need && !c.full ? `<li>RNG Meter ${pct(c.fill, 1)} dolu: ${esc(vgName(S.vgMeter))} ağırlığı ×${(1 + 2 * c.fill).toFixed(2)}.</li>` : ''}
    <li>Anahtar ${coins(key)}${save ? ` × (1 − ${pct(save, 0)} Resourceful) = ${coins(cost)}` : ''}. Kâr = ${coins(c.ev)} − ${coins(cost)} = <b class="${cls(net)}">${signed(net)}</b>.</li>
    </ol>
    <p class="muted small">Coin'e çevrilmeyenler: corpse başına 25.000–50.000 Glacite Powder, 5.000 HotM XP, 25.000 Frozen Corpse RNG Meter XP. Hesapta olmayan: Dead Man's Chestplate (0.27.2'de eklendi, wiki'de Vanguard şansı yazmıyor; 100k'ya NPC'ye satılır, çıktıkça diğer dropların şansını biraz düşürür). Vanguard corpse'a gelene kadar harcanan süre de sayılmaz.</p>
    <p class="muted small">Ağırlıklar ve roll sayıları: <a href="https://hypixelskyblock.minecraft.wiki/w/Frozen_Corpses" target="_blank" rel="noopener">Hypixel SkyBlock Wiki, Frozen Corpses</a> (2026-12-23). Fiyatlar güncel kayıttan, vergi ve AH ücretleri düşülmüş.</p></div>`;

  if (pity.top) $('#vgTop').innerHTML = vgLongRun(pity, save, net);
  body.innerHTML = verdict + pity.html + luck + crystals + keyTable + table + how;
}

// The Hypixel API has no RNG Meter value, but it counts the corpses looted per type. So the meter XP is typed
// once, and every profile pull (Mito presses the button) adds the XP of the corpses looted since the last one.
const VG_XP = { lapis: 500, umber: 2500, tungsten: 2500, vanguard: VG_METER_XP };
// Corpses per type a Frozen Corpse Milestone needs (all of them), only the ones that add rolls.
const VG_MILESTONES = [
  ['7', { lapis: 1000, umber: 100, tungsten: 100, vanguard: 20 }], ['6', { lapis: 500, umber: 50, tungsten: 50, vanguard: 10 }],
  ['5', { lapis: 250, umber: 25, tungsten: 25, vanguard: 5 }], ['4', { lapis: 100, umber: 10, tungsten: 10, vanguard: 1 }],
  ['3', { lapis: 50, umber: 5, tungsten: 5 }], ['2', { lapis: 25, umber: 1, tungsten: 1 }], ['1', { lapis: 10 }],
];
// Fills the tab from a profile that was fetched for something else; the mod fills the same (RngMeter.onProfile).
function vgFromProfile(member) {
  const nodes = member?.skill_tree?.nodes?.mining ?? member?.mining_core?.nodes;
  const gift = nodes?.gifts_from_the_departed;
  if (Number.isFinite(gift)) S.vgGift = Math.min(100, gift);
  const perks = member?.player_data?.perks;
  if (perks) S.vgResource = Math.min(5, Number(perks.resourceful) || 0);
  const crystals = member?.mining_core?.crystals;
  if (crystals) {
    S.vgCrystals = Object.fromEntries(VG_CRYSTALS.map((id) => [id, (crystals[id.toLowerCase()]?.state || 'NOT_FOUND') !== 'NOT_FOUND']));
  }
  $('[data-setting=vgGift]').value = S.vgGift;
  $('[data-setting=vgResource]').value = S.vgResource;
  const looted = member?.glacite_player_data?.corpses_looted;
  if (!looted) return;
  const counts = Object.fromEntries(Object.keys(VG_XP).map((k) => [k, Number(looted[k]) || 0]));
  S.vgMilestone = VG_MILESTONES.find(([, need]) => Object.entries(need).every(([k, n]) => counts[k] >= n))?.[0] || '0';
  $('[data-setting=vgMilestone]').value = S.vgMilestone;
}

// The mod reads the RNG Meter and milestone menus, adds every corpse opened after that and sees the selected drop
// come (RngMeter.java). It keeps them while this page is closed; the page asks here and takes over what is newer
// than the last time, so a value typed by hand stays until the game has a newer one.
const VG_MOD_DROPS = {
  frostbittendye: VG_DYE, shatteredlocket: 'SHATTERED_PENDANT', cagedwisp: 'CAGED_WISP', skeletonkey: VG_KEY, frozenscute: 'FROZEN_SCUTE',
  tungstenplate: 'TUNGSTEN_PLATE', umberplate: 'UMBER_PLATE', mithrilplate: 'MITHRIL_PLATE', tungstenkey: 'TUNGSTEN_KEY', umberkey: 'UMBER_KEY',
  dwarvenosmetallicminis: 'DWARVEN_OS_METALLIC_MINIS', aquamarinecrystal: 'AQUAMARINE_CRYSTAL', citrinecrystal: 'CITRINE_CRYSTAL',
  onyxcrystal: 'ONYX_CRYSTAL', opalcrystal: 'OPAL_CRYSTAL', peridotcrystal: 'PERIDOT_CRYSTAL', bluegoblinegg: 'GOBLIN_EGG_BLUE',
  icecold: 'ENCHANTMENT_ICE_COLD_1', glaciteamalgamation: 'GLACITE_AMALGAMATION', refinedtungsten: 'REFINED_TUNGSTEN', refinedumber: 'REFINED_UMBER',
  flawlessaquamarinegemstone: 'FLAWLESS_AQUAMARINE_GEM', flawlesscitrinegemstone: 'FLAWLESS_CITRINE_GEM',
  flawlessonyxgemstone: 'FLAWLESS_ONYX_GEM', flawlessperidotgemstone: 'FLAWLESS_PERIDOT_GEM',
};
const VG_MOD_MS = 10 * 1000;
function vgModStatus(live, old) {
  const at = S.vgMod?.xpAt;
  $('#vgMod').textContent = old ? 'Moddaki sürüm eski, pity gönderemiyor. Oyunda /kazanc update yaz.'
    : at ? `Pity moddan geliyor${live ? '' : noGameHere ? ' (bilgisayardan eşitlenir)' : ' (oyun şu an kapalı)'}. Son değişiklik: ${new Date(at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}, ${fmtInt(S.vgMod.xp)} XP.`
      : live ? 'Mod bağlı. Oyunda Frozen Corpses RNG Meter menüsünü bir kez aç, pity buraya kendiliğinden gelir.'
        : 'Oyun mod ile açıkken pity, seçili drop, milestone, crystal\'lar ve perkler buraya kendiliğinden gelir.';
}
/** The browser keeps this site from the game (a permission given without 'remember' ends by itself): say what to do. True = that is why. */
async function vgModBlocked() {
  const hint = await modAccessHint();
  if (!hint) return false;
  $('#vgMod').innerHTML = `<b class="neg">Tarayıcı moda bağlanmaya izin vermiyor, pity güncellenemiyor.</b> ${hint}`;
  return true;
}
let vgModBusy = false;
async function pullMeterFromMod() {
  const open = $('#tab-vanguard').classList.contains('active');
  if (vgModBusy || noGameHere || !(open || modSeen() || S.keyPair)) return;
  vgModBusy = true;
  // No answer yet: the browser may be asking for permission right now, so say so while it waits.
  let slow = false;
  const waiting = setTimeout(() => { slow = true; vgModBlocked(); }, 1500);
  try {
    const { ok, text } = await modFetch('meter', 'MPC-METER 1');
    if (!ok) { vgModStatus(false, text === 'not found'); return; }
    setModSeen();
    const m = Object.fromEntries(text.split('\n').slice(1).map((l) => l.split('=')));
    const last = S.vgMod || {};
    const newer = (k) => Number(m[k]) > (last[k] || 0);
    const set = (k, v) => { S[k] = v; $(`[data-setting=${k}]`)[typeof v === 'boolean' ? 'checked' : 'value'] = v; };
    let changed = false;
    if (newer('xpAt')) {
      set('vgMeterXp', vgNum(m.xp, 1e9));
      if (m.pity != null) set('vgPity', vgNum(m.pity, 10));
      changed = true;
    }
    if (newer('dropAt')) { set('vgMeter', VG_MOD_DROPS[m.drop] || ''); changed = true; }
    if (newer('milestoneAt')) { set('vgMilestone', String(vgNum(m.milestone, 7))); changed = true; }
    if (newer('giftAt')) { set('vgGift', vgNum(m.gift, 100)); changed = true; }
    if (newer('resourcefulAt')) { set('vgResource', vgNum(m.resourceful, 5)); changed = true; }
    if (newer('omeletteAt')) { set('vgOmelette', m.omelette === '1'); changed = true; }
    for (const id of VG_CRYSTALS) {
      const k = `crystal${id.replace('_CRYSTAL', '')}`;
      if (newer(`${k}At`)) { S.vgCrystals = { ...S.vgCrystals, [id]: m[k] === '1' }; changed = true; }
    }
    if (changed) {
      S.vgMod = { ...last, xp: Number(m.xp) || 0, ...Object.fromEntries(Object.entries(m).filter(([k]) => k.endsWith('At')).map(([k, v]) => [k, Number(v)])) };
      save();
      if (open) renderVanguard();
    }
    vgModStatus(true);
    await pullCorpsesFromMod();
  } catch {
    // Refused at once while not blocked = nothing listens there: the game is closed.
    if (!((slow || (await modAccess()) === 'denied') && await vgModBlocked())) vgModStatus(false);
    if ((await modAccess()) === 'prompt' && !slow && S.vgMod) $('#vgMod').textContent += ' Oyun açıksa tarayıcının bu cihazdaki uygulamalara erişim iznini kontrol et.';
  } finally { clearTimeout(waiting); vgModBusy = false; }
}

function vanguardEvents() {
  corpseEvents();
  vgModStatus(false);
  pullMeterFromMod();
  setInterval(pullMeterFromMod, VG_MOD_MS);
  // Also once the opened tab is known, and whenever the page is looked at again (browsers slow hidden pages down).
  setTimeout(pullMeterFromMod, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pullMeterFromMod(); });

  $('#tab-vanguard').addEventListener('change', (ev) => {
    const id = ev.target.dataset.vgCrystal;
    if (!id) return;
    S.vgCrystals = { ...S.vgCrystals, [id]: ev.target.checked };
    save(); renderVanguard();
  });
  $('#vgCrystals').addEventListener('click', (ev) => {
    const all = ev.target.dataset.vgAll;
    if (all == null) return;
    S.vgCrystals = all === '1' ? Object.fromEntries(VG_CRYSTALS.map((id) => [id, true])) : {};
    save(); renderVanguard();
  });
}

// ---------- Pet leveling ----------
// pets.json (collector): { pets: { 'TYPE;tier': { 1: [lowestBin, listings], 100: [...], 200: [...] } } }.
// petxp.json: NEU's pet XP table, rarity offsets, custom leveling (dragons to 200), skill per pet.
const PET_RARITY = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic', 'Divine', 'Special', 'Very Special'];
const PET_RARITY_KEY = PET_TIERS;
const PET_SKILLS = [['MINING', 'Mining'], ['COMBAT', 'Combat'], ['FARMING', 'Farming'], ['FISHING', 'Fishing'],
  ['FORAGING', 'Foraging'], ['ENCHANTING', 'Enchanting'], ['ALCHEMY', 'Alchemy'], ['TAMING', 'Taming'], ['HUNTING', 'Hunting'],
  ['ALL', 'Her skill'], ['GABAGOOL', 'Gabagool ile beslenen'], ['OTHER', 'Diğer']];
// Where the wiki (hypixelskyblock.minecraft.wiki/w/Pets) differs from NEU's pet_types.
const PET_SKILL_FIX = { PRECURSOR_DRONE: 'ALL' };
const PET_THIN = 3; // fewer listings than this on either side is marked "az ilan"
let petData = null, petPromise = null, livePets = {};
function loadPets() {
  petPromise ??= Promise.all([getJson(DATA_URL + 'pets.json'), getJson(DATA_URL + 'petxp.json')])
    .then(([p, x]) => { petData = { prices: p.pets || {}, ts: p.ts, xp: x }; });
  petPromise.catch(() => { petPromise = null; });
  return petPromise;
}
const petName = (type) => petData.xp.names?.[type]
  || type.toLowerCase().split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
// Pet XP from level 1 to the max level, for this rarity. xp_multiplier (Reindeer) gains XP faster.
// Pet Growth (SkyBlock 0.28, was Pet Luck): each point gives every pet +1% pet XP, so skill XP needed drops.
const petGrowth = () => Math.max(0, Number(S.petGrowth) || 0);
function petXpNeed(type, tier) {
  const x = petData.xp, c = x.custom?.[type] || {};
  let levels = x.levels;
  if (c.pet_levels) levels = c.type === 1 ? levels.concat(c.pet_levels) : c.pet_levels;
  const max = c.max_level || 100;
  const off = c.rarity_offset?.[PET_RARITY_KEY[tier]] ?? x.offset?.[PET_RARITY_KEY[tier]] ?? 0;
  const slice = levels.slice(off, off + max - 1);
  if (slice.length < max - 1) return null;
  return { max, xp: slice.reduce((a, b) => a + b, 0) / (c.xp_multiplier || 1) / (1 + petGrowth() / 100), mult: c.xp_multiplier || 1 };
}
function petRows() {
  const rows = [];
  for (const [key, byLvl] of Object.entries(petData.prices)) {
    const [type, t] = key.split(';');
    const tier = Number(t);
    if (!(tier >= 0)) continue;
    const need = petXpNeed(type, tier);
    if (!need) continue;
    const low = byLvl[1], high = byLvl[need.max];
    const skill = PET_SKILL_FIX[type] || petData.xp.types?.[type] || petData.xp.itemTypes?.[type] || 'OTHER';
    const r = { type, tier, skill: PET_SKILLS.some(([k]) => k === skill) ? skill : 'OTHER', name: petName(type), need, low, high };
    if (skill === 'GABAGOOL') need.xp = null; // levelled by feeding Gabagool, not skill XP
    if (low && high) {
      r.profit = high[0] - ahFee(high[0]) - low[0];
      r.perXp = need.xp ? r.profit / need.xp * 1e6 : null;
      r.thin = low[1] < PET_THIN || high[1] < PET_THIN;
    }
    rows.push(r);
  }
  return rows;
}
async function renderPets() {
  const box = $('#petList');
  if (!petData) {
    try { await loadPets(); } catch {
      box.innerHTML = '<div class="empty">Pet fiyatları henüz yok. Fiyat toplayıcı bir sonraki çalışmada (15 dk içinde) kaydedecek.</div>';
      return;
    }
  }
  const sel = $('#petSkill');
  if (sel.options.length === 1) {
    for (const [k, label] of PET_SKILLS) sel.add(new Option(label, k));
    sel.value = S.petSkill;
  }
  // One row per pet: the rarity picked on its row, else the one picked for all
  // (highest priced rarity by default, or the most profitable per the sort, or a fixed one).
  const byType = new Map();
  for (const r of petRows()) {
    if (!byType.has(r.type)) byType.set(r.type, []);
    byType.get(r.type).push(r);
  }
  const all = [];
  for (const [type, tiers] of byType) {
    const priced = tiers.filter((r) => r.profit != null).sort((a, b) => b.tier - a.tier);
    const pick = S.petPick[type] ?? S.petRarity;
    const sortKey = S.petSort === 'profit' ? 'profit' : 'perXp';
    const top = priced[0], best = [...priced].sort((a, b) => (b[sortKey] ?? b.profit) - (a[sortKey] ?? a.profit))[0];
    let r;
    if (pick === 'top') r = top;
    else if (pick === 'best') r = best;
    else r = tiers.find((x) => x.tier === Number(pick));
    if (!r && pick !== 'top' && pick !== 'best') continue; // pet has no such rarity
    r ??= tiers.sort((a, b) => b.tier - a.tier)[0];
    all.push({ ...r, tiers, pick, topTier: top?.tier, bestTier: best?.tier });
  }
  const shown = PET_SKILLS.filter(([k]) => S.petSkill === 'all' || S.petSkill === k);
  const key = S.petSort === 'profit' ? 'profit' : 'perXp';
  let html = '';
  for (const [skill, label] of shown) {
    const group = all.filter((r) => r.skill === skill);
    if (!group.length) continue;
    const priced = group.filter((r) => r.profit != null && !(S.petHideThin && r.thin) && !(S.petHideLoss && r.profit <= 0))
      .sort((a, b) => (b[key] ?? b.profit) - (a[key] ?? a.profit)); // Gabagool pets have no XP: by profit
    const missing = group.filter((r) => r.profit == null);
    html += `<h3>${esc(label)}</h3>`;
    if (priced.length) {
      html += `<div class="table-wrap"><table><thead><tr><th>#</th><th>Pet</th><th>Rarity</th><th class="num">Lvl 1 fiyat</th>
        <th class="num">Max fiyat</th><th class="num">Kâr</th><th class="num">Gerekli XP${petGrowth() ? ` <span class="muted small">(Pet Growth ${petGrowth()})</span>` : ''}</th><th class="num">1M XP başına</th></tr></thead><tbody>`
        + priced.map((r, i) => {
          const tip = `Lvl 1: ${r.low[1]} ilan, Lvl ${r.need.max}: ${r.high[1]} ilan`;
          const thin = r.thin ? ` <span class="tag thin" tabindex="0" title="${esc(tip)}" data-tip="${esc(tip)}">⚠ az ilan</span>` : '';
          const mult = r.need.mult > 1 ? ` <span class="muted small">(×${r.need.mult} XP)</span>` : '';
          return `<tr class="clickable" data-pet="${esc(r.type)};${r.tier}"><td>${i + 1}</td><td>${esc(r.name)}${thin}</td><td><select class="pet-pick" data-type="${esc(r.type)}" aria-label="Rarity">${
            [['top', 'En yüksek', r.topTier], ['best', 'En kârlı', r.bestTier]].map(([v, l, t]) => `<option value="${v}"${r.pick === v ? ' selected' : ''}>${l}${t != null ? ` (${PET_RARITY[t]})` : ''}</option>`).join('')
            + r.tiers.slice().sort((a, b) => a.tier - b.tier).map((x) => `<option value="${x.tier}"${r.pick === String(x.tier) ? ' selected' : ''}>${PET_RARITY[x.tier]}${x.profit == null ? ' (fiyat yok)' : ''}</option>`).join('')}</select></td>
            <td class="num">${coins(r.low[0])}</td><td class="num"><span class="muted small">Lvl ${r.need.max} ·</span> ${coins(r.high[0])}</td>
            <td class="num ${r.profit > 0 ? 'pos' : 'neg'}">${coins(r.profit)}</td><td class="num">${coins(r.need.xp)}${mult}</td>
            <td class="num ${r.perXp > 0 ? 'pos' : 'neg'}">${coins(r.perXp)}</td></tr>`;
        }).join('') + '</tbody></table></div>';
    } else html += '<p class="muted small">Gösterilecek pet yok.</p>';
    if (missing.length) {
      html += `<p class="muted small">AH'ta Lvl 1 ya da max ilanı olmadığı için hesaplanamadı: ${missing
        .sort((a, b) => a.name.localeCompare(b.name) || a.tier - b.tier)
        .map((r) => `${esc(r.name)} (${PET_RARITY[r.tier]}${r.low ? '' : ', Lvl 1 yok'}${r.high ? '' : `, Lvl ${r.need.max} yok`})`).join(', ')}.</p>`;
    }
  }
  box.innerHTML = html || '<div class="empty">Bu seçimde pet yok.</div>';
  box.querySelectorAll('.pet-pick').forEach((el) => el.addEventListener('change', () => {
    S.petPick[el.dataset.type] = el.value; save(); renderPets();
  }));
  box.onclick = (ev) => {
    if (ev.target.closest('select, .tag')) return;
    const tr = ev.target.closest('tr[data-pet]');
    if (tr) openPet(tr.dataset.pet);
  };
}

// Price history of one pet (TYPE;tier): Lvl 1 and max-level lowest BIN, and the profit between them.
let petOpen = null;
function openPet(key) {
  const [type, t] = key.split(';');
  const r = petRows().find((x) => x.type === type && x.tier === Number(t));
  if (!r) return;
  petOpen = r;
  $('#petTitle').textContent = `${r.name} (${PET_RARITY[r.tier]})`;
  const stat = (k, v, cls = '') => `<div class="stat"><div class="k">${k}</div><div class="v ${cls}">${v}</div></div>`;
  const cls = r.profit == null ? '' : r.profit > 0 ? 'pos' : 'neg';
  $('#petSummary').innerHTML = [
    stat('Lvl 1 fiyat', r.low ? `${coins(r.low[0])} <span class="muted small">(${r.low[1]} ilan)</span>` : 'ilan yok'),
    stat(`Lvl ${r.need.max} fiyat`, r.high ? `${coins(r.high[0])} <span class="muted small">(${r.high[1]} ilan)</span>` : 'ilan yok'),
    stat('Kâr (AH ücreti sonrası)', coins(r.profit), cls),
    stat('Gerekli XP', coins(r.need.xp)),
    stat('1M XP başına', coins(r.perXp), cls),
  ].join('');
  $('#petSeries').onchange = drawPet;
  rangeButtons(document.querySelector('.range[data-target=pet]'), drawPet);
  if (!$('#petDetail').open) $('#petDetail').showModal();
  drawPet();
}
async function drawPet() {
  const r = petOpen;
  const key = `${r.type};${r.tier}`;
  const [hLow, hHigh] = await Promise.all([priceHistory(`PET:${key}:1`), priceHistory(`PET:${key}:${r.need.max}`)]);
  const low = priceSeries(hLow), high = priceSeries(hHigh);
  let datasets;
  if ($('#petSeries').value === 'profit') {
    // Points an hour apart from the same collector run share a timestamp.
    const lowAt = new Map(low);
    datasets = [{ label: 'Kâr', points: high.filter(([ts]) => lowAt.has(ts)).map(([ts, p]) => [ts, p - ahFee(p) - lowAt.get(ts)]) }];
  } else {
    datasets = [{ label: `Lvl ${r.need.max} lowest BIN`, points: high }, { label: 'Lvl 1 lowest BIN', points: low }];
  }
  const n = drawChart('pet', $('#petChart'), datasets, S.range, 3 * 3600 * 1000); // hourly points
  const since = Date.now() / 1000 - S.range * 86400;
  $('#petNote').textContent = n === 0
    ? 'Bu aralıkta henüz kayıtlı fiyat yok. Pet fiyatları saatte bir kaydediliyor, grafik zamanla dolacak.'
    : datasets.map((d) => {
      const st = stability(d.points.filter((p) => p[0] >= since));
      return st ? `${d.label}: ortalama ${coins(st.mean)}, en düşük ${coins(st.min)}, en yüksek ${coins(st.max)}, dalgalanma %${st.cv?.toFixed(1)}.` : '';
    }).filter(Boolean).join(' ') || 'İstatistik için daha fazla kayıt gerekiyor.';
}

// Opens a tab and writes it into the URL hash.
function showTab(name, { render = true } = {}) {
  if (!TABS.includes(name)) name = 'best';
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.tab === name));
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${name}`));
  if (location.hash.slice(1) !== name) history.replaceState(null, '', name === 'best' ? location.pathname + location.search : `#${name}`);
  if (render) {
    if (name === 'compare') renderCompare();
    if (name === 'npc') renderNpc();
    if (name === 'craft') renderCraft();
    if (name === 'sellcraft') renderSellCraft();
    if (name === 'mine') renderMine();
    if (name === 'plan') renderPlanTab();
    if (name === 'pets') renderPets();
    if (name === 'shaft') renderShaft();
    if (name === 'vanguard') { renderVanguard(); pullMeterFromMod(); }
  }
  // Needs no prices, so it also opens before they are loaded.
  if (name === 'history') { renderHistory(); syncHistory(); }
}

/** Shows the settings in the controls bound to one. */
function syncBound() {
  document.querySelectorAll('[data-setting]').forEach((el) => {
    const v = S[el.dataset.setting];
    if (el.type === 'checkbox') el.checked = v;
    else if (el.type === 'radio') el.checked = el.value === v;
    else el.value = v;
  });
}

function wire() {
  // "az işlem" tags: a tap (phones have no hover) or Enter shows the reason in a small box.
  // Capture phase, so tapping the tag doesn't also open the row it sits in.
  const tipBox = $('#thinTip');
  const showTip = (el) => {
    tipBox.textContent = el.dataset.tip;
    tipBox.hidden = false;
    const r = el.getBoundingClientRect();
    const w = tipBox.offsetWidth;
    tipBox.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    const below = r.bottom + 6;
    tipBox.style.top = `${below + tipBox.offsetHeight > innerHeight - 8 ? Math.max(8, r.top - tipBox.offsetHeight - 6) : below}px`;
  };
  document.addEventListener('click', (ev) => {
    const el = ev.target.closest?.('.thin');
    if (!el) { if (!ev.target.closest?.('#thinTip')) tipBox.hidden = true; return; }
    ev.stopPropagation(); ev.preventDefault();
    showTip(el);
  }, true);
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') tipBox.hidden = true;
    else if (ev.key === 'Enter' && ev.target.classList?.contains('thin')) showTip(ev.target);
  });
  window.addEventListener('scroll', () => { tipBox.hidden = true; }, { passive: true, capture: true });
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => showTab(t.dataset.tab)));
  window.addEventListener('hashchange', () => showTab(tabFromHash(), { render: !!latest }));
  // Remember where the page is scrolled, per tab, to put it back after a refresh.
  let scrollTimer = 0;
  window.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { V.scroll[activeTab()] = Math.round(scrollY); saveView(); }, 150);
  }, { passive: true });
  window.addEventListener('pagehide', () => { V.scroll[activeTab()] = Math.round(scrollY); saveView(); });
  for (const id of SEARCHES) {
    const el = document.getElementById(id);
    if (V.search[id]) el.value = V.search[id];
    el.addEventListener('input', () => { V.search[id] = el.value; saveView(); });
  }
  // Controls bound to a setting; the same setting (e.g. buy mode) can appear on several tabs.
  const bound = document.querySelectorAll('[data-setting]');
  syncBound();
  bound.forEach((el) => el.addEventListener('change', () => {
    S[el.dataset.setting] = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.setting === 'petRarity') S.petPick = {}; // "for all" overrides each pet's own pick
    save(); syncBound(); refreshAll();
  }));
  $('#search').addEventListener('input', renderBest);
  $('#npcSearch').addEventListener('input', renderNpc);
  document.querySelectorAll('.live-btn').forEach((b) => b.addEventListener('click', liveClick));
  $('#craftSearch').addEventListener('input', renderCraft);
  $('#craftTable tbody').addEventListener('click', (ev) => {
    const tr = ev.target.closest('tr[data-id]');
    if (!tr) return;
    craftOpen = craftOpen === tr.dataset.id ? null : tr.dataset.id;
    V.craftOpen = craftOpen; saveView();
    renderCraft();
  });
  $('#scSearch').addEventListener('input', renderSellCraft);
  $('#scCalcQty').value = S.scCalcQty;
  $('#scCalcQty').addEventListener('input', (ev) => { S.scCalcQty = Number(ev.target.value) || 1; save(); renderSellCraft(); });
  $('#scCalcItem').addEventListener('change', async (ev) => {
    const v = ev.target.value.trim().toLowerCase();
    await loadExtra();
    const id = [...craftsBy.keys()].find((k) => anyName(k).toLowerCase() === v || k.toLowerCase() === v)
      || [...craftsBy.keys()].find((k) => anyName(k).toLowerCase().includes(v));
    S.scCalcId = v ? id || v : ''; save();
    if (id) ev.target.value = anyName(id);
    renderSellCraft();
  });
  $('#scTable tbody').addEventListener('click', (ev) => {
    const tr = ev.target.closest('tr[data-id]');
    if (!tr) return;
    scOpen = scOpen === tr.dataset.id ? null : tr.dataset.id;
    V.scOpen = scOpen; saveView();
    S.scCalcId = tr.dataset.id; save();
    $('#scCalcItem').value = anyName(tr.dataset.id);
    renderSellCraft();
  });
  $('#bestTable tbody').addEventListener('click', (ev) => {
    const tr = ev.target.closest('tr[data-id]');
    if (!tr) return;
    const id = tr.dataset.id;
    if (ev.target.classList.contains('cmp')) {
      S.compare = ev.target.checked ? [...new Set([...S.compare, id])] : S.compare.filter((x) => x !== id);
      save(); $('#compareCount').textContent = S.compare.length;
      return;
    }
    openDetail(id);
  });
  document.querySelectorAll('.sack-btn').forEach((b) => b.addEventListener('click', fetchSacks));
  $('#minePlan').addEventListener('click', planClick);
  planPickEvents();
  shaftEvents();
  vanguardEvents();
  planAllowEvents();
  $('#mineForge').addEventListener('change', (ev) => { if (ev.target.id === 'forgeNotify') setForgeNotify(ev.target.checked); });
  // Checked every 20 s; the "Kalan" column is refreshed with it.
  setInterval(() => {
    checkForgeDone();
    if (S.forging?.length && $('#tab-mine').classList.contains('active') && !$('#mineForge').contains(document.activeElement)) renderForging();
  }, 20 * 1000);
  renderSackStatus();
  setInterval(() => { if ($('#mineSackStatus').dataset.live) renderSackStatus(); }, 60 * 1000);
  $('#tab-plan').addEventListener('change', (ev) => {
    const d = ev.target.dataset;
    if ('planSlot' in d || 'planCount' in d) planChange(ev.target);
  });
  $('#tab-mine').addEventListener('change', (ev) => {
    const el = ev.target, d = el.dataset;
    if (d.mine) S.mine[d.mine] = { ...S.mine[d.mine], [d.k]: Math.max(0, Math.floor(Number(el.value) || 0)) };
    else if (d.route) {
      mineRouteView[d.route] = el.value;
    }
    else if (d.mineTotal) S.mineInTotal[d.mineTotal] = el.checked;
    else if ('mineSort' in d) S.mineTotalSort = el.value;
    else if (d.refHold) S.refHold = { ...S.refHold, [d.refHold]: Math.max(0, Math.floor(Number(el.value) || 0)) };
    else if ('amalgSlots' in d) amalgSlotsManual = el.value === '' ? null : Math.max(0, Math.floor(Number(el.value) || 0));
    else return;
    save(); renderMine();
  });
  $('#mineBody').addEventListener('click', (ev) => {
    const key = ev.target.closest('[data-routes]')?.dataset.routes;
    if (!key) return;
    if (!routeOpen.delete(key)) routeOpen.add(key);
    renderMine();
  });
  $('#mineTotal').addEventListener('click', (ev) => {
    const id = ev.target.closest('[data-mine-go]')?.dataset.mineGo;
    if (id) openMineDetail(id);
  });
  $('#gemForgeTable tbody').addEventListener('click', (ev) => {
    const tr = ev.target.closest('tr[data-id]');
    if (tr) openDetail(tr.dataset.id);
  });
  $('#closeDetail').addEventListener('click', () => $('#detail').close());
  document.querySelector('[data-pet-close]').addEventListener('click', () => $('#petDetail').close());
  $('#petDetail').addEventListener('click', (ev) => { if (ev.target === $('#petDetail')) $('#petDetail').close(); });
  $('#detail').addEventListener('close', () => { V.detail = null; saveView(); });
  $('#detail').addEventListener('click', (ev) => { if (ev.target === $('#detail')) $('#detail').close(); });
  $('#detail').addEventListener('change', (ev) => {
    const id = ev.target.dataset.ov;
    if (!id) return;
    const v = ev.target.value === '' ? null : Number(ev.target.value);
    if (v == null || !isFinite(v)) delete S.overrides[id]; else S.overrides[id] = v;
    save(); refreshAll(); openDetail(detailId);
  });
  $('#fetchProfile').addEventListener('click', fetchProfile);
  $('#apiKey').addEventListener('change', (ev) => { setApiKey(ev.target.value.trim()); syncKeyWithMod(true); });
  keyShareEvents();
  historyEvents();
  syncEvents();
  $('#keyBanner').addEventListener('click', (ev) => {
    if (ev.target.dataset.go !== 'settings') return;
    ev.preventDefault();
    document.querySelector('.tab[data-tab=settings]').click();
    $('#apiKey').focus();
  });
  setInterval(renderKeyBanner, 10 * 60 * 1000);
  $('#profileSelect').addEventListener('change', (ev) => applyProfile(ev.target.value));
  $('#manualMode').addEventListener('change', (ev) => { S.manualMode = ev.target.checked; save(); refreshAll(); });
  $('#moltenForge').addEventListener('change', (ev) => { S.moltenForge = ev.target.checked; save(); refreshAll(); });
  for (const [id, key, min, max] of [['#slots', 'slots', 1, 7], ['#qfLevel', 'qfLevel', 0, 20], ['#bzTax', 'bzTax', 0, 5],
    ['#thinVolume', 'thinVolume', 0, 1e9], ['#thinOrders', 'thinOrders', 0, 1e6], ['#oddPct', 'oddPct', 0, 1000]]) {
    $(id).addEventListener('change', (ev) => {
      const v = Math.min(max, Math.max(min, Number(ev.target.value) || 0));
      // Typing a slot or Quick Forge value means the user wants their own numbers.
      if ((key === 'slots' || key === 'qfLevel') && !S.manualMode) Object.assign(S, effective(), { manualMode: true });
      S[key] = v;
      save(); refreshAll();
    });
  }
  $('#overrideList').addEventListener('click', (ev) => {
    const id = ev.target.dataset.clear;
    if (!id) return;
    delete S.overrides[id]; save(); refreshAll();
  });
}

async function main() {
  // Keys saved before the date was tracked: start counting from now.
  if (S.apiKey && !S.apiKeySetAt) { S.apiKeySetAt = Date.now(); save(); }
  // This browser has talked to the mod before that was remembered on its own.
  if (S.vgMod && !syncRead().token) setModSeen();
  syncTakeSnap();
  wire();
  showTab(tabFromHash(), { render: false });
  renderKeyBanner();
  renderSettings();
  try {
    await loadData();
  } catch (err) {
    $('#dataAge').textContent = 'Fiyat verisi henüz yok. GitHub Actions ilk fiyat kaydını yapınca burada görünecek.';
    console.error(err);
    return;
  }
  renderDataAge();
  refreshAll();
  startAutoRefresh();
  // NPC prices come in a separate file: once loaded, the forge tables compare them too.
  loadNpc().then((n) => { if (n) refreshAll(); });
  // The forge tab needs the craft recipes and all prices too, for inputs that are cheaper to craft.
  loadExtra().then(() => {
    refreshAll();
    if ($('#detail').open && detailId) openDetail(detailId);
  }).catch((err) => console.error(err));
  // Tables are filled now (some tabs load market data first): put the page back where it was.
  if (['npc', 'craft', 'sellcraft', 'mine', 'plan', 'vanguard'].includes(activeTab())) { try { await loadExtra(); } catch { /* tab shows it */ } }
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  scrollTo(0, V.scroll[activeTab()] || 0);
  if (V.detail && recipes.some((r) => r.id === V.detail)) openDetail(V.detail);
}
main();


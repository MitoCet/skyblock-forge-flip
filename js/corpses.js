'use strict';

// ---------- "Corpse kârlarım" on the Vanguard corpse tab (Mito, 2026-12-24) ----------
// What the corpses really gave. The mod keeps every corpse opened (CorpseLog.java) and, read once, the old records:
// SkyHanni's totals per type and Skyblocker's corpse by corpse history. This page keeps the last answer, so it also
// shows while the game is closed. Loaded before app.js, whose helpers are only used once the page runs.
const MC_STORE = 'forgeflip-corpses';
const MC_TYPES = { LAPIS: 'Lapis', TUNGSTEN: 'Tungsten', UMBER: 'Umber', VANGUARD: 'Vanguard' };
const MC_KEYS = { TUNGSTEN: 'TUNGSTEN_KEY', UMBER: 'UMBER_KEY', VANGUARD: 'SKELETON_KEY' };
const MC_PAGE = 15; // corpses shown at first and added by "Daha fazla göster"
let mcData = (() => { try { return JSON.parse(localStorage.getItem(MC_STORE)); } catch { return null; } })();
let mcType = '', mcDays = '', mcShown = MC_PAGE, mcOldMod = false;
let mcValues = null, mcValuesFor = null; // mod-values.json: what one item is worth, as the mod counts it

function mcStore(data) {
  mcData = data;
  try { localStorage.setItem(MC_STORE, JSON.stringify(mcData)); } catch { /* full or private mode: shown until the page closes */ }
}

async function mcLoadValues() {
  const ts = latest?.ts ?? 0;
  if (mcValuesFor === ts) return;
  mcValuesFor = ts;
  try { mcValues = (await getJson(DATA_URL + 'mod-values.json')).items; } catch { mcValuesFor = null; }
}
const mcValue = (id) => mcValues?.[id]?.v ?? (isFreeCrystal(id) ? 0 : bestSale(id).net ?? 0);

/** After the RNG Meter answer (pullMeterFromMod), so the game is open. */
async function pullCorpsesFromMod() {
  const { ok, text } = await modFetch('corpses', `MPC-CORPSES 1 ${mcData?.rev ?? ''}`);
  const old = !ok && text === 'not found';
  const fresh = ok && text.startsWith('ok\n');
  if (fresh) {
    mcStore({ ...JSON.parse(text.slice(3)), at: Date.now() });
    syncSoon();
  }
  if (!fresh && old === mcOldMod) return;
  mcOldMod = old;
  if ($('#tab-vanguard').classList.contains('active')) renderCorpses();
}

/** Start of the chosen period (ms, local days); 0 = everything. */
function mcSince() {
  if (!mcDays) return 0;
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (Number(mcDays) - 1));
  return d.getTime();
}

/**
 * Per corpse type what was opened in the period. Records without a date only count in "Tümü": SkyHanni's totals,
 * valued at the price of now as they have none, and what the mod added up from too old corpses (past).
 */
function mcSums(since) {
  const out = Object.fromEntries(Object.keys(MC_TYPES).map((t) => [t, { n: 0, coins: 0, key: 0, saved: 0, old: 0, items: {} }]));
  const add = (t, x, n, value, key) => {
    const s = out[t];
    if (!s) return;
    s.n += n; s.coins += value; s.key += key; s.saved += Number(x.saved) || 0;
    for (const [id, c] of Object.entries(x.items || {})) s.items[id] = (s.items[id] || 0) + c;
  };
  for (const c of mcData.list) if (c.t >= since) add(c.type, c, 1, c.coins, c.key);
  if (!since) {
    for (const [t, x] of Object.entries(mcData.past || {})) add(t, x, x.n, x.coins, x.key);
    for (const [t, x] of Object.entries(mcData.skyhanni || {})) {
      add(t, x, x.n, Object.entries(x.items).reduce((s, [id, c]) => s + c * mcValue(id), 0), MC_KEYS[t] ? (x.n - x.saved) * mcValue(MC_KEYS[t]) : 0);
      if (out[t]) out[t].old += x.n;
    }
  }
  return out;
}

function renderCorpses() {
  const box = $('#vgMine');
  if (!mcData) {
    box.innerHTML = `<div class="card calc"><h3>Corpse kârlarım</h3><p class="muted small">${mcOldMod
      ? 'Moddaki sürüm eski, corpse kayıtlarını gönderemiyor. Oyunda /kazanc update yaz.'
      : 'Oyun mod ile açıkken açtığın corpse\'lar buraya kendiliğinden gelir. Mod ilk açılışta SkyHanni\'deki eski toplamları da okur.'}</p></div>`;
    return;
  }
  mcLoadValues().then(() => { if (mcValues && box.dataset.values !== String(mcValuesFor)) { box.dataset.values = mcValuesFor; renderCorpses(); } });
  const since = mcSince();
  const sums = mcSums(since);
  const all = Object.values(sums).reduce((a, s) => ({ n: a.n + s.n, coins: a.coins + s.coins, key: a.key + s.key, old: a.old + s.old }), { n: 0, coins: 0, key: 0, old: 0 });
  const seg = (name, value, options) => `<div class="seg" role="radiogroup">${options.map(([v, label]) => `<label><input type="radio" name="${name}" value="${v}"${v === value ? ' checked' : ''}> ${label}</label>`).join('')}</div>`;
  const row = (label, s, cls) => {
    const net = s.coins - s.key;
    return `<tr class="${cls}"><td>${label}</td><td class="num">${fmtInt(s.n)}</td><td class="num">${s.n ? coins(s.coins) : '—'}</td><td class="num">${s.key ? coins(s.key) : '—'}</td>
      <td class="num ${vgCls(net)}"><b>${s.n ? vgSigned(net) : '—'}</b></td><td class="num ${vgCls(net)}">${s.n ? vgSigned(net / s.n) : '—'}</td></tr>`;
  };
  const table = `<div class="table-wrap"><table><thead><tr><th>Corpse</th><th class="num">Açılan</th><th class="num">Loot</th>
    <th class="num" title="Kullandığın anahtarların değeri: satsan net ne ederdi. Resourceful'un kurtardıkları sayılmaz.">Anahtar</th><th class="num">Kâr</th><th class="num">Corpse başına</th></tr></thead><tbody>
    ${Object.entries(MC_TYPES).map(([t, name]) => row(name, sums[t], t === mcType ? 'now' : '')).join('')}</tbody><tfoot>${row('<b>Toplam</b>', all, '')}</tfoot></table></div>`;
  const oldNote = all.old ? `<p class="muted small">${fmtInt(all.old)} corpse SkyHanni'nin eski kaydından. SkyHanni sadece toplamı tuttuğu için onlar tek tek listede yok ve bugünkü fiyatla hesaplandı. Diğerleri açıldıkları andaki fiyatla.</p>` : '';

  const picked = Object.entries(sums).filter(([t]) => !mcType || t === mcType).map(([, s]) => s);
  const n = picked.reduce((a, s) => a + s.n, 0);
  const items = {};
  for (const s of picked) for (const [id, c] of Object.entries(s.items)) items[id] = (items[id] || 0) + c;
  const title = mcType ? MC_TYPES[mcType] : 'Bütün corpse\'lar';
  const drops = Object.entries(items).map(([id, c]) => ({ id, c, v: c * mcValue(id) })).sort((a, b) => b.v - a.v || b.c - a.c);
  const dropTable = drops.length ? `<details${box.querySelector('details')?.open ? ' open' : ''}><summary>${title}: ne çıktı (${drops.length} çeşit)</summary>
    <div class="table-wrap"><table><thead><tr><th>Drop</th><th class="num">Adet</th><th class="num" title="Bugünkü fiyatla.">Değeri (bugün)</th><th class="num">Corpse başına</th></tr></thead><tbody>
    ${drops.map((d) => `<tr><td>${esc(vgName(d.id))}</td><td class="num">${fmtInt(d.c)}</td><td class="num">${isFreeCrystal(d.id) ? 'satılamaz' : coins(d.v)}</td><td class="num">${isFreeCrystal(d.id) ? '—' : coins(d.v / n)}</td></tr>`).join('')}
    </tbody></table></div></details>` : '';

  const list = mcData.list.filter((c) => c.t >= since && (!mcType || c.type === mcType)).reverse();
  const loot = (c) => Object.entries(c.items).sort((a, b) => b[1] * mcValue(b[0]) - a[1] * mcValue(a[0])).map(([id, k]) => `${k > 1 ? `${fmtInt(k)}× ` : ''}${esc(vgName(id))}`).join(', ') || '—';
  const one = list.length ? `<h4>Tek tek (${fmtInt(list.length)})</h4>
    <div class="table-wrap"><table><thead><tr><th>Tarih</th><th>Corpse</th><th>Ne çıktı</th><th class="num">Loot</th><th class="num">Anahtar</th><th class="num">Kâr</th></tr></thead><tbody>
    ${list.slice(0, mcShown).map((c) => `<tr><td class="nowrap">${new Date(c.t).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${MC_TYPES[c.type] || esc(c.type)}</td><td class="mc-loot">${loot(c)}</td>
      <td class="num">${coins(c.coins)}</td><td class="num">${c.saved ? '<span class="tag pos" title="Resourceful anahtarı kurtardı.">kurtuldu</span>' : c.key ? coins(c.key) : '—'}</td><td class="num ${vgCls(c.coins - c.key)}">${vgSigned(c.coins - c.key)}</td></tr>`).join('')}
    </tbody></table></div>${list.length > mcShown ? `<button class="ghost" type="button" data-mc-more>Daha fazla göster (${fmtInt(list.length - mcShown)} kaldı)</button>` : ''}`
    : `<p class="muted small">${since ? 'Bu dönemde' : 'Bu türde'} tek tek kayıt yok.</p>`;

  box.innerHTML = `<div class="card calc"><h3>Corpse kârlarım: <span class="${vgCls(all.coins - all.key)}">${vgSigned(all.coins - all.key)}</span></h3>
    <div class="mc-pick">${seg('mcDays', mcDays, [['', 'Tümü'], ['1', 'Bugün'], ['7', '7 gün'], ['30', '30 gün']])}
    ${seg('mcType', mcType, [['', 'Hepsi'], ...Object.entries(MC_TYPES)])}</div>
    ${table}${oldNote}${dropTable}${one}</div>`;
}

function corpseEvents() {
  $('#vgMine').addEventListener('change', (ev) => {
    if (ev.target.name === 'mcDays') mcDays = ev.target.value;
    else if (ev.target.name === 'mcType') mcType = ev.target.value;
    else return;
    const { name } = ev.target;
    mcShown = MC_PAGE;
    renderCorpses();
    $(`#vgMine input[name=${name}]:checked`).focus({ preventScroll: true });
  });
  $('#vgMine').addEventListener('click', (ev) => {
    if (!ev.target.closest('[data-mc-more]')) return;
    mcShown += MC_PAGE * 4;
    renderCorpses();
  });
}

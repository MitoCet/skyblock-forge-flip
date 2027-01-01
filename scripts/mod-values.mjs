// Writes mod-values.json for the Mining-Profit-Calc Minecraft mod: what one unit of an item
// is worth, worked out the same way as the site's Mining tab with the site's default settings
// (sell offer, instant buy, 1.25% Bazaar tax, NPC sale compared as its own route).
// KEEP IN SYNC with MINE / metalRoutes / gemPlan in js/app.js: when the site's mining rules
// change, change this file in the same PR so the mod values items the same way.
// Usage: node scripts/mod-values.mjs <dataDir>
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const dataDir = process.argv[2] || 'data';
const read = (f) => JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
const { recipes, names: recipeNames } = read('recipes.json');
const { crafts } = read('crafts.json');
const market = read('market.json');
const npcData = fs.existsSync(path.join(dataDir, 'npc.json')) ? read('npc.json') : { npc: {}, names: {} };
npcData.npc.DEAD_MANS_CHESTPLATE ??= 100000; // not in Hypixel's item list, price from the wiki (as in js/app.js)

// The drop groups and other-island blocks, the same list the site uses (a plain browser script).
const { DROP_GROUPS, SELL_VIA, BLOCKS, VIA_MIN_LISTINGS, DROP_NAMES, VIA_NAMES, VG_NAMES } = vm.runInNewContext(
  `${fs.readFileSync(new URL('../js/drops.js', import.meta.url), 'utf8')}
  ;({ DROP_GROUPS, SELL_VIA, BLOCKS, VIA_MIN_LISTINGS, DROP_NAMES, VIA_NAMES, VG_NAMES })`);

const BZ_TAX = 1.25;
const forgeRecipe = (id) => recipes.find((r) => r.id === id);
const craftsBy = new Map();
for (const c of crafts) {
  if (!craftsBy.has(c.id)) craftsBy.set(c.id, []);
  craftsBy.get(c.id).push(c);
}
const isFreeCrystal = (id) => /_CRYSTAL$/.test(id);

function ahFee(price) {
  const listing = price < 1e7 ? 0.01 : price < 1e8 ? 0.02 : 0.025;
  const claim = price > 1e6 ? 0.01 : 0;
  return price * (listing + claim);
}
// Sell offer: undercut the lowest sell order by 0.1 (site default).
function marketSell(id) {
  const b = market.bz[id];
  if (b) {
    const unit = b[0] != null ? b[0] - 0.1 : b[1];
    return unit == null ? null : unit * (1 - BZ_TAX / 100);
  }
  const a = market.ah[id];
  return a ? a[0] - ahFee(a[0]) : null;
}
// Instant buy (site default).
function marketBuy(id) {
  const b = market.bz[id];
  if (b && b[0] != null) return b[0];
  const a = market.ah[id];
  if (a) return a[0];
  return isFreeCrystal(id) ? 0 : null;
}
// Like the site's bestSale with "NPC" on: the NPC price when it pays more.
const npcSell = (id) => npcData.npc[id] ?? null;
function bestSale(id) {
  const m = marketSell(id);
  const npc = npcSell(id);
  return npc != null && (m == null || npc > m) ? npc : m;
}
// A route and its NPC twin (Mito, 2026-12-03: selling to the NPC is compared like every other method,
// as the site's 'NPC'ye sat' rows; route name 'npc-<route>'). `value(sale)` = coins per unit for a sale price.
function pushBoth(routes, name, id, value) {
  const s = marketSell(id), n = npcSell(id);
  if (s != null) { const v = value(s); if (v != null) routes.push([name, v]); }
  if (n != null) { const v = value(n); if (v != null) routes.push([`npc-${name}`, v]); }
}

// Same list as MINE in js/app.js.
const MINE = [
  { id: 'TUNGSTEN', noSell: true, raw: 'TUNGSTEN', ench: 'ENCHANTED_TUNGSTEN', refined: 'REFINED_TUNGSTEN', plate: 'TUNGSTEN_PLATE', key: 'TUNGSTEN_KEY' },
  { id: 'UMBER', noSell: true, raw: 'UMBER', ench: 'ENCHANTED_UMBER', refined: 'REFINED_UMBER', plate: 'UMBER_PLATE', key: 'UMBER_KEY' },
  { id: 'GLACITE', noSell: true, raw: 'GLACITE', ench: 'ENCHANTED_GLACITE', refined: 'GLACITE_AMALGAMATION', preferRefined: true },
  { id: 'MITHRIL', raw: 'MITHRIL_ORE', ench: 'ENCHANTED_MITHRIL', refined: 'REFINED_MITHRIL' },
  { id: 'TITANIUM', raw: 'TITANIUM_ORE', ench: 'ENCHANTED_TITANIUM', refined: 'REFINED_TITANIUM' },
  { id: 'HARD_STONE', noSell: true, raw: 'HARD_STONE', ench: 'ENCHANTED_HARD_STONE', craftUp: 'CONCENTRATED_STONE' },
  { id: 'REFINED_MINERAL', raw: 'REFINED_MINERAL', simple: true },
  { id: 'GLOSSY_GEMSTONE', raw: 'GLOSSY_GEMSTONE', simple: true },
  { id: 'SUSPICIOUS_SCRAP', raw: 'SUSPICIOUS_SCRAP', simple: true },
];
function enchRatio(m) {
  const c = craftsBy.get(m.ench)?.find((x) => x.inputs.length === 1 && x.inputs[0].id === m.raw);
  return c ? c.inputs[0].count / c.count : 160;
}
// Cost of the other ingredients of one forge, or null if one has no price.
function extraCost(r, skip) {
  let t = 0;
  for (const i of r.inputs) {
    if (i.id === skip) continue;
    const u = marketBuy(i.id);
    if (u == null) return null;
    t += u * i.count;
  }
  return t;
}
// Net coins per Enchanted piece on every route of metalRoutes; returns the best, or for
// preferRefined (Glacite, Mito 2026-11-12, like the site's Glacite card) always the forge route
// (Amalgamation) when it has a price, even if another route pays more.
function bestPerEnch(m) {
  const ratio = enchRatio(m);
  const routes = [];
  if (!m.noSell) {
    pushBoth(routes, 'raw', m.raw, (s) => s * ratio);
    pushBoth(routes, 'ench', m.ench, (s) => s);
  }
  const keyR = m.key && forgeRecipe(m.key);
  const keyPer = keyR?.inputs.find((i) => i.id === m.ench)?.count;
  if (keyPer) {
    const ex = extraCost(keyR, m.ench);
    if (ex != null) pushBoth(routes, 'key', m.key, (sale) => (sale * keyR.count - ex) / keyPer);
  }
  const upC = m.craftUp && craftsBy.get(m.craftUp)?.find((x) => x.inputs.length === 1 && x.inputs[0].id === m.ench);
  if (upC) {
    pushBoth(routes, 'craft', m.craftUp, (sale) => sale / (upC.inputs[0].count / upC.count));
  }
  const refR = m.refined && forgeRecipe(m.refined);
  const refPer = refR?.inputs.find((i) => i.id === m.ench)?.count;
  if (refPer) {
    const ex = extraCost(refR, m.ench);
    if (ex != null) pushBoth(routes, 'refined', m.refined, (sale) => (sale * refR.count - ex) / refPer);
    const plateR = m.plate && forgeRecipe(m.plate);
    const perPlate = plateR?.inputs.find((i) => i.id === m.refined)?.count;
    if (plateR && perPlate && ex != null) {
      const ps = marketSell(m.plate), ex2 = extraCost(plateR, m.refined);
      if (ex2 != null) pushBoth(routes, 'plate', m.plate, (sale) => (sale * plateR.count - ex2 - ex * perPlate) / (refPer * perPlate));
      // Plate → Perfect Plate (site route 'Refined → Plate → Perfect Plate', Mito 2026-11-15): only Mithril
      // Plate is bought, the other metal's Plate is the player's own; the gain over selling both Plates is
      // split half and half between Tungsten and Umber, as on the site's cards.
      const perfR = forgeRecipe('PERFECT_PLATE');
      const om = MINE.find((x) => x !== m && x.plate && perfR?.inputs.some((i) => i.id === x.plate));
      if (ex2 != null && om && perfR.inputs.some((i) => i.id === m.plate)) {
        const pps = marketSell('PERFECT_PLATE'), os = marketSell(om.plate);
        const bought = perfR.inputs.filter((i) => i.id !== m.plate && i.id !== om.plate)
          .reduce((t, i) => { const u = marketBuy(i.id); return t == null || u == null ? null : t + u * i.count; }, 0);
        if (pps != null && os != null && bought != null) {
          // Or the other Plate bought too, when that pays more (Mito, 2026-11-15, later).
          const ob = marketBuy(om.plate);
          const value = Math.max(ps + (pps * perfR.count - bought - ps - os) / 2, ob == null ? -Infinity : pps * perfR.count - bought - ob);
          routes.push(['perfect', (value - ex2 - ex * perPlate) / (refPer * perPlate)]);
        }
      }
    }
  }
  if (m.preferRefined) {
    const forge = routes.find((r) => r[0] === 'refined');
    if (forge) return forge;
  }
  return routes.reduce((b, r) => (!b || r[1] > b[1] ? r : b), null);
}

const items = {};
const put = (id, v, fam, route) => {
  if (v == null || !Number.isFinite(v)) return;
  items[id] = { v: Math.round(v * 100) / 100, ...(fam ? { fam } : {}), ...(route ? { route } : {}) };
};

for (const m of MINE) {
  if (m.simple) {
    const routes = [];
    pushBoth(routes, 'sell', m.raw, (s) => s);
    const best = routes.reduce((b, r) => (!b || r[1] > b[1] ? r : b), null);
    if (best) put(m.raw, best[1], m.id, best[0]);
    continue;
  }
  const best = bestPerEnch(m);
  if (!best) continue;
  put(m.ench, best[1], m.id, best[0]);
  put(m.raw, best[1] / enchRatio(m), m.id, best[0]);
}

// Classic ores (Mito, 2026-11-13): sold only as Enchanted Block (Enchanted Obsidian, which has no
// block), like the site's Ore cards (MINE in js/app.js, top). One raw unit is worth its share of
// that sale (sell offer); every form (raw, vanilla Block, Ore block, Enchanted, Enchanted Block) is
// worth its raw units times that, so crafting between forms never changes the value. Families
// start with ORE_ (the mod's "Ore" heading).
const ORES = [
  { id: 'IRON', raw: 'IRON_INGOT', ore: 'IRON_ORE', block: ['IRON_BLOCK', 9], ench: 'ENCHANTED_IRON', eblock: 'ENCHANTED_IRON_BLOCK' },
  { id: 'GOLD', raw: 'GOLD_INGOT', ore: 'GOLD_ORE', block: ['GOLD_BLOCK', 9], ench: 'ENCHANTED_GOLD', eblock: 'ENCHANTED_GOLD_BLOCK' },
  // Copper Ingot (0.28 Golemforge, Mito 2026-12-19). No Raw Copper/Iron/Gold (NPC-only, not counted).
  { id: 'COPPER', raw: 'COPPER_INGOT', block: ['COPPER_BLOCK', 9], ench: 'ENCHANTED_COPPER_INGOT', eblock: 'ENCHANTED_COPPER_BLOCK' },
  { id: 'DIAMOND', raw: 'DIAMOND', block: ['DIAMOND_BLOCK', 9], ench: 'ENCHANTED_DIAMOND', eblock: 'ENCHANTED_DIAMOND_BLOCK' },
  { id: 'LAPIS', raw: 'INK_SACK:4', block: ['LAPIS_BLOCK', 9], ench: 'ENCHANTED_LAPIS_LAZULI', eblock: 'ENCHANTED_LAPIS_LAZULI_BLOCK' },
  { id: 'REDSTONE', raw: 'REDSTONE', block: ['REDSTONE_BLOCK', 9], ench: 'ENCHANTED_REDSTONE', eblock: 'ENCHANTED_REDSTONE_BLOCK' },
  { id: 'EMERALD', raw: 'EMERALD', block: ['EMERALD_BLOCK', 9], ench: 'ENCHANTED_EMERALD', eblock: 'ENCHANTED_EMERALD_BLOCK' },
  { id: 'QUARTZ', raw: 'QUARTZ', block: ['QUARTZ_BLOCK', 4], ench: 'ENCHANTED_QUARTZ', eblock: 'ENCHANTED_QUARTZ_BLOCK' },
  { id: 'OBSIDIAN', raw: 'OBSIDIAN', ench: 'ENCHANTED_OBSIDIAN' },
];
// Raw units in one piece made by a one-ingredient craft of `from` (160 when the data has no recipe).
function craftRatio(id, from) {
  const c = craftsBy.get(id)?.find((x) => x.inputs.length === 1 && x.inputs[0].id === from);
  return c ? c.inputs[0].count / c.count : 160;
}
for (const o of ORES) {
  const enchR = craftRatio(o.ench, o.raw);
  const forms = [[o.raw, 1], [o.ench, enchR]];
  if (o.ore) forms.push([o.ore, 1]);
  if (o.block) forms.push(o.block);
  const topUnits = o.eblock ? enchR * craftRatio(o.eblock, o.ench) : enchR;
  if (o.eblock) forms.push([o.eblock, topUnits]);
  // Sold as Enchanted Block on the Bazaar or to the NPC, whichever pays more (site's 'NPC'ye sat' row).
  const routes = [];
  pushBoth(routes, o.eblock ? 'eblock' : 'ench', o.eblock || o.ench, (s) => s / topUnits);
  const best = routes.reduce((b, r) => (!b || r[1] > b[1] ? r : b), null);
  if (!best) continue;
  for (const [id, units] of forms) put(id, best[1] * units, `ORE_${o.id}`, best[0]);
}

// Coal (Mito, 2026-11-29): never sold as Enchanted Coal Block. Like the site's Coal card (COAL_CRAFTS in
// js/app.js): the best of selling Enchanted Coal or crafting it into Sulphuric Coal (Sulphuric Coal: 12 Enchanted Coal since 0.28)
// or Enchanted Lava Bucket (only crafts from Enchanted Coal, Mito; bought ingredients taken off). One Coal is worth its share of that; every
// form (Coal, Block of Coal, Enchanted Coal, Enchanted Coal Block) is its Coal units times that.
{
  const enchR = craftRatio('ENCHANTED_COAL', 'COAL');
  const CRAFTS = [
    ['ench', 'ENCHANTED_COAL', enchR, 1, []],
    ['sulphuric', 'SULPHURIC_COAL', 12 * enchR, 4, [['ENCHANTED_SULPHUR', 1]]],
    ['lava', 'ENCHANTED_LAVA_BUCKET', 320 * enchR, 1, [['ENCHANTED_IRON', 3]]],
  ];
  let best = null;
  for (const [route, product, coal, out, buy] of CRAFTS) {
    const cost = buy.reduce((t, [id, n]) => {
      const u = Array.isArray(id) ? Math.min(...id.map(marketBuy).filter((x) => x != null)) : marketBuy(id);
      return t == null || u == null || !Number.isFinite(u) ? null : t + u * n;
    }, 0);
    if (cost == null) continue;
    const routes = [];
    pushBoth(routes, route, product, (sale) => (sale * out - cost) / coal);
    for (const r of routes) if (!best || r[1] > best[1]) best = r;
  }
  if (best) {
    const forms = [['COAL', 1], ['COAL_BLOCK', 9], ['ENCHANTED_COAL', enchR], ['ENCHANTED_COAL_BLOCK', enchR * craftRatio('ENCHANTED_COAL_BLOCK', 'ENCHANTED_COAL')]];
    for (const [id, units] of forms) put(id, best[1] * units, 'ORE_COAL', best[0]);
  }
}

// Gemstones: one Rough is worth its share of the best of Fine or Flawless (Rough and Flawed are
// crafted up, like the site's "en kârlı"); Flawless held is sold as it is.
const gemTypes = Object.keys(market.bz).map((id) => id.match(/^ROUGH_([A-Z]+)_GEM$/)?.[1]).filter(Boolean);
for (const t of gemTypes) {
  const fine = bestSale(`FINE_${t}_GEM`), flawless = bestSale(`FLAWLESS_${t}_GEM`);
  const perRough = Math.max(fine == null ? -Infinity : fine / 6400, flawless == null ? -Infinity : flawless / 512000);
  if (!Number.isFinite(perRough)) continue;
  // Equal (e.g. both at NPC price): Flawless, like the site (Mito, 2026-12-04).
  const route = flawless != null && (fine == null || flawless >= fine * 80 * (1 - 1e-9)) ? 'flawless' : 'fine';
  const fam = `GEM_${t}`;
  put(`ROUGH_${t}_GEM`, perRough, fam, route);
  put(`FLAWED_${t}_GEM`, perRough * 80, fam, route);
  put(`FINE_${t}_GEM`, perRough * 6400, fam, route);
  put(`FLAWLESS_${t}_GEM`, flawless, fam, 'sell');
}

// For the mod's Gemstones Sack guide (what to craft up to and where to sell, like the site's
// 'Elimdeki gemstone'lar'): per gem type, the net sale of one Fine and one Flawless, and whether
// the NPC pays more than the Bazaar.
const gems = {};
for (const t of gemTypes) {
  const g = {};
  for (const tier of ['FINE', 'FLAWLESS']) {
    const id = `${tier}_${t}_GEM`, m = marketSell(id), n = npcSell(id);
    const npc = n != null && (m == null || n > m);
    const v = npc ? n : m;
    if (v != null && Number.isFinite(v)) g[tier.toLowerCase()] = { v: Math.round(v * 100) / 100, ...(npc ? { npc: true } : {}) };
  }
  if (Object.keys(g).length) gems[t] = g;
}

// ---------- the mod's sell plan (/kazanc satis, Mito 2027-01-01) ----------
// What to do with what is in the sacks, by the same routes as above and as the site's cards: each material's ways
// to the sale, as steps from its raw form up. The mod picks the best one for the amount held, since a way that needs
// more than is held makes nothing (like metalRoutes with its floor()).
// sell.mats: { fam, raw: { id: raw units }, routes: [{ r, v, npc?, steps: [[id, pieces of the step before, made, forge?, buy]] }] }
//   v = net coins for one of the last step's product (no steps: for one raw); buy = [[id, count, unit price]] per craft.
//   r 'perfect' = Plates that go into a Perfect Plate; worked out with sell.perfect from both metals' Plates.
// Every v is after the default Bazaar tax (sell.tax); the mod puts the player's own tax from the site in its place,
// but not on what goes to the NPC (npc) or the Auction House (ah).
const sell = { tax: BZ_TAX, mats: [] };
const ahFlag = (id) => (market.bz[id] ? {} : { ah: true });
const cost = (r, skip) => r.inputs.filter((i) => i.id !== skip).map((i) => [i.id, i.count, marketBuy(i.id)]);
const sellBoth = (r, id, steps) => [[marketSell(id), false], [npcSell(id), true]]
  .filter(([v]) => v != null && steps.every((s) => (s[4] || []).every((b) => b[2] != null)))
  .map(([v, npc]) => ({ r, v: Math.round(v * 100) / 100, ...(npc ? { npc: true } : ahFlag(id)), steps }));
for (const m of MINE) {
  if (m.simple) { sell.mats.push({ fam: m.id, raw: { [m.raw]: 1 }, routes: sellBoth('sell', m.raw, []) }); continue; }
  const ench = [m.ench, enchRatio(m), 1];
  const routes = [];
  if (!m.noSell) routes.push(...sellBoth('raw', m.raw, []), ...sellBoth('ench', m.ench, [ench]));
  const forge = (id, from) => {
    const r = forgeRecipe(id), per = r?.inputs.find((i) => i.id === from)?.count;
    return per ? [id, per, r.count || 1, true, cost(r, from)] : null;
  };
  const key = m.key && forge(m.key, m.ench);
  if (key) routes.push(...sellBoth('key', m.key, [ench, key]));
  const up = m.craftUp && craftsBy.get(m.craftUp)?.find((x) => x.inputs.length === 1 && x.inputs[0].id === m.ench);
  if (up) routes.push(...sellBoth('craft', m.craftUp, [ench, [m.craftUp, up.inputs[0].count, up.count]]));
  const ref = m.refined && forge(m.refined, m.ench);
  if (ref) routes.push(...sellBoth('refined', m.refined, [ench, ref]));
  const plate = ref && m.plate && forge(m.plate, m.refined);
  if (plate) routes.push(...sellBoth('plate', m.plate, [ench, ref, plate]), ...sellBoth('perfect', m.plate, [ench, ref, plate]).filter((x) => !x.npc));
  // Glacite: always the Amalgamation when it has a price (preferRefined above).
  const only = m.preferRefined && routes.some((x) => x.r === 'refined') ? routes.filter((x) => x.r === 'refined') : routes;
  sell.mats.push({ fam: m.id, raw: { [m.raw]: 1 }, routes: only });
}
{
  const r = forgeRecipe('PERFECT_PLATE'), plates = MINE.filter((m) => m.plate && r?.inputs.some((i) => i.id === m.plate));
  const v = marketSell('PERFECT_PLATE');
  const buy = r?.inputs.filter((i) => !plates.some((m) => m.plate === i.id)).map((i) => [i.id, i.count, marketBuy(i.id)]) || [];
  if (plates.length === 2 && v != null && buy.every((b) => b[2] != null)) {
    sell.perfect = { id: 'PERFECT_PLATE', v: v * (r.count || 1), buy, plates: Object.fromEntries(plates.map((m) => [m.id, [m.plate, marketBuy(m.plate)]])) };
  }
}
for (const o of ORES) {
  const ench = [o.ench, craftRatio(o.ench, o.raw), 1];
  const steps = o.eblock ? [ench, [o.eblock, craftRatio(o.eblock, o.ench), 1]] : [ench];
  sell.mats.push({ fam: `ORE_${o.id}`, raw: { [o.raw]: 1, ...(o.block ? { [o.block[0]]: o.block[1] } : {}) }, routes: sellBoth(o.eblock ? 'eblock' : 'ench', steps.at(-1)[0], steps) });
}
{
  const ench = ['ENCHANTED_COAL', craftRatio('ENCHANTED_COAL', 'COAL'), 1];
  sell.mats.push({ fam: 'ORE_COAL', raw: { COAL: 1, COAL_BLOCK: 9 }, routes: [
    ...sellBoth('ench', 'ENCHANTED_COAL', [ench]),
    ...sellBoth('sulphuric', 'SULPHURIC_COAL', [ench, ['SULPHURIC_COAL', 12, 4, false, [['ENCHANTED_SULPHUR', 1, marketBuy('ENCHANTED_SULPHUR')]]]]),
    ...sellBoth('lava', 'ENCHANTED_LAVA_BUCKET', [ench, ['ENCHANTED_LAVA_BUCKET', 320, 1, false, [['ENCHANTED_IRON', 3, marketBuy('ENCHANTED_IRON')]]]]),
  ] });
}
sell.mats = sell.mats.filter((m) => m.routes.length);

// The rest of the site's 'Seçtiklerimin toplamı' (Mito, 2027-01-01: the mod's sell screen counts the same things).
const round2 = (v) => Math.round(v * 100) / 100;
// Crafted forms already held are sold as they are (craftedCalc in js/app.js): family -> [{ id, v }].
sell.held = {};
for (const m of MINE) {
  const list = [m.refined, m.plate, m.key, m.craftUp].filter(Boolean).map((id) => ({ id, v: marketSell(id) })).filter((x) => x.v != null);
  if (list.length) sell.held[m.id] = list.map((x) => ({ id: x.id, v: round2(x.v), ...ahFlag(x.id) }));
}
// What is in the forge (isMineForge): id -> one finished job.
sell.forge = {};
for (const r of recipes) {
  const ours = /^PERFECT_[A-Z]+_GEM$/.test(r.id) || ['PERFECT_PLATE', 'SKELETON_KEY'].includes(r.id) || MINE.some((m) => [m.refined, m.plate, m.key].includes(r.id));
  const v = ours ? marketSell(r.id) : null;
  if (v != null) sell.forge[r.id] = { v: round2(v * (r.count || 1)), ...ahFlag(r.id) };
}
// Ways to sell an item (itemRoutes): as it is, to the NPC, or through a product of SELL_VIA: k pieces make `out` of
// product p for `cost` coins of other ingredients. off = hardly trades, so never chosen by itself.
const THIN_VOLUME = 1000, THIN_ORDERS = 5; // site defaults (thinVolume, thinOrders)
const thin = (id) => { const b = market.bz[id]; return !!b && ((b[2] ?? 0) < THIN_VOLUME || (b[4] != null && b[4] < THIN_ORDERS)); };
function itemWays(id) {
  const ways = [], m = marketSell(id), npc = npcSell(id);
  if (m != null) ways.push({ v: round2(m), ...ahFlag(id) });
  if (npc != null) ways.push({ v: npc, npc: true });
  for (const p of SELL_VIA[id] || []) {
    const pm = marketSell(p), pn = npcSell(p), toNpc = pn != null && (pm == null || pn > pm), v = toNpc ? pn : pm;
    if (v == null) continue;
    const forge = forgeRecipe(p);
    let best = null;
    for (const c of forge ? [forge] : craftsBy.get(p) || []) {
      const k = c.inputs.reduce((t, i) => t + (i.id === id ? i.count : 0), 0);
      const buy = c.inputs.filter((i) => i.id !== id).map((i) => [i.count, i.id === 'SKYBLOCK_COIN' ? 1 : marketBuy(i.id)]);
      if (!k || buy.some(([, u]) => u == null)) continue;
      const cost = buy.reduce((t, [n, u]) => t + n * u, 0), out = c.count || 1, per1 = (v * out - cost) / k;
      if (!best || per1 > best.per1) best = { per1, way: { p, k, out, v: round2(v), cost: round2(cost) } };
    }
    if (!best) continue;
    const off = toNpc ? false : market.bz[p] ? thin(p) : (market.ah[p]?.[1] ?? 0) < VIA_MIN_LISTINGS;
    ways.push({ ...best.way, ...(toNpc ? { npc: true } : ahFlag(p)), ...(forge ? { forge: true } : {}), ...(off ? { off: true } : {}) });
  }
  return ways;
}
// keep = starts unticked on the site, so it is not in the total by itself.
sell.groups = DROP_GROUPS.map((g) => ({ id: g.id, name: g.name,
  items: g.items.map(([id, , tag]) => ({ id, ...(tag ? { keep: true } : {}), ways: itemWays(id) })).filter((i) => i.ways.length) }));
// Blocks of the other islands: raw (units) -> ratio of them make one ench; ways = of ench (of raw without one), blockWays = of a held block.
sell.blocks = BLOCKS.map((b) => ({ id: b.id, raw: { [b.raw]: 1, ...(b.also || {}) },
  ...(b.ench ? { ench: b.ench, ratio: enchRatio(b) } : {}), ways: itemWays(b.ench || b.raw),
  ...(b.block ? { block: b.block, blockWays: itemWays(b.block) } : {}) })).filter((b) => b.ways.length);

// Everything else (corpse loot such as keys, enchanted books, dyes…): sold as it is.
for (const id of new Set([...Object.keys(market.bz), ...Object.keys(market.ah)])) {
  if (!items[id]) put(id, bestSale(id)); // NPC when it pays more
}

const names = { ...recipeNames, ...npcData.names };
// Names only the sell screen needs. Not in items: a name there would make the mod count the drop in a session.
sell.names = Object.fromEntries(Object.entries({ ...VG_NAMES, ...DROP_NAMES, ...Object.fromEntries(Object.entries(VIA_NAMES).map(([id, n]) => [id, `${n} (Legendary)`])) })
  .filter(([id]) => !names[id] && !id.endsWith('_CRYSTAL')));
for (const [id, it] of Object.entries(items)) if (names[id]) it.name = names[id];

fs.writeFileSync(path.join(dataDir, 'mod-values.json'), JSON.stringify({ ts: market.ts, items, gems, sell }));
console.log(`mod-values.json: ${Object.keys(items).length} items`);

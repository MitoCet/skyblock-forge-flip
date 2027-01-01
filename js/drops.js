// Drops and other-island blocks of the Mining tab: what they are and what each can be crafted into.
// Plain data, shared by js/app.js and scripts/mod-values.mjs (the mod's sell screen shows the same groups as the
// site's total, Mito 2027-01-01), so there is one list only.
const VG_DYE_ID = 'DYE_FROSTBITTEN';
const VG_NAMES = {
  [VG_DYE_ID]: 'Frostbitten Dye', DEAD_MANS_CHESTPLATE: "Dead Man's Chestplate", SHATTERED_PENDANT: 'Shattered Locket', ENCHANTMENT_ICE_COLD_1: 'Ice Cold I kitabı',
  AQUAMARINE_CRYSTAL: 'Aquamarine Crystal', CITRINE_CRYSTAL: 'Citrine Crystal', ONYX_CRYSTAL: 'Onyx Crystal',
  OPAL_CRYSTAL: 'Opal Crystal', PERIDOT_CRYSTAL: 'Peridot Crystal',
};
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
const VIA_MIN_LISTINGS = 3; // an AH product with fewer listings has no trustworthy price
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

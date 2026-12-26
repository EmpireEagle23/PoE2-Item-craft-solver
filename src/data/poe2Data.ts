import compiledJson from './poe2Compiled.json';
import {
  CraftPreset,
  CurrencyOrOmenKey,
  EssenceFamilyId,
  ItemBase,
  ItemClassInfo,
  ModGroup,
  ModPool,
  PriceCatalogEntry,
} from '../types/poe2';

interface CompiledDataset {
  version: string;
  generatedAt: string;
  classes: ItemClassInfo[];
  bases: ItemBase[];
  pools: Record<string, ModPool>;
  modGroups: Record<string, ModGroup>;
}

const DATA = compiledJson as CompiledDataset;

export const POE2_DATA_VERSION = DATA.version;
export const ITEM_CLASSES: ItemClassInfo[] = DATA.classes;
export const ITEM_BASES: ItemBase[] = DATA.bases;
export const MOD_POOLS: Record<string, ModPool> = DATA.pools;
export const MOD_GROUPS_MAP: Record<string, ModGroup> = DATA.modGroups;

export const ESSENCE_LABELS: Record<EssenceFamilyId, { name: string; focus: string }> = {
  essence_battle: { name: 'Essence of Battle / Abrasion', focus: 'Physical / Attack / Projectile' },
  essence_sorcery: { name: 'Essence of Sorcery', focus: 'Spell / Caster / Spell Skills' },
  essence_haste: { name: 'Essence of Haste', focus: 'Attack, Cast & Movement Speed' },
  essence_seeking: { name: 'Essence of Seeking', focus: 'Critical Hit Chance & Bonus' },
  essence_body: { name: 'Essence of the Body', focus: 'Maximum Life' },
  essence_mind: { name: 'Essence of the Mind / Enhancement', focus: 'Energy Shield, Defences & Mana' },
  essence_ruin: { name: 'Essence of Ruin', focus: 'Chaos Resistance & Chaos' },
  essence_insulation: { name: 'Essence of Flames / Ice / Electricity', focus: 'Elemental Resistances' },
  essence_alacrity: { name: 'Essence of the Infinite', focus: 'Attributes' },
};

export const PRICE_CATALOG: PriceCatalogEntry[] = [
  // Base tiered orbs (Conquerors of Wraeclast live baselines)
  { key: 'transmutation', name: 'Orb of Transmutation', category: 'currency', defaultExalt: 0.3, description: 'Normal -> Magic (1 mod)', poe2ScoutId: 'Orb of Transmutation' },
  { key: 'greater_transmutation', name: 'Greater Orb of Transmutation', category: 'currency', defaultExalt: 0.5, description: 'Normal -> Magic (min mod level >= 55)', poe2ScoutId: 'Greater Orb of Transmutation' },
  { key: 'perfect_transmutation', name: 'Perfect Orb of Transmutation', category: 'currency', defaultExalt: 20.2, description: 'Normal -> Magic (min mod level >= 70)', poe2ScoutId: 'Perfect Orb of Transmutation' },
  { key: 'augmentation', name: 'Orb of Augmentation', category: 'currency', defaultExalt: 0.3, description: 'Adds 2nd mod to Magic item', poe2ScoutId: 'Orb of Augmentation' },
  { key: 'greater_augmentation', name: 'Greater Orb of Augmentation', category: 'currency', defaultExalt: 0.5, description: 'Adds 2nd Magic mod (min mod level >= 55)', poe2ScoutId: 'Greater Orb of Augmentation' },
  { key: 'perfect_augmentation', name: 'Perfect Orb of Augmentation', category: 'currency', defaultExalt: 69.3, description: 'Adds 2nd Magic mod (min mod level >= 70)', poe2ScoutId: 'Perfect Orb of Augmentation' },
  { key: 'alchemy', name: 'Orb of Alchemy', category: 'currency', defaultExalt: 1.4, description: 'Upgrades Normal/Magic to Rare (4 mods)', poe2ScoutId: 'Orb of Alchemy' },
  { key: 'regal', name: 'Regal Orb', category: 'currency', defaultExalt: 1.1, description: 'Upgrades Magic to Rare (+1 mod)', poe2ScoutId: 'Regal Orb' },
  { key: 'greater_regal', name: 'Greater Regal Orb', category: 'currency', defaultExalt: 2.6, description: 'Magic -> Rare (+1 mod, min level >= 55)', poe2ScoutId: 'Greater Regal Orb' },
  { key: 'perfect_regal', name: 'Perfect Regal Orb', category: 'currency', defaultExalt: 20.2, description: 'Magic -> Rare (+1 mod, min level >= 70)', poe2ScoutId: 'Perfect Regal Orb' },
  { key: 'exalted', name: 'Exalted Orb', category: 'currency', defaultExalt: 1.0, description: 'Base pricing unit; adds 1 mod to Rare', poe2ScoutId: 'Exalted Orb' },
  { key: 'greater_exalted', name: 'Greater Exalted Orb', category: 'currency', defaultExalt: 5.4, description: 'Adds 1 mod with minimum mod level >= 55', poe2ScoutId: 'Greater Exalted Orb' },
  { key: 'perfect_exalted', name: 'Perfect Exalted Orb', category: 'currency', defaultExalt: 702, description: 'Adds 1 mod with minimum mod level >= 70', poe2ScoutId: 'Perfect Exalted Orb' },
  { key: 'chaos', name: 'Chaos Orb', category: 'currency', defaultExalt: 14.2, description: 'Removes 1 random mod and adds 1 new mod', poe2ScoutId: 'Chaos Orb' },
  { key: 'greater_chaos', name: 'Greater Chaos Orb', category: 'currency', defaultExalt: 41.8, description: 'Removes 1 mod and adds 1 mod (min level >= 55)', poe2ScoutId: 'Greater Chaos Orb' },
  { key: 'perfect_chaos', name: 'Perfect Chaos Orb', category: 'currency', defaultExalt: 723, description: 'Removes 1 mod and adds 1 mod (min level >= 70)', poe2ScoutId: 'Perfect Chaos Orb' },
  { key: 'annulment', name: 'Orb of Annulment', category: 'currency', defaultExalt: 126.5, description: 'Removes 1 random non-fractured mod', poe2ScoutId: 'Orb of Annulment' },
  { key: 'fracturing', name: 'Fracturing Orb', category: 'currency', defaultExalt: 951, description: 'Locks 1 random mod on a 4+ mod Rare permanently', poe2ScoutId: 'Fracturing Orb' },
  { key: 'divine', name: 'Divine Orb', category: 'currency', defaultExalt: 365, description: 'Rerolls mod numeric values within tier', poe2ScoutId: 'Divine Orb' },
  { key: 'blessed', name: 'Blessed Orb', category: 'currency', defaultExalt: 3, description: 'Rerolls numeric values of implicit modifiers' },
  { key: 'sacred', name: 'Sacred Orb', category: 'currency', defaultExalt: 8, description: 'Randomises base defence percentile on armour' },
  { key: 'hinekora_lock', name: "Hinekora's Lock", category: 'currency', defaultExalt: 150935, description: 'Foresees the result of the next currency item', poe2ScoutId: "Hinekora's Lock" },

  // Essences & Alloys
  { key: 'greater_essence', name: 'Greater Essence', category: 'essence', defaultExalt: 3.0, description: 'Magic -> Rare with guaranteed target mod', poe2ScoutId: 'Greater Essence' },
  { key: 'perfect_essence', name: 'Perfect Essence', category: 'essence', defaultExalt: 10.0, description: 'Replaces 1 mod on Rare with guaranteed high-tier mod', poe2ScoutId: 'Perfect Essence' },
  { key: 'essence_breach', name: 'Essence of the Breach', category: 'essence', defaultExalt: 52.3, description: 'Replaces 1 mod on Rare with a guaranteed Fractured mod', poe2ScoutId: 'Essence of the Breach' },
  { key: 'verisium_alloy', name: 'Verisium Alloy (Runic/Adaptive)', category: 'verisium', defaultExalt: 18.0, description: 'Replaces 1 mod on Rare with guaranteed Alloy mod (works with Crystallisation Omens)', poe2ScoutId: 'Runic Alloy' },

  // Verisium Fluxes & Anvil
  { key: 'blazing_flux', name: 'Blazing Flux', category: 'verisium', defaultExalt: 14.0, description: 'Converts Cold or Lightning Res on item into equivalent Fire Res' },
  { key: 'chilling_flux', name: 'Chilling Flux', category: 'verisium', defaultExalt: 14.0, description: 'Converts Fire or Lightning Res on item into equivalent Cold Res' },
  { key: 'crackling_flux', name: 'Crackling Flux', category: 'verisium', defaultExalt: 14.0, description: 'Converts Fire or Cold Res on item into equivalent Lightning Res' },
  { key: 'void_flux', name: 'Void Flux', category: 'verisium', defaultExalt: 48.0, description: 'Converts Fire, Cold, or Lightning Res on item into equivalent Chaos Res' },
  { key: 'runeforge_verisium', name: 'Verisium Runeforge (Anvil)', category: 'verisium', defaultExalt: 16.5, description: "Applies Runic Ward at Farrow's Verisium Anvil (free <= ilvl 55)", poe2ScoutId: 'Warding Starlit Ore' },

  // Forgemarks & Bloodvials (Reforging Bench)
  { key: 'forgemark', name: 'Forgemark (Crimson Iron / Hide / Gold)', category: 'forgemark', defaultExalt: 18, description: "Reforges marked mod(s) at Varric's Bench into permanent Fractured mod(s)" },
  { key: 'forgemark_greater', name: 'Greater Forgemark (ilvl 35+)', category: 'forgemark', defaultExalt: 36, description: 'Greater Forgemark blocking low-tier mods (ilvl 35+) -> Fractured' },
  { key: 'forgemark_sovereign', name: 'Sovereign Forgemark (ilvl 50+)', category: 'forgemark', defaultExalt: 85, description: 'Perfect Forgemark (Sovereign Iron / Undying Hide / Eternal Gold, ilvl 50+) -> Fractured' },
  { key: 'forgemark_upgrading', name: 'Upgrading Forgemark (Sanguar)', category: 'forgemark', defaultExalt: 140, description: 'Sanguar Resin / Thread / Oil: raises a chosen modifier by +1 Tier at Reforging Bench' },
  { key: 'bloodvial', name: 'Bloodvial (Bloodmark Suffix)', category: 'forgemark', defaultExalt: 95, description: 'Replaces a chosen Suffix on Rare with a Bloodforged suffix' },

  // Abyssal Desecration
  { key: 'desecrate_bone', name: 'Abyssal Desecration Bone', category: 'abyss', defaultExalt: 25, description: 'Preserved Jawbone/Rib/Collarbone/Cranium: 3-choice Desecrated unveil', poe2ScoutId: 'Preserved Collarbone' },

  // Catalysts & Jewel Liquids
  { key: 'catalyst', name: 'Catalyst (Jewellery Quality)', category: 'finisher', defaultExalt: 14, description: 'Adds tag-specific Quality (up to +20%) to Rings/Amulets', poe2ScoutId: 'Adaptive Catalyst' },
  { key: 'liquid_emotion', name: 'Delirium Liquid (Jewel)', category: 'finisher', defaultExalt: 15, description: 'Replaces 1 mod on Rare Jewel with guaranteed Liquid mod', poe2ScoutId: 'Liquid Despair' },
  { key: 'liquid_contempt', name: 'Potent Liquid Contempt', category: 'finisher', defaultExalt: 47.5, description: 'Replaces 1 mod on Rare Jewel with a guaranteed Fractured mod', poe2ScoutId: 'Potent Liquid Contempt' },

  // Vaal & Endgame Finishers
  { key: 'vaal', name: 'Vaal Orb', category: 'finisher', defaultExalt: 4.6, description: 'Unpredictably corrupts item (enchant, extra socket, or mod reroll)', poe2ScoutId: 'Vaal Orb' },
  { key: 'architect_orb', name: "Architect's Orb", category: 'finisher', defaultExalt: 366, description: 'Modifies a Corrupted item unpredictably or destroys it', poe2ScoutId: "Architect's Orb" },
  { key: 'vaal_infuser', name: 'Vaal Infuser (+10% Over-Quality)', category: 'finisher', defaultExalt: 25, description: 'Boosts quality past normal cap (+10%) with corruption risk', poe2ScoutId: "Vaal Armourer's Infuser" },

  // Ritual Omens
  { key: 'omen_sinistral_exalt', name: 'Omen of Sinistral Exaltation', category: 'omen', defaultExalt: 13.3, description: 'Next Exalted Orb guarantees a Prefix', poe2ScoutId: 'Omen of Sinistral Exaltation' },
  { key: 'omen_dextral_exalt', name: 'Omen of Dextral Exaltation', category: 'omen', defaultExalt: 9.4, description: 'Next Exalted Orb guarantees a Suffix', poe2ScoutId: 'Omen of Dextral Exaltation' },
  { key: 'omen_greater_exalt', name: 'Omen of Greater Exaltation', category: 'omen', defaultExalt: 4.7, description: 'Next Exalted Orb adds 2 mods instead of 1', poe2ScoutId: 'Omen of Greater Exaltation' },
  { key: 'omen_catalysing_exalt', name: 'Omen of Catalysing Exaltation', category: 'omen', defaultExalt: 24.5, description: 'Consumes Catalyst quality on Exalt to favor matching mod tags', poe2ScoutId: 'Omen of Catalysing Exaltation' },
  { key: 'omen_sinistral_coronation', name: 'Omen of Sinistral Coronation', category: 'omen', defaultExalt: 12.0, description: 'Next Regal Orb adds only a Prefix', poe2ScoutId: 'Omen of Sinistral Coronation' },
  { key: 'omen_dextral_coronation', name: 'Omen of Dextral Coronation', category: 'omen', defaultExalt: 12.0, description: 'Next Regal Orb adds only a Suffix', poe2ScoutId: 'Omen of Dextral Coronation' },
  { key: 'omen_sinistral_alchemy', name: 'Omen of Sinistral Alchemy', category: 'omen', defaultExalt: 8.0, description: 'Next Alchemy Orb grants maximum Prefixes', poe2ScoutId: 'Omen of Sinistral Alchemy' },
  { key: 'omen_dextral_alchemy', name: 'Omen of Dextral Alchemy', category: 'omen', defaultExalt: 8.0, description: 'Next Alchemy Orb grants maximum Suffixes', poe2ScoutId: 'Omen of Dextral Alchemy' },
  { key: 'omen_sinistral_annul', name: 'Omen of Sinistral Annulment', category: 'omen', defaultExalt: 1756, description: 'Next Annulment Orb only removes a Prefix', poe2ScoutId: 'Omen of Sinistral Annulment' },
  { key: 'omen_dextral_annul', name: 'Omen of Dextral Annulment', category: 'omen', defaultExalt: 1570, description: 'Next Annulment Orb only removes a Suffix', poe2ScoutId: 'Omen of Dextral Annulment' },
  { key: 'omen_greater_annul', name: 'Omen of Greater Annulment', category: 'omen', defaultExalt: 210, description: 'Next Annulment Orb removes 2 modifiers', poe2ScoutId: 'Omen of Greater Annulment' },
  { key: 'omen_sinistral_erasure', name: 'Omen of Sinistral Erasure', category: 'omen', defaultExalt: 1736, description: 'Next Chaos Orb only removes a Prefix', poe2ScoutId: 'Omen of Sinistral Erasure' },
  { key: 'omen_dextral_erasure', name: 'Omen of Dextral Erasure', category: 'omen', defaultExalt: 1545, description: 'Next Chaos Orb only removes a Suffix', poe2ScoutId: 'Omen of Dextral Erasure' },
  { key: 'omen_whittling', name: 'Omen of Whittling', category: 'omen', defaultExalt: 1317, description: 'Next Chaos Orb removes the lowest-ilvl modifier', poe2ScoutId: 'Omen of Whittling' },
  { key: 'omen_sinistral_crystallisation', name: 'Omen of Sinistral Crystallisation', category: 'omen', defaultExalt: 57.5, description: 'Next Alloy, Perfect or Corrupted Essence only removes a Prefix', poe2ScoutId: 'Omen of Sinistral Crystallisation' },
  { key: 'omen_dextral_crystallisation', name: 'Omen of Dextral Crystallisation', category: 'omen', defaultExalt: 68.9, description: 'Next Alloy, Perfect or Corrupted Essence only removes a Suffix', poe2ScoutId: 'Omen of Dextral Crystallisation' },
  { key: 'omen_sinistral_necromancy', name: 'Omen of Sinistral Necromancy', category: 'omen', defaultExalt: 157, description: 'Next Desecration attempt adds only a Prefix', poe2ScoutId: 'Omen of Sinistral Necromancy' },
  { key: 'omen_dextral_necromancy', name: 'Omen of Dextral Necromancy', category: 'omen', defaultExalt: 58.9, description: 'Next Desecration attempt adds only a Suffix', poe2ScoutId: 'Omen of Dextral Necromancy' },
  { key: 'omen_abyssal_echoes', name: 'Omen of Abyssal Echoes', category: 'omen', defaultExalt: 875, description: 'Lets you reroll Desecrated unveil choices once', poe2ScoutId: 'Omen of Abyssal Echoes' },
  { key: 'omen_light', name: 'Omen of Light', category: 'omen', defaultExalt: 5209, description: 'Next Annulment Orb removes ONLY Desecrated modifiers', poe2ScoutId: 'Omen of Light' },
  { key: 'omen_blessed', name: 'Omen of the Blessed', category: 'omen', defaultExalt: 53.4, description: 'Next Divine Orb only rerolls Implicit modifiers', poe2ScoutId: 'Omen of the Blessed' },
  { key: 'omen_sanctification', name: 'Omen of Sanctification', category: 'omen', defaultExalt: 193.5, description: 'Next Divine Orb on a Rare item Sanctifies it', poe2ScoutId: 'Omen of Sanctification' },
  { key: 'omen_corruption', name: 'Omen of Corruption', category: 'omen', defaultExalt: 22, description: 'Next Vaal Orb will always result in a change', poe2ScoutId: 'Omen of Corruption' },
];

export const DEFAULT_PRICES_EXALT: Record<CurrencyOrOmenKey, number> = PRICE_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = item.defaultExalt;
    return acc;
  },
  {} as Record<CurrencyOrOmenKey, number>
);

export const CRAFT_PRESETS: CraftPreset[] = [
  {
    id: 'spell_wand_gg',
    name: '+5 Spell Dueling Wand',
    subtitle: '+Lvl Spell Skills, T1 % Spell Dmg, T1 Cast Speed, T1-2 Spell Crit',
    baseId: 'weapons_onehandweapons_wands_fourwand13',
    ilvl: 82,
    estimatedBuyPriceExalt: 5400,
    targets: [
      { groupId: 'g157', minTier: 1 },
      { groupId: 'g155', minTier: 1 },
      { groupId: 'g163', minTier: 1 },
      { groupId: 'g164', minTier: 2 },
    ],
  },
  {
    id: 'gemini_phys_bow',
    name: 'Endgame Phys +Proj Gemini Bow',
    subtitle: 'T1-2 % Phys, T1 Flat Phys, +Lvl Projectile Skills, T1-2 Attack Speed',
    baseId: 'weapons_twohandweapons_bows_fourbow6endgame',
    ilvl: 82,
    estimatedBuyPriceExalt: 7200,
    targets: [
      { groupId: 'g4', minTier: 2 },
      { groupId: 'g0', minTier: 1 },
      { groupId: 'g10', minTier: 1 },
      { groupId: 'g16', minTier: 2 },
    ],
  },
  {
    id: 'boots_ms_tri_res',
    name: '35% MS Triple-ES Sekhema Sandals',
    subtitle: 'T1 Move Speed, T1-2 Flat ES, T1-2 % ES, T1-2 Chaos Res, T1-2 Fire Res',
    baseId: 'armours_boots_fourbootsint6endgame',
    ilvl: 82,
    estimatedBuyPriceExalt: 2900,
    targets: [
      { groupId: 'g406', minTier: 1 },
      { groupId: 'g402', minTier: 2 },
      { groupId: 'g242', minTier: 2 },
      { groupId: 'g249', minTier: 2 },
      { groupId: 'g246', minTier: 2 },
    ],
  },
  {
    id: 'spirit_es_chest',
    name: 'Spirit + Triple ES Feathered Raiment',
    subtitle: 'T1 Spirit, T1 Flat ES, T1 % ES, T1-2 Chaos Res',
    baseId: 'armours_bodyarmours_fourbodyint10endgame',
    ilvl: 82,
    estimatedBuyPriceExalt: 3800,
    targets: [
      { groupId: 'g322', minTier: 1 },
      { groupId: 'g334', minTier: 1 },
      { groupId: 'g335', minTier: 1 },
      { groupId: 'g249', minTier: 2 },
    ],
  },
  {
    id: 'solar_spirit_amulet',
    name: '+3 Spell & Spirit Solar Amulet',
    subtitle: '+Lvl Spell Skills, T1 Spirit, T1-2 Max ES, T1-2 Cast Speed',
    baseId: 'amulets_fouramulet9',
    ilvl: 82,
    estimatedBuyPriceExalt: 4900,
    targets: [
      { groupId: 'g433', minTier: 1 },
      { groupId: 'g430', minTier: 1 },
      { groupId: 'g425', minTier: 2 },
      { groupId: 'g443', minTier: 2 },
    ],
  },
];

export function getModGroupsForBase(base: ItemBase): ModGroup[] {
  const pool = MOD_POOLS[base.poolId];
  if (!pool) return [];
  const ids = [...pool.prefixGroupIds, ...pool.suffixGroupIds];
  return ids.map((id) => MOD_GROUPS_MAP[id]).filter(Boolean);
}

export function getModGroupById(groupId: string): ModGroup | undefined {
  return MOD_GROUPS_MAP[groupId];
}

export function getMaxAffixesPerSide(base: ItemBase): number {
  return base.itemClass === 'Jewels' ? 2 : 3;
}

export function rollTierStatText(tierText: string, rollRatio = 0.5): string {
  return tierText.replace(/\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)/g, (_, a, b) => {
    const min = parseFloat(a);
    const max = parseFloat(b);
    const isFloat = a.includes('.') || b.includes('.');
    const val = min + (max - min) * rollRatio;
    return isFloat ? val.toFixed(1) : String(Math.round(val));
  });
}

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
  { key: 'transmutation', name: 'Orb of Transmutation', category: 'currency', defaultExalt: 0.05, description: 'Upgrades Normal to Magic (1 mod)', poe2ScoutId: 'Orb of Transmutation' },
  { key: 'augmentation', name: 'Orb of Augmentation', category: 'currency', defaultExalt: 0.05, description: 'Adds 2nd mod to Magic item', poe2ScoutId: 'Orb of Augmentation' },
  { key: 'alchemy', name: 'Orb of Alchemy', category: 'currency', defaultExalt: 1.5, description: 'Upgrades Normal to Rare (4 mods)', poe2ScoutId: 'Orb of Alchemy' },
  { key: 'regal', name: 'Regal Orb', category: 'currency', defaultExalt: 1.0, description: 'Upgrades Magic to Rare (+1 mod)', poe2ScoutId: 'Regal Orb' },
  { key: 'exalted', name: 'Exalted Orb', category: 'currency', defaultExalt: 1.0, description: 'Base pricing unit; adds 1 mod to Rare', poe2ScoutId: 'Exalted Orb' },
  { key: 'greater_exalted', name: 'Greater Exalted Orb', category: 'currency', defaultExalt: 15, description: 'Adds 1 mod with minimum mod level >= 55', poe2ScoutId: 'Greater Exalted Orb' },
  { key: 'perfect_exalted', name: 'Perfect Exalted Orb', category: 'currency', defaultExalt: 430, description: 'Adds 1 mod with minimum mod level >= 70 (high-tier focus)', poe2ScoutId: 'Perfect Exalted Orb' },
  { key: 'chaos', name: 'Chaos Orb', category: 'currency', defaultExalt: 12, description: 'Removes 1 random mod and adds 1 new mod', poe2ScoutId: 'Chaos Orb' },
  { key: 'greater_chaos', name: 'Greater Chaos Orb', category: 'currency', defaultExalt: 33, description: 'Removes 1 mod and adds 1 mod (min mod level >= 55)', poe2ScoutId: 'Greater Chaos Orb' },
  { key: 'perfect_chaos', name: 'Perfect Chaos Orb', category: 'currency', defaultExalt: 398, description: 'Removes 1 mod and adds 1 mod (min mod level >= 70)', poe2ScoutId: 'Perfect Chaos Orb' },
  { key: 'annulment', name: 'Orb of Annulment', category: 'currency', defaultExalt: 49, description: 'Removes 1 random non-fractured mod', poe2ScoutId: 'Orb of Annulment' },
  { key: 'fracturing', name: 'Fracturing Orb', category: 'currency', defaultExalt: 484, description: 'Locks 1 random mod on a 4+ mod Rare permanently', poe2ScoutId: 'Fracturing Orb' },
  { key: 'forgemark', name: 'Forgemark (Iron / Hide / Gold)', category: 'special', defaultExalt: 32, description: "Reforges marked unwanted mod(s) at Varric's Bench into permanent Fractured mod(s)", poe2ScoutId: 'Forgemark' },
  { key: 'forgemark_sovereign', name: 'Sovereign Forgemark (ilvl 50+)', category: 'special', defaultExalt: 78, description: 'High-tier Forgemark blocking low-level tiers (ilvl 50+) and Fracturing the result', poe2ScoutId: 'Sovereign Iron' },
  { key: 'runeforge_verisium', name: 'Verisium Runeforge (Anvil)', category: 'special', defaultExalt: 14, description: "Applies Runic Ward at Farrow's Verisium Anvil (free <= ilvl 55; trades defense >= 56)", poe2ScoutId: 'Runic Alloy' },
  { key: 'divine', name: 'Divine Orb', category: 'currency', defaultExalt: 259, description: 'Rerolls mod numeric values within tier', poe2ScoutId: 'Divine Orb' },
  { key: 'greater_essence', name: 'Greater Essence', category: 'essence', defaultExalt: 8, description: 'Deterministic Normal/Magic -> Magic/Rare with target mod', poe2ScoutId: 'Greater Essence' },
  { key: 'perfect_essence', name: 'Perfect Essence', category: 'essence', defaultExalt: 65, description: 'Replaces 1 mod on Rare with guaranteed top-tier target mod', poe2ScoutId: 'Perfect Essence' },
  { key: 'desecrate_bone', name: 'Abyssal Desecration Bone', category: 'special', defaultExalt: 28, description: 'Injects 1 Desecrated unveil mod (max 1 per item)', poe2ScoutId: 'Preserved Jawbone' },
  { key: 'recombinator', name: 'Recombinator Attempt', category: 'special', defaultExalt: 18, description: 'Merges two 1-mod donor bases into a 2-mod target base', poe2ScoutId: 'Recombinator' },
  { key: 'omen_sinistral_exalt', name: 'Omen of Sinistral Exaltation', category: 'omen', defaultExalt: 26, description: 'Next Exalted Orb guarantees a Prefix', poe2ScoutId: 'Omen of Sinistral Exaltation' },
  { key: 'omen_dextral_exalt', name: 'Omen of Dextral Exaltation', category: 'omen', defaultExalt: 26, description: 'Next Exalted Orb guarantees a Suffix', poe2ScoutId: 'Omen of Dextral Exaltation' },
  { key: 'omen_greater_exalt', name: 'Omen of Greater Exaltation', category: 'omen', defaultExalt: 22, description: 'Next Exalted Orb adds 2 mods instead of 1', poe2ScoutId: 'Omen of Greater Exaltation' },
  { key: 'omen_homogenising_exalt', name: 'Omen of Homogenising Exaltation', category: 'omen', defaultExalt: 75, description: 'Next Exalt matches tags with existing mods', poe2ScoutId: 'Omen of Homogenising Exaltation' },
  { key: 'omen_sinistral_annul', name: 'Omen of Sinistral Annulment', category: 'omen', defaultExalt: 52, description: 'Next Annulment Orb only removes a Prefix', poe2ScoutId: 'Omen of Sinistral Annulment' },
  { key: 'omen_dextral_annul', name: 'Omen of Dextral Annulment', category: 'omen', defaultExalt: 52, description: 'Next Annulment Orb only removes a Suffix', poe2ScoutId: 'Omen of Dextral Annulment' },
  { key: 'omen_sinistral_erasure', name: 'Omen of Sinistral Erasure', category: 'omen', defaultExalt: 46, description: 'Next Chaos Orb only removes a Prefix', poe2ScoutId: 'Omen of Sinistral Erasure' },
  { key: 'omen_dextral_erasure', name: 'Omen of Dextral Erasure', category: 'omen', defaultExalt: 46, description: 'Next Chaos Orb only removes a Suffix', poe2ScoutId: 'Omen of Dextral Erasure' },
  { key: 'omen_whittling', name: 'Omen of Whittling', category: 'omen', defaultExalt: 110, description: 'Next Chaos Orb removes the lowest-ilvl modifier', poe2ScoutId: 'Omen of Whittling' },
  { key: 'omen_sinistral_crystallisation', name: 'Omen of Sinistral Crystallisation', category: 'omen', defaultExalt: 54, description: 'Next Perfect Essence only removes a Prefix', poe2ScoutId: 'Omen of Sinistral Crystallisation' },
  { key: 'omen_dextral_crystallisation', name: 'Omen of Dextral Crystallisation', category: 'omen', defaultExalt: 54, description: 'Next Perfect Essence only removes a Suffix', poe2ScoutId: 'Omen of Dextral Crystallisation' },
  { key: 'omen_light', name: 'Omen of Light', category: 'omen', defaultExalt: 42, description: 'Cleanly strips a missed Desecrated mod without touching other mods', poe2ScoutId: 'Omen of Light' },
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

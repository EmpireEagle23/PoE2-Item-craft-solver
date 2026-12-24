export type ModSide = 'prefix' | 'suffix';

export type Rarity = 'normal' | 'magic' | 'rare';

export type ModTag =
  | 'physical'
  | 'elemental'
  | 'fire'
  | 'cold'
  | 'lightning'
  | 'chaos'
  | 'caster'
  | 'attack'
  | 'speed'
  | 'crit'
  | 'life'
  | 'defences'
  | 'mana'
  | 'attribute'
  | 'resistance'
  | 'gem'
  | 'spirit'
  | 'movement';

export interface ModTier {
  tier: number; // 1 is highest (T1)
  name: string;
  ilvlReq: number;
  weight: number;
  text: string;
}

export type EssenceFamilyId =
  | 'essence_seeking'
  | 'essence_battle'
  | 'essence_sorcery'
  | 'essence_haste'
  | 'essence_body'
  | 'essence_mind'
  | 'essence_ruin'
  | 'essence_insulation'
  | 'essence_alacrity';

export interface ModGroup {
  id: string;
  familyKey: string;
  label: string;
  shortLabel: string;
  side: ModSide;
  tags: ModTag[];
  essenceFamily?: EssenceFamilyId;
  greaterEssenceTier?: number;
  perfectEssenceTier?: number;
  desecratedAvailable?: boolean;
  desecratedWeight?: number;
  desecratedExclusive?: boolean;
  tiers: ModTier[];
}

export interface ItemClassInfo {
  id: string;
  label: string;
  group: string;
  baseCount: number;
}

export interface ItemBase {
  id: string;
  name: string;
  itemClass: string;
  classGroup: string;
  poolId: string;
  dropLevel: number;
  defaultIlvl: number;
  defaultBaseCostExalt: number;
  implicit?: string;
  statsSummary?: string;
}

export interface ModPool {
  id: string;
  itemClass: string;
  prefixGroupIds: string[];
  suffixGroupIds: string[];
}

export interface TargetModSpec {
  groupId: string;
  /** Acceptable tiers: 1 means T1 only, 2 means T1-T2, 3 means T1-T3 */
  minTier: number;
}

export interface CraftPreset {
  id: string;
  name: string;
  subtitle: string;
  baseId: string;
  ilvl: number;
  targets: TargetModSpec[];
  estimatedBuyPriceExalt: number;
}

export type CurrencyOrOmenKey =
  | 'transmutation'
  | 'augmentation'
  | 'alchemy'
  | 'regal'
  | 'exalted'
  | 'greater_exalted'
  | 'perfect_exalted'
  | 'chaos'
  | 'greater_chaos'
  | 'perfect_chaos'
  | 'annulment'
  | 'fracturing'
  | 'forgemark'
  | 'forgemark_sovereign'
  | 'runeforge_verisium'
  | 'divine'
  | 'desecrate_bone'
  | 'recombinator'
  | 'greater_essence'
  | 'perfect_essence'
  | 'omen_sinistral_exalt'
  | 'omen_dextral_exalt'
  | 'omen_greater_exalt'
  | 'omen_homogenising_exalt'
  | 'omen_sinistral_annul'
  | 'omen_dextral_annul'
  | 'omen_sinistral_erasure'
  | 'omen_dextral_erasure'
  | 'omen_whittling'
  | 'omen_sinistral_crystallisation'
  | 'omen_dextral_crystallisation'
  | 'omen_light';

export interface PriceCatalogEntry {
  key: CurrencyOrOmenKey;
  name: string;
  category: 'currency' | 'essence' | 'omen' | 'special';
  defaultExalt: number;
  description: string;
  poe2ScoutId?: string;
}

export interface MarketPrices {
  league: string;
  divineToExalt: number;
  pricesExalt: Record<CurrencyOrOmenKey, number>;
  baseCostExalt: number;
  source: 'default' | 'poe2scout' | 'custom';
  lastSyncedAt?: string;
  syncNote?: string;
}

export type SolverMode = 'optimal' | 'deterministic';

export interface InitialCraftState {
  rarity: Rarity;
  prefixes: RolledMod[];
  suffixes: RolledMod[];
  hasEssenceMod: boolean;
  hasDesecratedMod: boolean;
  runeforged?: boolean;
  label?: string;
}

export interface ActionBranch {
  label: string;
  probability: number;
  nextStepTitle?: string;
  outcomeType: 'advance' | 'complete' | 'neutral' | 'recover' | 'reset';
}

export interface CraftPlanStep {
  id: string;
  stepNumber: number;
  stateLabel: string;
  title: string;
  actionSummary: string;
  currencyKey: CurrencyOrOmenKey;
  omenKeys: CurrencyOrOmenKey[];
  isDeterministic: boolean;
  hitProbability: number;
  expectedAttempts: number;
  costPerAttemptExalt: number;
  expectedStepCostExalt: number;
  rationale: string;
  branches: ActionBranch[];
}

export interface MonteCarloSummary {
  runs: number;
  meanExalt: number;
  medianExalt: number;
  p25Exalt: number;
  p75Exalt: number;
  p90Exalt: number;
  minExalt: number;
  maxExalt: number;
  successRate: number;
  histogram: { bucketLabel: string; count: number; min: number; max: number }[];
}

export interface CraftPlan {
  mode: SolverMode;
  expectedCostExalt: number;
  expectedCostDivine: number;
  guaranteedStepsCount: number;
  totalStepsCount: number;
  deterministicScore: number; // 0-100
  steps: CraftPlanStep[];
  monteCarlo: MonteCarloSummary;
  verdict: string;
  solverNotes: string[];
  computeTimeMs: number;
  startedFromCustomItem?: boolean;
}

export interface RolledMod {
  id?: string;
  groupId: string;
  label: string;
  side: ModSide;
  tier: number;
  tierName: string;
  ilvlReq: number;
  statText: string;
  tags: ModTag[];
  fractured?: boolean;
  essenceMod?: boolean;
  desecrated?: boolean;
  forgemarked?: boolean;
  isTargetHit?: boolean;
}

export interface CraftLogEntry {
  id: string;
  step: number;
  action: string;
  costExalt: number;
  outcome: string;
  kind: 'hit' | 'miss' | 'lock' | 'reset' | 'info';
}

export interface SimulatedItem {
  baseId: string;
  name: string;
  itemClass: string;
  rarity: Rarity;
  ilvl: number;
  implicit?: string;
  statsSummary?: string;
  prefixes: RolledMod[];
  suffixes: RolledMod[];
  hasEssenceMod: boolean;
  hasDesecratedMod: boolean;
  runeforged?: boolean;
  runicWardText?: string;
  totalSpentExalt: number;
  log: CraftLogEntry[];
}

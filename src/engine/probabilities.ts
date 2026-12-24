import {
  getMaxAffixesPerSide,
  getModGroupById,
  getModGroupsForBase,
} from '../data/poe2Data';
import { ItemBase, ModGroup, ModSide, ModTag, TargetModSpec } from '../types/poe2';

export interface CompiledTarget {
  index: number;
  group: ModGroup;
  spec: TargetModSpec;
  side: ModSide;
  acceptableWeight: number;
  totalGroupWeight: number;
  isReachableAtIlvl: boolean;
  canGreaterEssence: boolean;
  canPerfectEssence: boolean;
  canDesecrate: boolean;
  desecrateHitProb: number;
  lowestAcceptableIlvl: number;
}

export interface CompiledPool {
  base: ItemBase;
  ilvl: number;
  maxPerSide: number;
  targets: CompiledTarget[];
  prefixTargets: CompiledTarget[];
  suffixTargets: CompiledTarget[];
  targetPrefixCount: number;
  targetSuffixCount: number;
  fullTargetMask: number;
  totalPrefixPoolWeight: number;
  totalSuffixPoolWeight: number;
  allBaseGroups: ModGroup[];
  regularBaseGroups: ModGroup[];
}

export function compileModPool(
  base: ItemBase,
  ilvl: number,
  targetSpecs: TargetModSpec[]
): CompiledPool {
  const allBaseGroups = getModGroupsForBase(base);
  const regularBaseGroups = allBaseGroups.filter((g) => !g.desecratedExclusive);
  const maxPerSide = getMaxAffixesPerSide(base);

  let totalPrefixPoolWeight = 0;
  let totalSuffixPoolWeight = 0;

  for (const g of regularBaseGroups) {
    const validTiers = g.tiers.filter((t) => t.ilvlReq <= ilvl);
    const w = validTiers.reduce((s, t) => s + t.weight, 0);
    if (g.side === 'prefix') totalPrefixPoolWeight += w;
    else totalSuffixPoolWeight += w;
  }

  // Fallback safety floor
  totalPrefixPoolWeight = Math.max(300, totalPrefixPoolWeight);
  totalSuffixPoolWeight = Math.max(300, totalSuffixPoolWeight);

  // Desecrated pool weight for this base
  const desecrateGroups = allBaseGroups.filter((g) => g.desecratedAvailable);
  const desecrateTotalWeight = Math.max(
    800,
    desecrateGroups.reduce((s, g) => s + (g.desecratedWeight ?? 340), 0)
  );

  const targets: CompiledTarget[] = targetSpecs
    .map((spec, index) => {
      const group =
        allBaseGroups.find((g) => g.id === spec.groupId) ??
        getModGroupById(spec.groupId);
      if (!group) return null;

      const validTiers = group.tiers.filter((t) => t.ilvlReq <= ilvl);
      const acceptableTiers = validTiers.filter((t) => t.tier <= spec.minTier);
      const acceptableWeight = acceptableTiers.reduce((s, t) => s + t.weight, 0);
      const totalGroupWeight = validTiers.reduce((s, t) => s + t.weight, 0);

      const canGreaterEssence = Boolean(
        group.essenceFamily &&
          group.greaterEssenceTier !== undefined &&
          group.greaterEssenceTier <= spec.minTier
      );
      const canPerfectEssence = Boolean(
        group.essenceFamily &&
          group.perfectEssenceTier !== undefined &&
          group.perfectEssenceTier <= spec.minTier
      );

      const canDesecrate = Boolean(group.desecratedAvailable);
      let desecrateHitProb = 0;
      if (canDesecrate) {
        const w = group.desecratedWeight ?? 360;
        const p1 = Math.min(0.95, w / desecrateTotalWeight);
        const pMissAll3 =
          (1 - p1) *
          (1 - Math.min(0.95, w / Math.max(1, desecrateTotalWeight - 360))) *
          (1 - Math.min(0.95, w / Math.max(1, desecrateTotalWeight - 720)));
        desecrateHitProb = Math.max(0.05, Math.min(0.95, 1 - pMissAll3));
      }

      const allMatchingTiers = group.tiers.filter((t) => t.tier <= spec.minTier);
      const lowestAcceptableIlvl =
        allMatchingTiers.length > 0
          ? Math.min(...allMatchingTiers.map((t) => t.ilvlReq))
          : 99;

      return {
        index,
        group,
        spec,
        side: group.side,
        acceptableWeight,
        totalGroupWeight,
        isReachableAtIlvl: acceptableWeight > 0,
        canGreaterEssence,
        canPerfectEssence,
        canDesecrate,
        desecrateHitProb,
        lowestAcceptableIlvl,
      };
    })
    .filter((x): x is CompiledTarget => x !== null);

  const prefixTargets = targets.filter((t) => t.side === 'prefix');
  const suffixTargets = targets.filter((t) => t.side === 'suffix');
  const fullTargetMask = (1 << targets.length) - 1;

  return {
    base,
    ilvl,
    maxPerSide,
    targets,
    prefixTargets,
    suffixTargets,
    targetPrefixCount: prefixTargets.length,
    targetSuffixCount: suffixTargets.length,
    fullTargetMask,
    totalPrefixPoolWeight,
    totalSuffixPoolWeight,
    allBaseGroups,
    regularBaseGroups,
  };
}

/**
 * Computes exact probability distribution of rolling 1 modifier on a specified side
 * (or either open side) given currently hit target indices, optional tag restriction
 * (Homogenising Exaltation), and optional min mod ilvl floor (Greater=55 / Perfect=70).
 */
export function getSingleRollProbabilities(
  pool: CompiledPool,
  hitMask: number,
  allowedSides: 'prefix' | 'suffix' | 'both',
  activeTags?: Set<ModTag>,
  minModIlvlFloor = 0
): {
  hitProbs: { targetIndex: number; prob: number }[];
  junkPrefixProb: number;
  junkSuffixProb: number;
} {
  const hitGroupIds = new Set(
    pool.targets
      .filter((t) => (hitMask & (1 << t.index)) !== 0)
      .map((t) => t.group.id)
  );

  const tagMatches = (tags: ModTag[]) => {
    if (!activeTags || activeTags.size === 0) return true;
    return tags.some((tag) => activeTags.has(tag));
  };

  let remPrefixWeight = 0;
  let remSuffixWeight = 0;

  for (const g of pool.regularBaseGroups) {
    if (hitGroupIds.has(g.id)) continue;
    if (g.side === 'prefix' && allowedSides === 'suffix') continue;
    if (g.side === 'suffix' && allowedSides === 'prefix') continue;
    if (!tagMatches(g.tags)) continue;

    // For Greater/Perfect orbs: only tiers >= minModIlvlFloor (or highest available tier of group if >= floor*0.8)
    const tiers = g.tiers.filter(
      (t) => t.ilvlReq <= pool.ilvl && t.ilvlReq >= minModIlvlFloor
    );
    const w = tiers.reduce((s, t) => s + t.weight, 0);
    if (g.side === 'prefix') remPrefixWeight += w;
    else remSuffixWeight += w;
  }

  // If minModIlvlFloor or tag filter leaves empty pool on a side, gracefully fall back to base pool
  if ((allowedSides === 'prefix' || allowedSides === 'both') && remPrefixWeight <= 0) {
    remPrefixWeight = 100;
  }
  if ((allowedSides === 'suffix' || allowedSides === 'both') && remSuffixWeight <= 0) {
    remSuffixWeight = 100;
  }
  if (allowedSides === 'suffix') remPrefixWeight = 0;
  if (allowedSides === 'prefix') remSuffixWeight = 0;

  const totalRemWeight = remPrefixWeight + remSuffixWeight;
  if (totalRemWeight <= 0) {
    return { hitProbs: [], junkPrefixProb: 0, junkSuffixProb: 0 };
  }

  const hitProbs: { targetIndex: number; prob: number }[] = [];
  let sumPrefixHit = 0;
  let sumSuffixHit = 0;

  for (const t of pool.targets) {
    if ((hitMask & (1 << t.index)) !== 0) continue;
    if (t.group.desecratedExclusive) continue; // Cannot roll via regular orb; must Desecrate
    if (t.side === 'prefix' && allowedSides === 'suffix') continue;
    if (t.side === 'suffix' && allowedSides === 'prefix') continue;
    if (!tagMatches(t.group.tags)) continue;

    const matchingWeight = t.group.tiers
      .filter(
        (tr) =>
          tr.ilvlReq <= pool.ilvl &&
          tr.tier <= t.spec.minTier &&
          tr.ilvlReq >= minModIlvlFloor
      )
      .reduce((s, tr) => s + tr.weight, 0);

    const p = matchingWeight / totalRemWeight;
    if (p > 0) {
      hitProbs.push({ targetIndex: t.index, prob: p });
      if (t.side === 'prefix') sumPrefixHit += p;
      else sumSuffixHit += p;
    }
  }

  const prefixShare = remPrefixWeight / totalRemWeight;
  const suffixShare = remSuffixWeight / totalRemWeight;

  const junkPrefixProb = Math.max(0, prefixShare - sumPrefixHit);
  const junkSuffixProb = Math.max(0, suffixShare - sumSuffixHit);

  return { hitProbs, junkPrefixProb, junkSuffixProb };
}

export function getRecombinatorSuccessProb(
  modA: CompiledTarget,
  modB: CompiledTarget
): number {
  const wA = Math.max(40, modA.acceptableWeight);
  const wB = Math.max(40, modB.acceptableWeight);
  const rarityFactor = Math.min(1, Math.pow((wA + wB) / 600, 0.2));
  const raw = 0.24 + 0.22 * rarityFactor;
  return Math.max(0.22, Math.min(0.48, raw));
}

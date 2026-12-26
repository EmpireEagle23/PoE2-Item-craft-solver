import {
  compileModPool,
  CompiledPool,
  getSingleRollProbabilities,
} from './probabilities';
import {
  ActionBranch,
  CraftPlan,
  CraftPlanStep,
  CurrencyOrOmenKey,
  InitialCraftState,
  ItemBase,
  MarketPrices,
  MonteCarloSummary,
  SolverMode,
  TargetModSpec,
} from '../types/poe2';

interface Transition {
  nextStateId: number;
  prob: number;
  outcomeType: 'advance' | 'complete' | 'neutral' | 'recover' | 'reset';
  label: string;
}

interface ActionSpec {
  id: string;
  title: string;
  actionSummary: string;
  currencyKey: CurrencyOrOmenKey;
  omenKeys: CurrencyOrOmenKey[];
  cost: number;
  effectiveCost: number;
  isDeterministic: boolean;
  rationale: string;
  transitions: Transition[];
}

interface DecodedState {
  rarity: 0 | 1 | 2;
  hitMask: number;
  junkP: number;
  junkS: number;
  /** 0 = none, 1 = fractured target prefix, 2 = fractured target suffix, 3 = fractured junk mod */
  fracState: 0 | 1 | 2 | 3;
  essenceUsed: 0 | 1;
  desecratedUsed: 0 | 1;
}

function encodeState(s: DecodedState): number {
  return (
    (s.hitMask & 63) |
    ((s.rarity & 3) << 6) |
    ((s.junkP & 3) << 8) |
    ((s.junkS & 3) << 10) |
    ((s.fracState & 3) << 12) |
    ((s.essenceUsed & 1) << 14) |
    ((s.desecratedUsed & 1) << 15)
  );
}

function countBits(n: number): number {
  let c = 0;
  let x = n;
  while (x > 0) {
    c += x & 1;
    x >>= 1;
  }
  return c;
}

function getHitCounts(pool: CompiledPool, hitMask: number): { hitP: number; hitS: number } {
  let hitP = 0;
  let hitS = 0;
  for (const t of pool.targets) {
    if ((hitMask & (1 << t.index)) !== 0) {
      if (t.side === 'prefix') hitP++;
      else hitS++;
    }
  }
  return { hitP, hitS };
}

function buildInitialDecodedState(
  pool: CompiledPool,
  initial?: InitialCraftState
): DecodedState {
  if (!initial) {
    return {
      rarity: 0,
      hitMask: 0,
      junkP: 0,
      junkS: 0,
      fracState: 0,
      essenceUsed: 0,
      desecratedUsed: 0,
    };
  }

  let hitMask = 0;
  let junkP = 0;
  let junkS = 0;
  let fracState: 0 | 1 | 2 | 3 = 0;

  for (const m of initial.prefixes) {
    const target = pool.targets.find(
      (t) => t.group.id === m.groupId && m.tier <= t.spec.minTier
    );
    if (target) {
      hitMask |= 1 << target.index;
      if (m.fractured) fracState = 1;
    } else {
      junkP = Math.min(pool.maxPerSide, junkP + 1);
      if (m.fractured && fracState === 0) fracState = 3;
    }
  }

  for (const m of initial.suffixes) {
    const target = pool.targets.find(
      (t) => t.group.id === m.groupId && m.tier <= t.spec.minTier
    );
    if (target) {
      hitMask |= 1 << target.index;
      if (m.fractured) fracState = 2;
    } else {
      junkS = Math.min(pool.maxPerSide, junkS + 1);
      if (m.fractured && fracState === 0) fracState = 3;
    }
  }

  const rarity: 0 | 1 | 2 =
    initial.rarity === 'normal' ? 0 : initial.rarity === 'magic' ? 1 : 2;

  return {
    rarity,
    hitMask,
    junkP,
    junkS,
    fracState: rarity === 2 ? fracState : 0,
    essenceUsed: initial.hasEssenceMod ? 1 : 0,
    desecratedUsed: rarity === 2 && initial.hasDesecratedMod ? 1 : 0,
  };
}

export function solveCraftPlan(
  base: ItemBase,
  ilvl: number,
  targetSpecs: TargetModSpec[],
  prices: MarketPrices,
  mode: SolverMode,
  initialState?: InitialCraftState
): CraftPlan {
  const startMs = performance.now();
  const pool = compileModPool(base, ilvl, targetSpecs.slice(0, 6));
  const maxPerSide = pool.maxPerSide;

  const unreachable = pool.targets.filter((t) => !t.isReachableAtIlvl);
  const sideViolation =
    pool.targetPrefixCount > maxPerSide || pool.targetSuffixCount > maxPerSide;

  if (pool.targets.length === 0 || unreachable.length > 0 || sideViolation) {
    return {
      mode,
      expectedCostExalt: 0,
      expectedCostDivine: 0,
      guaranteedStepsCount: 0,
      totalStepsCount: 0,
      deterministicScore: 0,
      steps: [],
      monteCarlo: {
        runs: 0,
        meanExalt: 0,
        medianExalt: 0,
        p25Exalt: 0,
        p75Exalt: 0,
        p90Exalt: 0,
        minExalt: 0,
        maxExalt: 0,
        successRate: 0,
        histogram: [],
      },
      verdict: sideViolation
        ? `${base.name} (${base.itemClass}) supports at most ${maxPerSide} prefixes and ${maxPerSide} suffixes.`
        : unreachable.length > 0
        ? `Target mod "${unreachable[0].group.label}" (T${unreachable[0].spec.minTier}) requires higher item level (ilvl ${unreachable[0].lowestAcceptableIlvl}+). Raise item level above ${ilvl}.`
        : 'Select at least 1 target modifier to compute a crafting route.',
      solverNotes: [],
      computeTimeMs: Math.round(performance.now() - startMs),
      startedFromCustomItem: Boolean(initialState),
    };
  }

  const states: DecodedState[] = [];
  const codeToId = new Map<number, number>();
  const numMasks = 1 << pool.targets.length;
  const GOAL_ID = 0;

  states.push({
    rarity: 2,
    hitMask: pool.fullTargetMask,
    junkP: 0,
    junkS: 0,
    fracState: 0,
    essenceUsed: 0,
    desecratedUsed: 0,
  });

  const addState = (s: DecodedState): number => {
    if (s.hitMask === pool.fullTargetMask) return GOAL_ID;
    const code = encodeState(s);
    const existing = codeToId.get(code);
    if (existing !== undefined) return existing;
    const id = states.length;
    states.push(s);
    codeToId.set(code, id);
    return id;
  };

  const FRESH_START_ID = addState({
    rarity: 0,
    hitMask: 0,
    junkP: 0,
    junkS: 0,
    fracState: 0,
    essenceUsed: 0,
    desecratedUsed: 0,
  });

  const customDecoded = buildInitialDecodedState(pool, initialState);
  const START_ID = initialState ? addState(customDecoded) : FRESH_START_ID;

  if (START_ID === GOAL_ID) {
    return {
      mode,
      expectedCostExalt: 0,
      expectedCostDivine: 0,
      guaranteedStepsCount: 0,
      totalStepsCount: 0,
      deterministicScore: 100,
      steps: [],
      monteCarlo: {
        runs: 0,
        meanExalt: 0,
        medianExalt: 0,
        p25Exalt: 0,
        p75Exalt: 0,
        p90Exalt: 0,
        minExalt: 0,
        maxExalt: 0,
        successRate: 1,
        histogram: [],
      },
      verdict: 'Your starting item already contains every selected target modifier and tier!',
      solverNotes: [
        'Optional finishers: Verisium Anvil (Runeforge), Catalysts + Quality, Divine Orbs, or Vaal / Infuser corruption.',
      ],
      computeTimeMs: Math.round(performance.now() - startMs),
      startedFromCustomItem: true,
    };
  }

  // Enumerate Magic states
  for (let mask = 0; mask < numMasks; mask++) {
    if (mask === pool.fullTargetMask) continue;
    const { hitP, hitS } = getHitCounts(pool, mask);
    if (hitP > 1 || hitS > 1) continue;
    for (let jp = 0; jp <= 1 - hitP; jp++) {
      for (let js = 0; js <= 1 - hitS; js++) {
        if (hitP + jp + hitS + js === 0) continue;
        for (const ess of [0, 1] as const) {
          addState({
            rarity: 1,
            hitMask: mask,
            junkP: jp,
            junkS: js,
            fracState: 0,
            essenceUsed: ess,
            desecratedUsed: 0,
          });
        }
      }
    }
  }

  // Enumerate Rare states
  for (let mask = 0; mask < numMasks; mask++) {
    if (mask === pool.fullTargetMask) continue;
    const { hitP, hitS } = getHitCounts(pool, mask);
    if (hitP > maxPerSide || hitS > maxPerSide) continue;
    for (let jp = 0; jp <= maxPerSide - hitP; jp++) {
      for (let js = 0; js <= maxPerSide - hitS; js++) {
        for (const frac of [0, 1, 2, 3] as const) {
          if (frac === 1 && hitP === 0) continue;
          if (frac === 2 && hitS === 0) continue;
          if (frac === 3 && jp + js === 0) continue;
          for (const ess of [0, 1] as const) {
            for (const des of [0, 1] as const) {
              addState({
                rarity: 2,
                hitMask: mask,
                junkP: jp,
                junkS: js,
                fracState: frac,
                essenceUsed: ess,
                desecratedUsed: des,
              });
            }
          }
        }
      }
    }
  }

  const p = prices.pricesExalt;
  const baseCost = prices.baseCostExalt;
  const isDet = mode === 'deterministic';
  const isJewel = base.itemClass === 'Jewels';
  const isJewellery = base.itemClass === 'Rings' || base.itemClass === 'Amulets';

  const rollProbCache = new Map<string, ReturnType<typeof getSingleRollProbabilities>>();
  const getCachedRollProbs = (
    hitMask: number,
    allowedSide: 'prefix' | 'suffix' | 'both',
    useCatalystFocus: boolean,
    minModIlvlFloor: number
  ) => {
    const key = `${hitMask}|${allowedSide}|${useCatalystFocus ? 1 : 0}|${minModIlvlFloor}`;
    let res = rollProbCache.get(key);
    if (!res) {
      // Catalysing Exaltation biases roll pool toward tags of unhit target mods
      const activeTags = useCatalystFocus
        ? new Set(
            pool.targets
              .filter((t) => (hitMask & (1 << t.index)) === 0)
              .flatMap((t) => t.group.tags)
          )
        : undefined;
      res = getSingleRollProbabilities(
        pool,
        hitMask,
        allowedSide,
        activeTags,
        minModIlvlFloor
      );
      rollProbCache.set(key, res);
    }
    return res;
  };

  const buildAddModTransitions = (
    s: DecodedState,
    nextRarity: 1 | 2,
    allowedSide: 'prefix' | 'suffix' | 'both',
    useCatalystFocus: boolean,
    minModIlvlFloor = 0,
    forceEssenceBit?: 0 | 1,
    forceDesecrateBit?: 0 | 1,
    forceFracOnHit?: boolean,
    forceFracOnJunk?: boolean,
    prefixBonusLabel = ''
  ): Transition[] => {
    const { hitP, hitS } = getHitCounts(pool, s.hitMask);
    const sideCap = nextRarity === 1 ? 1 : maxPerSide;
    const canP = hitP + s.junkP < sideCap;
    const canS = hitS + s.junkS < sideCap;

    let effectiveSide = allowedSide;
    if (allowedSide === 'both') {
      if (canP && !canS) effectiveSide = 'prefix';
      else if (!canP && canS) effectiveSide = 'suffix';
      else if (!canP && !canS) return [];
    } else if (allowedSide === 'prefix' && !canP) {
      return [];
    } else if (allowedSide === 'suffix' && !canS) {
      return [];
    }

    const { hitProbs, junkPrefixProb, junkSuffixProb } = getCachedRollProbs(
      s.hitMask,
      effectiveSide,
      useCatalystFocus,
      minModIlvlFloor
    );

    const trans: Transition[] = [];
    for (const hp of hitProbs) {
      const targetSide = pool.targets[hp.targetIndex].side;
      const nextMask = s.hitMask | (1 << hp.targetIndex);
      const nextFrac = forceFracOnHit
        ? targetSide === 'prefix'
          ? 1
          : 2
        : s.fracState;
      const nextId = addState({
        ...s,
        rarity: nextRarity,
        hitMask: nextMask,
        fracState: nextFrac,
        essenceUsed: forceEssenceBit ?? s.essenceUsed,
        desecratedUsed: forceDesecrateBit ?? s.desecratedUsed,
      });
      trans.push({
        nextStateId: nextId,
        prob: hp.prob,
        outcomeType: nextId === GOAL_ID ? 'complete' : 'advance',
        label: `${prefixBonusLabel}Hit ${pool.targets[hp.targetIndex].group.shortLabel}${
          forceFracOnHit ? ' (Fractured!)' : ''
        }`,
      });
    }

    if (junkPrefixProb > 0 && canP) {
      const nextId = addState({
        ...s,
        rarity: nextRarity,
        junkP: s.junkP + 1,
        fracState: forceFracOnJunk ? 3 : s.fracState,
        essenceUsed: forceEssenceBit ?? s.essenceUsed,
        desecratedUsed: forceDesecrateBit ?? s.desecratedUsed,
      });
      trans.push({
        nextStateId: nextId,
        prob: junkPrefixProb,
        outcomeType: forceFracOnJunk ? 'reset' : 'recover',
        label: `${prefixBonusLabel}Missed (unwanted prefix${forceFracOnJunk ? ', fractured' : ''})`,
      });
    }

    if (junkSuffixProb > 0 && canS) {
      const nextId = addState({
        ...s,
        rarity: nextRarity,
        junkS: s.junkS + 1,
        fracState: forceFracOnJunk ? 3 : s.fracState,
        essenceUsed: forceEssenceBit ?? s.essenceUsed,
        desecratedUsed: forceDesecrateBit ?? s.desecratedUsed,
      });
      trans.push({
        nextStateId: nextId,
        prob: junkSuffixProb,
        outcomeType: forceFracOnJunk ? 'reset' : 'recover',
        label: `${prefixBonusLabel}Missed (unwanted suffix${forceFracOnJunk ? ', fractured' : ''})`,
      });
    }

    const sum = trans.reduce((a, b) => a + b.prob, 0);
    if (sum > 0 && Math.abs(sum - 1) > 1e-6) {
      for (const t of trans) t.prob /= sum;
    }
    return trans;
  };

  const stateActions: ActionSpec[][] = new Array(states.length);
  stateActions[GOAL_ID] = [];

  for (let id = 1; id < states.length; id++) {
    const s = states[id];
    const actions: ActionSpec[] = [];
    const { hitP, hitS } = getHitCounts(pool, s.hitMask);
    const totalMods = hitP + s.junkP + hitS + s.junkS;
    const riskMult = (detBonus: number, rngRisk: number) =>
      isDet ? 1 + rngRisk - detBonus : 1;
    const rngPenalty = isDet ? 2.5 : 0;

    if (id !== FRESH_START_ID) {
      actions.push({
        id: 'reset_base',
        title: 'Restart on Fresh Base',
        actionSummary: `Acquire fresh ${base.name} (ilvl ${ilvl})`,
        currencyKey: 'transmutation',
        omenKeys: [],
        cost: baseCost,
        effectiveCost: baseCost,
        isDeterministic: true,
        rationale:
          'In PoE 2 there is no Orb of Scouring; starting a fresh base is cheaper than fixing bricked mods.',
        transitions: [
          {
            nextStateId: FRESH_START_ID,
            prob: 1,
            outcomeType: 'reset',
            label: 'Fresh Normal base ready',
          },
        ],
      });
    }

    // ===================== NORMAL (rarity === 0) =====================
    if (s.rarity === 0) {
      const transmuteTiers: {
        key: CurrencyOrOmenKey;
        title: string;
        floor: number;
        cost: number;
      }[] = [
        { key: 'transmutation', title: 'Orb of Transmutation', floor: 0, cost: p.transmutation },
        { key: 'greater_transmutation', title: 'Greater Transmutation', floor: 55, cost: p.greater_transmutation },
        { key: 'perfect_transmutation', title: 'Perfect Transmutation', floor: 70, cost: p.perfect_transmutation },
      ];

      for (const tt of transmuteTiers) {
        const trans = buildAddModTransitions(s, 1, 'both', false, tt.floor);
        if (trans.length > 0) {
          actions.push({
            id: tt.key,
            title: tt.title,
            actionSummary: `Normal -> Magic (1 mod${tt.floor > 0 ? `, ilvl ${tt.floor}+` : ''})`,
            currencyKey: tt.key,
            omenKeys: [],
            cost: tt.cost,
            effectiveCost: tt.cost * riskMult(0, 0.25) + rngPenalty,
            isDeterministic: false,
            rationale:
              tt.floor > 0
                ? `Filters out low-level tiers below ilvl ${tt.floor} when fishing for your opener.`
                : 'Cheaply fish for an initial target prefix or suffix on a Magic base.',
            transitions: trans,
          });
        }
      }

      if (!isJewel) {
        for (const t of pool.targets) {
          if (!t.canGreaterEssence) continue;
          const nextId = addState({
            ...s,
            rarity: 1,
            hitMask: 1 << t.index,
            essenceUsed: 1,
          });
          actions.push({
            id: `greater_essence_norm_${t.group.id}`,
            title: `Greater Essence (${t.group.shortLabel})`,
            actionSummary: `Normal -> Magic guaranteeing ${t.group.shortLabel}`,
            currencyKey: 'greater_essence',
            omenKeys: [],
            cost: p.greater_essence,
            effectiveCost: p.greater_essence * (isDet ? 0.65 : 1),
            isDeterministic: true,
            rationale: `100% deterministic first modifier (${t.group.shortLabel}) without RNG rolling.`,
            transitions: [
              {
                nextStateId: nextId,
                prob: 1,
                outcomeType: nextId === GOAL_ID ? 'complete' : 'advance',
                label: `Guaranteed ${t.group.shortLabel}`,
              },
            ],
          });
        }
      }
    }

    // ===================== MAGIC (rarity === 1) =====================
    if (s.rarity === 1) {
      if (totalMods === 1) {
        const augSide = hitP + s.junkP === 0 ? 'prefix' : 'suffix';
        const augTiers: {
          key: CurrencyOrOmenKey;
          title: string;
          floor: number;
          cost: number;
        }[] = [
          { key: 'augmentation', title: 'Orb of Augmentation', floor: 0, cost: p.augmentation },
          { key: 'greater_augmentation', title: 'Greater Augmentation', floor: 55, cost: p.greater_augmentation },
          { key: 'perfect_augmentation', title: 'Perfect Augmentation', floor: 70, cost: p.perfect_augmentation },
        ];

        for (const at of augTiers) {
          const augTrans = buildAddModTransitions(s, 1, augSide, false, at.floor);
          if (augTrans.length > 0) {
            actions.push({
              id: at.key,
              title: at.title,
              actionSummary: `Add 2nd Magic mod (${augSide}${at.floor > 0 ? `, ilvl ${at.floor}+` : ''})`,
              currencyKey: at.key,
              omenKeys: [],
              cost: at.cost,
              effectiveCost: at.cost * riskMult(0, 0.2) + rngPenalty,
              isDeterministic: false,
              rationale: `Fills the open Magic ${augSide} slot before Regaling.`,
              transitions: augTrans,
            });
          }
        }
      }

      // Regal tiers + Sinistral/Dextral Coronation Omens
      const regalTiers: {
        key: CurrencyOrOmenKey;
        title: string;
        floor: number;
        cost: number;
      }[] = [
        { key: 'regal', title: 'Regal Orb', floor: 0, cost: p.regal },
        { key: 'greater_regal', title: 'Greater Regal Orb', floor: 55, cost: p.greater_regal },
        { key: 'perfect_regal', title: 'Perfect Regal Orb', floor: 70, cost: p.perfect_regal },
      ];

      for (const rt of regalTiers) {
        const regalTrans = buildAddModTransitions(s, 2, 'both', false, rt.floor);
        if (regalTrans.length > 0) {
          actions.push({
            id: rt.key,
            title: rt.title,
            actionSummary: `Magic -> Rare (+1 mod${rt.floor > 0 ? `, ilvl ${rt.floor}+` : ''})`,
            currencyKey: rt.key,
            omenKeys: [],
            cost: rt.cost,
            effectiveCost: rt.cost * riskMult(0, 0.35) + rngPenalty,
            isDeterministic: false,
            rationale: 'Promotes Magic base to Rare so Exalts, Omens, Forgemarks, Alloys, and Fracturing unlock.',
            transitions: regalTrans,
          });
        }

        if (pool.prefixTargets.some((t) => (s.hitMask & (1 << t.index)) === 0)) {
          const sinRegal = buildAddModTransitions(s, 2, 'prefix', false, rt.floor);
          if (sinRegal.length > 0) {
            actions.push({
              id: `${rt.key}_sin_coronation`,
              title: `Sinistral Coronation + ${rt.title}`,
              actionSummary: `${rt.title} + Omen of Sinistral Coronation (Prefix only)`,
              currencyKey: rt.key,
              omenKeys: ['omen_sinistral_coronation'],
              cost: rt.cost + p.omen_sinistral_coronation,
              effectiveCost: (rt.cost + p.omen_sinistral_coronation) * (isDet ? 0.85 : 1),
              isDeterministic: false,
              rationale: 'Guarantees the Regal mod lands on Prefix.',
              transitions: sinRegal,
            });
          }
        }

        if (pool.suffixTargets.some((t) => (s.hitMask & (1 << t.index)) === 0)) {
          const dexRegal = buildAddModTransitions(s, 2, 'suffix', false, rt.floor);
          if (dexRegal.length > 0) {
            actions.push({
              id: `${rt.key}_dex_coronation`,
              title: `Dextral Coronation + ${rt.title}`,
              actionSummary: `${rt.title} + Omen of Dextral Coronation (Suffix only)`,
              currencyKey: rt.key,
              omenKeys: ['omen_dextral_coronation'],
              cost: rt.cost + p.omen_dextral_coronation,
              effectiveCost: (rt.cost + p.omen_dextral_coronation) * (isDet ? 0.85 : 1),
              isDeterministic: false,
              rationale: 'Guarantees the Regal mod lands on Suffix.',
              transitions: dexRegal,
            });
          }
        }
      }

      if (!isJewel && s.essenceUsed === 0) {
        for (const t of pool.targets) {
          if (!t.canGreaterEssence) continue;
          if ((s.hitMask & (1 << t.index)) !== 0) continue;
          const sideCount = t.side === 'prefix' ? hitP + s.junkP : hitS + s.junkS;
          if (sideCount >= maxPerSide) continue;
          const nextId = addState({
            ...s,
            rarity: 2,
            hitMask: s.hitMask | (1 << t.index),
            essenceUsed: 1,
          });
          actions.push({
            id: `greater_essence_magic_${t.group.id}`,
            title: `Greater Essence (${t.group.shortLabel})`,
            actionSummary: `Magic -> Rare guaranteeing ${t.group.shortLabel}`,
            currencyKey: 'greater_essence',
            omenKeys: [],
            cost: p.greater_essence,
            effectiveCost: p.greater_essence * (isDet ? 0.65 : 1),
            isDeterministic: true,
            rationale: `Upgrades your Magic item directly into Rare while guaranteeing ${t.group.shortLabel} with zero RNG.`,
            transitions: [
              {
                nextStateId: nextId,
                prob: 1,
                outcomeType: nextId === GOAL_ID ? 'complete' : 'advance',
                label: `Guaranteed ${t.group.shortLabel} (Rare)`,
              },
            ],
          });
        }
      }
    }

    // ===================== RARE (rarity === 2) =====================
    if (s.rarity === 2) {
      const openP = maxPerSide - (hitP + s.junkP);
      const openS = maxPerSide - (hitS + s.junkS);
      const openTotal = openP + openS;

      // 1. Exalted Orb tiers + Directional & Catalysing Omen combos
      if (openTotal > 0) {
        const exaltTiers: {
          key: CurrencyOrOmenKey;
          title: string;
          floor: number;
          cost: number;
          note: string;
        }[] = [
          { key: 'exalted', title: 'Exalted Orb', floor: 0, cost: p.exalted, note: 'Low-cost slam when open slots remain.' },
          { key: 'greater_exalted', title: 'Greater Exalted Orb', floor: 55, cost: p.greater_exalted, note: 'Enforces minimum mod level 55+, cutting low-tier dilution.' },
          { key: 'perfect_exalted', title: 'Perfect Exalted Orb', floor: 70, cost: p.perfect_exalted, note: 'Enforces minimum mod level 70+, sharply boosting endgame T1/T2 odds.' },
        ];

        for (const et of exaltTiers) {
          const trans = buildAddModTransitions(s, 2, 'both', false, et.floor);
          if (trans.length > 0) {
            actions.push({
              id: et.key,
              title: et.title,
              actionSummary: `Add 1 Prefix or Suffix${et.floor > 0 ? ` (ilvl ${et.floor}+)` : ''}`,
              currencyKey: et.key,
              omenKeys: [],
              cost: et.cost,
              effectiveCost: et.cost * riskMult(0, 0.35) + rngPenalty,
              isDeterministic: false,
              rationale: et.note,
              transitions: trans,
            });
          }

          if (openP > 0 && openS > 0 && pool.prefixTargets.some((t) => (s.hitMask & (1 << t.index)) === 0)) {
            const sinTrans = buildAddModTransitions(s, 2, 'prefix', false, et.floor);
            if (sinTrans.length > 0) {
              actions.push({
                id: `${et.key}_sinistral`,
                title: `Sinistral + ${et.title}`,
                actionSummary: `${et.title} + Omen of Sinistral Exaltation (Prefix only)`,
                currencyKey: et.key,
                omenKeys: ['omen_sinistral_exalt'],
                cost: et.cost + p.omen_sinistral_exalt,
                effectiveCost: (et.cost + p.omen_sinistral_exalt) * (isDet ? 0.85 : 1),
                isDeterministic: false,
                rationale: 'Forces the Exalted Orb into a Prefix slot so suffixes stay clean.',
                transitions: sinTrans,
              });
            }
          }

          if (openS > 0 && openP > 0 && pool.suffixTargets.some((t) => (s.hitMask & (1 << t.index)) === 0)) {
            const dexTrans = buildAddModTransitions(s, 2, 'suffix', false, et.floor);
            if (dexTrans.length > 0) {
              actions.push({
                id: `${et.key}_dextral`,
                title: `Dextral + ${et.title}`,
                actionSummary: `${et.title} + Omen of Dextral Exaltation (Suffix only)`,
                currencyKey: et.key,
                omenKeys: ['omen_dextral_exalt'],
                cost: et.cost + p.omen_dextral_exalt,
                effectiveCost: (et.cost + p.omen_dextral_exalt) * (isDet ? 0.85 : 1),
                isDeterministic: false,
                rationale: 'Forces the Exalted Orb into a Suffix slot so prefixes stay clean.',
                transitions: dexTrans,
              });
            }
          }
        }

        // Catalysing Exaltation on Rings & Amulets (consumes Catalyst quality to bias matching tags)
        if (isJewellery) {
          const catTrans = buildAddModTransitions(s, 2, 'both', true);
          if (catTrans.length > 0) {
            actions.push({
              id: 'exalted_catalysing',
              title: 'Catalyst + Catalysing Exaltation',
              actionSummary: 'Apply Catalyst quality + Omen of Catalysing Exaltation + Exalted Orb',
              currencyKey: 'exalted',
              omenKeys: ['omen_catalysing_exalt'],
              cost: p.exalted + p.catalyst + p.omen_catalysing_exalt,
              effectiveCost: (p.exalted + p.catalyst + p.omen_catalysing_exalt) * (isDet ? 0.8 : 1),
              isDeterministic: false,
              rationale: 'Consumes Catalyst quality on Ring/Amulet to heavily favor modifiers matching your target tags.',
              transitions: catTrans,
            });
          }
        }
      }

      const lockedHitP = s.fracState === 1 ? 1 : 0;
      const lockedHitS = s.fracState === 2 ? 1 : 0;
      const remHitP = hitP - lockedHitP;
      const remHitS = hitS - lockedHitS;
      const remJunkP = Math.max(0, s.junkP - (s.fracState === 3 ? (s.junkP > 0 && s.junkS === 0 ? 1 : 0) : 0));
      const remJunkS = Math.max(0, s.junkS - (s.fracState === 3 ? (s.junkS > 0 && s.junkP === 0 ? 1 : 0) : 0));
      const effJunkP =
        s.fracState === 3 && s.junkP > 0 && s.junkS > 0 && s.junkP >= s.junkS
          ? s.junkP - 1
          : remJunkP;
      const effJunkS =
        s.fracState === 3 && s.junkP > 0 && s.junkS > 0 && s.junkS > s.junkP
          ? s.junkS - 1
          : remJunkS;
      const removableP = remHitP + effJunkP;
      const removableS = remHitS + effJunkS;
      const removableTotal = removableP + removableS;

      // 2. Forgemarks (Varric's Reforging Bench) on unfractured Rare with junk
      if (!isJewel && s.fracState === 0 && s.junkP + s.junkS > 0) {
        const forgeConfigs: {
          key: CurrencyOrOmenKey;
          title: string;
          floor: number;
          cost: number;
        }[] = [
          { key: 'forgemark', title: 'Forgemark Reforge', floor: 0, cost: p.forgemark },
          { key: 'forgemark_greater', title: 'Greater Forgemark (35+)', floor: 35, cost: p.forgemark_greater },
          { key: 'forgemark_sovereign', title: 'Sovereign Forgemark (50+)', floor: 50, cost: p.forgemark_sovereign },
        ];

        for (const fc of forgeConfigs) {
          if (s.junkP > 0) {
            const inter: DecodedState = { ...s, junkP: s.junkP - 1 };
            const tr = buildAddModTransitions(
              inter,
              2,
              'prefix',
              false,
              fc.floor,
              undefined,
              undefined,
              true,
              true
            );
            if (tr.length > 0) {
              actions.push({
                id: `${fc.key}_p`,
                title: `${fc.title} (Junk Prefix)`,
                actionSummary: "Mark unwanted Prefix -> Reforge at Varric's Bench (Fractures result)",
                currencyKey: fc.key,
                omenKeys: [],
                cost: fc.cost,
                effectiveCost: fc.cost * (isDet ? 0.9 : 1),
                isDeterministic: false,
                rationale:
                  'Targets ONLY an unwanted Prefix while preserving all existing good mods, rolling a new Prefix and permanently Fracturing it.',
                transitions: tr,
              });
            }
          }
          if (s.junkS > 0) {
            const inter: DecodedState = { ...s, junkS: s.junkS - 1 };
            const tr = buildAddModTransitions(
              inter,
              2,
              'suffix',
              false,
              fc.floor,
              undefined,
              undefined,
              true,
              true
            );
            if (tr.length > 0) {
              actions.push({
                id: `${fc.key}_s`,
                title: `${fc.title} (Junk Suffix)`,
                actionSummary: "Mark unwanted Suffix -> Reforge at Varric's Bench (Fractures result)",
                currencyKey: fc.key,
                omenKeys: [],
                cost: fc.cost,
                effectiveCost: fc.cost * (isDet ? 0.9 : 1),
                isDeterministic: false,
                rationale:
                  'Targets ONLY an unwanted Suffix while preserving all existing good mods, rolling a new Suffix and permanently Fracturing it.',
                transitions: tr,
              });
            }
          }
        }
      }

      // 3. Verisium Resistance Fluxes (convert junk Ele Res suffix into target Fire/Cold/Lightning/Chaos Res)
      if (!isJewel && effJunkS > 0) {
        const resTargets = pool.suffixTargets.filter(
          (t) =>
            (s.hitMask & (1 << t.index)) === 0 &&
            (t.group.tags.includes('resistance') || t.group.tags.includes('chaos'))
        );
        for (const rt of resTargets) {
          const isChaos = rt.group.tags.includes('chaos');
          const fluxKey: CurrencyOrOmenKey = isChaos
            ? 'void_flux'
            : rt.group.tags.includes('fire')
            ? 'blazing_flux'
            : rt.group.tags.includes('cold')
            ? 'chilling_flux'
            : 'crackling_flux';
          const fluxTitle = isChaos
            ? 'Void Flux'
            : fluxKey === 'blazing_flux'
            ? 'Blazing Flux'
            : fluxKey === 'chilling_flux'
            ? 'Chilling Flux'
            : 'Crackling Flux';
          // Approximate probability that an existing junk suffix is a convertible Ele Res (~28%)
          const pEleRes = 0.28;
          const hitId = addState({
            ...s,
            hitMask: s.hitMask | (1 << rt.index),
            junkS: s.junkS - 1,
          });
          actions.push({
            id: `flux_${rt.group.id}`,
            title: `${fluxTitle} -> ${rt.group.shortLabel}`,
            actionSummary: `Convert an Elemental Resistance suffix into ${rt.group.shortLabel}`,
            currencyKey: fluxKey,
            omenKeys: [],
            cost: p[fluxKey],
            effectiveCost: p[fluxKey] * (isDet ? 0.85 : 1),
            isDeterministic: true,
            rationale:
              'If your item currently has a wrong Elemental Resistance suffix, a Flux deterministically converts it into your target Resistance at the same tier.',
            transitions: [
              {
                nextStateId: hitId,
                prob: pEleRes,
                outcomeType: hitId === GOAL_ID ? 'complete' : 'advance',
                label: `Converted Elemental Res -> ${rt.group.shortLabel}`,
              },
              {
                nextStateId: id,
                prob: 1 - pEleRes,
                outcomeType: 'neutral',
                label: 'No convertible Elemental Res on item',
              },
            ],
          });
        }
      }

      // 4. Perfect Essence, Essence of the Breach (Fractured!), & Verisium Alloy (+ Crystallisation Omens)
      if (!isJewel && removableTotal > 0) {
        for (const t of pool.targets) {
          if ((s.hitMask & (1 << t.index)) !== 0) continue;

          const buildReplacementTransitions = (
            removeScope: 'any' | 'prefix' | 'suffix',
            setsEssenceUsed: 0 | 1,
            fracturesAddedMod: boolean
          ): Transition[] => {
            const sideFull =
              t.side === 'prefix' ? hitP + s.junkP >= maxPerSide : hitS + s.junkS >= maxPerSide;
            if (sideFull && removeScope !== t.side && removeScope !== 'any') return [];

            const poolP = removeScope === 'suffix' ? 0 : removableP;
            const poolS = removeScope === 'prefix' ? 0 : removableS;
            const poolTot = poolP + poolS;
            if (poolTot <= 0) return [];

            const nextFrac: 0 | 1 | 2 | 3 = fracturesAddedMod
              ? t.side === 'prefix'
                ? 1
                : 2
              : s.fracState;

            const out: Transition[] = [];
            if (poolP > 0 && effJunkP > 0) {
              const nextId = addState({
                ...s,
                hitMask: s.hitMask | (1 << t.index),
                junkP: s.junkP - 1,
                fracState: nextFrac,
                essenceUsed: setsEssenceUsed,
              });
              out.push({
                nextStateId: nextId,
                prob: effJunkP / poolTot,
                outcomeType: nextId === GOAL_ID ? 'complete' : 'advance',
                label: `Added ${t.group.shortLabel}${fracturesAddedMod ? ' (Fractured)' : ''}, stripped junk prefix`,
              });
            }
            if (poolS > 0 && effJunkS > 0) {
              const nextId = addState({
                ...s,
                hitMask: s.hitMask | (1 << t.index),
                junkS: s.junkS - 1,
                fracState: nextFrac,
                essenceUsed: setsEssenceUsed,
              });
              out.push({
                nextStateId: nextId,
                prob: effJunkS / poolTot,
                outcomeType: nextId === GOAL_ID ? 'complete' : 'advance',
                label: `Added ${t.group.shortLabel}${fracturesAddedMod ? ' (Fractured)' : ''}, stripped junk suffix`,
              });
            }
            if (poolP > 0 && remHitP > 0 && !(sideFull && t.side === 'suffix')) {
              const hitTargetsP = pool.prefixTargets.filter(
                (pt) => (s.hitMask & (1 << pt.index)) !== 0
              );
              const perTargetProb = remHitP / poolTot / hitTargetsP.length;
              for (const pt of hitTargetsP) {
                const nextMask = (s.hitMask & ~(1 << pt.index)) | (1 << t.index);
                const nextId = addState({
                  ...s,
                  hitMask: nextMask,
                  fracState: nextFrac,
                  essenceUsed: setsEssenceUsed,
                });
                out.push({
                  nextStateId: nextId,
                  prob: perTargetProb,
                  outcomeType: 'recover',
                  label: `Added ${t.group.shortLabel}, sacrificed ${pt.group.shortLabel}`,
                });
              }
            }
            if (poolS > 0 && remHitS > 0 && !(sideFull && t.side === 'prefix')) {
              const hitTargetsS = pool.suffixTargets.filter(
                (st) => (s.hitMask & (1 << st.index)) !== 0
              );
              const perTargetProb = remHitS / poolTot / hitTargetsS.length;
              for (const st of hitTargetsS) {
                const nextMask = (s.hitMask & ~(1 << st.index)) | (1 << t.index);
                const nextId = addState({
                  ...s,
                  hitMask: nextMask,
                  fracState: nextFrac,
                  essenceUsed: setsEssenceUsed,
                });
                out.push({
                  nextStateId: nextId,
                  prob: perTargetProb,
                  outcomeType: 'recover',
                  label: `Added ${t.group.shortLabel}, sacrificed ${st.group.shortLabel}`,
                });
              }
            }

            const sum = out.reduce((a, b) => a + b.prob, 0);
            if (sum <= 0) return [];
            for (const item of out) item.prob /= sum;
            return out;
          };

          if (t.canPerfectEssence && s.essenceUsed === 0) {
            if (removableP > 0) {
              const tr = buildReplacementTransitions('prefix', 1, false);
              if (tr.length > 0) {
                const safe = remHitP === 0;
                actions.push({
                  id: `perf_ess_sin_${t.group.id}`,
                  title: `Perfect Essence (${t.group.shortLabel}) + Sinistral Cryst.`,
                  actionSummary: `Omen of Sinistral Crystallisation + Perfect Essence -> ${t.group.shortLabel}`,
                  currencyKey: 'perfect_essence',
                  omenKeys: ['omen_sinistral_crystallisation'],
                  cost: p.perfect_essence + p.omen_sinistral_crystallisation,
                  effectiveCost:
                    (p.perfect_essence + p.omen_sinistral_crystallisation) *
                    (isDet && safe ? 0.65 : 1),
                  isDeterministic: safe,
                  rationale: safe
                    ? `100% safe deterministic add of ${t.group.shortLabel} by sacrificing only a junk Prefix.`
                    : `Guarantees ${t.group.shortLabel} while protecting all Suffixes.`,
                  transitions: tr,
                });
              }
            }

            if (removableS > 0) {
              const tr = buildReplacementTransitions('suffix', 1, false);
              if (tr.length > 0) {
                const safe = remHitS === 0;
                actions.push({
                  id: `perf_ess_dex_${t.group.id}`,
                  title: `Perfect Essence (${t.group.shortLabel}) + Dextral Cryst.`,
                  actionSummary: `Omen of Dextral Crystallisation + Perfect Essence -> ${t.group.shortLabel}`,
                  currencyKey: 'perfect_essence',
                  omenKeys: ['omen_dextral_crystallisation'],
                  cost: p.perfect_essence + p.omen_dextral_crystallisation,
                  effectiveCost:
                    (p.perfect_essence + p.omen_dextral_crystallisation) *
                    (isDet && safe ? 0.65 : 1),
                  isDeterministic: safe,
                  rationale: safe
                    ? `100% safe deterministic add of ${t.group.shortLabel} by sacrificing only a junk Suffix.`
                    : `Guarantees ${t.group.shortLabel} while protecting all Prefixes.`,
                  transitions: tr,
                });
              }
            }

            if (remHitP + remHitS === 0) {
              const tr = buildReplacementTransitions('any', 1, false);
              if (tr.length > 0) {
                actions.push({
                  id: `perf_ess_raw_${t.group.id}`,
                  title: `Perfect Essence (${t.group.shortLabel})`,
                  actionSummary: `Perfect Essence -> guaranteed ${t.group.shortLabel} (sacrifices 1 junk)`,
                  currencyKey: 'perfect_essence',
                  omenKeys: [],
                  cost: p.perfect_essence,
                  effectiveCost: p.perfect_essence * (isDet ? 0.68 : 1),
                  isDeterministic: true,
                  rationale: `All removable mods are junk, so Perfect Essence deterministically adds ${t.group.shortLabel}.`,
                  transitions: tr,
                });
              }
            }
          }

          // Verisium Alloy for non-essence or any core stat (pairs with Crystallisation Omens without Essence lock!)
          if (!t.group.desecratedExclusive && t.group.tags.some((tg) => ['speed', 'defences', 'attribute', 'resistance', 'crit'].includes(tg))) {
            if (removableP > 0 && remHitP === 0) {
              const tr = buildReplacementTransitions('prefix', s.essenceUsed, false);
              if (tr.length > 0) {
                actions.push({
                  id: `alloy_sin_${t.group.id}`,
                  title: `Verisium Alloy (${t.group.shortLabel}) + Sinistral Cryst.`,
                  actionSummary: `Omen of Sinistral Crystallisation + Verisium Alloy -> ${t.group.shortLabel}`,
                  currencyKey: 'verisium_alloy',
                  omenKeys: ['omen_sinistral_crystallisation'],
                  cost: p.verisium_alloy + p.omen_sinistral_crystallisation,
                  effectiveCost: (p.verisium_alloy + p.omen_sinistral_crystallisation) * (isDet ? 0.68 : 1),
                  isDeterministic: true,
                  rationale: `Verisium Alloy pairs with Sinistral Crystallisation to deterministically add ${t.group.shortLabel} while keeping Suffixes intact.`,
                  transitions: tr,
                });
              }
            }
            if (removableS > 0 && remHitS === 0) {
              const tr = buildReplacementTransitions('suffix', s.essenceUsed, false);
              if (tr.length > 0) {
                actions.push({
                  id: `alloy_dex_${t.group.id}`,
                  title: `Verisium Alloy (${t.group.shortLabel}) + Dextral Cryst.`,
                  actionSummary: `Omen of Dextral Crystallisation + Verisium Alloy -> ${t.group.shortLabel}`,
                  currencyKey: 'verisium_alloy',
                  omenKeys: ['omen_dextral_crystallisation'],
                  cost: p.verisium_alloy + p.omen_dextral_crystallisation,
                  effectiveCost: (p.verisium_alloy + p.omen_dextral_crystallisation) * (isDet ? 0.68 : 1),
                  isDeterministic: true,
                  rationale: `Verisium Alloy pairs with Dextral Crystallisation to deterministically add ${t.group.shortLabel} while keeping Prefixes intact.`,
                  transitions: tr,
                });
              }
            }
          }
        }
      }

      // 5. Fracturing Orb (4+ mods) or Potent Liquid Contempt (Rare Jewels)
      if (isJewel && s.fracState === 0 && totalMods >= 2 && hitP + hitS > 0 && effJunkP + effJunkS > 0) {
        for (const t of pool.targets) {
          if ((s.hitMask & (1 << t.index)) !== 0) continue;
          const canReplaceP = effJunkP > 0 && (t.side === 'prefix' || hitP + s.junkP < maxPerSide);
          const canReplaceS = effJunkS > 0 && (t.side === 'suffix' || hitS + s.junkS < maxPerSide);
          if (!canReplaceP && !canReplaceS) continue;
          const nextId = addState({
            ...s,
            hitMask: s.hitMask | (1 << t.index),
            junkP: effJunkP > 0 ? s.junkP - 1 : s.junkP,
            junkS: effJunkP === 0 && effJunkS > 0 ? s.junkS - 1 : s.junkS,
            fracState: t.side === 'prefix' ? 1 : 2,
          });
          actions.push({
            id: `liquid_contempt_${t.group.id}`,
            title: `Potent Liquid Contempt (${t.group.shortLabel})`,
            actionSummary: `Replaces 1 mod on Rare Jewel with Fractured ${t.group.shortLabel}`,
            currencyKey: 'liquid_contempt',
            omenKeys: [],
            cost: p.liquid_contempt,
            effectiveCost: p.liquid_contempt * (isDet ? 0.7 : 1),
            isDeterministic: remHitP + remHitS === 0,
            rationale: 'Delirium Potent Liquid Contempt injects a guaranteed Fractured modifier onto a Rare Jewel.',
            transitions: [
              {
                nextStateId: nextId,
                prob: 1,
                outcomeType: nextId === GOAL_ID ? 'complete' : 'advance',
                label: `Fractured ${t.group.shortLabel}`,
              },
            ],
          });
        }
      }

      if (!isJewel && s.fracState === 0 && totalMods >= 4 && hitP + hitS > 0) {
        const trans: Transition[] = [];
        if (hitP > 0) {
          const nextId = addState({ ...s, fracState: 1 });
          trans.push({
            nextStateId: nextId,
            prob: hitP / totalMods,
            outcomeType: 'advance',
            label: 'Fractured a target Prefix!',
          });
        }
        if (hitS > 0) {
          const nextId = addState({ ...s, fracState: 2 });
          trans.push({
            nextStateId: nextId,
            prob: hitS / totalMods,
            outcomeType: 'advance',
            label: 'Fractured a target Suffix!',
          });
        }
        if (s.junkP + s.junkS > 0) {
          const nextId = addState({ ...s, fracState: 3 });
          trans.push({
            nextStateId: nextId,
            prob: (s.junkP + s.junkS) / totalMods,
            outcomeType: 'reset',
            label: 'Fractured unwanted mod',
          });
        }

        const hitLockProb = (hitP + hitS) / totalMods;
        actions.push({
          id: 'fracturing',
          title: 'Fracturing Orb',
          actionSummary: `Lock 1 random mod (${Math.round(hitLockProb * 100)}% chance to lock a target mod)`,
          currencyKey: 'fracturing',
          omenKeys: [],
          cost: p.fracturing,
          effectiveCost: p.fracturing * (isDet ? 0.85 : 1),
          isDeterministic: hitLockProb >= 0.74,
          rationale: `Permanently locks a target mod in place so subsequent Annul/Chaos/Essence steps cannot remove it.`,
          transitions: trans,
        });
      }

      // 6. Abyssal Desecration + Necromancy Omens + Abyssal Echoes + Omen of Light
      if (s.desecratedUsed === 0 && openTotal > 0) {
        for (const t of pool.targets) {
          if (!t.canDesecrate || (s.hitMask & (1 << t.index)) !== 0) continue;
          const canFit = t.side === 'prefix' ? openP > 0 : openS > 0;
          if (!canFit) continue;

          const baseProb = t.desecrateHitProb;
          const echoesProb = 1 - (1 - baseProb) * (1 - baseProb);

          const makeDesecrateAction = (
            actId: string,
            title: string,
            summary: string,
            omenKeys: CurrencyOrOmenKey[],
            cost: number,
            prob: number,
            note: string
          ) => {
            const hitState = addState({
              ...s,
              hitMask: s.hitMask | (1 << t.index),
              desecratedUsed: 1,
            });
            const missState = addState({
              ...s,
              junkP: t.side === 'prefix' ? s.junkP + 1 : s.junkP,
              junkS: t.side === 'suffix' ? s.junkS + 1 : s.junkS,
              desecratedUsed: 1,
            });
            actions.push({
              id: actId,
              title,
              actionSummary: summary,
              currencyKey: 'desecrate_bone',
              omenKeys,
              cost,
              effectiveCost: cost * (isDet ? 0.78 : 1),
              isDeterministic: false,
              rationale: note,
              transitions: [
                {
                  nextStateId: hitState,
                  prob,
                  outcomeType: hitState === GOAL_ID ? 'complete' : 'advance',
                  label: `Unveiled ${t.group.shortLabel}!`,
                },
                {
                  nextStateId: missState,
                  prob: 1 - prob,
                  outcomeType: 'recover',
                  label: 'Unveil missed (cleanable via Omen of Light)',
                },
              ],
            });
          };

          const necOmen: CurrencyOrOmenKey =
            t.side === 'prefix' ? 'omen_sinistral_necromancy' : 'omen_dextral_necromancy';

          makeDesecrateAction(
            `desecrate_${t.group.id}`,
            `Desecrate (${t.group.shortLabel})`,
            `Abyssal Desecration Bone -> 3-choice unveil for ${t.group.shortLabel}`,
            [],
            p.desecrate_bone,
            baseProb,
            `3-choice Desecrated unveil gives ${Math.round(baseProb * 100)}% hit rate.`
          );

          if (openP > 0 && openS > 0) {
            makeDesecrateAction(
              `desecrate_necro_${t.group.id}`,
              `${t.side === 'prefix' ? 'Sinistral' : 'Dextral'} Necromancy + Desecrate`,
              `${t.side === 'prefix' ? 'Omen of Sinistral' : 'Omen of Dextral'} Necromancy + Bone`,
              [necOmen],
              p.desecrate_bone + p[necOmen],
              baseProb,
              `Locks Desecration strictly to ${t.side} slots (${Math.round(baseProb * 100)}% hit rate).`
            );
          }

          makeDesecrateAction(
            `desecrate_echoes_${t.group.id}`,
            `Abyssal Echoes + Desecrate (${t.group.shortLabel})`,
            `Omen of Abyssal Echoes + Desecration Bone (rerolls unveil once)`,
            ['omen_abyssal_echoes'],
            p.desecrate_bone + p.omen_abyssal_echoes,
            echoesProb,
            `Rerolls the 3-choice unveil once, boosting hit rate from ${Math.round(baseProb * 100)}% to ${Math.round(echoesProb * 100)}%.`
          );
        }
      }

      if (s.desecratedUsed === 1 && effJunkP + effJunkS > 0) {
        const removeP = effJunkP > 0 && (effJunkS === 0 || effJunkP >= effJunkS);
        const nextId = addState({
          ...s,
          junkP: removeP ? s.junkP - 1 : s.junkP,
          junkS: !removeP ? s.junkS - 1 : s.junkS,
          desecratedUsed: 0,
        });
        actions.push({
          id: 'omen_light',
          title: 'Omen of Light',
          actionSummary: 'Cleanly remove missed Desecrated mod',
          currencyKey: 'omen_light',
          omenKeys: ['omen_light'],
          cost: p.omen_light,
          effectiveCost: p.omen_light * (isDet ? 0.68 : 1),
          isDeterministic: true,
          rationale: '100% safely removes only the Desecrated mod so you can re-roll Desecration without bricking.',
          transitions: [
            {
              nextStateId: nextId,
              prob: 1,
              outcomeType: 'recover',
              label: 'Desecrated slot cleared cleanly',
            },
          ],
        });
      }

      // 7. Annulment variants
      if (effJunkP + effJunkS > 0 && removableTotal > 0) {
        const buildAnnul = (
          scope: 'any' | 'prefix' | 'suffix',
          actId: string,
          title: string,
          summary: string,
          omenKeys: CurrencyOrOmenKey[],
          cost: number
        ) => {
          const poolP = scope === 'suffix' ? 0 : removableP;
          const poolS = scope === 'prefix' ? 0 : removableS;
          const tot = poolP + poolS;
          if (tot <= 0) return;

          const tr: Transition[] = [];
          if (poolP > 0 && effJunkP > 0) {
            const nextId = addState({ ...s, junkP: s.junkP - 1 });
            tr.push({
              nextStateId: nextId,
              prob: effJunkP / tot,
              outcomeType: 'advance',
              label: 'Annulled unwanted prefix',
            });
          }
          if (poolS > 0 && effJunkS > 0) {
            const nextId = addState({ ...s, junkS: s.junkS - 1 });
            tr.push({
              nextStateId: nextId,
              prob: effJunkS / tot,
              outcomeType: 'advance',
              label: 'Annulled unwanted suffix',
            });
          }
          if (poolP > 0 && remHitP > 0) {
            const hitTargetsP = pool.prefixTargets.filter((pt) => (s.hitMask & (1 << pt.index)) !== 0);
            for (const pt of hitTargetsP) {
              const nextId = addState({ ...s, hitMask: s.hitMask & ~(1 << pt.index) });
              tr.push({
                nextStateId: nextId,
                prob: remHitP / tot / hitTargetsP.length,
                outcomeType: 'recover',
                label: `Annulled ${pt.group.shortLabel}`,
              });
            }
          }
          if (poolS > 0 && remHitS > 0) {
            const hitTargetsS = pool.suffixTargets.filter((st) => (s.hitMask & (1 << st.index)) !== 0);
            for (const st of hitTargetsS) {
              const nextId = addState({ ...s, hitMask: s.hitMask & ~(1 << st.index) });
              tr.push({
                nextStateId: nextId,
                prob: remHitS / tot / hitTargetsS.length,
                outcomeType: 'recover',
                label: `Annulled ${st.group.shortLabel}`,
              });
            }
          }

          const safe =
            (scope === 'prefix' && remHitP === 0) ||
            (scope === 'suffix' && remHitS === 0) ||
            (scope === 'any' && remHitP + remHitS === 0);

          if (tr.length > 0) {
            actions.push({
              id: actId,
              title,
              actionSummary: summary,
              currencyKey: 'annulment',
              omenKeys,
              cost,
              effectiveCost: cost * (isDet ? (safe ? 0.7 : 1.35) : 1) + (safe ? 0 : rngPenalty),
              isDeterministic: safe,
              rationale: safe
                ? '100% safely removes only junk on that side without risking your target modifiers.'
                : 'Attempts to strip an unwanted modifier to free up an affix slot.',
              transitions: tr,
            });
          }
        };

        buildAnnul('any', 'annulment', 'Orb of Annulment', 'Remove 1 random non-fractured mod', [], p.annulment);
        if (effJunkP > 0 && removableP > 0) {
          buildAnnul(
            'prefix',
            'annul_sinistral',
            'Sinistral Annulment',
            'Omen of Sinistral Annulment + Annulment (Prefix only)',
            ['omen_sinistral_annul'],
            p.annulment + p.omen_sinistral_annul
          );
        }
        if (effJunkS > 0 && removableS > 0) {
          buildAnnul(
            'suffix',
            'annul_dextral',
            'Dextral Annulment',
            'Omen of Dextral Annulment + Annulment (Suffix only)',
            ['omen_dextral_annul'],
            p.annulment + p.omen_dextral_annul
          );
        }
      }

      // 8. Chaos Orb variants (including Greater/Perfect Chaos)
      if (removableTotal > 0 && effJunkP + effJunkS > 0) {
        const buildChaos = (
          scope: 'any' | 'prefix' | 'suffix' | 'whittling',
          actId: string,
          title: string,
          summary: string,
          currencyKey: CurrencyOrOmenKey,
          omenKeys: CurrencyOrOmenKey[],
          cost: number,
          minModFloor: number
        ) => {
          const transMap = new Map<
            number,
            { prob: number; label: string; outcomeType: Transition['outcomeType'] }
          >();
          const pushOutcome = (
            nextId: number,
            prob: number,
            label: string,
            outcomeType: Transition['outcomeType']
          ) => {
            if (prob <= 0) return;
            const cur = transMap.get(nextId);
            if (cur) cur.prob += prob;
            else transMap.set(nextId, { prob, label, outcomeType });
          };

          let pRemJunkP = 0;
          let pRemJunkS = 0;
          let pRemHitP = 0;
          let pRemHitS = 0;

          if (scope === 'whittling') {
            const junkTot = effJunkP + effJunkS;
            const hitTot = remHitP + remHitS;
            const junkBias = hitTot === 0 ? 1 : Math.min(0.88, (junkTot * 2.4) / (junkTot * 2.4 + hitTot));
            pRemJunkP = junkTot > 0 ? junkBias * (effJunkP / junkTot) : 0;
            pRemJunkS = junkTot > 0 ? junkBias * (effJunkS / junkTot) : 0;
            pRemHitP = hitTot > 0 ? (1 - junkBias) * (remHitP / hitTot) : 0;
            pRemHitS = hitTot > 0 ? (1 - junkBias) * (remHitS / hitTot) : 0;
          } else {
            const poolP = scope === 'suffix' ? 0 : removableP;
            const poolS = scope === 'prefix' ? 0 : removableS;
            const tot = poolP + poolS;
            if (tot <= 0) return;
            pRemJunkP = poolP > 0 ? effJunkP / tot : 0;
            pRemJunkS = poolS > 0 ? effJunkS / tot : 0;
            pRemHitP = poolP > 0 ? remHitP / tot : 0;
            pRemHitS = poolS > 0 ? remHitS / tot : 0;
          }

          const applyAddAfterRemove = (interState: DecodedState, remProb: number) => {
            if (remProb <= 0) return;
            const addTrans = buildAddModTransitions(interState, 2, 'both', false, minModFloor);
            for (const at of addTrans) {
              pushOutcome(at.nextStateId, remProb * at.prob, at.label, at.outcomeType);
            }
          };

          if (pRemJunkP > 0) applyAddAfterRemove({ ...s, junkP: s.junkP - 1 }, pRemJunkP);
          if (pRemJunkS > 0) applyAddAfterRemove({ ...s, junkS: s.junkS - 1 }, pRemJunkS);
          if (pRemHitP > 0) {
            const hitTargetsP = pool.prefixTargets.filter((pt) => (s.hitMask & (1 << pt.index)) !== 0);
            for (const pt of hitTargetsP) {
              applyAddAfterRemove({ ...s, hitMask: s.hitMask & ~(1 << pt.index) }, pRemHitP / hitTargetsP.length);
            }
          }
          if (pRemHitS > 0) {
            const hitTargetsS = pool.suffixTargets.filter((st) => (s.hitMask & (1 << st.index)) !== 0);
            for (const st of hitTargetsS) {
              applyAddAfterRemove({ ...s, hitMask: s.hitMask & ~(1 << st.index) }, pRemHitS / hitTargetsS.length);
            }
          }

          const transitions: Transition[] = Array.from(transMap.entries()).map(([nextStateId, v]) => ({
            nextStateId,
            prob: v.prob,
            outcomeType: v.outcomeType,
            label: v.label,
          }));

          const safe =
            (scope === 'prefix' && remHitP === 0) ||
            (scope === 'suffix' && remHitS === 0) ||
            (scope === 'any' && remHitP + remHitS === 0);

          if (transitions.length > 0) {
            actions.push({
              id: actId,
              title,
              actionSummary: summary,
              currencyKey,
              omenKeys,
              cost,
              effectiveCost: cost * (isDet ? (safe ? 0.78 : 1.25) : 1) + (safe ? 0 : rngPenalty),
              isDeterministic: safe,
              rationale:
                scope === 'whittling'
                  ? 'Rerolls the lowest-ilvl modifier on the item while protecting high-ilvl T1 targets.'
                  : safe
                  ? 'Safely rerolls a junk modifier on the targeted side without touching protected hits.'
                  : 'Removes 1 random modifier and adds 1 new modifier.',
              transitions,
            });
          }
        };

        buildChaos('any', 'chaos', 'Chaos Orb', 'Remove 1 mod, add 1 mod', 'chaos', [], p.chaos, 0);
        buildChaos('any', 'greater_chaos', 'Greater Chaos Orb', 'Remove 1 mod, add 1 mod (ilvl 55+)', 'greater_chaos', [], p.greater_chaos, 55);
        buildChaos('any', 'perfect_chaos', 'Perfect Chaos Orb', 'Remove 1 mod, add 1 mod (ilvl 70+)', 'perfect_chaos', [], p.perfect_chaos, 70);

        if (effJunkP > 0 && removableP > 0) {
          buildChaos(
            'prefix',
            'chaos_sinistral_erasure',
            'Sinistral Erasure (Chaos)',
            'Omen of Sinistral Erasure + Chaos Orb (rerolls Prefix)',
            'chaos',
            ['omen_sinistral_erasure'],
            p.chaos + p.omen_sinistral_erasure,
            0
          );
        }
        if (effJunkS > 0 && removableS > 0) {
          buildChaos(
            'suffix',
            'chaos_dextral_erasure',
            'Dextral Erasure (Chaos)',
            'Omen of Dextral Erasure + Chaos Orb (rerolls Suffix)',
            'chaos',
            ['omen_dextral_erasure'],
            p.chaos + p.omen_dextral_erasure,
            0
          );
        }
        if (remHitP + remHitS > 0 && effJunkP + effJunkS > 0) {
          buildChaos(
            'whittling',
            'chaos_whittling',
            'Omen of Whittling + Chaos',
            'Omen of Whittling + Chaos Orb (targets lowest-ilvl mod)',
            'chaos',
            ['omen_whittling'],
            p.chaos + p.omen_whittling,
            0
          );
        }
      }
    }

    stateActions[id] = actions;
  }

  const V = new Float64Array(states.length);
  const policyIdx = new Int32Array(states.length).fill(0);
  V[GOAL_ID] = 0;

  for (let id = 1; id < states.length; id++) {
    policyIdx[id] = stateActions[id].length > 0 ? 0 : -1;
  }

  const evalPolicy = (
    useEffectiveCost: boolean,
    targetArr: Float64Array,
    maxSweeps: number,
    tol: number,
    warmStart = false
  ) => {
    if (!warmStart) targetArr.fill(0);
    for (let sweep = 0; sweep < maxSweeps; sweep++) {
      let maxDelta = 0;
      for (let id = states.length - 1; id >= 1; id--) {
        const aIdx = policyIdx[id];
        if (aIdx < 0) continue;
        const act = stateActions[id][aIdx];
        let selfProb = 0;
        let exp = 0;
        for (const tr of act.transitions) {
          if (tr.nextStateId === id) selfProb += tr.prob;
          else exp += tr.prob * targetArr[tr.nextStateId];
        }
        const c = useEffectiveCost ? act.effectiveCost : act.cost;
        const nextVal = selfProb < 0.9999 ? (c + exp) / (1 - selfProb) : targetArr[id];
        const d = Math.abs(targetArr[id] - nextVal);
        if (d > maxDelta) maxDelta = d;
        targetArr[id] = nextVal;
      }
      if (maxDelta < tol) break;
    }
  };

  for (let sweep = 0; sweep < 25; sweep++) {
    let maxDelta = 0;
    for (let id = states.length - 1; id >= 1; id--) {
      const actions = stateActions[id];
      let bestVal = Infinity;
      let bestAct = policyIdx[id];
      for (let a = 0; a < actions.length; a++) {
        const act = actions[a];
        let selfProb = 0;
        let expectedFuture = 0;
        for (const tr of act.transitions) {
          if (tr.nextStateId === id) selfProb += tr.prob;
          else expectedFuture += tr.prob * V[tr.nextStateId];
        }
        if (selfProb >= 0.9999) continue;
        const val = (act.effectiveCost + expectedFuture) / (1 - selfProb);
        if (val < bestVal) {
          bestVal = val;
          bestAct = a;
        }
      }
      if (bestAct >= 0) {
        maxDelta = Math.max(maxDelta, Math.abs(V[id] - bestVal));
        V[id] = bestVal;
        policyIdx[id] = bestAct;
      }
    }
    if (maxDelta < 1e-2) break;
  }

  for (let outer = 0; outer < 6; outer++) {
    evalPolicy(true, V, 250, 1e-2, true);
    let changed = 0;

    for (let id = states.length - 1; id >= 1; id--) {
      const actions = stateActions[id];
      const curIdx = policyIdx[id];
      let bestVal = V[id];
      let bestAct = curIdx;

      for (let a = 0; a < actions.length; a++) {
        const act = actions[a];
        let selfProb = 0;
        let expectedFuture = 0;
        for (const tr of act.transitions) {
          if (tr.nextStateId === id) selfProb += tr.prob;
          else expectedFuture += tr.prob * V[tr.nextStateId];
        }
        if (selfProb >= 0.9999) continue;
        const val = (act.effectiveCost + expectedFuture) / (1 - selfProb);
        if (val < bestVal - 0.05) {
          bestVal = val;
          bestAct = a;
        }
      }

      if (bestAct !== curIdx) {
        policyIdx[id] = bestAct;
        changed++;
      }
    }

    if (changed === 0) break;
  }

  const TrueV = new Float64Array(states.length);
  if (isDet) {
    evalPolicy(false, TrueV, 1200, 1e-3, false);
  } else {
    TrueV.set(V);
    evalPolicy(false, TrueV, 600, 1e-3, true);
  }

  const steps: CraftPlanStep[] = [];
  const visitedInPath = new Set<number>();
  let curId = START_ID;
  let safetyCounter = 0;

  const describeState = (s: DecodedState): string => {
    if (s.rarity === 0) return 'Normal Base (0 mods)';
    const rarityStr = s.rarity === 1 ? 'Magic' : 'Rare';
    const hits = pool.targets
      .filter((t) => (s.hitMask & (1 << t.index)) !== 0)
      .map((t) => t.group.shortLabel);
    const junkTotal = s.junkP + s.junkS;
    const parts = [
      `${rarityStr} [${hits.length}/${pool.targets.length} targets${junkTotal > 0 ? `, ${junkTotal} junk` : ''}]`,
    ];
    if (s.fracState === 1) parts.push('Fractured P');
    if (s.fracState === 2) parts.push('Fractured S');
    if (s.fracState === 3) parts.push('Fractured Junk');
    return parts.join(' • ');
  };

  while (curId !== GOAL_ID && safetyCounter < 18) {
    safetyCounter++;
    if (visitedInPath.has(curId)) break;
    visitedInPath.add(curId);

    const aIdx = policyIdx[curId];
    if (aIdx < 0) break;
    const act = stateActions[curId][aIdx];
    const curState = states[curId];

    let bestForward: Transition | undefined;
    let bestForwardScore = Infinity;

    for (const tr of act.transitions) {
      if (tr.nextStateId === curId) continue;
      if (tr.nextStateId === GOAL_ID) {
        bestForward = tr;
        bestForwardScore = -1;
        break;
      }
      const nState = states[tr.nextStateId];
      const moreHits = countBits(nState.hitMask) > countBits(curState.hitMask);
      const gotFrac = nState.fracState > curState.fracState && nState.fracState !== 3;
      const fewerJunk =
        nState.hitMask === curState.hitMask &&
        nState.junkP + nState.junkS < curState.junkP + curState.junkS;
      const improvedValue = TrueV[tr.nextStateId] < TrueV[curId] - 0.01;

      if (moreHits || gotFrac || fewerJunk || improvedValue) {
        if (TrueV[tr.nextStateId] < bestForwardScore) {
          bestForwardScore = TrueV[tr.nextStateId];
          bestForward = tr;
        }
      }
    }

    const forwardProb = act.transitions
      .filter((tr) => tr.nextStateId === GOAL_ID || TrueV[tr.nextStateId] < TrueV[curId] - 0.01)
      .reduce((s, t) => s + t.prob, 0);

    const clampedProb = Math.max(0.01, Math.min(1, forwardProb || (bestForward?.prob ?? 1)));
    const expectedAttempts = 1 / clampedProb;

    const branches: ActionBranch[] = act.transitions
      .slice()
      .sort((a, b) => b.prob - a.prob)
      .slice(0, 4)
      .map((tr) => {
        let recoveryHint = '';
        if (tr.nextStateId !== GOAL_ID && tr.nextStateId !== curId && tr.outcomeType === 'recover') {
          const recActIdx = policyIdx[tr.nextStateId];
          if (recActIdx >= 0) {
            recoveryHint = ` → ${stateActions[tr.nextStateId][recActIdx].title}`;
          }
        }
        return {
          label: `${tr.label}${recoveryHint}`,
          probability: tr.prob,
          outcomeType: tr.outcomeType,
        };
      });

    steps.push({
      id: `${curId}_${act.id}`,
      stepNumber: steps.length + 1,
      stateLabel: describeState(curState),
      title: act.title,
      actionSummary: act.actionSummary,
      currencyKey: act.currencyKey,
      omenKeys: act.omenKeys,
      isDeterministic: act.isDeterministic,
      hitProbability: clampedProb,
      expectedAttempts,
      costPerAttemptExalt: act.cost,
      expectedStepCostExalt: act.cost * expectedAttempts,
      rationale: act.rationale,
      branches,
    });

    if (!bestForward) break;
    curId = bestForward.nextStateId;
  }

  const mc = runPolicyMonteCarlo(START_ID, GOAL_ID, states, stateActions, policyIdx, 1200);

  const expectedCostExalt = TrueV[START_ID];
  const expectedCostDivine = expectedCostExalt / Math.max(1, prices.divineToExalt);
  const guaranteedStepsCount = steps.filter((s) => s.isDeterministic).length;
  const detRatio = steps.length > 0 ? guaranteedStepsCount / steps.length : 0;
  const spreadRatio = mc.medianExalt > 0 ? mc.p90Exalt / mc.medianExalt : 1;
  const deterministicScore = Math.round(
    Math.max(10, Math.min(100, detRatio * 65 + Math.max(0, 35 - (spreadRatio - 1) * 14)))
  );

  const notes: string[] = [];
  if (initialState) {
    notes.push(`Solving from your pasted starting item (${initialState.label ?? base.name}).`);
  }
  if (steps.some((s) => s.currencyKey.startsWith('forgemark'))) {
    notes.push("Uses Forgemark at Varric's Reforging Bench to replace junk and fracture the result while keeping your good mods.");
  }
  if (steps.some((s) => s.currencyKey === 'verisium_alloy')) {
    notes.push('Uses Verisium Alloy + Crystallisation Omen for deterministic Rare mod replacement.');
  }
  if (steps.some((s) => s.currencyKey.endsWith('_flux'))) {
    notes.push('Uses Verisium Flux to convert a rolled Elemental Resistance into your target Resistance.');
  }
  if (steps.some((s) => s.currencyKey === 'fracturing')) {
    notes.push('Locks a core target modifier with a Fracturing Orb to protect it from Chaos/Annul/Essence.');
  }
  if (steps.some((s) => s.omenKeys.some((o) => o.includes('crystallisation')))) {
    notes.push('Pairs Perfect Essence/Alloy with Crystallisation Omen for a 100% deterministic slam.');
  }
  if (steps.some((s) => s.currencyKey === 'desecrate_bone')) {
    notes.push('Uses Abyssal Desecration 3-choice unveil (with Necromancy/Echoes/Omen of Light support).');
  }

  const startPrefix = initialState ? 'From your starting item: ' : '';
  const verdict =
    mode === 'deterministic'
      ? `${startPrefix}Safest Guaranteed route completes in ${steps.length} main stages (${guaranteedStepsCount} deterministic) with ~${Math.round(expectedCostExalt).toLocaleString()} Ex (${expectedCostDivine.toFixed(1)} Div) expected.`
      : `${startPrefix}Cheapest Expected-Cost route averages ${Math.round(expectedCostExalt).toLocaleString()} Ex (${expectedCostDivine.toFixed(1)} Div), with 50% of crafts finishing under ${Math.round(mc.medianExalt).toLocaleString()} Ex.`;

  return {
    mode,
    expectedCostExalt,
    expectedCostDivine,
    guaranteedStepsCount,
    totalStepsCount: steps.length,
    deterministicScore,
    steps,
    monteCarlo: mc,
    verdict,
    solverNotes: notes,
    computeTimeMs: Math.round(performance.now() - startMs),
    startedFromCustomItem: Boolean(initialState),
  };
}

function runPolicyMonteCarlo(
  startId: number,
  goalId: number,
  _states: DecodedState[],
  stateActions: ActionSpec[][],
  policyIdx: Int32Array,
  runs: number
): MonteCarloSummary {
  const costs: number[] = [];
  let successes = 0;

  for (let r = 0; r < runs; r++) {
    let cur = startId;
    let totalCost = 0;
    let ops = 0;

    while (cur !== goalId && ops < 600) {
      ops++;
      const aIdx = policyIdx[cur];
      if (aIdx < 0) break;
      const act = stateActions[cur][aIdx];
      totalCost += act.cost;

      const u = Math.random();
      let cum = 0;
      let next = act.transitions[act.transitions.length - 1].nextStateId;
      for (const tr of act.transitions) {
        cum += tr.prob;
        if (u <= cum) {
          next = tr.nextStateId;
          break;
        }
      }
      cur = next;
    }

    if (cur === goalId) successes++;
    costs.push(totalCost);
  }

  costs.sort((a, b) => a - b);
  const q = (pct: number) => costs[Math.min(costs.length - 1, Math.floor(costs.length * pct))] ?? 0;
  const meanExalt = costs.reduce((a, b) => a + b, 0) / Math.max(1, costs.length);
  const minExalt = costs[0] ?? 0;
  const maxExalt = costs[costs.length - 1] ?? 0;
  const p90 = q(0.9);

  const cap = Math.max(10, q(0.95));
  const buckets = 8;
  const step = Math.max(1, (cap - minExalt) / buckets);
  const histogram = Array.from({ length: buckets }, (_, idx) => {
    const bMin = minExalt + idx * step;
    const bMax = idx === buckets - 1 ? maxExalt + 1 : minExalt + (idx + 1) * step;
    const count = costs.filter((c) => c >= bMin && (idx === buckets - 1 ? true : c < bMax)).length;
    const label =
      idx === buckets - 1
        ? `${Math.round(bMin)}+`
        : `${Math.round(bMin)}–${Math.round(bMax)}`;
    return { bucketLabel: label, count, min: bMin, max: bMax };
  });

  return {
    runs,
    meanExalt,
    medianExalt: q(0.5),
    p25Exalt: q(0.25),
    p75Exalt: q(0.75),
    p90Exalt: p90,
    minExalt,
    maxExalt,
    successRate: successes / runs,
    histogram,
  };
}

import {
  getMaxAffixesPerSide,
  getModGroupById,
  getModGroupsForBase,
  rollTierStatText,
} from '../data/poe2Data';
import { ParsedPoe2Item } from './itemParser';
import { compileModPool, getRecombinatorSuccessProb } from './probabilities';
import {
  CraftLogEntry,
  CurrencyOrOmenKey,
  ItemBase,
  MarketPrices,
  ModGroup,
  RolledMod,
  SimulatedItem,
  TargetModSpec,
} from '../types/poe2';

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function createFreshItem(base: ItemBase, ilvl: number): SimulatedItem {
  return {
    baseId: base.id,
    name: base.name,
    itemClass: base.itemClass,
    rarity: 'normal',
    ilvl,
    implicit: base.implicit,
    statsSummary: base.statsSummary,
    prefixes: [],
    suffixes: [],
    hasEssenceMod: false,
    hasDesecratedMod: false,
    runeforged: base.name.toLowerCase().startsWith('runeforged'),
    totalSpentExalt: base.defaultBaseCostExalt,
    log: [
      {
        id: uid(),
        step: 0,
        action: `Acquired ${base.name} (ilvl ${ilvl})`,
        costExalt: base.defaultBaseCostExalt,
        outcome: 'Clean Normal base ready for crafting',
        kind: 'info',
      },
    ],
  };
}

export function createItemFromParsed(
  parsed: ParsedPoe2Item,
  targets: TargetModSpec[]
): SimulatedItem {
  const markHits = (mods: RolledMod[]) =>
    mods.map((m) => ({
      ...m,
      id: m.id ?? uid(),
      isTargetHit: targets.some((t) => t.groupId === m.groupId && m.tier <= t.minTier),
    }));

  return {
    baseId: parsed.base.id,
    name: parsed.itemName || parsed.base.name,
    itemClass: parsed.base.itemClass,
    rarity: parsed.rarity,
    ilvl: parsed.ilvl,
    implicit: parsed.base.implicit,
    statsSummary: parsed.base.statsSummary,
    prefixes: markHits(parsed.prefixes),
    suffixes: markHits(parsed.suffixes),
    hasEssenceMod: parsed.hasEssenceMod,
    hasDesecratedMod: parsed.hasDesecratedMod,
    runeforged: parsed.runeforged,
    runicWardText: parsed.runeforged ? 'Runeforged (Runic Ward active)' : undefined,
    totalSpentExalt: 0,
    log: [
      {
        id: uid(),
        step: 0,
        action: `Imported ${parsed.itemName}`,
        costExalt: 0,
        outcome: `Loaded ${parsed.rarity.toUpperCase()} ${parsed.base.name} (${parsed.prefixes.length}P / ${parsed.suffixes.length}S)`,
        kind: 'info',
      },
    ],
  };
}

export function reevaluateTargetHits(
  item: SimulatedItem,
  targets: TargetModSpec[]
): SimulatedItem {
  const update = (m: RolledMod): RolledMod => ({
    ...m,
    isTargetHit: targets.some((t) => t.groupId === m.groupId && m.tier <= t.minTier),
  });
  return {
    ...item,
    prefixes: item.prefixes.map(update),
    suffixes: item.suffixes.map(update),
  };
}

function rollModFromGroup(
  group: ModGroup,
  ilvl: number,
  targets: TargetModSpec[],
  forcedTier?: number,
  minIlvlFloor = 0,
  flags?: { essenceMod?: boolean; desecrated?: boolean; fractured?: boolean }
): RolledMod {
  const validTiers = group.tiers.filter(
    (t) => t.ilvlReq <= ilvl && t.ilvlReq >= minIlvlFloor
  );
  const poolTiers =
    validTiers.length > 0 ? validTiers : group.tiers.filter((t) => t.ilvlReq <= ilvl);

  let chosen = poolTiers[poolTiers.length - 1] ?? group.tiers[0];

  if (forcedTier !== undefined) {
    chosen =
      poolTiers.find((t) => t.tier === forcedTier) ??
      poolTiers.find((t) => t.tier >= forcedTier) ??
      poolTiers[0] ??
      group.tiers[0];
  } else {
    const totalW = poolTiers.reduce((s, t) => s + t.weight, 0);
    let r = Math.random() * totalW;
    for (const t of poolTiers) {
      r -= t.weight;
      if (r <= 0) {
        chosen = t;
        break;
      }
    }
  }

  const targetSpec = targets.find((ts) => ts.groupId === group.id);
  const isTargetHit = Boolean(targetSpec && chosen.tier <= targetSpec.minTier);

  return {
    id: uid(),
    groupId: group.id,
    label: group.label,
    side: group.side,
    tier: chosen.tier,
    tierName: chosen.name,
    ilvlReq: chosen.ilvlReq,
    statText: rollTierStatText(chosen.text, Math.random()),
    tags: group.tags,
    essenceMod: flags?.essenceMod,
    desecrated: flags?.desecrated,
    fractured: flags?.fractured,
    isTargetHit,
  };
}

function rollRandomMod(
  item: SimulatedItem,
  base: ItemBase,
  targets: TargetModSpec[],
  allowedSide: 'prefix' | 'suffix' | 'both',
  useHomogenising = false,
  minIlvlFloor = 0
): RolledMod | null {
  const sideCap = item.rarity === 'magic' ? 1 : getMaxAffixesPerSide(base);
  const canP = item.prefixes.length < sideCap && allowedSide !== 'suffix';
  const canS = item.suffixes.length < sideCap && allowedSide !== 'prefix';
  if (!canP && !canS) return null;

  const existingIds = new Set([
    ...item.prefixes.map((m) => m.groupId),
    ...item.suffixes.map((m) => m.groupId),
  ]);
  const activeTags = new Set([
    ...item.prefixes.flatMap((m) => m.tags),
    ...item.suffixes.flatMap((m) => m.tags),
  ]);

  let candidates = getModGroupsForBase(base)
    .filter((g) => !g.desecratedExclusive && !existingIds.has(g.id))
    .filter((g) => {
      if (g.side === 'prefix' && !canP) return false;
      if (g.side === 'suffix' && !canS) return false;
      if (useHomogenising && activeTags.size > 0) {
        return g.tags.some((t) => activeTags.has(t));
      }
      return true;
    });

  if (candidates.length === 0) {
    candidates = getModGroupsForBase(base).filter(
      (g) =>
        !g.desecratedExclusive &&
        !existingIds.has(g.id) &&
        ((g.side === 'prefix' && canP) || (g.side === 'suffix' && canS))
    );
  }

  const groupWeights = candidates.map((g) => {
    const tiers = g.tiers.filter(
      (t) => t.ilvlReq <= item.ilvl && t.ilvlReq >= minIlvlFloor
    );
    return {
      group: g,
      weight: tiers.reduce((s, t) => s + t.weight, 0),
    };
  });

  const totalW = groupWeights.reduce((s, gw) => s + gw.weight, 0);
  if (totalW <= 0) {
    const fallback = candidates[0];
    return fallback ? rollModFromGroup(fallback, item.ilvl, targets) : null;
  }

  let r = Math.random() * totalW;
  for (const gw of groupWeights) {
    r -= gw.weight;
    if (r <= 0) {
      return rollModFromGroup(gw.group, item.ilvl, targets, undefined, minIlvlFloor);
    }
  }
  return rollModFromGroup(groupWeights[0].group, item.ilvl, targets, undefined, minIlvlFloor);
}

function addModToItem(item: SimulatedItem, mod: RolledMod): SimulatedItem {
  if (mod.side === 'prefix') {
    return { ...item, prefixes: [...item.prefixes, mod] };
  }
  return { ...item, suffixes: [...item.suffixes, mod] };
}

export interface SimulatorCommand {
  action:
    | 'transmutation'
    | 'augmentation'
    | 'regal'
    | 'alchemy'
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
    | 'toggle_forgemark_mod'
    | 'divine'
    | 'greater_essence'
    | 'perfect_essence'
    | 'desecrate_bone'
    | 'recombinator'
    | 'omen_light'
    | 'reset_base';
  activeOmens: CurrencyOrOmenKey[];
  targetGroupId?: string;
  modId?: string;
  recombPairGroupIds?: [string, string];
}

export function applySimulatorAction(
  current: SimulatedItem,
  base: ItemBase,
  targets: TargetModSpec[],
  prices: MarketPrices,
  cmd: SimulatorCommand
): SimulatedItem {
  const p = prices.pricesExalt;
  const omens = new Set(cmd.activeOmens);
  const stepNum = current.log.length;
  const maxPerSide = getMaxAffixesPerSide(base);

  const pushLog = (
    item: SimulatedItem,
    action: string,
    costExalt: number,
    outcome: string,
    kind: CraftLogEntry['kind']
  ): SimulatedItem => ({
    ...item,
    totalSpentExalt: item.totalSpentExalt + costExalt,
    log: [
      { id: uid(), step: stepNum, action, costExalt, outcome, kind },
      ...item.log.slice(0, 49),
    ],
  });

  if (cmd.action === 'toggle_forgemark_mod' && cmd.modId) {
    const toggle = (m: RolledMod): RolledMod =>
      m.id === cmd.modId && !m.fractured ? { ...m, forgemarked: !m.forgemarked } : m;
    return {
      ...current,
      prefixes: current.prefixes.map(toggle),
      suffixes: current.suffixes.map(toggle),
    };
  }

  if (cmd.action === 'reset_base') {
    const fresh = createFreshItem(base, current.ilvl);
    return {
      ...fresh,
      totalSpentExalt: current.totalSpentExalt + prices.baseCostExalt,
      log: [
        {
          id: uid(),
          step: stepNum,
          action: 'Started Fresh Base',
          costExalt: prices.baseCostExalt,
          outcome: `New Normal ${base.name} (ilvl ${current.ilvl})`,
          kind: 'reset',
        },
        ...current.log.slice(0, 49),
      ],
    };
  }

  if (cmd.action === 'runeforge_verisium') {
    if (current.runeforged) return current;
    const isFree = current.ilvl <= 55;
    const wardNote = isFree
      ? '+Runic Ward (ilvl <= 55: zero defense penalty!)'
      : '+Runic Ward (ilvl 56+: trades partial AR/EV/ES for Runic Ward buffer)';
    return pushLog(
      { ...current, runeforged: true, runicWardText: wardNote },
      'Verisium Anvil (Runeforge)',
      p.runeforge_verisium,
      wardNote,
      'lock'
    );
  }

  if (cmd.action === 'forgemark' || cmd.action === 'forgemark_sovereign') {
    const allMods = [...current.prefixes, ...current.suffixes];
    if (current.rarity !== 'rare' || allMods.some((m) => m.fractured)) {
      return current;
    }

    let markedP = current.prefixes.filter((m) => m.forgemarked);
    let markedS = current.suffixes.filter((m) => m.forgemarked);
    // If user didn't manually click a mod to mark, automatically target the first non-hit (junk) mod
    if (markedP.length + markedS.length === 0) {
      const junkP = current.prefixes.find((m) => !m.isTargetHit);
      const junkS = current.suffixes.find((m) => !m.isTargetHit);
      if (junkP) markedP = [junkP];
      else if (junkS) markedS = [junkS];
      else return current;
    }

    const markedSet = new Set([...markedP, ...markedS]);
    const floor = cmd.action === 'forgemark_sovereign' ? 50 : 0;
    const labelName =
      cmd.action === 'forgemark_sovereign'
        ? "Sovereign Forgemark (Varric's Bench)"
        : "Forgemark (Varric's Bench)";

    let next: SimulatedItem = {
      ...current,
      prefixes: current.prefixes.filter((m) => !markedSet.has(m)),
      suffixes: current.suffixes.filter((m) => !markedSet.has(m)),
    };

    const rolledSummary: string[] = [];
    let anyHit = false;

    for (const oldM of markedSet) {
      const replacement = rollRandomMod(next, base, targets, oldM.side, false, floor);
      if (replacement) {
        const fracMod: RolledMod = { ...replacement, fractured: true, forgemarked: false };
        next = addModToItem(next, fracMod);
        if (fracMod.isTargetHit) anyHit = true;
        rolledSummary.push(`T${fracMod.tier} ${fracMod.label} [Fractured]`);
      }
    }

    const totalCost = p[cmd.action] * markedSet.size;
    return pushLog(
      next,
      labelName,
      totalCost,
      `Reforged ${markedSet.size} marked mod(s) -> ${rolledSummary.join(', ')}`,
      anyHit ? 'lock' : 'miss'
    );
  }

  if (cmd.action === 'transmutation') {
    if (current.rarity !== 'normal') return current;
    const next: SimulatedItem = { ...current, rarity: 'magic' };
    const mod = rollRandomMod(next, base, targets, 'both');
    if (!mod) return current;
    return pushLog(
      addModToItem(next, mod),
      'Orb of Transmutation',
      p.transmutation,
      `Rolled T${mod.tier} ${mod.label}`,
      mod.isTargetHit ? 'hit' : 'miss'
    );
  }

  if (cmd.action === 'augmentation') {
    if (current.rarity !== 'magic' || current.prefixes.length + current.suffixes.length >= 2) {
      return current;
    }
    const mod = rollRandomMod(current, base, targets, 'both');
    if (!mod) return current;
    return pushLog(
      addModToItem(current, mod),
      'Orb of Augmentation',
      p.augmentation,
      `Added T${mod.tier} ${mod.label}`,
      mod.isTargetHit ? 'hit' : 'miss'
    );
  }

  if (cmd.action === 'regal') {
    if (current.rarity !== 'magic') return current;
    let next: SimulatedItem = { ...current, rarity: 'rare' };
    const mod = rollRandomMod(next, base, targets, 'both');
    if (mod) next = addModToItem(next, mod);
    return pushLog(
      next,
      'Regal Orb',
      p.regal,
      mod ? `Upgraded to Rare + T${mod.tier} ${mod.label}` : 'Upgraded to Rare',
      mod?.isTargetHit ? 'hit' : 'miss'
    );
  }

  if (cmd.action === 'alchemy') {
    if (current.rarity !== 'normal') return current;
    let next: SimulatedItem = { ...current, rarity: 'rare' };
    const added: RolledMod[] = [];
    for (let i = 0; i < Math.min(4, maxPerSide * 2); i++) {
      const m = rollRandomMod(next, base, targets, 'both');
      if (m) {
        next = addModToItem(next, m);
        added.push(m);
      }
    }
    const hits = added.filter((m) => m.isTargetHit).length;
    return pushLog(
      next,
      'Orb of Alchemy',
      p.alchemy,
      `Upgraded to Rare with ${added.length} mods (${hits} target hit${hits === 1 ? '' : 's'})`,
      hits > 0 ? 'hit' : 'miss'
    );
  }

  if (
    cmd.action === 'exalted' ||
    cmd.action === 'greater_exalted' ||
    cmd.action === 'perfect_exalted'
  ) {
    if (current.rarity !== 'rare') return current;
    const sin = omens.has('omen_sinistral_exalt');
    const dex = omens.has('omen_dextral_exalt');
    const greaterOmen = omens.has('omen_greater_exalt');
    const homo = omens.has('omen_homogenising_exalt');
    const side = sin && !dex ? 'prefix' : dex && !sin ? 'suffix' : 'both';

    const floor =
      cmd.action === 'perfect_exalted' ? 70 : cmd.action === 'greater_exalted' ? 55 : 0;
    const baseOrbName =
      cmd.action === 'perfect_exalted'
        ? 'Perfect Exalted Orb'
        : cmd.action === 'greater_exalted'
        ? 'Greater Exalted Orb'
        : 'Exalted Orb';
    let cost = p[cmd.action];
    const usedLabels = [baseOrbName];
    if (sin && !dex) { cost += p.omen_sinistral_exalt; usedLabels.push('Sinistral Exaltation'); }
    if (dex && !sin) { cost += p.omen_dextral_exalt; usedLabels.push('Dextral Exaltation'); }
    if (greaterOmen) { cost += p.omen_greater_exalt; usedLabels.push('Greater Exaltation'); }
    if (homo) { cost += p.omen_homogenising_exalt; usedLabels.push('Homogenising Exaltation'); }

    let next = current;
    const count = greaterOmen ? 2 : 1;
    const added: RolledMod[] = [];
    for (let i = 0; i < count; i++) {
      const m = rollRandomMod(next, base, targets, side, homo, floor);
      if (m) {
        next = addModToItem(next, m);
        added.push(m);
      }
    }
    if (added.length === 0) return current;
    const anyHit = added.some((m) => m.isTargetHit);
    return pushLog(
      next,
      usedLabels.join(' + '),
      cost,
      added.map((m) => `T${m.tier} ${m.label}`).join(' & '),
      anyHit ? 'hit' : 'miss'
    );
  }

  if (cmd.action === 'annulment') {
    if (current.rarity === 'normal') return current;
    const sin = omens.has('omen_sinistral_annul');
    const dex = omens.has('omen_dextral_annul');

    const removableP = current.prefixes.filter((m) => !m.fractured);
    const removableS = current.suffixes.filter((m) => !m.fractured);
    const poolMods = [
      ...(dex && !sin ? [] : removableP),
      ...(sin && !dex ? [] : removableS),
    ];
    if (poolMods.length === 0) return current;

    const victim = poolMods[Math.floor(Math.random() * poolMods.length)];
    const next: SimulatedItem = {
      ...current,
      prefixes: current.prefixes.filter((m) => m !== victim),
      suffixes: current.suffixes.filter((m) => m !== victim),
      hasDesecratedMod: victim.desecrated ? false : current.hasDesecratedMod,
      hasEssenceMod: victim.essenceMod ? false : current.hasEssenceMod,
    };

    let cost = p.annulment;
    let label = 'Orb of Annulment';
    if (sin && !dex) { cost += p.omen_sinistral_annul; label = 'Sinistral Annulment + Annul'; }
    if (dex && !sin) { cost += p.omen_dextral_annul; label = 'Dextral Annulment + Annul'; }

    return pushLog(
      next,
      label,
      cost,
      `Removed T${victim.tier} ${victim.label}`,
      victim.isTargetHit ? 'miss' : 'hit'
    );
  }

  if (
    cmd.action === 'chaos' ||
    cmd.action === 'greater_chaos' ||
    cmd.action === 'perfect_chaos'
  ) {
    if (current.rarity !== 'rare') return current;
    const sin = omens.has('omen_sinistral_erasure');
    const dex = omens.has('omen_dextral_erasure');
    const whittle = omens.has('omen_whittling');
    const floor =
      cmd.action === 'perfect_chaos' ? 70 : cmd.action === 'greater_chaos' ? 55 : 0;

    const removableP = current.prefixes.filter((m) => !m.fractured);
    const removableS = current.suffixes.filter((m) => !m.fractured);
    const poolMods = [
      ...(dex && !sin ? [] : removableP),
      ...(sin && !dex ? [] : removableS),
    ];
    if (poolMods.length === 0) return current;

    let victim: RolledMod;
    if (whittle) {
      const minIlvl = Math.min(...poolMods.map((m) => m.ilvlReq));
      const lowest = poolMods.filter((m) => m.ilvlReq === minIlvl);
      victim = lowest[Math.floor(Math.random() * lowest.length)];
    } else {
      victim = poolMods[Math.floor(Math.random() * poolMods.length)];
    }

    let next: SimulatedItem = {
      ...current,
      prefixes: current.prefixes.filter((m) => m !== victim),
      suffixes: current.suffixes.filter((m) => m !== victim),
      hasDesecratedMod: victim.desecrated ? false : current.hasDesecratedMod,
      hasEssenceMod: victim.essenceMod ? false : current.hasEssenceMod,
    };

    const added = rollRandomMod(next, base, targets, 'both', false, floor);
    if (added) next = addModToItem(next, added);

    let cost = p[cmd.action];
    let label =
      cmd.action === 'perfect_chaos'
        ? 'Perfect Chaos Orb'
        : cmd.action === 'greater_chaos'
        ? 'Greater Chaos Orb'
        : 'Chaos Orb';
    if (whittle) { cost += p.omen_whittling; label = `Omen of Whittling + ${label}`; }
    else if (sin && !dex) { cost += p.omen_sinistral_erasure; label = `Sinistral Erasure + ${label}`; }
    else if (dex && !sin) { cost += p.omen_dextral_erasure; label = `Dextral Erasure + ${label}`; }

    return pushLog(
      next,
      label,
      cost,
      `Removed ${victim.label} -> Added ${added ? `T${added.tier} ${added.label}` : 'nothing'}`,
      added?.isTargetHit ? 'hit' : 'miss'
    );
  }

  if (cmd.action === 'fracturing') {
    const allMods = [...current.prefixes, ...current.suffixes];
    if (current.rarity !== 'rare' || allMods.length < 4 || allMods.some((m) => m.fractured)) {
      return current;
    }
    const chosen = allMods[Math.floor(Math.random() * allMods.length)];
    const next: SimulatedItem = {
      ...current,
      prefixes: current.prefixes.map((m) => (m === chosen ? { ...m, fractured: true } : m)),
      suffixes: current.suffixes.map((m) => (m === chosen ? { ...m, fractured: true } : m)),
    };
    return pushLog(
      next,
      'Fracturing Orb',
      p.fracturing,
      `Fractured ${chosen.label} (T${chosen.tier}) permanently!`,
      chosen.isTargetHit ? 'lock' : 'miss'
    );
  }

  if (cmd.action === 'divine') {
    const reroll = (m: RolledMod): RolledMod => {
      const grp = getModGroupById(m.groupId);
      const tier = grp?.tiers.find((t) => t.tier === m.tier);
      if (!tier) return m;
      return { ...m, statText: rollTierStatText(tier.text, Math.random()) };
    };
    const next: SimulatedItem = {
      ...current,
      prefixes: current.prefixes.map(reroll),
      suffixes: current.suffixes.map(reroll),
    };
    return pushLog(next, 'Divine Orb', p.divine, 'Rerolled modifier values within tiers', 'info');
  }

  if (cmd.action === 'greater_essence') {
    if (current.rarity === 'rare' || current.hasEssenceMod || !cmd.targetGroupId) return current;
    const grp = getModGroupById(cmd.targetGroupId);
    if (!grp || !grp.essenceFamily) return current;
    const mod = rollModFromGroup(grp, current.ilvl, targets, grp.greaterEssenceTier ?? 2, 0, {
      essenceMod: true,
    });
    const nextRarity = current.rarity === 'normal' ? 'magic' : 'rare';
    const next = addModToItem({ ...current, rarity: nextRarity, hasEssenceMod: true }, mod);
    return pushLog(
      next,
      `Greater Essence (${grp.shortLabel})`,
      p.greater_essence,
      `Guaranteed T${mod.tier} ${mod.label}`,
      'lock'
    );
  }

  if (cmd.action === 'perfect_essence') {
    if (current.rarity !== 'rare' || current.hasEssenceMod || !cmd.targetGroupId) return current;
    const grp = getModGroupById(cmd.targetGroupId);
    if (!grp || !grp.essenceFamily) return current;

    const sin = omens.has('omen_sinistral_crystallisation');
    const dex = omens.has('omen_dextral_crystallisation');

    const removableP = current.prefixes.filter((m) => !m.fractured);
    const removableS = current.suffixes.filter((m) => !m.fractured);
    const poolMods = [
      ...(dex && !sin ? [] : removableP),
      ...(sin && !dex ? [] : removableS),
    ];
    if (poolMods.length === 0) return current;

    const victim = poolMods[Math.floor(Math.random() * poolMods.length)];
    const afterRemove: SimulatedItem = {
      ...current,
      prefixes: current.prefixes.filter((m) => m !== victim),
      suffixes: current.suffixes.filter((m) => m !== victim),
      hasDesecratedMod: victim.desecrated ? false : current.hasDesecratedMod,
    };

    const sideCount =
      grp.side === 'prefix' ? afterRemove.prefixes.length : afterRemove.suffixes.length;
    if (sideCount >= maxPerSide) return current;

    const mod = rollModFromGroup(grp, current.ilvl, targets, grp.perfectEssenceTier ?? 1, 0, {
      essenceMod: true,
    });
    const next = addModToItem({ ...afterRemove, hasEssenceMod: true }, mod);

    let cost = p.perfect_essence;
    let label = `Perfect Essence (${grp.shortLabel})`;
    if (sin && !dex) { cost += p.omen_sinistral_crystallisation; label += ' + Sinistral Cryst.'; }
    if (dex && !sin) { cost += p.omen_dextral_crystallisation; label += ' + Dextral Cryst.'; }

    return pushLog(
      next,
      label,
      cost,
      `Removed ${victim.label} -> Guaranteed T${mod.tier} ${mod.label}`,
      victim.isTargetHit ? 'miss' : 'lock'
    );
  }

  if (cmd.action === 'desecrate_bone') {
    if (current.rarity !== 'rare' || current.hasDesecratedMod) return current;
    const pool = compileModPool(base, current.ilvl, targets);
    const target =
      pool.targets.find((t) => t.group.id === cmd.targetGroupId && t.canDesecrate) ??
      pool.targets.find((t) => t.canDesecrate);

    const openP = maxPerSide - current.prefixes.length;
    const openS = maxPerSide - current.suffixes.length;
    if (openP + openS === 0) return current;

    const desiredSide =
      target && ((target.side === 'prefix' && openP > 0) || (target.side === 'suffix' && openS > 0))
        ? target.side
        : openP > 0
        ? 'prefix'
        : 'suffix';

    const hit = target && target.side === desiredSide && Math.random() < target.desecrateHitProb;
    const mod = hit
      ? rollModFromGroup(target.group, current.ilvl, targets, undefined, 0, { desecrated: true })
      : (() => {
          const r = rollRandomMod(current, base, targets, desiredSide);
          return r ? { ...r, desecrated: true } : null;
        })();

    if (!mod) return current;
    const next = addModToItem({ ...current, hasDesecratedMod: true }, mod);
    return pushLog(
      next,
      'Abyssal Desecration Bone',
      p.desecrate_bone,
      hit ? `Unveiled T${mod.tier} ${mod.label}!` : `Unveil missed (${mod.label}) — use Omen of Light to reset`,
      hit ? 'hit' : 'miss'
    );
  }

  if (cmd.action === 'omen_light') {
    const desMod = [...current.prefixes, ...current.suffixes].find((m) => m.desecrated);
    if (!desMod) return current;
    const next: SimulatedItem = {
      ...current,
      prefixes: current.prefixes.filter((m) => m !== desMod),
      suffixes: current.suffixes.filter((m) => m !== desMod),
      hasDesecratedMod: false,
    };
    return pushLog(
      next,
      'Omen of Light',
      p.omen_light,
      `Cleanly stripped Desecrated mod (${desMod.label})`,
      'lock'
    );
  }

  if (cmd.action === 'recombinator') {
    const pool = compileModPool(base, current.ilvl, targets);
    const tA =
      pool.targets.find((t) => t.group.id === cmd.recombPairGroupIds?.[0]) ?? pool.targets[0];
    const tB =
      pool.targets.find((t) => t.group.id === cmd.recombPairGroupIds?.[1]) ?? pool.targets[1];
    if (!tA || !tB || tA.group.id === tB.group.id) return current;

    const prob = getRecombinatorSuccessProb(tA, tB);
    const cost = p.recombinator + prices.baseCostExalt * 2 + p.greater_essence;
    const success = Math.random() < prob;

    if (!success) {
      const fresh = createFreshItem(base, current.ilvl);
      return {
        ...fresh,
        totalSpentExalt: current.totalSpentExalt + cost,
        log: [
          {
            id: uid(),
            step: stepNum,
            action: `Recombinator (${tA.group.shortLabel} + ${tB.group.shortLabel})`,
            costExalt: cost,
            outcome: `Merge failed (${Math.round(prob * 100)}% odds) — item destroyed`,
            kind: 'reset',
          },
          ...current.log.slice(0, 49),
        ],
      };
    }

    const modA = rollModFromGroup(tA.group, current.ilvl, targets, tA.spec.minTier);
    const modB = rollModFromGroup(tB.group, current.ilvl, targets, tB.spec.minTier);
    let next: SimulatedItem = {
      ...createFreshItem(base, current.ilvl),
      rarity: 'rare',
      totalSpentExalt: current.totalSpentExalt,
      log: current.log,
    };
    next = addModToItem(next, modA);
    next = addModToItem(next, modB);
    return pushLog(
      next,
      `Recombinator (${tA.group.shortLabel} + ${tB.group.shortLabel})`,
      cost,
      `Merged! Clean 2-mod Rare with ${modA.label} & ${modB.label}`,
      'lock'
    );
  }

  return current;
}

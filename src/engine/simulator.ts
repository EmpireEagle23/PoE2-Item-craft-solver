import {
  getMaxAffixesPerSide,
  getModGroupById,
  getModGroupsForBase,
  rollTierStatText,
} from '../data/poe2Data';
import { ParsedPoe2Item } from './itemParser';
import { compileModPool } from './probabilities';
import {
  CraftLogEntry,
  CurrencyOrOmenKey,
  ItemBase,
  MarketPrices,
  ModGroup,
  ModTag,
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
  flags?: { essenceMod?: boolean; desecrated?: boolean; fractured?: boolean; bloodmarked?: boolean }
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
    bloodmarked: flags?.bloodmarked,
    isTargetHit,
  };
}

function rollRandomMod(
  item: SimulatedItem,
  base: ItemBase,
  targets: TargetModSpec[],
  allowedSide: 'prefix' | 'suffix' | 'both',
  focusTags?: Set<ModTag>,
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

  let candidates = getModGroupsForBase(base)
    .filter((g) => !g.desecratedExclusive && !existingIds.has(g.id))
    .filter((g) => {
      if (g.side === 'prefix' && !canP) return false;
      if (g.side === 'suffix' && !canS) return false;
      if (focusTags && focusTags.size > 0) {
        return g.tags.some((t) => focusTags.has(t));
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
    | 'greater_transmutation'
    | 'perfect_transmutation'
    | 'augmentation'
    | 'greater_augmentation'
    | 'perfect_augmentation'
    | 'regal'
    | 'greater_regal'
    | 'perfect_regal'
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
    | 'forgemark_greater'
    | 'forgemark_sovereign'
    | 'forgemark_upgrading'
    | 'bloodvial'
    | 'runeforge_verisium'
    | 'verisium_alloy'
    | 'blazing_flux'
    | 'chilling_flux'
    | 'crackling_flux'
    | 'void_flux'
    | 'catalyst'
    | 'liquid_emotion'
    | 'liquid_contempt'
    | 'vaal'
    | 'vaal_infuser'
    | 'hinekora_lock'
    | 'toggle_forgemark_mod'
    | 'divine'
    | 'blessed'
    | 'greater_essence'
    | 'perfect_essence'
    | 'essence_breach'
    | 'desecrate_bone'
    | 'omen_light'
    | 'reset_base';
  activeOmens: CurrencyOrOmenKey[];
  targetGroupId?: string;
  modId?: string;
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
    hinekoraActive: false,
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

  if (current.corrupted) {
    return pushLog(current, 'Blocked (Corrupted)', 0, 'Corrupted items cannot be modified with standard currency.', 'info');
  }

  if (cmd.action === 'hinekora_lock') {
    return pushLog(
      { ...current, hinekoraActive: true },
      "Hinekora's Lock",
      p.hinekora_lock,
      'Foresight active — previewing your next craft outcome safely',
      'lock'
    );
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

  if (cmd.action === 'catalyst') {
    if (base.itemClass !== 'Rings' && base.itemClass !== 'Amulets') return current;
    const firstTargetTag = targets
      .map((t) => getModGroupById(t.groupId)?.tags[0])
      .find(Boolean) ?? 'resistance';
    return pushLog(
      { ...current, catalystTag: firstTargetTag, catalystQuality: 20 },
      'Catalyst (+20% Quality)',
      p.catalyst,
      `Applied 20% ${firstTargetTag} Catalyst Quality (ready for Catalysing Exaltation)`,
      'lock'
    );
  }

  if (
    cmd.action === 'blazing_flux' ||
    cmd.action === 'chilling_flux' ||
    cmd.action === 'crackling_flux' ||
    cmd.action === 'void_flux'
  ) {
    const targetTag: ModTag =
      cmd.action === 'blazing_flux'
        ? 'fire'
        : cmd.action === 'chilling_flux'
        ? 'cold'
        : cmd.action === 'crackling_flux'
        ? 'lightning'
        : 'chaos';
    const sourceTags: ModTag[] = (['fire', 'cold', 'lightning'] as ModTag[]).filter(
      (t) => t !== targetTag
    );
    const eleResMod = current.suffixes.find(
      (m) =>
        !m.fractured &&
        m.tags.includes('resistance') &&
        m.tags.some((t) => sourceTags.includes(t))
    );
    if (!eleResMod) {
      return pushLog(
        current,
        cmd.action.replace('_', ' '),
        0,
        'No convertible Elemental Resistance suffix found on item',
        'miss'
      );
    }

    const baseGroups = getModGroupsForBase(base);
    const destGroup = baseGroups.find(
      (g) =>
        g.side === 'suffix' &&
        g.tags.includes('resistance') &&
        g.tags.includes(targetTag) &&
        !g.desecratedExclusive
    );
    if (!destGroup) return current;

    const converted = rollModFromGroup(
      destGroup,
      current.ilvl,
      targets,
      Math.min(eleResMod.tier, destGroup.tiers.length)
    );
    const next: SimulatedItem = {
      ...current,
      suffixes: current.suffixes.map((m) => (m === eleResMod ? converted : m)),
    };
    return pushLog(
      next,
      cmd.action === 'void_flux'
        ? 'Void Flux'
        : cmd.action === 'blazing_flux'
        ? 'Blazing Flux'
        : cmd.action === 'chilling_flux'
        ? 'Chilling Flux'
        : 'Crackling Flux',
      p[cmd.action],
      `Transformed ${eleResMod.label} -> T${converted.tier} ${converted.label}`,
      converted.isTargetHit ? 'hit' : 'lock'
    );
  }

  if (cmd.action === 'forgemark_upgrading') {
    const allMods = [...current.prefixes, ...current.suffixes];
    const candidate =
      allMods.find((m) => m.forgemarked && m.tier > 1) ??
      allMods.find((m) => m.isTargetHit && m.tier > 1) ??
      allMods.find((m) => m.tier > 1);
    if (!candidate) return current;
    const grp = getModGroupById(candidate.groupId);
    if (!grp) return current;
    const upgradedTier = Math.max(1, candidate.tier - 1);
    const upgradedMod = rollModFromGroup(grp, current.ilvl, targets, upgradedTier, 0, {
      fractured: candidate.fractured,
      essenceMod: candidate.essenceMod,
      desecrated: candidate.desecrated,
    });
    const next: SimulatedItem = {
      ...current,
      prefixes: current.prefixes.map((m) => (m === candidate ? upgradedMod : m)),
      suffixes: current.suffixes.map((m) => (m === candidate ? upgradedMod : m)),
    };
    return pushLog(
      next,
      'Upgrading Forgemark (Sanguar)',
      p.forgemark_upgrading,
      `Upgraded ${candidate.label} from T${candidate.tier} -> T${upgradedTier}!`,
      'lock'
    );
  }

  if (cmd.action === 'bloodvial') {
    if (current.rarity !== 'rare' || current.suffixes.length === 0) return current;
    const victim =
      current.suffixes.find((m) => m.forgemarked && !m.fractured) ??
      current.suffixes.find((m) => !m.isTargetHit && !m.fractured) ??
      current.suffixes.find((m) => !m.fractured);
    if (!victim) return current;
    const bloodMod: RolledMod = {
      id: uid(),
      groupId: `bloodforged_${uid()}`,
      label: 'Bloodforged Suffix',
      side: 'suffix',
      tier: 1,
      tierName: 'Bloodforged',
      ilvlReq: 75,
      statText: 'Grants Bloodforged Aspect / +12% Blood-tempered Bonus (Bloodmarked)',
      tags: ['physical', 'life'],
      bloodmarked: true,
      fractured: true,
      isTargetHit: false,
    };
    const next: SimulatedItem = {
      ...current,
      suffixes: current.suffixes.map((m) => (m === victim ? bloodMod : m)),
    };
    return pushLog(
      next,
      'Bloodvial (Bloodmark)',
      p.bloodvial,
      `Replaced ${victim.label} with Bloodforged Suffix [Fractured]`,
      'lock'
    );
  }

  if (
    cmd.action === 'forgemark' ||
    cmd.action === 'forgemark_greater' ||
    cmd.action === 'forgemark_sovereign'
  ) {
    const allMods = [...current.prefixes, ...current.suffixes];
    if (current.rarity !== 'rare' || allMods.some((m) => m.fractured)) {
      return current;
    }

    let markedP = current.prefixes.filter((m) => m.forgemarked);
    let markedS = current.suffixes.filter((m) => m.forgemarked);
    if (markedP.length + markedS.length === 0) {
      const junkP = current.prefixes.find((m) => !m.isTargetHit);
      const junkS = current.suffixes.find((m) => !m.isTargetHit);
      if (junkP) markedP = [junkP];
      else if (junkS) markedS = [junkS];
      else return current;
    }

    const markedSet = new Set([...markedP, ...markedS]);
    const floor =
      cmd.action === 'forgemark_sovereign' ? 50 : cmd.action === 'forgemark_greater' ? 35 : 0;
    const labelName =
      cmd.action === 'forgemark_sovereign'
        ? "Sovereign Forgemark (Varric's Bench)"
        : cmd.action === 'forgemark_greater'
        ? "Greater Forgemark (Varric's Bench)"
        : "Forgemark (Varric's Bench)";

    let next: SimulatedItem = {
      ...current,
      prefixes: current.prefixes.filter((m) => !markedSet.has(m)),
      suffixes: current.suffixes.filter((m) => !markedSet.has(m)),
    };

    const rolledSummary: string[] = [];
    let anyHit = false;

    for (const oldM of markedSet) {
      const replacement = rollRandomMod(next, base, targets, oldM.side, undefined, floor);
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

  if (
    cmd.action === 'transmutation' ||
    cmd.action === 'greater_transmutation' ||
    cmd.action === 'perfect_transmutation'
  ) {
    if (current.rarity !== 'normal') return current;
    const floor =
      cmd.action === 'perfect_transmutation'
        ? 70
        : cmd.action === 'greater_transmutation'
        ? 55
        : 0;
    const next: SimulatedItem = { ...current, rarity: 'magic' };
    const mod = rollRandomMod(next, base, targets, 'both', undefined, floor);
    if (!mod) return current;
    const name =
      cmd.action === 'perfect_transmutation'
        ? 'Perfect Transmutation'
        : cmd.action === 'greater_transmutation'
        ? 'Greater Transmutation'
        : 'Orb of Transmutation';
    return pushLog(
      addModToItem(next, mod),
      name,
      p[cmd.action],
      `Rolled T${mod.tier} ${mod.label}`,
      mod.isTargetHit ? 'hit' : 'miss'
    );
  }

  if (
    cmd.action === 'augmentation' ||
    cmd.action === 'greater_augmentation' ||
    cmd.action === 'perfect_augmentation'
  ) {
    if (current.rarity !== 'magic' || current.prefixes.length + current.suffixes.length >= 2) {
      return current;
    }
    const floor =
      cmd.action === 'perfect_augmentation'
        ? 70
        : cmd.action === 'greater_augmentation'
        ? 55
        : 0;
    const mod = rollRandomMod(current, base, targets, 'both', undefined, floor);
    if (!mod) return current;
    const name =
      cmd.action === 'perfect_augmentation'
        ? 'Perfect Augmentation'
        : cmd.action === 'greater_augmentation'
        ? 'Greater Augmentation'
        : 'Orb of Augmentation';
    return pushLog(
      addModToItem(current, mod),
      name,
      p[cmd.action],
      `Added T${mod.tier} ${mod.label}`,
      mod.isTargetHit ? 'hit' : 'miss'
    );
  }

  if (
    cmd.action === 'regal' ||
    cmd.action === 'greater_regal' ||
    cmd.action === 'perfect_regal'
  ) {
    if (current.rarity !== 'magic') return current;
    const sin = omens.has('omen_sinistral_coronation');
    const dex = omens.has('omen_dextral_coronation');
    const side = sin && !dex ? 'prefix' : dex && !sin ? 'suffix' : 'both';
    const floor =
      cmd.action === 'perfect_regal' ? 70 : cmd.action === 'greater_regal' ? 55 : 0;

    let cost = p[cmd.action];
    const parts = [
      cmd.action === 'perfect_regal'
        ? 'Perfect Regal Orb'
        : cmd.action === 'greater_regal'
        ? 'Greater Regal Orb'
        : 'Regal Orb',
    ];
    if (sin && !dex) { cost += p.omen_sinistral_coronation; parts.push('Sinistral Coronation'); }
    if (dex && !sin) { cost += p.omen_dextral_coronation; parts.push('Dextral Coronation'); }

    let next: SimulatedItem = { ...current, rarity: 'rare' };
    const mod = rollRandomMod(next, base, targets, side, undefined, floor);
    if (mod) next = addModToItem(next, mod);
    return pushLog(
      next,
      parts.join(' + '),
      cost,
      mod ? `Upgraded to Rare + T${mod.tier} ${mod.label}` : 'Upgraded to Rare',
      mod?.isTargetHit ? 'hit' : 'miss'
    );
  }

  if (cmd.action === 'alchemy') {
    if (current.rarity !== 'normal') return current;
    const sin = omens.has('omen_sinistral_alchemy');
    const dex = omens.has('omen_dextral_alchemy');
    let cost = p.alchemy;
    let label = 'Orb of Alchemy';
    if (sin && !dex) { cost += p.omen_sinistral_alchemy; label += ' + Sinistral Alchemy'; }
    if (dex && !sin) { cost += p.omen_dextral_alchemy; label += ' + Dextral Alchemy'; }

    let next: SimulatedItem = { ...current, rarity: 'rare' };
    const added: RolledMod[] = [];
    if (sin && !dex) {
      for (let i = 0; i < maxPerSide; i++) {
        const m = rollRandomMod(next, base, targets, 'prefix');
        if (m) { next = addModToItem(next, m); added.push(m); }
      }
      const s = rollRandomMod(next, base, targets, 'suffix');
      if (s) { next = addModToItem(next, s); added.push(s); }
    } else if (dex && !sin) {
      for (let i = 0; i < maxPerSide; i++) {
        const m = rollRandomMod(next, base, targets, 'suffix');
        if (m) { next = addModToItem(next, m); added.push(m); }
      }
      const pr = rollRandomMod(next, base, targets, 'prefix');
      if (pr) { next = addModToItem(next, pr); added.push(pr); }
    } else {
      for (let i = 0; i < Math.min(4, maxPerSide * 2); i++) {
        const m = rollRandomMod(next, base, targets, 'both');
        if (m) { next = addModToItem(next, m); added.push(m); }
      }
    }
    const hits = added.filter((m) => m.isTargetHit).length;
    return pushLog(
      next,
      label,
      cost,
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
    const catOmen = omens.has('omen_catalysing_exalt') && Boolean(current.catalystTag);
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
    if (catOmen) { cost += p.omen_catalysing_exalt; usedLabels.push('Catalysing Exaltation'); }

    const focusTags = catOmen && current.catalystTag ? new Set([current.catalystTag]) : undefined;
    let next: SimulatedItem = catOmen ? { ...current, catalystQuality: 0 } : current;
    const count = greaterOmen ? 2 : 1;
    const added: RolledMod[] = [];
    for (let i = 0; i < count; i++) {
      const m = rollRandomMod(next, base, targets, side, focusTags, floor);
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
    const greaterAnnul = omens.has('omen_greater_annul');

    const removableP = current.prefixes.filter((m) => !m.fractured);
    const removableS = current.suffixes.filter((m) => !m.fractured);
    let poolMods = [
      ...(dex && !sin ? [] : removableP),
      ...(sin && !dex ? [] : removableS),
    ];
    if (poolMods.length === 0) return current;

    const count = greaterAnnul ? Math.min(2, poolMods.length) : 1;
    const victims: RolledMod[] = [];
    let next = current;
    for (let i = 0; i < count; i++) {
      const idx = Math.floor(Math.random() * poolMods.length);
      const v = poolMods[idx];
      victims.push(v);
      poolMods = poolMods.filter((m) => m !== v);
      next = {
        ...next,
        prefixes: next.prefixes.filter((m) => m !== v),
        suffixes: next.suffixes.filter((m) => m !== v),
        hasDesecratedMod: v.desecrated ? false : next.hasDesecratedMod,
        hasEssenceMod: v.essenceMod ? false : next.hasEssenceMod,
      };
    }

    let cost = p.annulment;
    const parts = ['Orb of Annulment'];
    if (sin && !dex) { cost += p.omen_sinistral_annul; parts.push('Sinistral Annulment'); }
    if (dex && !sin) { cost += p.omen_dextral_annul; parts.push('Dextral Annulment'); }
    if (greaterAnnul) { cost += p.omen_greater_annul; parts.push('Greater Annulment'); }

    const anyHitLost = victims.some((v) => v.isTargetHit);
    return pushLog(
      next,
      parts.join(' + '),
      cost,
      `Removed ${victims.map((v) => `T${v.tier} ${v.label}`).join(' & ')}`,
      anyHitLost ? 'miss' : 'hit'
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

    const added = rollRandomMod(next, base, targets, 'both', undefined, floor);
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

  if (cmd.action === 'divine' || cmd.action === 'blessed') {
    const reroll = (m: RolledMod): RolledMod => {
      const grp = getModGroupById(m.groupId);
      const tier = grp?.tiers.find((t) => t.tier === m.tier);
      if (!tier) return m;
      return { ...m, statText: rollTierStatText(tier.text, Math.random()) };
    };
    const isSanctify = cmd.action === 'divine' && omens.has('omen_sanctification') && current.rarity === 'rare';
    const isBlessedOmen = cmd.action === 'divine' && omens.has('omen_blessed');
    const cost =
      cmd.action === 'blessed'
        ? p.blessed
        : p.divine + (isSanctify ? p.omen_sanctification : 0) + (isBlessedOmen ? p.omen_blessed : 0);
    const next: SimulatedItem = {
      ...current,
      sanctified: current.sanctified || isSanctify,
      prefixes: isBlessedOmen ? current.prefixes : current.prefixes.map(reroll),
      suffixes: isBlessedOmen ? current.suffixes : current.suffixes.map(reroll),
    };
    return pushLog(
      next,
      isSanctify
        ? 'Omen of Sanctification + Divine Orb'
        : isBlessedOmen
        ? 'Omen of the Blessed + Divine Orb'
        : cmd.action === 'blessed'
        ? 'Blessed Orb'
        : 'Divine Orb',
      cost,
      isSanctify
        ? 'Item Sanctified & modifier rolls randomised!'
        : isBlessedOmen || cmd.action === 'blessed'
        ? 'Rerolled Implicit modifier values'
        : 'Rerolled explicit modifier values within tiers',
      'info'
    );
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

  if (
    cmd.action === 'perfect_essence' ||
    cmd.action === 'essence_breach' ||
    cmd.action === 'verisium_alloy' ||
    cmd.action === 'liquid_emotion' ||
    cmd.action === 'liquid_contempt'
  ) {
    if (current.rarity !== 'rare') return current;
    const isEssenceType = cmd.action === 'perfect_essence' || cmd.action === 'essence_breach';
    if (isEssenceType && current.hasEssenceMod) return current;

    const grp = cmd.targetGroupId
      ? getModGroupById(cmd.targetGroupId)
      : getModGroupsForBase(base).find((g) => !g.desecratedExclusive);
    if (!grp) return current;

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

    const fracturesNew =
      cmd.action === 'essence_breach' || cmd.action === 'liquid_contempt';
    if (fracturesNew && [...afterRemove.prefixes, ...afterRemove.suffixes].some((m) => m.fractured)) {
      return current;
    }

    const mod = rollModFromGroup(grp, current.ilvl, targets, grp.perfectEssenceTier ?? 1, 0, {
      essenceMod: isEssenceType,
      fractured: fracturesNew,
    });
    const next = addModToItem(
      { ...afterRemove, hasEssenceMod: isEssenceType ? true : afterRemove.hasEssenceMod },
      mod
    );

    let cost = p[cmd.action];
    let label =
      cmd.action === 'verisium_alloy'
        ? `Verisium Alloy (${grp.shortLabel})`
        : cmd.action === 'essence_breach'
        ? `Essence of the Breach (${grp.shortLabel})`
        : cmd.action === 'liquid_contempt'
        ? `Potent Liquid Contempt (${grp.shortLabel})`
        : cmd.action === 'liquid_emotion'
        ? `Delirium Liquid (${grp.shortLabel})`
        : `Perfect Essence (${grp.shortLabel})`;
    if (sin && !dex) { cost += p.omen_sinistral_crystallisation; label += ' + Sinistral Cryst.'; }
    if (dex && !sin) { cost += p.omen_dextral_crystallisation; label += ' + Dextral Cryst.'; }

    return pushLog(
      next,
      label,
      cost,
      `Removed ${victim.label} -> Guaranteed T${mod.tier} ${mod.label}${fracturesNew ? ' [Fractured]' : ''}`,
      victim.isTargetHit ? 'miss' : 'lock'
    );
  }

  if (cmd.action === 'desecrate_bone') {
    if (current.rarity !== 'rare' || current.hasDesecratedMod) return current;
    const sinNecro = omens.has('omen_sinistral_necromancy');
    const dexNecro = omens.has('omen_dextral_necromancy');
    const echoes = omens.has('omen_abyssal_echoes');

    const pool = compileModPool(base, current.ilvl, targets);
    const target =
      pool.targets.find((t) => t.group.id === cmd.targetGroupId && t.canDesecrate) ??
      pool.targets.find((t) => t.canDesecrate);

    const openP = maxPerSide - current.prefixes.length;
    const openS = maxPerSide - current.suffixes.length;
    if (openP + openS === 0) return current;

    const desiredSide =
      sinNecro && !dexNecro && openP > 0
        ? 'prefix'
        : dexNecro && !sinNecro && openS > 0
        ? 'suffix'
        : target && ((target.side === 'prefix' && openP > 0) || (target.side === 'suffix' && openS > 0))
        ? target.side
        : openP > 0
        ? 'prefix'
        : 'suffix';

    const baseProb = target && target.side === desiredSide ? target.desecrateHitProb : 0;
    const hitProb = echoes ? 1 - (1 - baseProb) * (1 - baseProb) : baseProb;
    const hit = target && Math.random() < hitProb;

    const mod = hit
      ? rollModFromGroup(target.group, current.ilvl, targets, undefined, 0, { desecrated: true })
      : (() => {
          const r = rollRandomMod(current, base, targets, desiredSide);
          return r ? { ...r, desecrated: true } : null;
        })();

    if (!mod) return current;

    let cost = p.desecrate_bone;
    const parts = ['Abyssal Desecration Bone'];
    if (sinNecro && !dexNecro) { cost += p.omen_sinistral_necromancy; parts.push('Sinistral Necromancy'); }
    if (dexNecro && !sinNecro) { cost += p.omen_dextral_necromancy; parts.push('Dextral Necromancy'); }
    if (echoes) { cost += p.omen_abyssal_echoes; parts.push('Abyssal Echoes'); }

    const next = addModToItem({ ...current, hasDesecratedMod: true }, mod);
    return pushLog(
      next,
      parts.join(' + '),
      cost,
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

  if (cmd.action === 'vaal' || cmd.action === 'vaal_infuser') {
    const isInfuser = cmd.action === 'vaal_infuser';
    const corruptOmen = !isInfuser && omens.has('omen_corruption');
    const cost = p[cmd.action] + (corruptOmen ? p.omen_corruption : 0);

    if (isInfuser) {
      const bricksOrCorrupts = Math.random() < 0.35;
      const next: SimulatedItem = {
        ...current,
        overQuality: Math.min(30, (current.overQuality ?? 20) + 10),
        corrupted: bricksOrCorrupts,
      };
      return pushLog(
        next,
        'Vaal Infuser',
        cost,
        bricksOrCorrupts
          ? 'Over-max Quality +10% applied & item Corrupted!'
          : 'Over-max Quality +10% applied cleanly (Uncorrupted)!',
        bricksOrCorrupts ? 'miss' : 'lock'
      );
    }

    const roll = Math.random();
    if (!corruptOmen && roll < 0.25) {
      return pushLog({ ...current, corrupted: true }, 'Vaal Orb', cost, 'Corrupted — no change', 'info');
    }
    if (roll < 0.6) {
      return pushLog(
        { ...current, corrupted: true, implicit: `${current.implicit ? current.implicit + '; ' : ''}+Corrupted Enchantment` },
        corruptOmen ? 'Omen of Corruption + Vaal Orb' : 'Vaal Orb',
        cost,
        'Corrupted with a new Vaal Enchantment!',
        'lock'
      );
    }
    return pushLog(
      { ...current, corrupted: true },
      corruptOmen ? 'Omen of Corruption + Vaal Orb' : 'Vaal Orb',
      cost,
      'Corrupted — unpredictable modifier outcome',
      'miss'
    );
  }

  return current;
}

import { getModGroupsForBase, ITEM_BASES } from '../data/poe2Data';
import {
  InitialCraftState,
  ItemBase,
  ModGroup,
  Rarity,
  RolledMod,
  TargetModSpec,
} from '../types/poe2';

export interface ParsedPoe2Item {
  base: ItemBase;
  ilvl: number;
  rarity: Rarity;
  itemName: string;
  runeforged: boolean;
  prefixes: RolledMod[];
  suffixes: RolledMod[];
  targets: TargetModSpec[];
  unmatchedLines: string[];
  hasEssenceMod: boolean;
  hasDesecratedMod: boolean;
  initialState: InitialCraftState;
  warnings: string[];
}

function normalizeForMatch(line: string): string {
  return line
    .replace(/\((?:fractured|desecrated|crafted|implicit|essence|forgemarked|augmented)\)/gi, '')
    .replace(/[+-]?\d+(?:\.\d+)?/g, '#')
    .replace(/#+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractNumbers(line: string): number[] {
  const matches = line.match(/\d+(?:\.\d+)?/g);
  return matches ? matches.map(Number) : [];
}

function extractTierRangeNums(tierText: string): [number, number][] {
  const ranges: [number, number][] = [];
  const regex = /\((\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\)|(?<![a-zA-Z])(\d+(?:\.\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(tierText)) !== null) {
    if (m[1] !== undefined && m[2] !== undefined) {
      ranges.push([parseFloat(m[1]), parseFloat(m[2])]);
    } else if (m[3] !== undefined) {
      const v = parseFloat(m[3]);
      ranges.push([v, v]);
    }
  }
  return ranges;
}

function inferTierFromNumbers(group: ModGroup, nums: number[], explicitTierHint?: number): number {
  if (explicitTierHint && explicitTierHint >= 1 && explicitTierHint <= group.tiers.length) {
    return explicitTierHint;
  }
  if (nums.length === 0) return 1;

  for (const tier of group.tiers) {
    const ranges = extractTierRangeNums(tier.text);
    if (ranges.length === 0) continue;
    const val = nums[0];
    const [min, max] = ranges[0];
    if (val >= min - 0.01 && val <= max + 0.01) {
      return tier.tier;
    }
  }

  // Fallback to closest tier by first number
  let bestTier = group.tiers[0]?.tier ?? 1;
  let bestDist = Infinity;
  for (const tier of group.tiers) {
    const ranges = extractTierRangeNums(tier.text);
    if (ranges.length === 0) continue;
    const mid = (ranges[0][0] + ranges[0][1]) / 2;
    const dist = Math.abs(nums[0] - mid);
    if (dist < bestDist) {
      bestDist = dist;
      bestTier = tier.tier;
    }
  }
  return bestTier;
}

function matchModGroup(line: string, groups: ModGroup[]): ModGroup | undefined {
  const normLine = normalizeForMatch(line);

  // 1. Exact normalized label match
  for (const g of groups) {
    if (normalizeForMatch(g.label) === normLine) return g;
  }

  // 2. Compare against each tier's normalized text
  for (const g of groups) {
    for (const t of g.tiers) {
      if (normalizeForMatch(t.text) === normLine) return g;
    }
  }

  // 3. Token overlap fuzzy match
  const lineWords = new Set(
    normLine
      .replace(/[^a-z\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3)
  );
  let bestGroup: ModGroup | undefined;
  let bestScore = 0;

  for (const g of groups) {
    const gWords = normalizeForMatch(g.label)
      .replace(/[^a-z\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3);
    if (gWords.length === 0) continue;
    let hits = 0;
    for (const w of gWords) {
      if (lineWords.has(w)) hits++;
    }
    const score = hits / Math.max(gWords.length, lineWords.size);
    if (score > bestScore && score >= 0.6) {
      bestScore = score;
      bestGroup = g;
    }
  }

  return bestGroup;
}

function findMatchingBase(headerLines: string[], itemClassLine: string): ItemBase | undefined {
  const clsClean = itemClassLine.replace(/^Item Class:\s*/i, '').trim().toLowerCase();
  const candidates = headerLines
    .filter((l) => !/^Item Class:|^Rarity:/i.test(l))
    .map((l) => l.replace(/^Superior\s+/i, '').trim());

  // Exact name match in matching class first
  for (const cand of candidates.slice().reverse()) {
    const exactInCls = ITEM_BASES.find(
      (b) =>
        b.name.toLowerCase() === cand.toLowerCase() &&
        (!clsClean || b.itemClass.toLowerCase().includes(clsClean) || clsClean.includes(b.itemClass.toLowerCase()))
    );
    if (exactInCls) return exactInCls;

    const exactAny = ITEM_BASES.find((b) => b.name.toLowerCase() === cand.toLowerCase());
    if (exactAny) return exactAny;
  }

  // Magic item substring match (e.g. "Hale Dueling Wand of Unmaking")
  for (const cand of candidates.slice().reverse()) {
    const sorted = ITEM_BASES.slice().sort((a, b) => b.name.length - a.name.length);
    const subMatch = sorted.find(
      (b) =>
        cand.toLowerCase().includes(b.name.toLowerCase()) &&
        (!clsClean || b.itemClass.toLowerCase().includes(clsClean) || clsClean.includes(b.itemClass.toLowerCase()))
    );
    if (subMatch) return subMatch;
  }

  // Fallback to first base in class
  if (clsClean) {
    return ITEM_BASES.find(
      (b) =>
        b.itemClass.toLowerCase() === clsClean ||
        b.itemClass.toLowerCase().includes(clsClean)
    );
  }
  return undefined;
}

export function parsePoe2ItemText(rawText: string): ParsedPoe2Item {
  const text = rawText.replace(/\r\n/g, '\n').trim();
  const sections = text.split(/\n-{4,}\n/).map((s) =>
    s
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
  );

  const warnings: string[] = [];
  const header = sections[0] ?? [];
  const itemClassLine = header.find((l) => /^Item Class:/i.test(l)) ?? '';
  const rarityLine = header.find((l) => /^Rarity:/i.test(l)) ?? 'Rarity: Rare';
  const rawRarity = rarityLine.replace(/^Rarity:\s*/i, '').trim().toLowerCase();
  const rarity: Rarity =
    rawRarity === 'normal' ? 'normal' : rawRarity === 'magic' ? 'magic' : 'rare';

  if (rawRarity === 'unique') {
    warnings.push('Unique rarity detected — parsed explicit stats onto its matching Rare base pool.');
  }

  const matchedBase = findMatchingBase(header, itemClassLine);
  const base = matchedBase ?? ITEM_BASES[0];
  if (!matchedBase) {
    warnings.push(`Could not match base item from header; defaulted to ${base.name}.`);
  }

  const nameLines = header.filter((l) => !/^Item Class:|^Rarity:/i.test(l));
  const itemName = nameLines[0] ?? base.name;

  let ilvl = base.defaultIlvl;
  let runeforged = base.name.toLowerCase().startsWith('runeforged');

  const rawModEntries: {
    line: string;
    sideHint?: 'prefix' | 'suffix';
    tierHint?: number;
    fractured: boolean;
    desecrated: boolean;
    essence: boolean;
    forgemarked: boolean;
  }[] = [];

  const SKIP_SECTION_RE =
    /^(Quality:|Requirements:|Level:|Str:|Dex:|Int:|Armour:|Evasion|Energy Shield:|Block Chance:|Physical Damage:|Elemental Damage:|Chaos Damage:|Critical Hit Chance:|Attacks per Second:|Sockets:|Note:|Corrupted$|Unidentified$|Mirrored$|Split$)/i;

  for (let sIdx = 1; sIdx < sections.length; sIdx++) {
    const lines = sections[sIdx];
    if (!lines || lines.length === 0) continue;

    // Check ilvl
    let isMetaSection = false;
    for (const l of lines) {
      const ilvlMatch = l.match(/^Item Level:\s*(\d+)/i);
      if (ilvlMatch) {
        ilvl = Math.max(1, Math.min(86, parseInt(ilvlMatch[1], 10)));
        isMetaSection = true;
      }
      if (/runic ward|runeforged/i.test(l)) {
        runeforged = true;
      }
    }
    if (isMetaSection) continue;
    if (lines.every((l) => SKIP_SECTION_RE.test(l) || /^Item Level:/i.test(l))) continue;
    if (lines.some((l) => /\(implicit\)$/i.test(l))) continue;

    // Check if this is an explicit mod section (skip requirements/stats blocks)
    if (lines.some((l) => /^(Requirements:|Sockets:|Physical Damage:|Attacks per Second:|Armour:|Energy Shield:|Evasion)/i.test(l))) {
      continue;
    }

    let pendingSide: 'prefix' | 'suffix' | undefined;
    let pendingTier: number | undefined;
    let pendingEssence = false;

    for (const l of lines) {
      const advMatch = l.match(/^\{.*?(Prefix|Suffix)\s+Modifier.*?(?:\(Tier:\s*(\d+)\))?/i);
      if (advMatch) {
        pendingSide = advMatch[1].toLowerCase() === 'prefix' ? 'prefix' : 'suffix';
        pendingTier = advMatch[2] ? parseInt(advMatch[2], 10) : undefined;
        pendingEssence = /essence/i.test(l);
        continue;
      }
      if (/^\{/.test(l)) continue;
      if (SKIP_SECTION_RE.test(l)) continue;
      if (/^(Runeforged|Item Level:)/i.test(l)) continue;

      rawModEntries.push({
        line: l,
        sideHint: pendingSide,
        tierHint: pendingTier,
        fractured: /\(fractured\)/i.test(l),
        desecrated: /\(desecrated\)/i.test(l),
        essence: pendingEssence || /\(essence\)/i.test(l),
        forgemarked: /\(forgemarked?\)/i.test(l),
      });
      pendingSide = undefined;
      pendingTier = undefined;
      pendingEssence = false;
    }
  }

  const baseGroups = getModGroupsForBase(base);
  const prefixes: RolledMod[] = [];
  const suffixes: RolledMod[] = [];
  const targets: TargetModSpec[] = [];
  const unmatchedLines: string[] = [];
  const seenGroupIds = new Set<string>();
  const maxPerSide = base.itemClass === 'Jewels' ? 2 : 3;

  for (const entry of rawModEntries) {
    const cleanLine = entry.line
      .replace(/\((?:fractured|desecrated|crafted|essence|forgemarked?|augmented)\)/gi, '')
      .trim();
    const matchedGroup = matchModGroup(cleanLine, baseGroups);

    if (!matchedGroup) {
      unmatchedLines.push(cleanLine);
      const fallbackSide =
        entry.sideHint ?? (prefixes.length < maxPerSide ? 'prefix' : 'suffix');
      const fillerMod: RolledMod = {
        groupId: `unmatched_${unmatchedLines.length}`,
        label: cleanLine,
        side: fallbackSide,
        tier: entry.tierHint ?? 2,
        tierName: 'Parsed',
        ilvlReq: Math.min(ilvl, 50),
        statText: cleanLine,
        tags: [],
        fractured: entry.fractured,
        desecrated: entry.desecrated,
        essenceMod: entry.essence,
        forgemarked: entry.forgemarked,
        isTargetHit: false,
      };
      if (fallbackSide === 'prefix' && prefixes.length < maxPerSide) prefixes.push(fillerMod);
      else if (suffixes.length < maxPerSide) suffixes.push(fillerMod);
      continue;
    }

    const nums = extractNumbers(cleanLine);
    const tier = inferTierFromNumbers(matchedGroup, nums, entry.tierHint);
    const tierObj = matchedGroup.tiers.find((t) => t.tier === tier) ?? matchedGroup.tiers[0];

    const rolled: RolledMod = {
      groupId: matchedGroup.id,
      label: matchedGroup.label,
      side: matchedGroup.side,
      tier,
      tierName: tierObj?.name ?? `T${tier}`,
      ilvlReq: tierObj?.ilvlReq ?? 1,
      statText: cleanLine,
      tags: matchedGroup.tags,
      fractured: entry.fractured,
      desecrated: entry.desecrated || Boolean(matchedGroup.desecratedExclusive),
      essenceMod: entry.essence,
      forgemarked: entry.forgemarked,
      isTargetHit: true,
    };

    if (matchedGroup.side === 'prefix' && prefixes.length < maxPerSide) {
      prefixes.push(rolled);
    } else if (matchedGroup.side === 'suffix' && suffixes.length < maxPerSide) {
      suffixes.push(rolled);
    }

    if (!seenGroupIds.has(matchedGroup.id) && targets.length < maxPerSide * 2) {
      seenGroupIds.add(matchedGroup.id);
      targets.push({ groupId: matchedGroup.id, minTier: Math.min(3, Math.max(1, tier)) });
    }
  }

  const hasEssenceMod = [...prefixes, ...suffixes].some((m) => m.essenceMod);
  const hasDesecratedMod = [...prefixes, ...suffixes].some((m) => m.desecrated);

  return {
    base,
    ilvl,
    rarity,
    itemName,
    runeforged,
    prefixes,
    suffixes,
    targets,
    unmatchedLines,
    hasEssenceMod,
    hasDesecratedMod,
    initialState: {
      rarity,
      prefixes,
      suffixes,
      hasEssenceMod,
      hasDesecratedMod,
      runeforged,
      label: `${itemName} (${base.name})`,
    },
    warnings,
  };
}

export const SAMPLE_CLIPBOARD_TARGET = `Item Class: Wands
Rarity: Rare
Storm Spire
Dueling Wand
--------
Quality: +20% (augmented)
Item Level: 82
--------
+5 to Level of all Spell Skills
105% more Spell Damage
28% increased Cast Speed
98% increased Critical Hit Chance for Spells`;

export const SAMPLE_CLIPBOARD_STARTING = `Item Class: Bows
Rarity: Rare
Viper Song
Gemini Bow
--------
Physical Damage: 88-162
Critical Hit Chance: 5.00%
Attacks per Second: 1.15
Item Level: 82
--------
Bow Attacks have +50% Surpassing chance to fire an additional Projectile (implicit)
--------
168% increased Physical Damage (fractured)
+14% to Accuracy Rating
Gain 12 Life per enemy killed
+21% increased Attack Speed`;

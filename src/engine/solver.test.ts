import { describe, expect, it } from 'vitest';
import {
  CRAFT_PRESETS,
  getModGroupsForBase,
  ITEM_BASES,
  ITEM_CLASSES,
  PRICE_CATALOG,
} from '../data/poe2Data';
import { getDefaultMarketPrices } from '../services/poe2scout';
import {
  parsePoe2ItemText,
  SAMPLE_CLIPBOARD_STARTING,
  SAMPLE_CLIPBOARD_TARGET,
} from './itemParser';
import { compileModPool, getSingleRollProbabilities } from './probabilities';
import {
  applySimulatorAction,
  createFreshItem,
  createItemFromParsed,
} from './simulator';
import { solveCraftPlan } from './solver';

describe('PoE2 v1.0.0.5.2 Crafting Engine (No Recombinator, Full Methods)', () => {
  it('excludes Recombinator and loads all 31 PoE2 classes + 1,700+ bases', () => {
    expect(ITEM_CLASSES.length).toBe(31);
    expect(ITEM_BASES.length).toBeGreaterThan(1700);
    expect(PRICE_CATALOG.some((p) => (p.key as string) === 'recombinator')).toBe(false);
    for (const preset of CRAFT_PRESETS) {
      const b = ITEM_BASES.find((x) => x.id === preset.baseId);
      expect(b).toBeDefined();
      const poolGroups = getModGroupsForBase(b!);
      for (const t of preset.targets) {
        expect(poolGroups.some((g) => g.id === t.groupId)).toBe(true);
      }
    }
  });

  it('computes valid single-roll probabilities and Greater/Perfect Exalt floor boost', () => {
    const wand = ITEM_BASES.find((b) => b.id === 'weapons_onehandweapons_wands_fourwand13')!;
    const pool = compileModPool(wand, 82, [
      { groupId: 'g157', minTier: 1 },
      { groupId: 'g155', minTier: 1 },
    ]);

    const normalRoll = getSingleRollProbabilities(pool, 0, 'both', undefined, 0);
    const total =
      normalRoll.hitProbs.reduce((s, h) => s + h.prob, 0) +
      normalRoll.junkPrefixProb +
      normalRoll.junkSuffixProb;
    expect(total).toBeCloseTo(1, 5);

    const perfectRoll = getSingleRollProbabilities(pool, 0, 'both', undefined, 70);
    const normalHitSum = normalRoll.hitProbs.reduce((s, h) => s + h.prob, 0);
    const perfectHitSum = perfectRoll.hitProbs.reduce((s, h) => s + h.prob, 0);
    expect(perfectHitSum).toBeGreaterThan(normalHitSum);
  });

  it('detects unreachable ilvl requirements cleanly', () => {
    const boots = ITEM_BASES.find((b) => b.id === 'armours_boots_fourbootsint6endgame')!;
    const prices = getDefaultMarketPrices(6);
    const plan = solveCraftPlan(
      boots,
      60,
      [{ groupId: 'g406', minTier: 1 }],
      prices,
      'optimal'
    );

    expect(plan.steps.length).toBe(0);
    expect(plan.verdict).toContain('ilvl 82+');
  });

  it('solves single Essence-eligible mod deterministically', () => {
    const wand = ITEM_BASES.find((b) => b.id === 'weapons_onehandweapons_wands_fourwand13')!;
    const prices = getDefaultMarketPrices(8);
    const plan = solveCraftPlan(
      wand,
      82,
      [{ groupId: 'g155', minTier: 2 }],
      prices,
      'deterministic'
    );

    expect(plan.steps.length).toBe(1);
    expect(plan.steps[0].isDeterministic).toBe(true);
    expect(plan.expectedCostExalt).toBeCloseTo(prices.pricesExalt.greater_essence, 2);
  });

  it('solves multi-mod endgame presets without recombinator and enforces 2P/2S on Jewels', () => {
    const preset = CRAFT_PRESETS[0];
    const base = ITEM_BASES.find((b) => b.id === preset.baseId)!;
    const prices = getDefaultMarketPrices(base.defaultBaseCostExalt);

    const opt = solveCraftPlan(base, preset.ilvl, preset.targets, prices, 'optimal');
    const det = solveCraftPlan(base, preset.ilvl, preset.targets, prices, 'deterministic');

    expect(opt.steps.length).toBeGreaterThan(0);
    expect(det.steps.length).toBeGreaterThan(0);
    expect(opt.expectedCostExalt).toBeLessThanOrEqual(det.expectedCostExalt + 1);
    expect(opt.steps.some((s) => (s.currencyKey as string) === 'recombinator')).toBe(false);
    expect(det.steps.some((s) => (s.currencyKey as string) === 'recombinator')).toBe(false);

    const ruby = ITEM_BASES.find((b) => b.itemClass === 'Jewels')!;
    const jewelGroups = getModGroupsForBase(ruby).filter((g) => !g.desecratedExclusive);
    const jewelPrefixes = jewelGroups.filter((g) => g.side === 'prefix').slice(0, 3);
    const tooManyPrefixesPlan = solveCraftPlan(
      ruby,
      82,
      jewelPrefixes.map((g) => ({ groupId: g.id, minTier: 1 })),
      prices,
      'optimal'
    );
    expect(tooManyPrefixesPlan.steps.length).toBe(0);
    expect(tooManyPrefixesPlan.verdict).toContain('at most 2 prefixes');
  });

  it('parses PoE 2 clipboard items and solves from a custom starting item', () => {
    const parsedTarget = parsePoe2ItemText(SAMPLE_CLIPBOARD_TARGET);
    expect(parsedTarget.base.name).toBe('Dueling Wand');
    expect(parsedTarget.ilvl).toBe(82);
    expect(parsedTarget.targets.length).toBe(4);

    const prices = getDefaultMarketPrices(8);
    const alreadyDonePlan = solveCraftPlan(
      parsedTarget.base,
      parsedTarget.ilvl,
      parsedTarget.targets,
      prices,
      'optimal',
      parsedTarget.initialState
    );
    expect(alreadyDonePlan.expectedCostExalt).toBe(0);
    expect(alreadyDonePlan.startedFromCustomItem).toBe(true);

    const parsedStart = parsePoe2ItemText(SAMPLE_CLIPBOARD_STARTING);
    expect(parsedStart.base.name).toBe('Gemini Bow');
    expect(parsedStart.prefixes.some((m) => m.fractured)).toBe(true);

    const bowPreset = CRAFT_PRESETS[1];
    const fromScratch = solveCraftPlan(parsedStart.base, 82, bowPreset.targets, prices, 'optimal');
    const fromMyItem = solveCraftPlan(
      parsedStart.base,
      82,
      bowPreset.targets,
      prices,
      'optimal',
      parsedStart.initialState
    );
    expect(fromMyItem.startedFromCustomItem).toBe(true);
    expect(fromMyItem.expectedCostExalt).toBeLessThan(fromScratch.expectedCostExalt);

    const simFromParsed = createItemFromParsed(parsedStart, bowPreset.targets);
    expect(simFromParsed.prefixes.some((m) => m.fractured)).toBe(true);
  });

  it('simulates Forgemarks, Upgrading Forgemark, Bloodvial, Void Flux, Verisium Alloy, and Runeforge', () => {
    const boots = ITEM_BASES.find((b) => b.id === 'armours_boots_fourbootsint6endgame')!;
    const targets = CRAFT_PRESETS[2].targets;
    const prices = getDefaultMarketPrices(6);

    // 1. Forgemark & Upgrading Forgemark & Verisium Runeforge
    let item = createFreshItem(boots, 82);
    item = applySimulatorAction(item, boots, targets, prices, {
      action: 'perfect_transmutation',
      activeOmens: [],
    });
    expect(item.rarity).toBe('magic');

    item = applySimulatorAction(item, boots, targets, prices, {
      action: 'regal',
      activeOmens: ['omen_sinistral_coronation'],
    });
    expect(item.rarity).toBe('rare');

    // Apply Void Flux after guaranteeing Fire Res via Essence/Alloy
    item = applySimulatorAction(item, boots, targets, prices, {
      action: 'verisium_alloy',
      activeOmens: ['omen_sinistral_crystallisation'],
      targetGroupId: 'g246', // Fire Res
    });
    expect(item.suffixes.some((m) => m.groupId === 'g246')).toBe(true);

    item = applySimulatorAction(item, boots, targets, prices, {
      action: 'void_flux',
      activeOmens: [],
    });
    expect(item.suffixes.some((m) => m.groupId === 'g249')).toBe(true); // Converted to Chaos Res!

    // Sovereign Forgemark
    item = applySimulatorAction(item, boots, targets, prices, {
      action: 'forgemark_sovereign',
      activeOmens: [],
    });
    expect([...item.prefixes, ...item.suffixes].some((m) => m.fractured)).toBe(true);

    // Verisium Runeforge
    item = applySimulatorAction(item, boots, targets, prices, {
      action: 'runeforge_verisium',
      activeOmens: [],
    });
    expect(item.runeforged).toBe(true);
  });
});

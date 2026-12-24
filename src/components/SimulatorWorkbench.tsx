import { useState } from 'react';
import { Flame, Play, RotateCcw, Shield, Wand2 } from 'lucide-react';
import { getMaxAffixesPerSide, getModGroupsForBase } from '../data/poe2Data';
import { SimulatorCommand } from '../engine/simulator';
import {
  CraftPlanStep,
  CurrencyOrOmenKey,
  ItemBase,
  MarketPrices,
  SimulatedItem,
  TargetModSpec,
} from '../types/poe2';
import { ItemTooltipCard } from './ItemTooltipCard';

interface SimulatorWorkbenchProps {
  base: ItemBase;
  targets: TargetModSpec[];
  prices: MarketPrices;
  item: SimulatedItem;
  recommendedStep?: CraftPlanStep;
  onAction: (cmd: SimulatorCommand) => void;
}

const SIM_OMENS: { key: CurrencyOrOmenKey; short: string }[] = [
  { key: 'omen_sinistral_exalt', short: 'Sinistral Exalt' },
  { key: 'omen_dextral_exalt', short: 'Dextral Exalt' },
  { key: 'omen_greater_exalt', short: 'Greater Exalt' },
  { key: 'omen_homogenising_exalt', short: 'Homogenising' },
  { key: 'omen_sinistral_annul', short: 'Sinistral Annul' },
  { key: 'omen_dextral_annul', short: 'Dextral Annul' },
  { key: 'omen_sinistral_erasure', short: 'Sinistral Chaos' },
  { key: 'omen_dextral_erasure', short: 'Dextral Chaos' },
  { key: 'omen_whittling', short: 'Whittling' },
  { key: 'omen_sinistral_crystallisation', short: 'Sinistral Cryst.' },
  { key: 'omen_dextral_crystallisation', short: 'Dextral Cryst.' },
];

export function SimulatorWorkbench({
  base,
  targets,
  prices,
  item,
  recommendedStep,
  onAction,
}: SimulatorWorkbenchProps) {
  const [activeOmens, setActiveOmens] = useState<CurrencyOrOmenKey[]>([]);
  const baseGroups = getModGroupsForBase(base);
  const essenceGroups = baseGroups.filter((g) => g.essenceFamily && !g.desecratedExclusive);
  const [selectedEssenceGroup, setSelectedEssenceGroup] = useState<string>(
    essenceGroups[0]?.id ?? ''
  );

  const toggleOmen = (key: CurrencyOrOmenKey) => {
    setActiveOmens((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const validEssenceId = essenceGroups.some((g) => g.id === selectedEssenceGroup)
    ? selectedEssenceGroup
    : essenceGroups[0]?.id ?? '';

  const targetA = targets[0]?.groupId ?? baseGroups[0]?.id;
  const targetB = targets[1]?.groupId ?? baseGroups[1]?.id;

  const maxPerSide = getMaxAffixesPerSide(base);
  const isJewel = base.itemClass === 'Jewels';
  const allMods = [...item.prefixes, ...item.suffixes];
  const totalMods = allMods.length;
  const hasOpenSlots = item.prefixes.length < maxPerSide || item.suffixes.length < maxPerSide;
  const hasFractured = allMods.some((m) => m.fractured);
  const markedCount = allMods.filter((m) => m.forgemarked).length;

  const runRecommended = () => {
    if (!recommendedStep) return;
    const ck = recommendedStep.currencyKey;
    const om = recommendedStep.omenKeys;
    const validTarget = targets.find((t) => {
      const g = baseGroups.find((bg) => bg.id === t.groupId);
      return g && (ck.includes('essence') ? Boolean(g.essenceFamily) : Boolean(g.desecratedAvailable));
    })?.groupId;

    if (ck === 'omen_light') {
      onAction({ action: 'omen_light', activeOmens: om });
      return;
    }
    if (ck === 'recombinator') {
      onAction({
        action: 'recombinator',
        activeOmens: om,
        recombPairGroupIds: [targetA, targetB],
      });
      return;
    }
    if (
      ck === 'transmutation' ||
      ck === 'augmentation' ||
      ck === 'regal' ||
      ck === 'alchemy' ||
      ck === 'exalted' ||
      ck === 'greater_exalted' ||
      ck === 'perfect_exalted' ||
      ck === 'chaos' ||
      ck === 'greater_chaos' ||
      ck === 'perfect_chaos' ||
      ck === 'annulment' ||
      ck === 'fracturing' ||
      ck === 'forgemark' ||
      ck === 'forgemark_sovereign' ||
      ck === 'greater_essence' ||
      ck === 'perfect_essence' ||
      ck === 'desecrate_bone'
    ) {
      onAction({
        action: ck,
        activeOmens: om,
        targetGroupId: validTarget ?? validEssenceId,
      });
    }
  };

  return (
    <aside className="panel">
      <div className="panel-header">
        <h2 className="panel-title">
          <Wand2 size={16} /> Crafting Simulator
        </h2>
        <button
          className="btn btn-sm"
          onClick={() => onAction({ action: 'reset_base', activeOmens: [] })}
        >
          <RotateCcw size={13} /> Fresh Base
        </button>
      </div>

      <ItemTooltipCard
        item={item}
        targets={targets}
        onToggleForgemarkMod={(modId) =>
          onAction({ action: 'toggle_forgemark_mod', activeOmens: [], modId })
        }
      />

      {recommendedStep && (
        <button
          className="btn btn-sm btn-gold"
          style={{ width: '100%', marginBottom: 10 }}
          onClick={runRecommended}
          title={recommendedStep.actionSummary}
        >
          <Play size={12} /> Try Plan Step 1: {recommendedStep.title}
        </button>
      )}

      <div className="mod-section-title" style={{ marginTop: 4 }}>
        <span>Active Inventory Omens</span>
        {activeOmens.length > 0 && (
          <button
            className="btn btn-sm"
            style={{ padding: '1px 6px', fontSize: '0.66rem' }}
            onClick={() => setActiveOmens([])}
          >
            Clear
          </button>
        )}
      </div>

      <div className="omen-grid">
        {SIM_OMENS.map((o) => {
          const isOn = activeOmens.includes(o.key);
          return (
            <button
              key={o.key}
              className={`omen-toggle ${isOn ? 'active' : ''}`}
              onClick={() => toggleOmen(o.key)}
            >
              <span>{o.short}</span>
              <span style={{ fontFamily: 'var(--font-mono)', opacity: 0.75 }}>
                {prices.pricesExalt[o.key]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mod-section-title">
        <span>Currency Orbs</span>
      </div>
      <div className="currency-grid">
        <button
          className="btn btn-sm"
          disabled={item.rarity !== 'normal'}
          onClick={() => onAction({ action: 'transmutation', activeOmens })}
        >
          Transmute
        </button>
        <button
          className="btn btn-sm"
          disabled={item.rarity !== 'magic' || totalMods >= 2}
          onClick={() => onAction({ action: 'augmentation', activeOmens })}
        >
          Augment
        </button>
        <button
          className="btn btn-sm"
          disabled={item.rarity !== 'magic'}
          onClick={() => onAction({ action: 'regal', activeOmens })}
        >
          Regal
        </button>
        <button
          className="btn btn-sm"
          disabled={item.rarity !== 'normal'}
          onClick={() => onAction({ action: 'alchemy', activeOmens })}
        >
          Alchemy
        </button>
        <button
          className="btn btn-sm btn-gold"
          disabled={item.rarity !== 'rare' || !hasOpenSlots}
          onClick={() => onAction({ action: 'exalted', activeOmens })}
        >
          Exalt
        </button>
        <button
          className="btn btn-sm"
          disabled={item.rarity !== 'rare' || !hasOpenSlots}
          onClick={() => onAction({ action: 'greater_exalted', activeOmens })}
          title="Exalt with minimum mod level 55+"
        >
          Gr. Exalt
        </button>
        <button
          className="btn btn-sm"
          disabled={item.rarity !== 'rare' || !hasOpenSlots}
          onClick={() => onAction({ action: 'perfect_exalted', activeOmens })}
          title="Exalt with minimum mod level 70+"
        >
          Perf. Exalt
        </button>
        <button
          className="btn btn-sm"
          disabled={item.rarity !== 'rare' || totalMods === 0}
          onClick={() => onAction({ action: 'chaos', activeOmens })}
        >
          Chaos
        </button>
        <button
          className="btn btn-sm"
          disabled={item.rarity !== 'rare' || totalMods === 0}
          onClick={() => onAction({ action: 'greater_chaos', activeOmens })}
          title="Chaos with minimum mod level 55+"
        >
          Gr. Chaos
        </button>
        <button
          className="btn btn-sm"
          disabled={item.rarity === 'normal' || totalMods === 0}
          onClick={() => onAction({ action: 'annulment', activeOmens })}
        >
          Annul
        </button>
        <button
          className="btn btn-sm"
          disabled={isJewel || item.rarity !== 'rare' || totalMods < 4 || hasFractured}
          onClick={() => onAction({ action: 'fracturing', activeOmens })}
        >
          Fracture
        </button>
        <button
          className="btn btn-sm"
          disabled={totalMods === 0}
          onClick={() => onAction({ action: 'divine', activeOmens })}
        >
          Divine
        </button>
      </div>

      {/* Forgemarks & Verisium Runeforge */}
      <div className="mod-section-title">
        <span>Forgemarks &amp; Verisium Runeforge</span>
        {markedCount > 0 && <span style={{ color: 'var(--omen-crimson)' }}>{markedCount} marked</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
        <button
          className="btn btn-sm"
          disabled={isJewel || item.rarity !== 'rare' || hasFractured || totalMods === 0}
          onClick={() => onAction({ action: 'forgemark', activeOmens })}
          title="Replaces clicked/junk mod(s) at Varric's Reforging Bench and Fractures them"
        >
          <Flame size={12} color="var(--omen-crimson)" /> Forgemark
        </button>
        <button
          className="btn btn-sm"
          disabled={isJewel || item.rarity !== 'rare' || hasFractured || totalMods === 0}
          onClick={() => onAction({ action: 'forgemark_sovereign', activeOmens })}
          title="High-tier Forgemark (ilvl 50+ mods) -> Fractured"
        >
          <Flame size={12} color="var(--gold-bright)" /> Sov. Forgemark
        </button>
      </div>
      <button
        className="btn btn-sm"
        style={{ width: '100%', marginBottom: 8 }}
        disabled={item.runeforged}
        onClick={() => onAction({ action: 'runeforge_verisium', activeOmens })}
        title="Apply Runic Ward at Farrow's Verisium Anvil"
      >
        <Shield size={12} color="#a78bfa" />
        {item.runeforged
          ? 'Runeforged (Runic Ward Applied)'
          : `Runeforge at Verisium Anvil (${prices.pricesExalt.runeforge_verisium} Ex)`}
      </button>

      {/* Essences & Special */}
      <div className="mod-section-title">
        <span>Essences, Desecration &amp; Recombinator</span>
      </div>

      {!isJewel && essenceGroups.length > 0 && (
        <>
          <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
            <select
              className="select"
              value={validEssenceId}
              onChange={(e) => setSelectedEssenceGroup(e.target.value)}
            >
              {essenceGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.shortLabel} ({g.side === 'prefix' ? 'P' : 'S'})
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
            <button
              className="btn btn-sm"
              disabled={item.rarity === 'rare' || item.hasEssenceMod || !validEssenceId}
              onClick={() =>
                onAction({ action: 'greater_essence', activeOmens, targetGroupId: validEssenceId })
              }
            >
              Greater Essence
            </button>
            <button
              className="btn btn-sm"
              disabled={item.rarity !== 'rare' || item.hasEssenceMod || totalMods === 0 || !validEssenceId}
              onClick={() =>
                onAction({ action: 'perfect_essence', activeOmens, targetGroupId: validEssenceId })
              }
            >
              Perfect Essence
            </button>
          </div>
        </>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 6 }}>
        <button
          className="btn btn-sm"
          disabled={item.rarity !== 'rare' || item.hasDesecratedMod || !hasOpenSlots}
          onClick={() =>
            onAction({
              action: 'desecrate_bone',
              activeOmens,
              targetGroupId: targets.find((t) =>
                baseGroups.find((g) => g.id === t.groupId && g.desecratedAvailable)
              )?.groupId,
            })
          }
        >
          Desecrate Bone
        </button>
        <button
          className="btn btn-sm"
          disabled={!item.hasDesecratedMod}
          onClick={() => onAction({ action: 'omen_light', activeOmens })}
        >
          Omen of Light
        </button>
      </div>

      <button
        className="btn btn-sm btn-gold"
        style={{ width: '100%', marginBottom: 8 }}
        disabled={targets.length < 2}
        onClick={() =>
          onAction({
            action: 'recombinator',
            activeOmens,
            recombPairGroupIds: [targetA, targetB],
          })
        }
      >
        <Flame size={13} />
        Recombine Top 2 Targets ({targets[0] ? baseGroups.find((g) => g.id === targetA)?.shortLabel : '—'} +{' '}
        {targets[1] ? baseGroups.find((g) => g.id === targetB)?.shortLabel : '—'})
      </button>

      <div className="mod-section-title">
        <span>Crafting Log</span>
        <span>{item.log.length} steps</span>
      </div>
      <div className="log-list">
        {item.log.map((entry) => (
          <div key={entry.id} className={`log-entry ${entry.kind}`}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
              <span>{entry.action}</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--gold-bright)' }}>
                +{entry.costExalt.toFixed(1)} Ex
              </span>
            </div>
            <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>{entry.outcome}</div>
          </div>
        ))}
      </div>
    </aside>
  );
}

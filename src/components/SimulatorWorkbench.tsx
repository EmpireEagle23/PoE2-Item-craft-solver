import { useState } from 'react';
import { Flame, Play, RotateCcw, Shield, Sparkles, Wand2, Zap } from 'lucide-react';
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

type BenchTab = 'orbs' | 'forgemarks' | 'special';

const SIM_OMENS: { key: CurrencyOrOmenKey; short: string }[] = [
  { key: 'omen_sinistral_exalt', short: 'Sinistral Exalt' },
  { key: 'omen_dextral_exalt', short: 'Dextral Exalt' },
  { key: 'omen_greater_exalt', short: 'Greater Exalt' },
  { key: 'omen_catalysing_exalt', short: 'Catalysing Exalt' },
  { key: 'omen_sinistral_coronation', short: 'Sinistral Regal' },
  { key: 'omen_dextral_coronation', short: 'Dextral Regal' },
  { key: 'omen_sinistral_annul', short: 'Sinistral Annul' },
  { key: 'omen_dextral_annul', short: 'Dextral Annul' },
  { key: 'omen_greater_annul', short: 'Greater Annul' },
  { key: 'omen_sinistral_erasure', short: 'Sinistral Chaos' },
  { key: 'omen_dextral_erasure', short: 'Dextral Chaos' },
  { key: 'omen_whittling', short: 'Whittling' },
  { key: 'omen_sinistral_crystallisation', short: 'Sinistral Cryst.' },
  { key: 'omen_dextral_crystallisation', short: 'Dextral Cryst.' },
  { key: 'omen_sinistral_necromancy', short: 'Sinistral Necro.' },
  { key: 'omen_dextral_necromancy', short: 'Dextral Necro.' },
  { key: 'omen_abyssal_echoes', short: 'Abyssal Echoes' },
  { key: 'omen_sanctification', short: 'Sanctification' },
  { key: 'omen_blessed', short: 'Blessed Omen' },
  { key: 'omen_corruption', short: 'Corruption Omen' },
];

export function SimulatorWorkbench({
  base,
  targets,
  prices,
  item,
  recommendedStep,
  onAction,
}: SimulatorWorkbenchProps) {
  const [benchTab, setBenchTab] = useState<BenchTab>('orbs');
  const [activeOmens, setActiveOmens] = useState<CurrencyOrOmenKey[]>([]);
  const baseGroups = getModGroupsForBase(base);
  const essenceGroups = baseGroups.filter((g) => g.essenceFamily && !g.desecratedExclusive);
  const regularGroups = baseGroups.filter((g) => !g.desecratedExclusive);
  const [selectedTargetGroup, setSelectedTargetGroup] = useState<string>(
    essenceGroups[0]?.id ?? regularGroups[0]?.id ?? ''
  );

  const toggleOmen = (key: CurrencyOrOmenKey) => {
    setActiveOmens((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const validTargetId = regularGroups.some((g) => g.id === selectedTargetGroup)
    ? selectedTargetGroup
    : essenceGroups[0]?.id ?? regularGroups[0]?.id ?? '';

  const maxPerSide = getMaxAffixesPerSide(base);
  const isJewel = base.itemClass === 'Jewels';
  const isJewellery = base.itemClass === 'Rings' || base.itemClass === 'Amulets';
  const allMods = [...item.prefixes, ...item.suffixes];
  const totalMods = allMods.length;
  const hasOpenSlots = item.prefixes.length < maxPerSide || item.suffixes.length < maxPerSide;
  const hasFractured = allMods.some((m) => m.fractured);
  const markedCount = allMods.filter((m) => m.forgemarked).length;
  const locked = Boolean(item.corrupted);

  const runRecommended = () => {
    if (!recommendedStep) return;
    const ck = recommendedStep.currencyKey;
    const om = recommendedStep.omenKeys;
    const validTarget = targets.find((t) => {
      const g = baseGroups.find((bg) => bg.id === t.groupId);
      return g && (ck.includes('essence') ? Boolean(g.essenceFamily) : Boolean(g.desecratedAvailable));
    })?.groupId;

    onAction({
      action: ck as SimulatorCommand['action'],
      activeOmens: om,
      targetGroupId: validTarget ?? validTargetId,
    });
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

      {recommendedStep && !locked && (
        <button
          className="btn btn-sm btn-gold"
          style={{ width: '100%', marginBottom: 10 }}
          onClick={runRecommended}
          title={recommendedStep.actionSummary}
        >
          <Play size={12} /> Try Plan Step 1: {recommendedStep.title}
        </button>
      )}

      {/* Bench Category Tabs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: 5,
          marginBottom: 10,
        }}
      >
        <button
          className={`btn btn-sm ${benchTab === 'orbs' ? 'btn-gold' : ''}`}
          onClick={() => setBenchTab('orbs')}
        >
          Orbs &amp; Essences
        </button>
        <button
          className={`btn btn-sm ${benchTab === 'forgemarks' ? 'btn-gold' : ''}`}
          onClick={() => setBenchTab('forgemarks')}
        >
          Forge &amp; Verisium
        </button>
        <button
          className={`btn btn-sm ${benchTab === 'special' ? 'btn-gold' : ''}`}
          onClick={() => setBenchTab('special')}
        >
          Abyss &amp; Vaal
        </button>
      </div>

      {/* TAB 1: Core Orbs & Essences */}
      {benchTab === 'orbs' && (
        <>
          <div className="currency-grid">
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'normal'}
              onClick={() => onAction({ action: 'transmutation', activeOmens })}
            >
              Transmute
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'normal'}
              onClick={() => onAction({ action: 'greater_transmutation', activeOmens })}
            >
              Gr. Trans
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'normal'}
              onClick={() => onAction({ action: 'perfect_transmutation', activeOmens })}
            >
              Perf. Trans
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'magic' || totalMods >= 2}
              onClick={() => onAction({ action: 'augmentation', activeOmens })}
            >
              Augment
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'magic' || totalMods >= 2}
              onClick={() => onAction({ action: 'greater_augmentation', activeOmens })}
            >
              Gr. Aug
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'magic' || totalMods >= 2}
              onClick={() => onAction({ action: 'perfect_augmentation', activeOmens })}
            >
              Perf. Aug
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'magic'}
              onClick={() => onAction({ action: 'regal', activeOmens })}
            >
              Regal
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'magic'}
              onClick={() => onAction({ action: 'greater_regal', activeOmens })}
            >
              Gr. Regal
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'magic'}
              onClick={() => onAction({ action: 'perfect_regal', activeOmens })}
            >
              Perf. Regal
            </button>
            <button
              className="btn btn-sm btn-gold"
              disabled={locked || item.rarity !== 'rare' || !hasOpenSlots}
              onClick={() => onAction({ action: 'exalted', activeOmens })}
            >
              Exalt
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'rare' || !hasOpenSlots}
              onClick={() => onAction({ action: 'greater_exalted', activeOmens })}
            >
              Gr. Exalt
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'rare' || !hasOpenSlots}
              onClick={() => onAction({ action: 'perfect_exalted', activeOmens })}
            >
              Perf. Exalt
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'rare' || totalMods === 0}
              onClick={() => onAction({ action: 'chaos', activeOmens })}
            >
              Chaos
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'rare' || totalMods === 0}
              onClick={() => onAction({ action: 'greater_chaos', activeOmens })}
            >
              Gr. Chaos
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'rare' || totalMods === 0}
              onClick={() => onAction({ action: 'perfect_chaos', activeOmens })}
            >
              Perf. Chaos
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'normal'}
              onClick={() => onAction({ action: 'alchemy', activeOmens })}
            >
              Alchemy
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity === 'normal' || totalMods === 0}
              onClick={() => onAction({ action: 'annulment', activeOmens })}
            >
              Annul
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || isJewel || item.rarity !== 'rare' || totalMods < 4 || hasFractured}
              onClick={() => onAction({ action: 'fracturing', activeOmens })}
            >
              Fracture
            </button>
          </div>

          {!isJewel && essenceGroups.length > 0 && (
            <>
              <div className="mod-section-title">
                <span>Essences</span>
              </div>
              <select
                className="select"
                style={{ marginBottom: 6 }}
                value={validTargetId}
                onChange={(e) => setSelectedTargetGroup(e.target.value)}
              >
                {essenceGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.shortLabel} ({g.side === 'prefix' ? 'P' : 'S'})
                  </option>
                ))}
              </select>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6, marginBottom: 8 }}>
                <button
                  className="btn btn-sm"
                  disabled={locked || item.rarity === 'rare' || item.hasEssenceMod}
                  onClick={() =>
                    onAction({ action: 'greater_essence', activeOmens, targetGroupId: validTargetId })
                  }
                >
                  Gr. Essence
                </button>
                <button
                  className="btn btn-sm"
                  disabled={locked || item.rarity !== 'rare' || item.hasEssenceMod || totalMods === 0}
                  onClick={() =>
                    onAction({ action: 'perfect_essence', activeOmens, targetGroupId: validTargetId })
                  }
                >
                  Perf. Essence
                </button>
                <button
                  className="btn btn-sm"
                  disabled={locked || item.rarity !== 'rare' || item.hasEssenceMod || hasFractured || totalMods === 0}
                  onClick={() =>
                    onAction({ action: 'essence_breach', activeOmens, targetGroupId: validTargetId })
                  }
                  title="Essence of the Breach: adds guaranteed Fractured mod"
                >
                  Breach Ess.
                </button>
              </div>
            </>
          )}
        </>
      )}

      {/* TAB 2: Forgemarks, Alloys, Fluxes & Runeforge */}
      {benchTab === 'forgemarks' && (
        <>
          <div className="mod-section-title" style={{ marginTop: 2 }}>
            <span>Varric&apos;s Reforging Bench (Forgemarks)</span>
            {markedCount > 0 && <span style={{ color: 'var(--omen-crimson)' }}>{markedCount} marked</span>}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
            <button
              className="btn btn-sm"
              disabled={locked || isJewel || item.rarity !== 'rare' || hasFractured || totalMods === 0}
              onClick={() => onAction({ action: 'forgemark', activeOmens })}
            >
              <Flame size={12} color="var(--omen-crimson)" /> Forgemark
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || isJewel || item.rarity !== 'rare' || hasFractured || totalMods === 0}
              onClick={() => onAction({ action: 'forgemark_greater', activeOmens })}
            >
              <Flame size={12} color="var(--gold)" /> Gr. Forgemark (35+)
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || isJewel || item.rarity !== 'rare' || hasFractured || totalMods === 0}
              onClick={() => onAction({ action: 'forgemark_sovereign', activeOmens })}
            >
              <Flame size={12} color="var(--gold-bright)" /> Sov. Forgemark (50+)
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || totalMods === 0}
              onClick={() => onAction({ action: 'forgemark_upgrading', activeOmens })}
              title="Sanguar Resin/Thread/Oil: raises a modifier by +1 Tier (e.g. T2 -> T1)"
            >
              <Sparkles size={12} color="var(--hit-green)" /> Upgrade +1 Tier
            </button>
          </div>
          <button
            className="btn btn-sm"
            style={{ width: '100%', marginBottom: 10 }}
            disabled={locked || isJewel || item.rarity !== 'rare' || item.suffixes.length === 0}
            onClick={() => onAction({ action: 'bloodvial', activeOmens })}
          >
            Bloodvial (Bloodmark Suffix &rarr; Bloodforged)
          </button>

          <div className="mod-section-title">
            <span>Verisium Anvil, Alloys &amp; Fluxes</span>
          </div>
          <select
            className="select"
            style={{ marginBottom: 6 }}
            value={validTargetId}
            onChange={(e) => setSelectedTargetGroup(e.target.value)}
          >
            {regularGroups.map((g) => (
              <option key={g.id} value={g.id}>
                Alloy Target: {g.shortLabel} ({g.side === 'prefix' ? 'P' : 'S'})
              </option>
            ))}
          </select>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
            <button
              className="btn btn-sm"
              disabled={locked || isJewel || item.rarity !== 'rare' || totalMods === 0}
              onClick={() =>
                onAction({ action: 'verisium_alloy', activeOmens, targetGroupId: validTargetId })
              }
            >
              Verisium Alloy
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.runeforged}
              onClick={() => onAction({ action: 'runeforge_verisium', activeOmens })}
            >
              <Shield size={12} color="#a78bfa" /> {item.runeforged ? 'Runeforged ✓' : 'Runeforge Anvil'}
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.suffixes.length === 0}
              onClick={() => onAction({ action: 'blazing_flux', activeOmens })}
            >
              <Zap size={12} color="#fb923c" /> Blazing Flux (Fire)
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.suffixes.length === 0}
              onClick={() => onAction({ action: 'chilling_flux', activeOmens })}
            >
              <Zap size={12} color="#60a5fa" /> Chilling Flux (Cold)
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.suffixes.length === 0}
              onClick={() => onAction({ action: 'crackling_flux', activeOmens })}
            >
              <Zap size={12} color="#facc15" /> Crackling Flux (Light)
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || item.suffixes.length === 0}
              onClick={() => onAction({ action: 'void_flux', activeOmens })}
            >
              <Zap size={12} color="#c084fc" /> Void Flux (Chaos)
            </button>
          </div>
        </>
      )}

      {/* TAB 3: Abyssal, Catalysts, Jewel Liquids & Endgame Finishers */}
      {benchTab === 'special' && (
        <>
          <div className="mod-section-title" style={{ marginTop: 2 }}>
            <span>Abyssal Desecration</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
            <button
              className="btn btn-sm"
              disabled={locked || item.rarity !== 'rare' || item.hasDesecratedMod || !hasOpenSlots}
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
              disabled={locked || !item.hasDesecratedMod}
              onClick={() => onAction({ action: 'omen_light', activeOmens })}
            >
              Omen of Light
            </button>
          </div>

          <div className="mod-section-title">
            <span>Catalysts, Jewel Liquids &amp; Endgame Polish</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 8 }}>
            {isJewellery && (
              <button
                className="btn btn-sm"
                disabled={locked}
                onClick={() => onAction({ action: 'catalyst', activeOmens })}
              >
                Apply Catalyst (+20%)
              </button>
            )}
            {isJewel && (
              <>
                <button
                  className="btn btn-sm"
                  disabled={locked || item.rarity !== 'rare' || totalMods === 0}
                  onClick={() =>
                    onAction({ action: 'liquid_emotion', activeOmens, targetGroupId: validTargetId })
                  }
                >
                  Delirium Liquid
                </button>
                <button
                  className="btn btn-sm"
                  disabled={locked || item.rarity !== 'rare' || hasFractured || totalMods === 0}
                  onClick={() =>
                    onAction({ action: 'liquid_contempt', activeOmens, targetGroupId: validTargetId })
                  }
                >
                  Potent Liquid Contempt
                </button>
              </>
            )}
            <button
              className="btn btn-sm"
              disabled={locked || totalMods === 0}
              onClick={() => onAction({ action: 'divine', activeOmens })}
            >
              Divine Orb
            </button>
            <button
              className="btn btn-sm"
              disabled={locked || !item.implicit}
              onClick={() => onAction({ action: 'blessed', activeOmens })}
            >
              Blessed Orb
            </button>
            <button
              className="btn btn-sm"
              disabled={locked}
              onClick={() => onAction({ action: 'hinekora_lock', activeOmens })}
            >
              Hinekora&apos;s Lock
            </button>
            <button
              className="btn btn-sm"
              disabled={locked}
              onClick={() => onAction({ action: 'vaal_infuser', activeOmens })}
            >
              Vaal Infuser (+10% Q)
            </button>
            <button
              className="btn btn-sm"
              disabled={locked}
              onClick={() => onAction({ action: 'vaal', activeOmens })}
              style={{ borderColor: 'rgba(248, 113, 113, 0.45)', color: '#fca5a5' }}
            >
              Vaal Orb (Corrupt)
            </button>
          </div>
        </>
      )}

      {/* Active Inventory Omens */}
      <div className="mod-section-title" style={{ marginTop: 4 }}>
        <span>Active Inventory Omens ({activeOmens.length})</span>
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

      <div className="omen-grid" style={{ maxHeight: 155, overflowY: 'auto' }}>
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

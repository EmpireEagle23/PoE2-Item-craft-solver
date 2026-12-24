import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Anvil,
  ClipboardPaste,
  Coins,
  Hammer,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { MarketPricesModal } from './components/MarketPricesModal';
import { PasteItemModal, PasteMode } from './components/PasteItemModal';
import { RouteOptimizerPanel } from './components/RouteOptimizerPanel';
import { SimulatorWorkbench } from './components/SimulatorWorkbench';
import {
  CRAFT_PRESETS,
  getMaxAffixesPerSide,
  getModGroupsForBase,
  ITEM_BASES,
  ITEM_CLASSES,
  POE2_DATA_VERSION,
} from './data/poe2Data';
import { ParsedPoe2Item } from './engine/itemParser';
import { compileModPool } from './engine/probabilities';
import {
  applySimulatorAction,
  createFreshItem,
  createItemFromParsed,
  reevaluateTargetHits,
  SimulatorCommand,
} from './engine/simulator';
import { getDefaultMarketPrices, syncWithPoe2Scout } from './services/poe2scout';
import {
  CraftPlan,
  CurrencyOrOmenKey,
  InitialCraftState,
  MarketPrices,
  ModGroup,
  SimulatedItem,
  SolverMode,
  TargetModSpec,
} from './types/poe2';
import type {
  SolverWorkerRequest,
  SolverWorkerResponse,
} from './workers/solverWorker';

const CLASS_GROUPS = [
  '2H Weapons',
  '1H Weapons',
  'Off-Hand',
  'Armour',
  'Jewellery & Jewels',
];

function createEmptyPlan(mode: SolverMode): CraftPlan {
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
    verdict: 'Calculating optimal crafting route…',
    solverNotes: [],
    computeTimeMs: 0,
  };
}

export function App() {
  const initialPreset = CRAFT_PRESETS[0];
  const initialBase =
    ITEM_BASES.find((b) => b.id === initialPreset.baseId) ?? ITEM_BASES[0];

  const [selectedPresetId, setSelectedPresetId] = useState<string>(initialPreset.id);
  const [selectedClass, setSelectedClass] = useState<string>(initialBase.itemClass);
  const [baseSearch, setBaseSearch] = useState<string>('');
  const [modSearch, setModSearch] = useState<string>('');
  const [baseId, setBaseId] = useState<string>(initialBase.id);
  const [ilvl, setIlvl] = useState<number>(initialPreset.ilvl);
  const [targets, setTargets] = useState<TargetModSpec[]>(initialPreset.targets);
  const [startingItem, setStartingItem] = useState<InitialCraftState | undefined>(undefined);
  const [estimatedTradePrice, setEstimatedTradePrice] = useState<number>(
    initialPreset.estimatedBuyPriceExalt
  );

  const [solverMode, setSolverMode] = useState<SolverMode>('optimal');
  const [prices, setPrices] = useState<MarketPrices>(() =>
    getDefaultMarketPrices(initialBase.defaultBaseCostExalt)
  );
  const [priceModalOpen, setPriceModalOpen] = useState(false);
  const [syncingPrices, setSyncingPrices] = useState(false);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);
  const [pasteModalMode, setPasteModalMode] = useState<PasteMode>('target');

  const base = useMemo(
    () => ITEM_BASES.find((b) => b.id === baseId) ?? ITEM_BASES[0],
    [baseId]
  );

  const [simItem, setSimItem] = useState<SimulatedItem>(() =>
    createFreshItem(initialBase, initialPreset.ilvl)
  );

  // Non-blocking Web Worker state for solver
  const [optimalPlan, setOptimalPlan] = useState<CraftPlan>(() => createEmptyPlan('optimal'));
  const [deterministicPlan, setDeterministicPlan] = useState<CraftPlan>(() =>
    createEmptyPlan('deterministic')
  );
  const [isSolving, setIsSolving] = useState<boolean>(true);
  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef<number>(0);

  useEffect(() => {
    const worker = new Worker(new URL('./workers/solverWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (e: MessageEvent<SolverWorkerResponse>) => {
      if (e.data.requestId !== reqIdRef.current) return;
      setOptimalPlan(e.data.optimalPlan);
      setDeterministicPlan(e.data.deterministicPlan);
      setIsSolving(false);
    };
    workerRef.current = worker;
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!workerRef.current) return;
    setIsSolving(true);
    const nextReqId = ++reqIdRef.current;

    const timer = window.setTimeout(() => {
      const payload: SolverWorkerRequest = {
        requestId: nextReqId,
        base,
        ilvl,
        targets,
        prices,
        initialState: startingItem,
      };
      workerRef.current?.postMessage(payload);
    }, 90);

    return () => window.clearTimeout(timer);
  }, [base, ilvl, targets, prices, startingItem]);

  const visibleBases = useMemo(() => {
    const q = baseSearch.trim().toLowerCase();
    if (q.length >= 2) {
      return ITEM_BASES.filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          b.itemClass.toLowerCase().includes(q)
      ).slice(0, 80);
    }
    return ITEM_BASES.filter((b) => b.itemClass === selectedClass);
  }, [baseSearch, selectedClass]);

  const availableGroups = useMemo(() => getModGroupsForBase(base), [base]);
  const maxPerSide = getMaxAffixesPerSide(base);

  const filterGroups = (side: 'prefix' | 'suffix') => {
    const q = modSearch.trim().toLowerCase();
    const list = availableGroups.filter((g) => g.side === side);
    if (!q) return list;
    return list.filter(
      (g) =>
        targets.some((t) => t.groupId === g.id) ||
        g.label.toLowerCase().includes(q) ||
        g.tags.some((tag) => tag.includes(q))
    );
  };

  const prefixGroups = useMemo(() => filterGroups('prefix'), [availableGroups, modSearch, targets]);
  const suffixGroups = useMemo(() => filterGroups('suffix'), [availableGroups, modSearch, targets]);

  const compiledPool = useMemo(
    () => compileModPool(base, ilvl, targets),
    [base, ilvl, targets]
  );

  const handleSelectPreset = (presetId: string) => {
    const preset = CRAFT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const nextBase = ITEM_BASES.find((b) => b.id === preset.baseId) ?? ITEM_BASES[0];
    setSelectedPresetId(preset.id);
    setSelectedClass(nextBase.itemClass);
    setBaseSearch('');
    setModSearch('');
    setBaseId(nextBase.id);
    setIlvl(preset.ilvl);
    setTargets(preset.targets);
    setStartingItem(undefined);
    setEstimatedTradePrice(preset.estimatedBuyPriceExalt);
    setPrices((prev) => ({ ...prev, baseCostExalt: nextBase.defaultBaseCostExalt }));
    setSimItem(createFreshItem(nextBase, preset.ilvl));
  };

  const applyNewBase = (nextBase: (typeof ITEM_BASES)[number]) => {
    const groups = getModGroupsForBase(nextBase).filter((g) => !g.desecratedExclusive);
    const sideCap = getMaxAffixesPerSide(nextBase);
    const pDefaults = groups.filter((g) => g.side === 'prefix').slice(0, Math.min(2, sideCap));
    const sDefaults = groups.filter((g) => g.side === 'suffix').slice(0, Math.min(1, sideCap));
    setSelectedPresetId('');
    setSelectedClass(nextBase.itemClass);
    setBaseId(nextBase.id);
    setIlvl(nextBase.defaultIlvl);
    setStartingItem(undefined);
    setTargets(
      [...pDefaults, ...sDefaults].map((g) => ({
        groupId: g.id,
        minTier: Math.min(2, g.tiers.length),
      }))
    );
    setPrices((prev) => ({ ...prev, baseCostExalt: nextBase.defaultBaseCostExalt }));
    setSimItem(createFreshItem(nextBase, nextBase.defaultIlvl));
  };

  const handleSelectClass = (clsId: string) => {
    setSelectedClass(clsId);
    setBaseSearch('');
    const firstInClass = ITEM_BASES.find((b) => b.itemClass === clsId);
    if (firstInClass) applyNewBase(firstInClass);
  };

  const handleSelectBase = (newBaseId: string) => {
    const nextBase = ITEM_BASES.find((b) => b.id === newBaseId);
    if (nextBase) applyNewBase(nextBase);
  };

  const handleApplyPastedTarget = (parsed: ParsedPoe2Item) => {
    setSelectedPresetId('');
    setSelectedClass(parsed.base.itemClass);
    setBaseSearch('');
    setModSearch('');
    setBaseId(parsed.base.id);
    setIlvl(parsed.ilvl);
    setStartingItem(undefined);
    const nextTargets =
      parsed.targets.length > 0
        ? parsed.targets
        : getModGroupsForBase(parsed.base)
            .filter((g) => !g.desecratedExclusive)
            .slice(0, 2)
            .map((g) => ({ groupId: g.id, minTier: 1 }));
    setTargets(nextTargets);
    setPrices((prev) => ({ ...prev, baseCostExalt: parsed.base.defaultBaseCostExalt }));
    setSimItem(createFreshItem(parsed.base, parsed.ilvl));
  };

  const handleApplyPastedStarting = (parsed: ParsedPoe2Item) => {
    setSelectedPresetId('');
    setSelectedClass(parsed.base.itemClass);
    setBaseSearch('');
    setModSearch('');
    setBaseId(parsed.base.id);
    setIlvl(parsed.ilvl);
    setStartingItem(parsed.initialState);

    // Build smart target suggestions: keep matching mods on same base or pick top mods from base
    const baseGroups = getModGroupsForBase(parsed.base).filter((g) => !g.desecratedExclusive);
    const existingTargets = parsed.targets.slice(0, 4);
    const sideCap = getMaxAffixesPerSide(parsed.base);

    // Ensure at least 3-4 target mods so the user immediately sees an actionable craft plan
    const nextTargets = [...existingTargets];
    for (const g of baseGroups) {
      if (nextTargets.length >= Math.min(4, sideCap * 2)) break;
      if (nextTargets.some((t) => t.groupId === g.id)) continue;
      const sideCount = nextTargets.filter(
        (t) => baseGroups.find((bg) => bg.id === t.groupId)?.side === g.side
      ).length;
      if (sideCount >= sideCap) continue;
      // Prefer core endgame mods like speed, crit, life, spirit, phys, spell, gem
      if (g.tags.some((t) => ['gem', 'speed', 'crit', 'spirit', 'life', 'defences', 'physical', 'caster', 'movement'].includes(t))) {
        nextTargets.push({ groupId: g.id, minTier: Math.min(2, g.tiers.length) });
      }
    }

    setTargets(nextTargets);
    setPrices((prev) => ({ ...prev, baseCostExalt: parsed.base.defaultBaseCostExalt }));
    setSimItem(createItemFromParsed(parsed, nextTargets));
  };

  const toggleTargetMod = (group: ModGroup) => {
    setSelectedPresetId('');
    const exists = targets.find((t) => t.groupId === group.id);
    let nextTargets: TargetModSpec[];
    if (exists) {
      nextTargets = targets.filter((t) => t.groupId !== group.id);
    } else {
      const sideCount = targets.filter((t) => {
        const g = availableGroups.find((ag) => ag.id === t.groupId);
        return g?.side === group.side;
      }).length;
      if (sideCount >= maxPerSide || targets.length >= maxPerSide * 2) return;
      nextTargets = [...targets, { groupId: group.id, minTier: 1 }];
    }
    setTargets(nextTargets);
    setSimItem((prev) => reevaluateTargetHits(prev, nextTargets));
  };

  const updateTargetTier = (groupId: string, minTier: number) => {
    setSelectedPresetId('');
    const nextTargets = targets.map((t) =>
      t.groupId === groupId ? { ...t, minTier } : t
    );
    setTargets(nextTargets);
    setSimItem((prev) => reevaluateTargetHits(prev, nextTargets));
  };

  const handleSyncPrices = async () => {
    setSyncingPrices(true);
    const next = await syncWithPoe2Scout(prices);
    setPrices(next);
    setSyncingPrices(false);
  };

  const handleUpdatePrice = (key: CurrencyOrOmenKey, value: number) => {
    setPrices((prev) => ({
      ...prev,
      divineToExalt: key === 'divine' ? value : prev.divineToExalt,
      source: 'custom',
      pricesExalt: { ...prev.pricesExalt, [key]: value },
    }));
  };

  const handleSimAction = (cmd: SimulatorCommand) => {
    setSimItem((prev) => applySimulatorAction(prev, base, targets, prices, cmd));
  };

  const renderModRow = (g: ModGroup) => {
    const selected = targets.find((t) => t.groupId === g.id);
    const sidePoolW =
      g.side === 'prefix'
        ? compiledPool.totalPrefixPoolWeight
        : compiledPool.totalSuffixPoolWeight;
    const minTier = selected?.minTier ?? 1;
    const validTiers = g.tiers.filter((t) => t.ilvlReq <= ilvl && t.tier <= minTier);
    const tierWeight = validTiers.reduce((s, t) => s + t.weight, 0);
    const singleRollPct =
      g.desecratedExclusive
        ? 'Unveil'
        : sidePoolW > 0
        ? `${((tierWeight / sidePoolW) * 100).toFixed(2)}%/roll`
        : '0.00%';
    const maxTier = g.tiers.length;
    const needsHigherIlvl = selected && validTiers.length === 0;
    const allMatching = g.tiers.filter((t) => t.tier <= minTier);
    const minReqIlvl = allMatching.length > 0 ? Math.min(...allMatching.map((t) => t.ilvlReq)) : 99;

    return (
      <div key={g.id} className={`mod-item ${selected ? 'selected' : ''}`}>
        <div className="mod-item-top" onClick={() => toggleTargetMod(g)}>
          <div>
            <div className="mod-name">{g.label}</div>
            <div className="mod-meta">
              <span>{singleRollPct}</span>
              <span>({g.tiers.length}T)</span>
              {g.essenceFamily && <span className="tag-badge badge-essence">Essence</span>}
              {g.desecratedExclusive ? (
                <span className="tag-badge badge-desecrate">Abyssal Only</span>
              ) : g.desecratedAvailable ? (
                <span className="tag-badge badge-desecrate">Desecrate</span>
              ) : null}
            </div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(selected)}
            onChange={() => {}}
            style={{ accentColor: 'var(--gold)', marginTop: 3 }}
          />
        </div>

        {selected && (
          <>
            <div className="tier-pills">
              {[1, 2, 3]
                .filter((t) => t <= maxTier)
                .map((tierCap) => (
                  <button
                    key={tierCap}
                    className={`tier-pill ${selected.minTier === tierCap ? 'active' : ''}`}
                    onClick={() => updateTargetTier(g.id, tierCap)}
                  >
                    {tierCap === 1 ? 'T1 Only' : `T1–T${tierCap}`}
                  </button>
                ))}
            </div>
            {needsHigherIlvl && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  marginTop: 6,
                  fontSize: '0.7rem',
                  color: 'var(--omen-crimson)',
                }}
              >
                <AlertTriangle size={12} /> Requires ilvl {minReqIlvl}+
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const prefixSelectedCount = targets.filter((t) =>
    availableGroups.some((g) => g.side === 'prefix' && g.id === t.groupId)
  ).length;
  const suffixSelectedCount = targets.filter((t) =>
    availableGroups.some((g) => g.side === 'suffix' && g.id === t.groupId)
  ).length;

  const activePlan = solverMode === 'optimal' ? optimalPlan : deterministicPlan;

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-emblem">
            <Anvil size={21} />
          </div>
          <div>
            <h1 className="brand-title">PoE 2 Craft Architect</h1>
            <p className="brand-subtitle">
              Patch {POE2_DATA_VERSION} &bull; {ITEM_CLASSES.length} Classes &bull;{' '}
              {ITEM_BASES.length.toLocaleString()} Bases &bull; Forgemarks, Runeforge &amp; Policy Iteration
            </p>
          </div>
        </div>

        <div className="economy-controls">
          <button
            className="btn btn-gold btn-sm"
            onClick={() => {
              setPasteModalMode('target');
              setPasteModalOpen(true);
            }}
          >
            <ClipboardPaste size={14} /> Paste Target Item
          </button>
          <button
            className="btn btn-sm"
            onClick={() => {
              setPasteModalMode('starting');
              setPasteModalOpen(true);
            }}
          >
            <Hammer size={14} /> Paste Starting Item
          </button>
          <div className="econ-pill">
            <Coins size={14} color="var(--gold)" />
            <span>{prices.league}</span>
            <strong>1 Div = {prices.divineToExalt} Ex</strong>
          </div>
          <button
            className="btn btn-sm"
            onClick={handleSyncPrices}
            disabled={syncingPrices}
          >
            <RefreshCw size={14} className={syncingPrices ? 'spin' : ''} />
            {syncingPrices ? 'Syncing…' : 'Sync poe2scout'}
          </button>
          <button className="btn btn-sm" onClick={() => setPriceModalOpen(true)}>
            <SlidersHorizontal size={14} />
            Prices
          </button>
        </div>
      </header>

      {/* Preset Chips */}
      <div className="presets-bar">
        <span className="presets-label">Meta Builds:</span>
        {CRAFT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            className={`preset-chip ${selectedPresetId === preset.id ? 'active' : ''}`}
            onClick={() => handleSelectPreset(preset.id)}
            title={preset.subtitle}
          >
            {preset.name}
          </button>
        ))}
      </div>

      {/* 3-Column Workbench */}
      <main className="workbench-grid">
        {/* LEFT: Item & Target Builder */}
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title">Item Target Builder</h2>
            <span style={{ fontSize: '0.73rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
              {targets.length}/{maxPerSide * 2} Mods
            </span>
          </div>

          {/* Friendly quick-paste row inside builder */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 10 }}>
            <button
              className="btn btn-sm"
              onClick={() => {
                setPasteModalMode('target');
                setPasteModalOpen(true);
              }}
            >
              <ClipboardPaste size={12} /> Copy an Item
            </button>
            <button
              className="btn btn-sm"
              onClick={() => {
                setPasteModalMode('starting');
                setPasteModalOpen(true);
              }}
            >
              <Hammer size={12} /> From My Item
            </button>
          </div>

          {/* Search all 1,784 bases */}
          <div style={{ position: 'relative', marginBottom: 10 }}>
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              className="input"
              style={{ paddingLeft: 29 }}
              placeholder={`Search all ${ITEM_BASES.length.toLocaleString()} PoE 2 bases…`}
              value={baseSearch}
              onChange={(e) => setBaseSearch(e.target.value)}
            />
          </div>

          {!baseSearch.trim() && (
            <div style={{ marginBottom: 10 }}>
              <label className="field-label">Item Class ({ITEM_CLASSES.length})</label>
              <select
                className="select"
                value={selectedClass}
                onChange={(e) => handleSelectClass(e.target.value)}
              >
                {CLASS_GROUPS.map((grp) => (
                  <optgroup key={grp} label={grp}>
                    {ITEM_CLASSES.filter((c) => c.group === grp).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label} ({c.baseCount})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          )}

          <div style={{ marginBottom: 11 }}>
            <label className="field-label">
              Item Base ({visibleBases.length} shown)
            </label>
            <select
              className="select"
              value={base.id}
              onChange={(e) => handleSelectBase(e.target.value)}
            >
              {visibleBases.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} (Lv.{b.dropLevel})
                </option>
              ))}
            </select>
            {base.statsSummary && (
              <div style={{ fontSize: '0.71rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                {base.statsSummary}
              </div>
            )}
            {base.implicit && (
              <div style={{ fontSize: '0.72rem', color: 'var(--magic-blue)', marginTop: 4 }}>
                Implicit: {base.implicit}
              </div>
            )}
          </div>

          <div className="field-row">
            <div>
              <label className="field-label">Item Level</label>
              <input
                type="number"
                min={1}
                max={86}
                className="input"
                value={ilvl}
                onChange={(e) => {
                  const next = Math.max(1, Math.min(86, Number(e.target.value) || 82));
                  setIlvl(next);
                  setSimItem((prev) => ({ ...prev, ilvl: next }));
                }}
              />
            </div>
            <div>
              <label className="field-label">White Base Cost (Ex)</label>
              <input
                type="number"
                min={0.5}
                step={0.5}
                className="input"
                value={prices.baseCostExalt}
                onChange={(e) =>
                  setPrices((prev) => ({
                    ...prev,
                    baseCostExalt: Math.max(0.5, Number(e.target.value) || 1),
                  }))
                }
              />
            </div>
          </div>

          <div style={{ position: 'relative', marginBottom: 6 }}>
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="text"
              className="input"
              style={{ paddingLeft: 29 }}
              placeholder="Filter modifiers (e.g. spirit, life, crit, speed)…"
              value={modSearch}
              onChange={(e) => setModSearch(e.target.value)}
            />
          </div>

          <div className="mod-section-title">
            <span>Desired Prefixes</span>
            <span>
              {prefixSelectedCount}/{maxPerSide}
            </span>
          </div>
          <div style={{ maxHeight: 260, overflowY: 'auto', paddingRight: 2 }}>
            {prefixGroups.map(renderModRow)}
          </div>

          <div className="mod-section-title">
            <span>Desired Suffixes</span>
            <span>
              {suffixSelectedCount}/{maxPerSide}
            </span>
          </div>
          <div style={{ maxHeight: 260, overflowY: 'auto', paddingRight: 2 }}>
            {suffixGroups.map(renderModRow)}
          </div>
        </section>

        {/* CENTER: Route Solver & Analysis */}
        <RouteOptimizerPanel
          optimalPlan={optimalPlan}
          deterministicPlan={deterministicPlan}
          activeMode={solverMode}
          onSelectMode={setSolverMode}
          estimatedTradePriceExalt={estimatedTradePrice}
          onChangeTradePrice={setEstimatedTradePrice}
          isSolving={isSolving}
          startingItem={startingItem}
          onClearStartingItem={() => {
            setStartingItem(undefined);
            setSimItem(createFreshItem(base, ilvl));
          }}
        />

        {/* RIGHT: Live Simulator Workbench */}
        <SimulatorWorkbench
          base={base}
          targets={targets}
          prices={prices}
          item={simItem}
          recommendedStep={activePlan.steps[0]}
          onAction={handleSimAction}
        />
      </main>

      <MarketPricesModal
        open={priceModalOpen}
        prices={prices}
        syncing={syncingPrices}
        onClose={() => setPriceModalOpen(false)}
        onSync={handleSyncPrices}
        onResetDefaults={() => setPrices(getDefaultMarketPrices(base.defaultBaseCostExalt))}
        onUpdatePrice={handleUpdatePrice}
      />

      {pasteModalOpen && (
        <PasteItemModal
          open={pasteModalOpen}
          initialMode={pasteModalMode}
          onClose={() => setPasteModalOpen(false)}
          onApplyTarget={handleApplyPastedTarget}
          onApplyStarting={handleApplyPastedStarting}
        />
      )}
    </div>
  );
}

export default App;

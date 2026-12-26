import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Coins,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  TrendingDown,
} from 'lucide-react';
import { PRICE_CATALOG } from '../data/poe2Data';
import { CraftPlan, CurrencyOrOmenKey, InitialCraftState, SolverMode } from '../types/poe2';

interface RouteOptimizerPanelProps {
  optimalPlan: CraftPlan;
  deterministicPlan: CraftPlan;
  activeMode: SolverMode;
  onSelectMode: (mode: SolverMode) => void;
  estimatedTradePriceExalt: number;
  onChangeTradePrice: (val: number) => void;
  isSolving: boolean;
  startingItem?: InitialCraftState;
  onClearStartingItem: () => void;
}

function getOmenName(key: CurrencyOrOmenKey): string {
  return PRICE_CATALOG.find((p) => p.key === key)?.name ?? key;
}

export function RouteOptimizerPanel({
  optimalPlan,
  deterministicPlan,
  activeMode,
  onSelectMode,
  estimatedTradePriceExalt,
  onChangeTradePrice,
  isSolving,
  startingItem,
  onClearStartingItem,
}: RouteOptimizerPanelProps) {
  const plan = activeMode === 'optimal' ? optimalPlan : deterministicPlan;
  const maxHistCount = Math.max(1, ...plan.monteCarlo.histogram.map((b) => b.count));

  const tradeDiff = estimatedTradePriceExalt - plan.expectedCostExalt;
  const craftSavesPct =
    estimatedTradePriceExalt > 0
      ? Math.round((tradeDiff / estimatedTradePriceExalt) * 100)
      : 0;

  return (
    <section className="panel" style={{ opacity: isSolving ? 0.85 : 1, transition: 'opacity 0.15s ease' }}>
      <div className="panel-header">
        <h2 className="panel-title">
          <Sparkles size={16} /> Crafting Route Solver
        </h2>
        <span
          style={{
            fontSize: '0.72rem',
            fontFamily: 'var(--font-mono)',
            color: isSolving ? 'var(--gold-bright)' : 'var(--text-muted)',
            display: 'flex',
            alignItems: 'center',
            gap: 5,
          }}
        >
          {isSolving ? (
            <>
              <Loader2 size={13} className="spin" /> Solving…
            </>
          ) : (
            `Policy Iteration • ${plan.computeTimeMs} ms`
          )}
        </span>
      </div>

      {/* Custom Starting Item Banner */}
      {startingItem && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '9px 12px',
            borderRadius: 9,
            background: 'rgba(74, 222, 128, 0.1)',
            border: '1px solid rgba(74, 222, 128, 0.35)',
            marginBottom: 12,
            fontSize: '0.78rem',
          }}
        >
          <div>
            <strong style={{ color: 'var(--hit-green)' }}>Crafting from your pasted item:</strong>{' '}
            <span>{startingItem.label}</span>
          </div>
          <button className="btn btn-sm" onClick={onClearStartingItem}>
            <RotateCcw size={12} /> Fresh Base
          </button>
        </div>
      )}

      {/* Strategy Switcher */}
      <div className="strategy-tabs">
        <button
          className={`strategy-tab ${activeMode === 'optimal' ? 'active' : ''}`}
          onClick={() => onSelectMode('optimal')}
        >
          <div className="strategy-tab-head">
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <TrendingDown size={14} color="var(--gold-bright)" /> Cheapest Expected
            </span>
            <span className="tag-badge badge-rng">Min E[Cost]</span>
          </div>
          <div className="strategy-tab-cost">
            {optimalPlan.expectedCostExalt >= 0 && optimalPlan.steps.length > 0
              ? `${Math.round(optimalPlan.expectedCostExalt).toLocaleString()} Ex`
              : optimalPlan.expectedCostExalt === 0 && optimalPlan.startedFromCustomItem
              ? '0 Ex'
              : '—'}
          </div>
          <div className="strategy-tab-sub">
            {optimalPlan.expectedCostDivine.toFixed(1)} Div &bull; Guarantee{' '}
            {optimalPlan.deterministicScore}/100
          </div>
        </button>

        <button
          className={`strategy-tab ${activeMode === 'deterministic' ? 'active' : ''}`}
          onClick={() => onSelectMode('deterministic')}
        >
          <div className="strategy-tab-head">
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
              <ShieldCheck size={14} color="var(--hit-green)" /> Safest / Guaranteed
            </span>
            <span className="tag-badge badge-det">Low Variance</span>
          </div>
          <div className="strategy-tab-cost">
            {deterministicPlan.expectedCostExalt >= 0 && deterministicPlan.steps.length > 0
              ? `${Math.round(deterministicPlan.expectedCostExalt).toLocaleString()} Ex`
              : deterministicPlan.expectedCostExalt === 0 && deterministicPlan.startedFromCustomItem
              ? '0 Ex'
              : '—'}
          </div>
          <div className="strategy-tab-sub">
            {deterministicPlan.expectedCostDivine.toFixed(1)} Div &bull; Guarantee{' '}
            {deterministicPlan.deterministicScore}/100
          </div>
        </button>
      </div>

      {/* KPI Strip */}
      <div className="kpi-strip">
        <div className="kpi-box">
          <div className="kpi-label">Expected Cost</div>
          <div className="kpi-val" style={{ color: 'var(--gold-bright)' }}>
            {Math.round(plan.expectedCostExalt).toLocaleString()} Ex
          </div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Median (50%)</div>
          <div className="kpi-val">
            {Math.round(plan.monteCarlo.medianExalt).toLocaleString()} Ex
          </div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">90% Safe Budget</div>
          <div className="kpi-val">
            {Math.round(plan.monteCarlo.p90Exalt).toLocaleString()} Ex
          </div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Deterministic</div>
          <div className="kpi-val" style={{ color: 'var(--hit-green)' }}>
            {plan.guaranteedStepsCount}/{plan.totalStepsCount} steps
          </div>
        </div>
      </div>

      {/* Craft vs Trade Comparison */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '8px 11px',
          borderRadius: 8,
          background: 'var(--bg-void)',
          border: '1px solid var(--border-muted)',
          marginBottom: 12,
          fontSize: '0.78rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Coins size={14} color="var(--gold)" />
          <span>Trade Buy Price:</span>
          <input
            type="number"
            min="0"
            className="input"
            style={{ width: 88, padding: '3px 7px', fontFamily: 'var(--font-mono)' }}
            value={estimatedTradePriceExalt}
            onChange={(e) => onChangeTradePrice(Math.max(0, Number(e.target.value) || 0))}
          />
          <span style={{ color: 'var(--text-muted)' }}>Ex</span>
        </div>
        {plan.expectedCostExalt > 0 && estimatedTradePriceExalt > 0 && (
          <div
            style={{
              fontWeight: 600,
              color: tradeDiff >= 0 ? 'var(--hit-green)' : 'var(--omen-crimson)',
            }}
          >
            {tradeDiff >= 0
              ? `Crafting saves ~${Math.round(tradeDiff).toLocaleString()} Ex (${craftSavesPct}%)`
              : `Buying on trade is ~${Math.round(-tradeDiff).toLocaleString()} Ex cheaper`}
          </div>
        )}
      </div>

      <div className="verdict-banner">{plan.verdict}</div>

      {plan.solverNotes.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
          {plan.solverNotes.map((n, i) => (
            <div
              key={i}
              style={{
                fontSize: '0.73rem',
                color: 'var(--text-secondary)',
                background: 'var(--bg-elevated)',
                border: '1px solid var(--border-muted)',
                borderRadius: 6,
                padding: '4px 9px',
              }}
            >
              {n}
            </div>
          ))}
        </div>
      )}

      {/* Step-by-Step Plan */}
      {plan.steps.length === 0 ? (
        <div style={{ padding: '18px 12px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
          {plan.startedFromCustomItem
            ? 'All target modifiers are already satisfied on this item.'
            : 'Select valid target modifiers on the left (or paste an item) to compute your route.'}
        </div>
      ) : (
        <div>
          {plan.steps.map((step) => (
            <div
              key={step.id}
              className={`step-card ${step.isDeterministic ? 'det' : 'rng'}`}
            >
              <div className="step-top">
                <div>
                  <div className="step-title-wrap">
                    <span className="step-num">{step.stepNumber}</span>
                    <h3 className="step-title">{step.title}</h3>
                    <span
                      className={`tag-badge ${
                        step.isDeterministic ? 'badge-det' : 'badge-rng'
                      }`}
                    >
                      {step.isDeterministic ? 'Guaranteed' : 'Probabilistic'}
                    </span>
                  </div>
                  <div className="step-state-pill">{step.stateLabel}</div>
                </div>
                <div className="step-metrics">
                  <div className="step-cost">
                    ~{step.expectedStepCostExalt.toFixed(1)} Ex
                  </div>
                  <div className="step-prob">
                    {Math.round(step.hitProbability * 100)}% hit &bull;{' '}
                    {step.expectedAttempts.toFixed(1)} tries
                  </div>
                </div>
              </div>

              {step.omenKeys.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 7 }}>
                  {step.omenKeys.map((ok) => (
                    <span key={ok} className="tag-badge badge-omen">
                      + {getOmenName(ok)}
                    </span>
                  ))}
                </div>
              )}

              <p className="step-rationale">{step.rationale}</p>

              <div className="branch-list">
                {step.branches.map((br, idx) => (
                  <div key={idx} className="branch-row">
                    <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <ArrowRight
                        size={12}
                        color={
                          br.outcomeType === 'complete' || br.outcomeType === 'advance'
                            ? 'var(--hit-green)'
                            : br.outcomeType === 'reset'
                            ? 'var(--omen-crimson)'
                            : 'var(--gold)'
                        }
                      />
                      <span>{br.label}</span>
                    </span>
                    <span className="branch-prob">
                      {(br.probability * 100).toFixed(1)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 9,
              background: 'rgba(74, 222, 128, 0.08)',
              border: '1px solid rgba(74, 222, 128, 0.3)',
              color: '#86efac',
              fontSize: '0.8rem',
              fontWeight: 600,
            }}
          >
            <CheckCircle2 size={16} />
            <span>
              Item Complete! Optional finishers: Verisium Anvil (Runeforge), Catalysts, Upgrading Forgemark (+1 Tier), Divine Orbs, or Vaal Infuser.
            </span>
          </div>
        </div>
      )}

      {plan.monteCarlo.histogram.length > 0 && (
        <div className="hist-wrap">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.78rem',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <BarChart3 size={14} color="var(--gold-bright)" />
              Cost Variance ({plan.monteCarlo.runs.toLocaleString()} Simulated Crafts)
            </span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
              P25: {Math.round(plan.monteCarlo.p25Exalt)} &bull; P75:{' '}
              {Math.round(plan.monteCarlo.p75Exalt)} Ex
            </span>
          </div>

          <div className="hist-bars">
            {plan.monteCarlo.histogram.map((b, i) => (
              <div key={i} className="hist-col" title={`${b.bucketLabel} Ex: ${b.count} runs`}>
                <div
                  className="hist-bar"
                  style={{ height: `${Math.max(4, (b.count / maxHistCount) * 68)}px` }}
                />
                <div className="hist-label">{b.bucketLabel}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

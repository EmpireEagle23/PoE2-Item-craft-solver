import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPaste, Hammer, Target, X } from 'lucide-react';
import {
  parsePoe2ItemText,
  ParsedPoe2Item,
  SAMPLE_CLIPBOARD_STARTING,
  SAMPLE_CLIPBOARD_TARGET,
} from '../engine/itemParser';

export type PasteMode = 'target' | 'starting';

interface PasteItemModalProps {
  open: boolean;
  initialMode: PasteMode;
  onClose: () => void;
  onApplyTarget: (parsed: ParsedPoe2Item) => void;
  onApplyStarting: (parsed: ParsedPoe2Item) => void;
}

export function PasteItemModal({
  open,
  initialMode,
  onClose,
  onApplyTarget,
  onApplyStarting,
}: PasteItemModalProps) {
  const [mode, setMode] = useState<PasteMode>(initialMode);
  const [rawText, setRawText] = useState<string>('');

  // Keep synced when modal opens in a specific mode
  const effectiveMode = open ? mode : initialMode;

  const parsed = useMemo(() => {
    if (!rawText.trim()) return null;
    return parsePoe2ItemText(rawText);
  }, [rawText]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <ClipboardPaste size={17} /> Import Item from PoE 2 (Ctrl+C)
            </h2>
            <p className="brand-subtitle" style={{ marginTop: 4 }}>
              Hover any item in Path of Exile 2, press <code>Ctrl+C</code> (or <code>Ctrl+Alt+C</code>), and paste below.
            </p>
          </div>
          <button className="btn btn-sm" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="strategy-tabs" style={{ marginBottom: 12 }}>
          <button
            className={`strategy-tab ${effectiveMode === 'target' ? 'active' : ''}`}
            onClick={() => setMode('target')}
          >
            <div className="strategy-tab-head">
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Target size={14} color="var(--gold-bright)" /> Craft Another Copy (Goal)
              </span>
            </div>
            <div className="strategy-tab-sub">
              Reads the item&apos;s base, ilvl, and modifiers as your crafting target.
            </div>
          </button>

          <button
            className={`strategy-tab ${effectiveMode === 'starting' ? 'active' : ''}`}
            onClick={() => setMode('starting')}
          >
            <div className="strategy-tab-head">
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Hammer size={14} color="var(--hit-green)" /> Craft From My Item (Start)
              </span>
            </div>
            <div className="strategy-tab-sub">
              Loads your current item into the solver &amp; simulator to optimize next steps.
            </div>
          </button>
        </div>

        {/* Quick Examples */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <button
            className="btn btn-sm"
            onClick={() => {
              setMode('target');
              setRawText(SAMPLE_CLIPBOARD_TARGET);
            }}
          >
            Load Example Target (+5 Spell Wand)
          </button>
          <button
            className="btn btn-sm"
            onClick={() => {
              setMode('starting');
              setRawText(SAMPLE_CLIPBOARD_STARTING);
            }}
          >
            Load Example Starting Base (Fractured Gemini Bow)
          </button>
          {rawText && (
            <button className="btn btn-sm" onClick={() => setRawText('')}>
              Clear
            </button>
          )}
        </div>

        <textarea
          className="input"
          rows={8}
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.76rem',
            lineHeight: 1.45,
            resize: 'vertical',
            marginBottom: 12,
          }}
          placeholder={`Item Class: Wands\nRarity: Rare\nStorm Spire\nDueling Wand\n--------\nItem Level: 82\n--------\n+5 to Level of all Spell Skills\n105% more Spell Damage\n28% increased Cast Speed`}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />

        {/* Parsed Preview */}
        {parsed && (
          <div
            style={{
              background: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
              borderRadius: 10,
              padding: 12,
              marginBottom: 14,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 8,
              }}
            >
              <div>
                <strong style={{ color: 'var(--gold-bright)', fontSize: '0.9rem' }}>
                  {parsed.itemName}
                </strong>{' '}
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                  ({parsed.base.name} &bull; {parsed.base.itemClass} &bull; ilvl {parsed.ilvl})
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <span className="tag-badge badge-rng">{parsed.rarity}</span>
                {parsed.runeforged && <span className="tag-badge badge-essence">Runeforged</span>}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: '0.76rem' }}>
              <div>
                <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>
                  Prefixes ({parsed.prefixes.length})
                </div>
                {parsed.prefixes.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)' }}>None</div>
                ) : (
                  parsed.prefixes.map((m, i) => (
                    <div key={i} style={{ color: m.isTargetHit ? 'var(--hit-green)' : 'var(--text-secondary)', marginBottom: 2 }}>
                      &bull; {m.statText} <span style={{ opacity: 0.7 }}>(T{m.tier}{m.fractured ? ', Fractured' : ''})</span>
                    </div>
                  ))
                )}
              </div>
              <div>
                <div style={{ color: 'var(--text-muted)', marginBottom: 4 }}>
                  Suffixes ({parsed.suffixes.length})
                </div>
                {parsed.suffixes.length === 0 ? (
                  <div style={{ color: 'var(--text-muted)' }}>None</div>
                ) : (
                  parsed.suffixes.map((m, i) => (
                    <div key={i} style={{ color: m.isTargetHit ? 'var(--hit-green)' : 'var(--text-secondary)', marginBottom: 2 }}>
                      &bull; {m.statText} <span style={{ opacity: 0.7 }}>(T{m.tier}{m.fractured ? ', Fractured' : ''})</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {parsed.warnings.map((w, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  marginTop: 8,
                  fontSize: '0.73rem',
                  color: 'var(--gold-bright)',
                }}
              >
                <AlertTriangle size={13} /> {w}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn btn-gold"
            disabled={!parsed}
            onClick={() => {
              if (!parsed) return;
              if (effectiveMode === 'target') onApplyTarget(parsed);
              else onApplyStarting(parsed);
              onClose();
            }}
          >
            <CheckCircle2 size={15} />
            {effectiveMode === 'target'
              ? 'Set as Target Item & Solve'
              : 'Load as Starting Item & Optimize'}
          </button>
        </div>
      </div>
    </div>
  );
}

import { RefreshCw, RotateCcw, X } from 'lucide-react';
import { PRICE_CATALOG } from '../data/poe2Data';
import { CurrencyOrOmenKey, MarketPrices } from '../types/poe2';

interface MarketPricesModalProps {
  open: boolean;
  prices: MarketPrices;
  syncing: boolean;
  onClose: () => void;
  onSync: () => void;
  onResetDefaults: () => void;
  onUpdatePrice: (key: CurrencyOrOmenKey, value: number) => void;
}

export function MarketPricesModal({
  open,
  prices,
  syncing,
  onClose,
  onSync,
  onResetDefaults,
  onUpdatePrice,
}: MarketPricesModalProps) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Economy &amp; Currency Ratios (in Exalted Orbs)</h2>
            <p className="brand-subtitle" style={{ marginTop: 4 }}>
              {prices.syncNote}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-gold btn-sm" onClick={onSync} disabled={syncing}>
              <RefreshCw size={14} className={syncing ? 'spin' : ''} />
              {syncing ? 'Syncing…' : 'Sync poe2scout'}
            </button>
            <button className="btn btn-sm" onClick={onResetDefaults}>
              <RotateCcw size={14} /> Reset
            </button>
            <button className="btn btn-sm" onClick={onClose} aria-label="Close">
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="price-grid">
          {PRICE_CATALOG.map((entry) => (
            <div key={entry.key} className="price-row">
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 500 }}>{entry.name}</div>
                <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)' }}>
                  {entry.description}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <input
                  type="number"
                  step="0.05"
                  min="0.01"
                  className="input price-input"
                  value={prices.pricesExalt[entry.key]}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    if (!Number.isNaN(v) && v > 0) onUpdatePrice(entry.key, v);
                  }}
                />
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Ex</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

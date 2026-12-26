import { CheckCircle2, Flame, Lock, Shield, Skull, Sparkles } from 'lucide-react';
import { SimulatedItem, TargetModSpec } from '../types/poe2';

interface ItemTooltipCardProps {
  item: SimulatedItem;
  targets: TargetModSpec[];
  onToggleForgemarkMod?: (modId: string) => void;
}

export function ItemTooltipCard({
  item,
  targets,
  onToggleForgemarkMod,
}: ItemTooltipCardProps) {
  const allMods = [...item.prefixes, ...item.suffixes];
  const maxPerSide = item.itemClass === 'Jewels' ? 2 : 3;
  const hitCount = targets.filter((t) =>
    allMods.some((m) => m.groupId === t.groupId && m.tier <= t.minTier)
  ).length;
  const isComplete = targets.length > 0 && hitCount === targets.length;
  const canForgemark =
    !item.corrupted &&
    item.rarity === 'rare' &&
    item.itemClass !== 'Jewels' &&
    !allMods.some((m) => m.fractured);

  const renderMod = (m: (typeof allMods)[number], idx: number, sideKey: string) => (
    <div
      key={`${sideKey}_${idx}_${m.id ?? m.groupId}`}
      onClick={() => {
        if (canForgemark && m.id && onToggleForgemarkMod) {
          onToggleForgemarkMod(m.id);
        }
      }}
      title={
        canForgemark
          ? 'Click to mark/unmark this modifier for Forgemark Reforging'
          : undefined
      }
      className={`poe-mod-line ${m.fractured ? 'fractured' : ''} ${
        m.desecrated ? 'desecrated' : ''
      } ${m.forgemarked ? 'forgemarked' : ''} ${m.isTargetHit ? 'target-hit' : ''}`}
      style={{ cursor: canForgemark ? 'pointer' : 'default' }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
        {m.fractured && <span title="Fractured"><Lock size={11} /></span>}
        {m.essenceMod && <span title="Essence Guaranteed"><Sparkles size={11} /></span>}
        {m.desecrated && <span title="Desecrated"><Skull size={11} /></span>}
        {m.forgemarked && <span title="Forgemarked for Reforging"><Flame size={11} color="var(--omen-crimson)" /></span>}
        <span>{m.statText}</span>
      </span>
      <span className="poe-mod-tier">
        {m.bloodmarked ? 'BLOOD ' : ''}
        {m.forgemarked ? 'MARKED ' : ''}T{m.tier} {m.isTargetHit ? '✓' : ''}
      </span>
    </div>
  );

  return (
    <div className="poe-item-card">
      <div className={`poe-item-header ${item.rarity}`}>
        <div className="poe-item-name">
          {item.sanctified ? 'Sanctified ' : ''}
          {item.runeforged ? 'Runeforged ' : ''}
          {item.name}
        </div>
        <div className="poe-item-sub">
          {item.rarity.toUpperCase()} &bull; {item.itemClass} &bull; ilvl {item.ilvl} &bull;{' '}
          {item.prefixes.length}P / {item.suffixes.length}S
          {item.overQuality ? ` • +${item.overQuality}% Q` : ''}
        </div>
      </div>

      <div className="poe-item-body">
        {item.statsSummary && (
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginBottom: 5 }}>
            {item.statsSummary}
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6, marginBottom: 5 }}>
          {item.runeforged && (
            <span className="tag-badge badge-essence" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <Shield size={10} /> Runic Ward
            </span>
          )}
          {item.catalystQuality ? (
            <span className="tag-badge badge-det">+{item.catalystQuality}% {item.catalystTag} Catalyst</span>
          ) : null}
          {item.hinekoraActive && (
            <span className="tag-badge badge-rng">Hinekora Foresight</span>
          )}
          {item.corrupted && <span className="tag-badge badge-omen">Corrupted</span>}
        </div>
        {item.implicit && <div className="poe-implicit">{item.implicit}</div>}

        {allMods.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', padding: '12px 0', fontSize: '0.78rem' }}>
            No explicit modifiers yet. Apply Transmutation, Greater Essence, or Alchemy.
          </div>
        ) : (
          <div>
            {item.prefixes.length > 0 && (
              <div
                style={{
                  fontSize: '0.65rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--text-muted)',
                  textAlign: 'left',
                  marginBottom: 3,
                }}
              >
                Prefixes ({item.prefixes.length}/{item.rarity === 'magic' ? 1 : maxPerSide})
              </div>
            )}
            {item.prefixes.map((m, i) => renderMod(m, i, 'p'))}

            {item.suffixes.length > 0 && (
              <div
                style={{
                  fontSize: '0.65rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.07em',
                  color: 'var(--text-muted)',
                  textAlign: 'left',
                  margin: '7px 0 3px',
                }}
              >
                Suffixes ({item.suffixes.length}/{item.rarity === 'magic' ? 1 : maxPerSide})
              </div>
            )}
            {item.suffixes.map((m, i) => renderMod(m, i, 's'))}
          </div>
        )}

        {canForgemark && allMods.length > 0 && (
          <div style={{ fontSize: '0.66rem', color: 'var(--text-muted)', marginTop: 6 }}>
            Tip: Click any modifier above to mark it for Forgemark Reforging.
          </div>
        )}

        <div
          style={{
            marginTop: 9,
            paddingTop: 7,
            borderTop: '1px solid rgba(255,255,255,0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.73rem',
          }}
        >
          <span
            style={{
              color: isComplete ? 'var(--hit-green)' : 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            {isComplete && <CheckCircle2 size={13} />}
            Target Progress: {hitCount}/{targets.length}
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--gold-bright)' }}>
            Spent: {item.totalSpentExalt.toFixed(1)} Ex
          </span>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { CAMPAIGN_LEVELS, CampaignLevel } from '@autofarm/simulation';
import { X, Star, Lock, ChevronRight, Award } from 'lucide-react';

interface CampaignModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const CampaignModal: React.FC<CampaignModalProps> = ({ isOpen, onClose }) => {
  const currentLevelId = useGameStore((s) => s.currentLevelId);
  const campaignProgress = useGameStore((s) => s.campaignProgress);
  const selectLevel = useGameStore((s) => s.selectLevel);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const totalStars = Object.values(campaignProgress).reduce(
    (acc, p) => acc + (p?.stars || 0),
    0
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="campaign-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4"
    >
      <div className="w-full max-w-4xl h-[85vh] bg-[var(--color-panel)] border border-[var(--color-border)] rounded-xl flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-[var(--color-border)] flex items-center justify-between gap-2 bg-[var(--color-panel-raised)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-lg bg-[#f3c875]/20 text-[var(--color-sun)] shrink-0">
              <Award size={24} />
            </div>
            <div className="min-w-0">
              <h2 id="campaign-modal-title" className="font-display font-bold text-lg text-[var(--color-ink)] truncate">
                Campaign Operations
              </h2>
              <p className="text-xs text-[var(--color-ink-muted)] truncate">
                Master programming principles through guided farming optimization missions.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="flex items-center gap-1.5 bg-[var(--color-night)] px-3 py-1 rounded-full border border-[var(--color-border)] tabular-nums">
              <Star size={15} className="text-[#f3c875] fill-[#f3c875]" />
              <span className="font-mono text-xs font-bold text-[var(--color-ink)] whitespace-nowrap">
                {totalStars} / {CAMPAIGN_LEVELS.length * 3} Stars
              </span>
            </div>

            <button
              onClick={onClose}
              aria-label="Close Campaign Missions"
              className="p-1.5 rounded-lg hover:bg-[var(--color-night)] text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] transition cursor-pointer"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Level List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 bg-[var(--color-night)]">
          {CAMPAIGN_LEVELS.map((lvl: CampaignLevel, idx: number) => {
            const prog = campaignProgress[lvl.id];
            const isCompleted = prog?.completed;
            const stars = prog?.stars || 0;
            const prevLvl = idx > 0 ? CAMPAIGN_LEVELS[idx - 1] : null;
            const isUnlocked = idx === 0 || (prevLvl && campaignProgress[prevLvl.id]?.completed);
            const isSelected = currentLevelId === lvl.id;

            return (
              <button
                type="button"
                key={lvl.id}
                disabled={!isUnlocked}
                onClick={() => {
                  if (isUnlocked) {
                    selectLevel(lvl.id);
                    onClose();
                  }
                }}
                className={`w-full text-left p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 transition-all ${
                  isUnlocked ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
                } ${
                  isSelected
                    ? 'border-[#f3c875] bg-[var(--color-panel-raised)]'
                    : isCompleted
                    ? 'border-[var(--color-leaf)]/50 bg-[var(--color-panel)] hover:border-[var(--color-leaf)]'
                    : isUnlocked
                    ? 'border-[var(--color-border)] bg-[var(--color-panel)] hover:border-[#f3c875]/70'
                    : 'border-[var(--color-border)] bg-[var(--color-panel)]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-lg flex items-center justify-center font-mono font-bold text-sm shrink-0 ${
                      isCompleted
                        ? 'bg-[#a8ce79] text-[#17251d]'
                        : isUnlocked
                        ? 'bg-[#f3c875] text-[#17251d]'
                        : 'bg-[var(--color-panel-raised)] text-[var(--color-ink-muted)]'
                    }`}
                  >
                    {isUnlocked ? lvl.number : <Lock size={16} />}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-sm text-[var(--color-ink)]">{lvl.title}</h3>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[var(--color-night)] text-[var(--color-ink-muted)] border border-[var(--color-border)]">
                        {lvl.pedagogicalFocus}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--color-ink-muted)]">{lvl.subtitle}</p>
                  </div>
                </div>

                <div className="flex items-center gap-4 sm:gap-6 shrink-0">
                  <div className="flex items-center gap-1">
                    {[1, 2, 3].map((s) => (
                      <Star
                        key={s}
                        size={16}
                        className={
                          s <= stars
                            ? 'text-[#f3c875] fill-[#f3c875]'
                            : 'text-[var(--color-border)] fill-transparent'
                        }
                      />
                    ))}
                  </div>

                  {prog?.bestTicks && (
                    <div className="text-xs font-mono text-[var(--color-ink-muted)] tabular-nums">
                      Best: <span className="text-[var(--color-leaf)] font-bold">{prog.bestTicks}</span> ticks
                    </div>
                  )}

                  <ChevronRight size={18} className="text-[var(--color-ink-muted)]" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

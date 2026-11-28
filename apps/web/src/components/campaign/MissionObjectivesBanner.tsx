import React, { useState } from 'react';
import { useGameStore } from '../../store/useGameStore';
import { CAMPAIGN_LEVELS } from '@autofarm/simulation';
import { Target, Award, Lightbulb } from 'lucide-react';

export const MissionObjectivesBanner: React.FC = () => {
  const currentLevelId = useGameStore((s) => s.currentLevelId);
  const inventory = useGameStore((s) => s.inventory);
  const [showHint, setShowHint] = useState(false);

  const level = CAMPAIGN_LEVELS.find((l) => l.id === currentLevelId) || CAMPAIGN_LEVELS[0]!;

  return (
    <div className="flex flex-col bg-[var(--color-panel-raised)] border-b border-[var(--color-border)] text-xs shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-4 py-2">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
          <span className="font-mono font-bold text-[var(--color-sun)] bg-[var(--color-night)] px-2 py-0.5 rounded border border-[var(--color-border)] whitespace-nowrap">
            MISSION {level.number}
          </span>
          <span className="font-semibold text-[var(--color-ink)] whitespace-nowrap">{level.title}:</span>
          <span className="text-[var(--color-ink-muted)] italic truncate">{level.pedagogicalFocus}</span>
        </div>

        {/* Objectives & Hint toggle */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <button
            onClick={() => setShowHint(!showHint)}
            aria-expanded={showHint}
            className="flex items-center gap-1 text-[var(--color-ink-muted)] hover:text-[var(--color-sun)] transition cursor-pointer whitespace-nowrap"
            title="Toggle Mission Hint"
            aria-label="Toggle Mission Hint"
          >
            <Lightbulb size={13} className={showHint ? 'text-[var(--color-sun)]' : ''} />
            <span>Hint</span>
          </button>

          <div className="flex items-center gap-2 whitespace-nowrap">
            <Target size={14} className="text-[var(--color-leaf)] shrink-0" />
            <span className="text-[var(--color-ink-muted)]">Objective:</span>
            {level.objectives.map((obj) => {
              const current = inventory[obj.crop] || 0;
              const complete = current >= obj.count;
              return (
                <span
                  key={obj.crop}
                  className={`font-mono font-bold px-2 py-0.5 rounded tabular-nums whitespace-nowrap ${
                    complete
                      ? 'bg-[#a8ce79]/20 text-[var(--color-leaf)] border border-[#a8ce79]/50'
                      : 'bg-[var(--color-night)] text-[var(--color-ink)] border border-[var(--color-border)]'
                  }`}
                >
                  {current} / {obj.count} {obj.crop}
                </span>
              );
            })}
          </div>

          {/* 3-Star threshold */}
          <div className="flex items-center gap-1.5 font-mono text-[var(--color-ink-muted)] whitespace-nowrap tabular-nums">
            <Award size={14} className="text-[var(--color-sun)] shrink-0" />
            <span>3★ Goal: &le;{level.starCriteria.threeStarsMaxTicks} ticks</span>
          </div>
        </div>
      </div>

      {/* Expandable Hint Ribbon */}
      {showHint && level.hint && (
        <div className="px-3 sm:px-4 py-1.5 bg-[var(--color-night)] border-t border-[var(--color-border)] text-[var(--color-ink-muted)] flex items-center gap-2">
          <Lightbulb size={13} className="text-[var(--color-sun)] shrink-0" />
          <span><strong className="text-[var(--color-sun)]">Mission Hint:</strong> {level.hint}</span>
        </div>
      )}
    </div>
  );
};

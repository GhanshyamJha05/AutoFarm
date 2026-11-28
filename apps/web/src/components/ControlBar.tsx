import React from 'react';
import { useGameStore } from '../store/useGameStore';
import { Play, Pause, StepForward, RotateCcw, FastForward, Volume2, VolumeX } from 'lucide-react';

export const ControlBar: React.FC = () => {
  const status = useGameStore((s) => s.status);
  const speed = useGameStore((s) => s.speed);
  const ticks = useGameStore((s) => s.ticks);
  const inventory = useGameStore((s) => s.inventory);
  const soundMuted = useGameStore((s) => s.soundMuted);

  const runCode = useGameStore((s) => s.runCode);
  const pauseCode = useGameStore((s) => s.pauseCode);
  const stepCode = useGameStore((s) => s.stepCode);
  const resetSim = useGameStore((s) => s.resetSim);
  const setSpeed = useGameStore((s) => s.setSpeed);
  const coins = useGameStore((s) => s.coins);
  const sellHarvest = useGameStore((s) => s.sellHarvest);
  const toggleMute = useGameStore((s) => s.toggleMute);

  return (
    <div
      role="toolbar"
      aria-label="Simulation Controls"
      className="flex flex-wrap items-center justify-between gap-3 p-2.5 sm:p-3 bg-[var(--color-panel)] border border-[var(--color-border)] rounded-lg shadow-sm shrink-0"
    >
      {/* Execution Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2">
        {status === 'running' ? (
          <button
            onClick={pauseCode}
            aria-label="Pause Simulation"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#e58878] hover:bg-[#d47060] text-[#17251d] text-xs sm:text-sm font-semibold rounded-md shadow-sm transition cursor-pointer whitespace-nowrap"
          >
            <Pause size={15} /> Pause
          </button>
        ) : (
          <button
            onClick={runCode}
            aria-label="Run Code"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#a8ce79] hover:bg-[#92b865] text-[#17251d] text-xs sm:text-sm font-semibold rounded-md shadow-sm transition cursor-pointer whitespace-nowrap"
          >
            <Play size={15} /> Run
          </button>
        )}

        <button
          onClick={stepCode}
          aria-label="Step Single Instruction"
          className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-[var(--color-panel-raised)] hover:brightness-110 text-[var(--color-ink)] text-xs sm:text-sm rounded-md border border-[var(--color-border)] transition cursor-pointer whitespace-nowrap"
        >
          <StepForward size={15} /> Step
        </button>

        <button
          onClick={resetSim}
          aria-label="Reset Simulation"
          className="flex items-center gap-1 px-2.5 sm:px-3 py-1.5 bg-[var(--color-panel-raised)] hover:brightness-110 text-[var(--color-ink)] text-xs sm:text-sm rounded-md border border-[var(--color-border)] transition cursor-pointer whitespace-nowrap"
        >
          <RotateCcw size={15} /> Reset
        </button>

        <button
          onClick={toggleMute}
          aria-label={soundMuted ? 'Unmute Audio' : 'Mute Audio'}
          title={soundMuted ? 'Unmute Audio' : 'Mute Audio'}
          className={`flex items-center p-2 rounded-md border transition cursor-pointer ${
            soundMuted
              ? 'bg-rose-950/30 text-[var(--color-danger)] border-[var(--color-danger)]/50'
              : 'bg-[var(--color-panel-raised)] text-[var(--color-ink)] border-[var(--color-border)] hover:brightness-110'
          }`}
        >
          {soundMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
        </button>
      </div>

      {/* Speed Multiplier Slider */}
      <div className="flex items-center gap-2">
        <FastForward size={15} className="text-[var(--color-sun)] shrink-0" />
        <label htmlFor="speed-slider" className="text-xs font-mono text-[var(--color-ink-muted)] whitespace-nowrap tabular-nums">
          Speed: {speed}x
        </label>
        <input
          id="speed-slider"
          type="range"
          min="1"
          max="30"
          value={speed}
          aria-valuemin={1}
          aria-valuemax={30}
          aria-valuenow={speed}
          aria-label="Simulation execution speed multiplier"
          onChange={(e) => setSpeed(parseInt(e.target.value, 10))}
          className="w-20 sm:w-24 accent-[#f3c875] cursor-pointer"
        />
      </div>

      {/* Ticks Score & Resources Bar */}
      <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
        <div className="flex items-center gap-1.5 bg-[var(--color-night)] px-2.5 py-1 rounded border border-[var(--color-border)] whitespace-nowrap">
          <span className="text-[var(--color-ink-muted)]">TICKS:</span>
          <span className="text-[var(--color-sun)] font-bold">{ticks.toLocaleString()}</span>
        </div>

        <div className="flex items-center gap-1.5 bg-[var(--color-night)] px-2.5 py-1 rounded border border-[var(--color-border)] whitespace-nowrap">
          <span className="text-[var(--color-ink-muted)]">HARVEST:</span>
          {Object.keys(inventory).length === 0 ? (
            <span className="text-[var(--color-ink-muted)] italic">None</span>
          ) : (
            Object.entries(inventory).map(([k, v]) => (
              <span key={k} className="text-[var(--color-leaf)] font-bold">
                {k}: {v}
              </span>
            ))
          )}
          {Object.keys(inventory).length > 0 && (
            <button
              onClick={sellHarvest}
              className="ml-1 px-2 py-0.5 rounded bg-[#f3c875] text-[#17251d] font-sans font-bold hover:bg-[#e4b967] transition cursor-pointer"
            >
              Sell All
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 bg-[var(--color-night)] px-2.5 py-1 rounded border border-[var(--color-border)] whitespace-nowrap">
          <span className="text-[var(--color-ink-muted)]">COINS:</span>
          <span className="text-[var(--color-sun)] font-bold">{coins}</span>
        </div>
      </div>
    </div>
  );
};

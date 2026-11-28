import React, { useEffect, useState } from 'react';
import { useGameStore } from './store/useGameStore';
import { CodeEditor } from './editor/CodeEditor';
import { FarmCanvas } from './components/FarmCanvas';
import { ControlBar } from './components/ControlBar';
import { ConsolePanel } from './components/ConsolePanel';
import { TechTreeModal } from './components/TechTreeModal';
import { CampaignModal } from './components/campaign/CampaignModal';
import { MissionObjectivesBanner } from './components/campaign/MissionObjectivesBanner';
import { Cpu, BookOpen, GitFork, Compass, Keyboard, Sun, Moon } from 'lucide-react';

function getInitialTheme(): 'dark' | 'light' {
  try {
    const saved = window.localStorage.getItem('autofarm_theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

export function App() {
  const code = useGameStore((s) => s.code);
  const setCode = useGameStore((s) => s.setCode);
  const activeLine = useGameStore((s) => s.activeLine);
  const errorMessage = useGameStore((s) => s.errorMessage);
  const runCode = useGameStore((s) => s.runCode);
  const pauseCode = useGameStore((s) => s.pauseCode);
  const stepCode = useGameStore((s) => s.stepCode);
  const resetSim = useGameStore((s) => s.resetSim);
  const status = useGameStore((s) => s.status);

  const [theme, setTheme] = useState<'dark' | 'light'>(getInitialTheme);
  const [isTechTreeOpen, setIsTechTreeOpen] = useState(false);
  const [isCampaignOpen, setIsCampaignOpen] = useState(false);
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      window.localStorage.setItem('autofarm_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Global Keyboard Shortcuts (F5 to run/pause, F6/F10 to step, F7 to reset)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F5') {
        e.preventDefault();
        if (status === 'running') {
          pauseCode();
        } else {
          runCode();
        }
      } else if (e.key === 'F6' || e.key === 'F10') {
        e.preventDefault();
        stepCode();
      } else if (e.key === 'F7') {
        e.preventDefault();
        resetSim();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [runCode, pauseCode, stepCode, resetSim, status]);

  return (
    <div className="w-full min-h-screen lg:h-screen flex flex-col bg-[var(--color-night)] text-[var(--color-ink)] lg:overflow-hidden">
      {/* Top Header */}
      <header
        role="banner"
        className="min-h-14 px-3 sm:px-4 py-2 flex items-center justify-between gap-2 border-b border-[var(--color-border)] bg-[var(--color-panel)] shrink-0"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#a8ce79] flex items-center justify-center text-[#17251d] font-bold shadow shrink-0">
            <Cpu size={18} />
          </div>
          <div className="min-w-0">
            <h1 className="font-bold tracking-wide text-sm font-display leading-tight truncate">
              AUTOFARM
            </h1>
            <p className="text-[11px] text-[var(--color-ink-muted)] truncate hidden sm:block">
              Algorithmic Agriculture Engine
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <button
            onClick={() => setShowShortcutsHelp(!showShortcutsHelp)}
            title="Keyboard Shortcuts"
            aria-label="Keyboard Shortcuts"
            aria-expanded={showShortcutsHelp}
            className="hidden sm:flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md bg-[var(--color-panel-raised)] hover:brightness-110 border border-[var(--color-border)] text-[var(--color-ink-muted)] transition cursor-pointer whitespace-nowrap"
          >
            <Keyboard size={14} /> Shortcuts
          </button>
          <button
            onClick={() => setIsCampaignOpen(true)}
            aria-label="Open Campaign Missions"
            className="flex items-center gap-1.5 text-xs px-2.5 sm:px-3 py-1.5 rounded-md bg-[#a8ce79] hover:bg-[#96be67] text-[#17251d] font-semibold shadow-sm transition cursor-pointer whitespace-nowrap"
          >
            <Compass size={15} /> Campaign
          </button>
          <button
            onClick={() => setIsTechTreeOpen(true)}
            aria-label="Open Tech Tree"
            className="flex items-center gap-1.5 text-xs px-2.5 sm:px-3 py-1.5 rounded-md bg-[#f3c875] hover:bg-[#e4b967] text-[#17251d] font-semibold shadow-sm transition cursor-pointer whitespace-nowrap"
          >
            <GitFork size={15} /> Tech Tree
          </button>
          <button
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`}
            title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Theme`}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-md bg-[var(--color-panel-raised)] hover:brightness-110 border border-[var(--color-border)] text-[var(--color-ink)] transition cursor-pointer whitespace-nowrap"
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </header>

      {/* Keyboard Shortcuts Overlay Banner */}
      {showShortcutsHelp && (
        <div
          role="region"
          aria-label="Keyboard shortcuts"
          className="bg-[var(--color-panel-raised)] border-b border-[var(--color-border)] text-[var(--color-ink)] px-4 py-1.5 text-xs flex items-center justify-between gap-4 shrink-0"
        >
          <div className="flex flex-wrap items-center gap-4">
            <span><kbd className="px-1.5 py-0.5 bg-[var(--color-night)] rounded border border-[var(--color-border)] font-mono">F5</kbd> Run / Pause</span>
            <span><kbd className="px-1.5 py-0.5 bg-[var(--color-night)] rounded border border-[var(--color-border)] font-mono">F6</kbd> Step Next</span>
            <span><kbd className="px-1.5 py-0.5 bg-[var(--color-night)] rounded border border-[var(--color-border)] font-mono">F7</kbd> Reset Sim</span>
            <span><kbd className="px-1.5 py-0.5 bg-[var(--color-night)] rounded border border-[var(--color-border)] font-mono">Ctrl+Space</kbd> Auto-Complete</span>
          </div>
          <button
            onClick={() => setShowShortcutsHelp(false)}
            aria-label="Close shortcuts bar"
            className="text-[var(--color-ink-muted)] hover:text-[var(--color-ink)] cursor-pointer font-bold px-1"
          >
            ×
          </button>
        </div>
      )}

      {/* Mission Objectives Ribbon */}
      <MissionObjectivesBanner />

      {/* Main Workspace: Farm Canvas + Code Editor */}
      <main
        role="main"
        className="flex-1 p-2.5 sm:p-3 grid grid-cols-1 lg:grid-cols-2 gap-3 lg:min-h-0 lg:overflow-hidden"
      >
        {/* Left: Interactive Pixi Farm Canvas */}
        <section aria-label="Farm View and Controls" className="flex flex-col gap-3 lg:h-full lg:min-h-0">
          <ControlBar />
          <div className="h-[320px] sm:h-[380px] lg:h-auto lg:flex-1 lg:min-h-0">
            <FarmCanvas />
          </div>
          <ConsolePanel />
        </section>

        {/* Right: Code Editor */}
        <section aria-label="Code Editor" className="flex flex-col gap-2 h-[420px] lg:h-full lg:min-h-0">
          <div className="flex items-center justify-between gap-2 px-1 text-xs text-[var(--color-ink-muted)] shrink-0">
            <span className="font-mono flex items-center gap-1.5 font-medium text-[var(--color-ink)] whitespace-nowrap">
              <BookOpen size={13} className="text-[var(--color-leaf)]" /> drone_routine.py
            </span>
            <span className="italic truncate">Deterministic Steppable Python-like Engine</span>
          </div>
          <div className="flex-1 min-h-0">
            <CodeEditor
              code={code}
              onChange={setCode}
              activeLine={activeLine}
              errorMessage={errorMessage}
            />
          </div>
        </section>
      </main>

      {/* Campaign Modal */}
      <CampaignModal isOpen={isCampaignOpen} onClose={() => setIsCampaignOpen(false)} />

      {/* Tech Tree Modal */}
      <TechTreeModal isOpen={isTechTreeOpen} onClose={() => setIsTechTreeOpen(false)} />
    </div>
  );
}

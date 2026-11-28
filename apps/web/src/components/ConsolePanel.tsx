import React, { useEffect, useRef } from 'react';
import { useGameStore } from '../store/useGameStore';
import { Terminal } from 'lucide-react';

export const ConsolePanel: React.FC = () => {
  const logs = useGameStore((s) => s.consoleLogs);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <div className="h-32 sm:h-36 w-full flex flex-col bg-[var(--color-night)] border border-[var(--color-border)] rounded-lg overflow-hidden font-mono text-xs shrink-0">
      <div className="flex items-center gap-1.5 px-3 py-1.5 bg-[var(--color-panel)] border-b border-[var(--color-border)] text-[var(--color-ink-muted)] shrink-0">
        <Terminal size={14} />
        <span>Execution Console</span>
      </div>

      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="Simulation execution console output"
        className="flex-1 p-2.5 overflow-y-auto space-y-1 select-text"
      >
        {logs.map((log, idx) => {
          let color = 'text-[var(--color-ink)]';
          if (
            log.startsWith('[Error]') ||
            log.startsWith('[Compile/Runtime Error]') ||
            log.startsWith('[Execution Error]') ||
            log.startsWith('[Research Failed]')
          ) {
            color = 'text-[var(--color-danger)] font-bold';
          } else if (log.startsWith('[Log]')) {
            color = 'text-[var(--color-water)]';
          } else if (
            log.startsWith('[Engine]') ||
            log.startsWith('[Mission Success]') ||
            log.startsWith('[Research Complete]')
          ) {
            color = 'text-[var(--color-leaf)]';
          } else if (log.startsWith('[Mission Incomplete]')) {
            color = 'text-[var(--color-sun)]';
          }
          return (
            <div key={idx} className={`${color} leading-relaxed break-words`}>
              {log}
            </div>
          );
        })}
      </div>
    </div>
  );
};

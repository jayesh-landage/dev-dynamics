import { useMemo } from 'react';
import { isBreakpointHit } from '../../debug/debugEngine.js';

export function StepTimeline({ trace, step, breakpoints, onScrub }) {
  const total = trace?.steps?.length || 0;
  const maxIdx = Math.max(0, total - 1);

  const markers = useMemo(() => {
    if (!trace?.steps?.length || !breakpoints?.length) return [];
    const hits = [];
    for (let i = 0; i < trace.steps.length; i++) {
      if (isBreakpointHit(trace, i, breakpoints)) {
        hits.push(i);
      }
    }
    return hits.slice(0, 60);
  }, [trace, breakpoints]);

  if (total <= 1) return null;

  return (
    <div className="flex items-center gap-3 border-b border-border-default/80 bg-surface/40 px-3 py-1.5">
      <span className="text-[11px] font-medium text-content-muted">Timeline</span>
      <div className="relative flex flex-1 items-center">
        <input
          type="range"
          min={0}
          max={maxIdx}
          value={Math.min(step, maxIdx)}
          onChange={(e) => onScrub(Number(e.target.value))}
          aria-label="Debug step timeline"
          className="h-1.5 w-full cursor-pointer accent-indigo-500"
        />
        {markers.map((hitIdx) => {
          const pct = maxIdx > 0 ? (hitIdx / maxIdx) * 100 : 0;
          return (
            <span
              key={hitIdx}
              style={{ left: `${pct}%` }}
              title={`Breakpoint hit at step ${hitIdx + 1}`}
              className="pointer-events-none absolute top-1/2 h-2.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500"
            />
          );
        })}
      </div>
      <span className="w-16 text-right font-mono text-[11px] text-content-muted">
        {step + 1}/{total}
      </span>
    </div>
  );
}

import { useRunStore } from '../../store/runStore.js';

export function ShareToggle() {
  const shareOutput = useRunStore((state) => state.shareOutput);
  const setShareOutput = useRunStore((state) => state.setShareOutput);

  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs text-content-muted">
      <input
        type="checkbox"
        checked={shareOutput}
        onChange={(e) => setShareOutput(e.target.checked)}
        className="h-3.5 w-3.5 rounded border-border-strong bg-surface accent-indigo-500"
      />
      <span>Share output with room</span>
    </label>
  );
}


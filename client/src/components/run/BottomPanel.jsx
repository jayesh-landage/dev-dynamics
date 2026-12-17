import { Bug, ChevronDown, ChevronUp, History, Keyboard, Terminal } from 'lucide-react';
import { useRunStore } from '../../store/runStore.js';
import { DebugPanel } from '../debug/DebugPanel.jsx';
import { OutputPanel } from './OutputPanel.jsx';
import { RunHistory } from './RunHistory.jsx';
import { ShareToggle } from './ShareToggle.jsx';
import { StdinBox } from './StdinBox.jsx';

const TABS = [
  { id: 'output', label: 'Output', icon: Terminal },
  { id: 'input', label: 'Input', icon: Keyboard },
  { id: 'history', label: 'History', icon: History },
  { id: 'debugger', label: 'Debugger', icon: Bug },
];

export function BottomPanel({
  room,
  roomId,
  isViewer,
  isRunning,
  isConnected,
  isCollapsed,
  onToggleCollapse,
  onRunAgain,
  onShareError,
  debug,
  breakpointsApi,
}) {
  const bottomTab = useRunStore((state) => state.bottomTab);
  const setBottomTab = useRunStore((state) => state.setBottomTab);
  const historyCount = useRunStore((state) => state.history.length);

  return (
    <div className="flex h-full flex-col bg-surface/50">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-default/80 px-3">
        <div role="tablist" aria-label="Execution panels" className="flex items-center gap-1">
          {TABS.map(({ id, label, icon: Icon, disabled }) => {
            const selected = bottomTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={selected}
                disabled={disabled}
                onClick={() => {
                  if (disabled) return;
                  setBottomTab(id);
                  if (isCollapsed) onToggleCollapse?.();
                }}
                title={disabled ? 'Debugger coming in a later step' : label}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  disabled
                    ? 'cursor-not-allowed text-content-subtle'
                    : selected
                    ? 'bg-surface-2 text-content'
                    : 'text-content-muted hover:bg-hover/60 hover:text-content'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
                {id === 'history' && historyCount > 0 && (
                  <span className="rounded-full bg-surface-2 px-1.5 py-0.2 text-[10px] text-content-muted">
                    {historyCount}
                  </span>
                )}
                {disabled && (
                  <span className="hidden rounded bg-surface-2/80 px-1 py-0.2 text-[10px] text-content-subtle sm:inline">
                    Soon
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          {!isViewer && <ShareToggle />}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? 'Expand output panel' : 'Collapse output panel'}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-content-muted hover:bg-hover hover:text-content"
          >
            {isCollapsed ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="min-h-0 flex-1 overflow-hidden">
          {bottomTab === 'output' && (
            <OutputPanel
              isViewer={isViewer}
              isRunning={isRunning}
              isConnected={isConnected}
              onRunAgain={onRunAgain}
              onShareError={onShareError}
            />
          )}
          {bottomTab === 'input' && <StdinBox roomId={roomId} />}
          {bottomTab === 'history' && <RunHistory roomId={roomId} />}
          {bottomTab === 'debugger' && (
            <DebugPanel room={room} debug={debug} breakpointsApi={breakpointsApi} />
          )}
        </div>
      )}
    </div>
  );
}


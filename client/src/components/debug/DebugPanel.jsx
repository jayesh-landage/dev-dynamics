import { AlertTriangle, Bug, Loader2, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useDebugStore } from '../../store/debugStore.js';
import { BreakpointsPanel } from './BreakpointsPanel.jsx';
import { CallStackPanel } from './CallStackPanel.jsx';
import { ControlRequestToast } from './ControlRequestToast.jsx';
import { DebugConsole } from './DebugConsole.jsx';
import { DebugStatusBar } from './DebugStatusBar.jsx';
import { DebugToolbar } from './DebugToolbar.jsx';
import { StepTimeline } from './StepTimeline.jsx';
import { VariablesPanel } from './VariablesPanel.jsx';
import { WatchPanel } from './WatchPanel.jsx';

export function DebugPanel({
  room,
  debug,
  breakpointsApi,
}) {
  const roomId = room.roomId;
  const isOwner = room.myRole === 'owner';
  const isViewer = room.myRole === 'viewer';

  const session = useDebugStore((state) => state.session);
  const trace = useDebugStore((state) => state.trace);
  const step = useDebugStore((state) => state.step);
  const selectedFrame = useDebugStore((state) => state.selectedFrame);
  const isRecording = useDebugStore((state) => state.isRecording);
  const recordingProgress = useDebugStore((state) => state.recordingProgress);
  const recordError = useDebugStore((state) => state.recordError);
  const isCodeStale = useDebugStore((state) => state.isCodeStale);
  const controlRequest = useDebugStore((state) => state.controlRequest);
  const setControlRequest = useDebugStore((state) => state.setControlRequest);

  const [activeSubTab, setActiveSubTab] = useState('variables');

  if (isRecording) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
        <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
        <p className="text-sm font-medium text-content">{recordingProgress || 'Recording...'}</p>
        <p className="text-xs text-content-subtle">Running inside isolated browser sandbox</p>
      </div>
    );
  }

  if (!session || !trace) {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        {recordError && (
          <div className="flex items-center gap-2 border-b border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
            <span className="min-w-0 flex-1 break-words">{recordError}</span>
          </div>
        )}

        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-border-default/80 md:grid-cols-2 md:divide-x md:divide-y-0">
          <div className="flex flex-col items-center justify-center gap-2 p-6 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-border-default bg-surface text-amber-400">
              <Bug className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-content">Shared In-Browser Debugger</p>
            <p className="max-w-xs text-xs text-content-subtle">
              Set breakpoints with <kbd className="rounded border border-border-strong px-1 font-mono">F9</kbd> or gutter click, then press{' '}
              <span className="font-semibold text-amber-300">Debug</span> (or <kbd className="rounded border border-border-strong px-1 font-mono">F5</kbd>) for JavaScript or Python.
            </p>
          </div>

          <BreakpointsPanel
            breakpoints={breakpointsApi.breakpoints}
            isViewer={isViewer}
            onToggleEnabled={breakpointsApi.toggleBreakpointEnabled}
            onRemove={breakpointsApi.removeBreakpoint}
            onClearAll={breakpointsApi.clearAllBreakpoints}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-default/80 bg-surface/60 px-3 py-1.5">
        <DebugToolbar
          isController={debug.isController}
          isOwner={isOwner}
          controllerName={session.startedBy?.name}
          onContinue={debug.startOrContinue}
          onStepOver={debug.stepOver}
          onStepInto={debug.stepInto}
          onStepOut={debug.stepOut}
          onStepBack={debug.stepBack}
          onReverseContinue={debug.reverseContinue}
          onRestart={debug.restartDebug}
          onStop={debug.stopDebug}
        />

        <div className="flex items-center gap-1" role="tablist" aria-label="Debugger inspector tabs">
          {[
            { id: 'variables', label: 'Variables' },
            { id: 'watch', label: 'Watch' },
            { id: 'stack', label: 'Call Stack' },
            { id: 'breakpoints', label: 'Breakpoints' },
            { id: 'console', label: 'Console' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeSubTab === t.id}
              onClick={() => setActiveSubTab(t.id)}
              className={`rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                activeSubTab === t.id
                  ? 'bg-indigo-600 text-white'
                  : 'text-content-muted hover:bg-hover hover:text-content'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <DebugStatusBar
        room={room}
        session={session}
        trace={trace}
        step={step}
        isController={debug.isController}
        onHandover={debug.handoverControl}
        onRequestControl={debug.requestControl}
        onTakeControl={debug.takeControl}
        onAskAI={debug.askAIAboutState}
      />

      <ControlRequestToast
        request={debug.isController ? controlRequest : null}
        onAccept={(toUserId) => {
          debug.handoverControl(toUserId);
          setControlRequest(null);
        }}
        onDecline={() => setControlRequest(null)}
      />

      {isCodeStale && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs text-amber-200">
          <div className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span>Code changed since this session started. Line numbers may not match.</span>
          </div>
          {debug.isController && (
            <button
              type="button"
              onClick={debug.restartDebug}
              className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-amber-500"
            >
              <RotateCcw className="h-3 w-3" />
              Restart
            </button>
          )}
        </div>
      )}

      <StepTimeline
        trace={trace}
        step={step}
        breakpoints={breakpointsApi.breakpoints}
        onScrub={debug.scrubToStep}
      />

      <div className="min-h-0 flex-1 overflow-hidden">
        {activeSubTab === 'variables' && (
          <VariablesPanel trace={trace} step={step} selectedFrame={selectedFrame} />
        )}
        {activeSubTab === 'watch' && (
          <WatchPanel roomId={roomId} trace={trace} step={step} selectedFrame={selectedFrame} />
        )}
        {activeSubTab === 'stack' && (
          <CallStackPanel
            trace={trace}
            step={step}
            selectedFrame={selectedFrame}
            isController={debug.isController}
          />
        )}
        {activeSubTab === 'breakpoints' && (
          <BreakpointsPanel
            breakpoints={breakpointsApi.breakpoints}
            isViewer={isViewer}
            onToggleEnabled={breakpointsApi.toggleBreakpointEnabled}
            onRemove={breakpointsApi.removeBreakpoint}
            onClearAll={breakpointsApi.clearAllBreakpoints}
          />
        )}
        {activeSubTab === 'console' && <DebugConsole trace={trace} step={step} />}
      </div>
    </div>
  );
}

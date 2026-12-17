export function DebugConsole({ trace, step }) {
  if (!trace) {
    return (
      <div className="p-3 text-xs text-content-subtle">
        Program output during debugging will appear here.
      </div>
    );
  }

  const currStep = trace.steps?.[step];
  const [outLen, errLen] = currStep?.o || [trace.stdout?.length || 0, trace.stderr?.length || 0];
  const stdoutSlice = (trace.stdout || '').slice(0, outLen);
  const stderrSlice = (trace.stderr || '').slice(0, errLen);
  const showException =
    currStep?.ev === 'end' && trace.exception && (trace.status === 'exception' || trace.status === 'syntax_error');

  return (
    <div className="h-full space-y-2 overflow-y-auto p-2 font-mono text-xs">
      {stdoutSlice && (
        <pre className="whitespace-pre-wrap break-words text-content">{stdoutSlice}</pre>
      )}
      {stderrSlice && (
        <pre className="whitespace-pre-wrap break-words text-rose-300">{stderrSlice}</pre>
      )}
      {showException && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-950/25 p-2 text-rose-200">
          <div className="font-semibold">
            {trace.exception.type}: {trace.exception.message}
          </div>
          {trace.exception.traceback && (
            <pre className="mt-1 whitespace-pre-wrap break-words text-[11px] text-rose-300/90">
              {trace.exception.traceback}
            </pre>
          )}
        </div>
      )}
      {!stdoutSlice && !stderrSlice && !showException && (
        <p className="text-content-subtle">No output up to this step.</p>
      )}
    </div>
  );
}

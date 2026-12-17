import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { diffVars } from '../../debug/debugEngine.js';

function VarRow({ node, depth = 0 }) {
  const [expanded, setExpanded] = useState(false);
  const hasChildren = Array.isArray(node.c) && node.c.length > 0;

  const highlightClass =
    node.changeStatus === 'changed'
      ? 'bg-amber-500/15 text-amber-200'
      : node.changeStatus === 'new'
      ? 'bg-emerald-500/15 text-emerald-200'
      : '';

  return (
    <div>
      <div
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
        className={`flex items-baseline gap-1.5 rounded px-1.5 py-0.5 font-mono text-[11px] ${highlightClass}`}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? `Collapse ${node.n}` : `Expand ${node.n}`}
            className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center text-content-muted hover:text-content"
          >
            {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        ) : (
          <span className="inline-block w-3.5 shrink-0" />
        )}
        <span className="font-semibold text-indigo-300">{node.n}</span>
        <span className="text-content-subtle">({node.t}):</span>
        <span className="min-w-0 break-all text-content">{node.v}</span>
      </div>

      {hasChildren && expanded && (
        <div>
          {node.c.map((child, idx) => (
            <VarRow key={`${child.n}:${idx}`} node={child} depth={depth + 1} />
          ))}
          {node.m && (
            <div
              style={{ paddingLeft: `${(depth + 1) * 14 + 24}px` }}
              className="py-0.5 font-mono text-[11px] text-content-subtle"
            >
              ... (more items omitted)
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function VariablesPanel({ trace, step, selectedFrame }) {
  const currStep = trace?.steps?.[step];
  const prevStep = step > 0 ? trace?.steps?.[step - 1] : null;

  const currFrame = currStep?.st?.[selectedFrame] || currStep?.st?.[0];
  const prevFrame = prevStep?.st?.[selectedFrame] || prevStep?.st?.[0];

  const locals = diffVars(prevFrame?.vars || [], currFrame?.vars || []);
  const globals = currStep?.g ? diffVars(prevStep?.g || [], currStep.g) : [];

  return (
    <div className="h-full overflow-y-auto p-2 space-y-3">
      <div>
        <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-content-muted">
          Locals {currFrame ? `(${currFrame.fn})` : ''}
        </div>
        {locals.length === 0 ? (
          <p className="px-1 text-xs text-content-subtle">No local variables</p>
        ) : (
          <div className="space-y-0.5">
            {locals.map((v, i) => (
              <VarRow key={`${v.n}:${i}`} node={v} />
            ))}
          </div>
        )}
      </div>

      {globals.length > 0 && (
        <div className="border-t border-border-default/80 pt-2">
          <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-content-muted">
            Globals
          </div>
          <div className="space-y-0.5">
            {globals.map((v, i) => (
              <VarRow key={`g:${v.n}:${i}`} node={v} />
            ))}
          </div>
        </div>
      )}

      {currStep?.ev === 'return' && currStep?.rv && (
        <div className="border-t border-border-default/80 pt-2">
          <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            Return Value
          </div>
          <VarRow node={currStep.rv} />
        </div>
      )}
    </div>
  );
}

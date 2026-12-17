/**
 * Pure, side-effect-free replay engine for Step 10 trace-based debugging.
 */

function clampIndex(trace, i) {
  const len = trace?.steps?.length || 0;
  if (len === 0) return 0;
  return Math.max(0, Math.min(i, len - 1));
}

export function getStepDepth(trace, i) {
  return trace?.steps?.[i]?.st?.length ?? 0;
}

export function isBreakpointHit(trace, i, breakpoints = []) {
  const step = trace?.steps?.[i];
  if (!step || step.ev !== 'line') return false;
  const fileId = trace.files?.[step.f]?.fileId;
  if (!fileId) return false;

  return breakpoints.some(
    (bp) => bp.enabled !== false && bp.fileId === fileId && bp.line === step.l
  );
}

export function stepInto(trace, i) {
  const len = trace?.steps?.length || 0;
  if (len === 0) return 0;
  return clampIndex(trace, i + 1);
}

export function stepOver(trace, i) {
  const len = trace?.steps?.length || 0;
  if (len === 0) return 0;
  const baseDepth = getStepDepth(trace, i);
  for (let j = i + 1; j < len; j++) {
    if (getStepDepth(trace, j) <= baseDepth) {
      return j;
    }
  }
  return len - 1;
}

export function stepOut(trace, i) {
  const len = trace?.steps?.length || 0;
  if (len === 0) return 0;
  const baseDepth = getStepDepth(trace, i);
  for (let j = i + 1; j < len; j++) {
    if (getStepDepth(trace, j) < baseDepth) {
      return j;
    }
  }
  return len - 1;
}

export function continueForward(trace, i, breakpoints = []) {
  const len = trace?.steps?.length || 0;
  if (len === 0) return 0;
  for (let j = i + 1; j < len; j++) {
    if (isBreakpointHit(trace, j, breakpoints)) {
      return j;
    }
  }
  return len - 1;
}

export function stepBack(trace, i) {
  const len = trace?.steps?.length || 0;
  if (len === 0) return 0;
  return clampIndex(trace, i - 1);
}

export function reverseContinue(trace, i, breakpoints = []) {
  const len = trace?.steps?.length || 0;
  if (len === 0) return 0;
  for (let j = Math.min(i - 1, len - 1); j >= 0; j--) {
    if (isBreakpointHit(trace, j, breakpoints)) {
      return j;
    }
  }
  return 0;
}

export function initialStep(trace, breakpoints = []) {
  const len = trace?.steps?.length || 0;
  if (len === 0) return 0;
  for (let j = 0; j < len; j++) {
    if (isBreakpointHit(trace, j, breakpoints)) {
      return j;
    }
  }
  return 0;
}

function parseWatchPath(expression) {
  const trimmed = String(expression || '').trim();
  if (!trimmed) return [];
  const tokens = [];
  const re = /([A-Za-z_$][\w$]*)|\[(?:"([^"]*)"|'([^']*)'|(\d+))\]|\.\s*([A-Za-z_$][\w$]*)/g;
  let match;
  let consumed = 0;

  while ((match = re.exec(trimmed)) !== null) {
    if (match.index !== consumed && trimmed.slice(consumed, match.index).trim() !== '') {
      return [];
    }
    consumed = re.lastIndex;
    if (match[1]) tokens.push(match[1]);
    else if (match[2] !== undefined) tokens.push(match[2]);
    else if (match[3] !== undefined) tokens.push(match[3]);
    else if (match[4] !== undefined) tokens.push(match[4]);
    else if (match[5]) tokens.push(match[5]);
  }

  return consumed === trimmed.length ? tokens : [];
}

/**
 * Resolves a simple watch expression (e.g. "x", "user.name", "items[0]", "map[\"key\"]")
 * against captured frame variables and globals without evaluating any code.
 */
export function resolveWatch(expression, frameVars = [], globals = []) {
  const parts = parseWatchPath(expression);
  if (parts.length === 0) {
    return { status: 'not_defined', value: 'not defined', type: '' };
  }

  const rootName = parts[0];
  let current =
    frameVars.find((v) => v.n === rootName) || globals.find((v) => v.n === rootName);

  if (!current) {
    return { status: 'not_defined', value: 'not defined', type: '' };
  }

  for (let i = 1; i < parts.length; i++) {
    const key = parts[i];
    if (!current.c) {
      return { status: 'not_captured', value: 'not captured', type: '' };
    }
    const child = current.c.find((ch) => ch.n === key);
    if (!child) {
      if (current.m) {
        return { status: 'not_captured', value: 'not captured', type: '' };
      }
      return { status: 'not_defined', value: 'not defined', type: '' };
    }
    current = child;
  }

  return {
    status: 'ok',
    value: current.v,
    type: current.t,
    varNode: current,
  };
}

/**
 * Marks each variable in currVars as "new", "changed", or "unchanged" compared to prevVars.
 */
export function diffVars(prevVars = [], currVars = []) {
  const prevMap = new Map(prevVars.map((v) => [v.n, v]));

  return currVars.map((curr) => {
    const prev = prevMap.get(curr.n);
    let changeStatus = 'unchanged';
    if (!prev) {
      changeStatus = 'new';
    } else if (prev.v !== curr.v || prev.t !== curr.t) {
      changeStatus = 'changed';
    }

    const children = curr.c ? diffVars(prev?.c || [], curr.c) : undefined;
    return {
      ...curr,
      ...(children ? { c: children } : {}),
      changeStatus,
    };
  });
}

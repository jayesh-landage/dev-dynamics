import interpreterRaw from 'js-interpreter/lib/js-interpreter.min.js?raw';

/**
 * Builds the self-contained Web Worker script for JavaScript tracing via Babel + JS-Interpreter.
 * Runs inside an opaque-origin sandboxed iframe with network globals stripped before user code runs.
 */
export function buildJsWorkerCode() {
  return `
${interpreterRaw}
;
self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || msg.type !== 'run') return;

  const { files, entryFileId, entryPath, stdin, limits, babelUrl } = msg;
  const maxSteps = limits?.maxSteps || 2000;
  const maxOutputBytes = limits?.maxOutputBytes || 102400;
  const startedAt = Date.now();

  try {
    const entryFile = files.find((f) => f.fileId === entryFileId) || files[0];
    const sourceCode = entryFile?.content || '';

    // Reject unsupported async/module features with friendly messages before execution
    if (/\\b(async\\s+function|async\\s*\\(|await\\s+)/.test(sourceCode) || /\\bPromise\\b/.test(sourceCode)) {
      self.postMessage({
        type: 'error',
        message: 'Async code (async/await, Promises) is not supported by the debugger yet. Use Run instead.',
      });
      return;
    }
    if (/\\b(setTimeout|setInterval|require\\s*\\(|import\\s+|export\\s+)/.test(sourceCode)) {
      self.postMessage({
        type: 'error',
        message: 'Timers and ES/CommonJS modules are not supported by the JS debugger yet. Use a single file without timers.',
      });
      return;
    }

    if (babelUrl) {
      self.postMessage({ type: 'progress', message: 'Loading JavaScript transpiler...' });
      importScripts(babelUrl);
    }

    // Strip all network & worker escape hatches before user code runs
    for (const key of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'SharedWorker']) {
      try {
        delete self[key];
      } catch {
        // ignore
      }
      try {
        Object.defineProperty(self, key, { value: undefined, configurable: true, writable: false });
      } catch {
        // ignore
      }
    }

    self.postMessage({ type: 'progress', message: 'Recording execution...' });

    let es5Code = sourceCode;
    if (self.Babel?.transform) {
      try {
        const transformed = self.Babel.transform(sourceCode, {
          presets: ['env'],
          retainLines: true,
          sourceType: 'script',
        });
        es5Code = transformed.code || sourceCode;
      } catch (syntaxErr) {
        const trace = {
          version: 1,
          language: 'javascript',
          entryFileId,
          files: [{ fileId: entryFile.fileId, path: entryFile.path, hash: entryFile.hash }],
          steps: [],
          stdout: '',
          stderr: syntaxErr?.message || 'Syntax error',
          status: 'syntax_error',
          exception: {
            type: 'SyntaxError',
            message: String(syntaxErr?.message || 'Syntax error').slice(0, 1000),
            f: 0,
            l: Math.max(1, syntaxErr?.loc?.line || 1),
          },
          truncated: false,
          durationMs: Date.now() - startedAt,
          recorder: { name: 'js-interpreter-tracer', version: '1.0.0' },
        };
        self.postMessage({ type: 'result', trace });
        return;
      }
    }

    // Precompute line start offsets for O(log n) offset -> 1-based line lookup
    const lineStarts = [0];
    for (let i = 0; i < es5Code.length; i++) {
      if (es5Code[i] === '\\n') lineStarts.push(i + 1);
    }
    const offsetToLine = (offset) => {
      let lo = 0;
      let hi = lineStarts.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (lineStarts[mid] <= offset) lo = mid + 1;
        else hi = mid - 1;
      }
      return Math.max(1, hi + 1);
    };

    let stdoutBuf = '';
    let stderrBuf = '';
    let outputTruncated = false;

    const appendOut = (isErr, text) => {
      const chunk = text + '\\n';
      if (isErr) {
        if (stderrBuf.length < maxOutputBytes) {
          const rem = maxOutputBytes - stderrBuf.length;
          stderrBuf += chunk.slice(0, rem);
          if (chunk.length > rem) outputTruncated = true;
        } else {
          outputTruncated = true;
        }
      } else {
        if (stdoutBuf.length < maxOutputBytes) {
          const rem = maxOutputBytes - stdoutBuf.length;
          stdoutBuf += chunk.slice(0, rem);
          if (chunk.length > rem) outputTruncated = true;
        } else {
          outputTruncated = true;
        }
      }
    };

    const stdinLines = String(stdin || '').split(/\\r?\\n/);
    let stdinIdx = 0;

    const initApi = (interpreter, globalObject) => {
      const consoleObj = interpreter.nativeToPseudo({});
      const makeLogger = (isErr) =>
        interpreter.createNativeFunction((...args) => {
          const formatted = args
            .map((a) => {
              if (a && typeof a === 'object' && a.class) {
                try {
                  return JSON.stringify(interpreter.pseudoToNative(a));
                } catch {
                  return String(a);
                }
              }
              return String(a);
            })
            .join(' ');
          appendOut(isErr, formatted);
        });

      interpreter.setProperty(consoleObj, 'log', makeLogger(false));
      interpreter.setProperty(consoleObj, 'info', makeLogger(false));
      interpreter.setProperty(consoleObj, 'warn', makeLogger(true));
      interpreter.setProperty(consoleObj, 'error', makeLogger(true));
      interpreter.setProperty(globalObject, 'console', consoleObj);

      const readFn = interpreter.createNativeFunction(() => {
        if (stdinIdx >= stdinLines.length) return '';
        return stdinLines[stdinIdx++];
      });
      interpreter.setProperty(globalObject, 'readLine', readFn);
      interpreter.setProperty(globalObject, 'prompt', readFn);

      for (const blocked of ['fetch', 'XMLHttpRequest', 'WebSocket']) {
        interpreter.setProperty(
          globalObject,
          blocked,
          interpreter.createNativeFunction(() => {
            throw new Error(blocked + ' is disabled in the debugger sandbox');
          })
        );
      }
    };

    const serializePseudo = (interpreter, name, val, depth = 0, seen = new Set()) => {
      const safeName = String(name).slice(0, 120);
      if (val === undefined) return { n: safeName, t: 'undefined', v: 'undefined' };
      if (val === null) return { n: safeName, t: 'null', v: 'null' };
      if (typeof val !== 'object') {
        const s = typeof val === 'string' ? JSON.stringify(val) : String(val);
        return { n: safeName, t: typeof val, v: s.slice(0, 200) };
      }
      if (val.class === 'Function') {
        return null;
      }

      const typeLabel = val.class || 'Object';
      let repr = '[object ' + typeLabel + ']';
      if (typeLabel === 'Array') {
        repr = 'Array(' + (val.properties?.length || 0) + ')';
      }
      const node = { n: safeName, t: typeLabel, v: repr.slice(0, 200) };
      if (depth >= 3) return node;
      if (seen.has(val)) {
        node.v = '<circular>';
        return node;
      }
      seen.add(val);
      const keys = Object.keys(val.properties || {});
      const children = [];
      for (let i = 0; i < Math.min(keys.length, 20); i++) {
        const k = keys[i];
        const ch = serializePseudo(interpreter, k, val.properties[k], depth + 1, seen);
        if (ch) children.push(ch);
      }
      if (children.length > 0) node.c = children;
      if (keys.length > 20) node.m = true;
      seen.delete(val);
      return node;
    };

    const IGNORED_GLOBALS = new Set([
      'NaN', 'Infinity', 'undefined', 'eval', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
      'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'Object', 'Function',
      'Array', 'String', 'Boolean', 'Number', 'Date', 'RegExp', 'Error', 'EvalError',
      'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'Math', 'JSON',
      'self', 'window', 'this', 'arguments', 'console', 'readLine', 'prompt', 'fetch',
      'XMLHttpRequest', 'WebSocket',
    ]);

    const extractScopeVars = (interpreter, scope, includeChildren, isGlobal) => {
      const props = scope?.object?.properties || {};
      const out = [];
      for (const k of Object.keys(props)) {
        if (out.length >= 30) break;
        if (isGlobal && IGNORED_GLOBALS.has(k)) continue;
        if (k === 'arguments') continue;
        const val = props[k];
        if (includeChildren) {
          const s = serializePseudo(interpreter, k, val, 0);
          if (s) out.push(s);
        } else if (!val || typeof val !== 'object' || val.class !== 'Function') {
          const s = serializePseudo(interpreter, k, val, 3);
          if (s) out.push(s);
        }
      }
      return out;
    };

    const buildStack = (interpreter, currentLine) => {
      const frames = [];
      const stack = interpreter.stateStack || [];
      for (let i = stack.length - 1; i >= 0 && frames.length < 20; i--) {
        const stItem = stack[i];
        if (i === stack.length - 1 || stItem.node?.type === 'CallExpression' || i === 0) {
          const fnName = stItem.func_?.node?.id?.name || (i === 0 ? '<module>' : '<anonymous>');
          const line = stItem.node?.start != null ? offsetToLine(stItem.node.start) : currentLine;
          const isTop = frames.length === 0;
          frames.push({
            fn: fnName,
            f: 0,
            l: line,
            vars: extractScopeVars(interpreter, stItem.scope, isTop, i === 0),
          });
        }
      }
      return frames;
    };

    const interpreter = new self.Interpreter(es5Code, initApi);
    const steps = [];
    let status = 'completed';
    let exception = null;
    let truncated = false;
    let lastRecordedKey = '';
    let tickCount = 0;

    try {
      while (interpreter.step()) {
        tickCount += 1;
        if (tickCount > 200000) {
          status = 'step_limit';
          truncated = true;
          break;
        }
        const topState = interpreter.stateStack[interpreter.stateStack.length - 1];
        const node = topState?.node;
        if (!node || !node.type || !node.type.endsWith('Statement')) continue;

        const line = node.start != null ? offsetToLine(node.start) : 1;
        const key = interpreter.stateStack.length + ':' + line + ':' + node.start;
        if (key === lastRecordedKey) continue;
        lastRecordedKey = key;

        if (steps.length >= maxSteps - 1) {
          status = 'step_limit';
          truncated = true;
          break;
        }

        const st = buildStack(interpreter, line);
        const topFn = st[0]?.fn || '<module>';
        const stepObj = {
          f: 0,
          l: line,
          ev: 'line',
          fn: topFn,
          st,
          o: [stdoutBuf.length, stderrBuf.length],
        };
        if (topFn !== '<module>' && interpreter.stateStack[0]) {
          stepObj.g = extractScopeVars(interpreter, interpreter.stateStack[0].scope, false, true);
        }
        steps.push(stepObj);
      }
    } catch (runtimeErr) {
      status = 'exception';
      const topNode = interpreter.stateStack[interpreter.stateStack.length - 1]?.node;
      const failLine = topNode?.start != null ? offsetToLine(topNode.start) : (steps[steps.length - 1]?.l || 1);
      const errMsg = String(runtimeErr?.message || runtimeErr || 'Runtime error');
      appendOut(true, errMsg);
      exception = {
        type: runtimeErr?.name || 'Error',
        message: errMsg.slice(0, 1000),
        traceback: errMsg.slice(0, 4000),
        f: 0,
        l: failLine,
      };
    }

    const lastStep = steps[steps.length - 1];
    steps.push({
      f: 0,
      l: exception?.l || lastStep?.l || 1,
      ev: 'end',
      fn: '<module>',
      st: lastStep?.st || [],
      o: [stdoutBuf.length, stderrBuf.length],
    });

    const trace = {
      version: 1,
      language: 'javascript',
      entryFileId,
      files: [{ fileId: entryFile.fileId, path: entryFile.path, hash: entryFile.hash }],
      steps,
      stdout: stdoutBuf,
      stderr: stderrBuf,
      status,
      ...(exception ? { exception } : {}),
      truncated: Boolean(truncated || outputTruncated),
      durationMs: Date.now() - startedAt,
      recorder: { name: 'js-interpreter-tracer', version: '1.0.0' },
    };

    self.postMessage({ type: 'result', trace });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err?.message || 'Failed to run JavaScript debugger',
    });
  }
};
`;
}

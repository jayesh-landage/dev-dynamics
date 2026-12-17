/**
 * Builds the self-contained Web Worker script for Python tracing via Pyodide.
 * Runs inside an opaque-origin sandboxed iframe with network globals stripped before user code runs.
 */
export function buildPythonWorkerCode() {
  return `
self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || msg.type !== 'run') return;

  const { files, entryFileId, entryPath, stdin, limits, pyodideUrl } = msg;
  const maxSteps = limits?.maxSteps || 2000;
  const maxOutputBytes = limits?.maxOutputBytes || 102400;
  const startedAt = Date.now();

  try {
    self.postMessage({ type: 'progress', message: 'Loading Python runtime...' });
    importScripts(pyodideUrl);
    const indexURL = pyodideUrl.slice(0, pyodideUrl.lastIndexOf('/') + 1);
    const pyodide = await self.loadPyodide({ indexURL });

    // Strip all network & worker escape hatches before user code runs
    for (const key of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'SharedWorker']) {
      try {
        delete self[key];
      } catch {
        // ignore non-configurable
      }
      try {
        Object.defineProperty(self, key, { value: undefined, configurable: true, writable: false });
      } catch {
        // ignore
      }
    }

    self.postMessage({ type: 'progress', message: 'Recording execution...' });

    let stdoutBuf = '';
    let stderrBuf = '';
    let outputTruncated = false;

    pyodide.setStdout({
      batched: (text) => {
        if (stdoutBuf.length < maxOutputBytes) {
          const chunk = String(text) + '\\n';
          const remaining = maxOutputBytes - stdoutBuf.length;
          if (chunk.length > remaining) {
            stdoutBuf += chunk.slice(0, remaining);
            outputTruncated = true;
          } else {
            stdoutBuf += chunk;
          }
        } else {
          outputTruncated = true;
        }
      },
    });

    pyodide.setStderr({
      batched: (text) => {
        if (stderrBuf.length < maxOutputBytes) {
          const chunk = String(text) + '\\n';
          const remaining = maxOutputBytes - stderrBuf.length;
          if (chunk.length > remaining) {
            stderrBuf += chunk.slice(0, remaining);
            outputTruncated = true;
          } else {
            stderrBuf += chunk;
          }
        } else {
          outputTruncated = true;
        }
      },
    });

    const stdinLines = String(stdin || '').split(/\\r?\\n/);
    let stdinIdx = 0;
    pyodide.setStdin({
      stdin: () => {
        if (stdinIdx >= stdinLines.length) return undefined;
        const line = stdinLines[stdinIdx++];
        return line;
      },
    });

    // Write project files to /project preserving folders
    pyodide.FS.mkdirTree('/project');
    const fileIndexMap = {};
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const fullPath = '/project/' + f.path;
      const dir = fullPath.slice(0, fullPath.lastIndexOf('/'));
      if (dir) pyodide.FS.mkdirTree(dir);
      pyodide.FS.writeFile(fullPath, f.content || '', { encoding: 'utf8' });
      fileIndexMap[fullPath] = i;
    }

    pyodide.globals.set('_dd_files', pyodide.toPy(fileIndexMap));
    pyodide.globals.set('_dd_entry_path', '/project/' + entryPath);
    pyodide.globals.set('_dd_max_steps', maxSteps);
    pyodide.globals.set('_dd_get_out_lens', () => [stdoutBuf.length, stderrBuf.length]);

    const tracerPy = \`
import sys, json, types, traceback

sys.setrecursionlimit(500)
if '/project' not in sys.path:
    sys.path.insert(0, '/project')

class _StepLimitReached(BaseException):
    pass

_dd_steps = []
_dd_status = "completed"
_dd_exception = None
_dd_truncated = False

def _dd_safe_repr(val):
    try:
        r = repr(val)
        return r[:200]
    except Exception:
        return "<unprintable>"

def _dd_serialize_var(name, val, depth=0, seen=None):
    if seen is None:
        seen = set()
    tname = type(val).__name__
    node = {"n": str(name)[:120], "t": tname[:80], "v": _dd_safe_repr(val)}
    if depth >= 3:
        return node

    obj_id = id(val)
    if isinstance(val, (list, tuple, set)):
        if obj_id in seen:
            node["v"] = "<circular>"
            return node
        seen.add(obj_id)
        items = list(val)
        children = []
        for idx, item in enumerate(items[:20]):
            children.append(_dd_serialize_var(str(idx), item, depth + 1, seen))
        if children:
            node["c"] = children
        if len(items) > 20:
            node["m"] = True
        seen.discard(obj_id)
    elif isinstance(val, dict):
        if obj_id in seen:
            node["v"] = "<circular>"
            return node
        seen.add(obj_id)
        items = list(val.items())
        children = []
        for k, v in items[:20]:
            children.append(_dd_serialize_var(str(k), v, depth + 1, seen))
        if children:
            node["c"] = children
        if len(items) > 20:
            node["m"] = True
        seen.discard(obj_id)
    elif hasattr(val, "__dict__") and not isinstance(val, (type, types.ModuleType, types.FunctionType)):
        if obj_id in seen:
            node["v"] = "<circular>"
            return node
        seen.add(obj_id)
        items = [(k, v) for k, v in vars(val).items() if not k.startswith("__")]
        children = []
        for k, v in items[:20]:
            children.append(_dd_serialize_var(k, v, depth + 1, seen))
        if children:
            node["c"] = children
        if len(items) > 20:
            node["m"] = True
        seen.discard(obj_id)
    return node

def _dd_filter_vars(mapping, include_children=True):
    out = []
    for k, v in list(mapping.items()):
        if len(out) >= 30:
            break
        if k.startswith("__") or k.startswith("_dd_"):
            continue
        if isinstance(v, (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, type)):
            continue
        if include_children:
            out.append(_dd_serialize_var(k, v, 0))
        else:
            out.append({"n": str(k)[:120], "t": type(v).__name__[:80], "v": _dd_safe_repr(v)})
    return out

def _dd_collect_stack(frame):
    stack = []
    cur = frame
    while cur is not None and len(stack) < 20:
        fn = cur.f_code.co_filename
        if fn in _dd_files:
            is_top = (len(stack) == 0)
            stack.append({
                "fn": cur.f_code.co_name,
                "f": _dd_files[fn],
                "l": max(1, cur.f_lineno),
                "vars": _dd_filter_vars(cur.f_locals, include_children=is_top),
            })
        cur = cur.f_back
    return stack

def _dd_trace(frame, event, arg):
    global _dd_truncated
    fn = frame.f_code.co_filename
    if fn not in _dd_files:
        return None
    if event not in ("line", "return", "exception"):
        return _dd_trace

    if len(_dd_steps) >= _dd_max_steps - 1:
        _dd_truncated = True
        raise _StepLimitReached("Step limit reached")

    st = _dd_collect_stack(frame)
    out_lens = list(_dd_get_out_lens())
    step = {
        "f": _dd_files[fn],
        "l": max(1, frame.f_lineno),
        "ev": event,
        "fn": frame.f_code.co_name,
        "st": st,
        "o": [int(out_lens[0]), int(out_lens[1])],
    }
    if frame.f_code.co_name != "<module>":
        step["g"] = _dd_filter_vars(frame.f_globals, include_children=False)
    if event == "return":
        step["rv"] = _dd_serialize_var("return", arg, 0)
    if event == "exception" and arg:
        exc_type, exc_val, _ = arg
        step["exc"] = {
            "type": getattr(exc_type, "__name__", "Error"),
            "message": str(exc_val)[:500],
        }
    _dd_steps.append(step)
    return _dd_trace

_main_ns = {"__name__": "__main__", "__file__": _dd_entry_path}
with open(_dd_entry_path, "r", encoding="utf-8") as _f:
    _src = _f.read()

try:
    _code = compile(_src, _dd_entry_path, "exec")
    sys.settrace(_dd_trace)
    exec(_code, _main_ns)
except SyntaxError as se:
    _dd_status = "syntax_error"
    _dd_exception = {
        "type": "SyntaxError",
        "message": str(se.msg or se),
        "f": _dd_files.get(_dd_entry_path, 0),
        "l": max(1, se.lineno or 1),
    }
except _StepLimitReached:
    _dd_status = "step_limit"
    _dd_truncated = True
except BaseException as exc:
    _dd_status = "exception"
    tb_str = traceback.format_exc()
    tb_frames = traceback.extract_tb(exc.__traceback__)
    fail_f = _dd_files.get(_dd_entry_path, 0)
    fail_l = 1
    for fr in reversed(tb_frames):
        if fr.filename in _dd_files:
            fail_f = _dd_files[fr.filename]
            fail_l = max(1, fr.lineno or 1)
            break
    _dd_exception = {
        "type": type(exc).__name__,
        "message": str(exc)[:1000],
        "traceback": tb_str[:8000],
        "f": fail_f,
        "l": fail_l,
    }
finally:
    sys.settrace(None)

out_lens = list(_dd_get_out_lens())
end_f = _dd_exception["f"] if _dd_exception and "f" in _dd_exception else (_dd_steps[-1]["f"] if _dd_steps else 0)
end_l = _dd_exception["l"] if _dd_exception and "l" in _dd_exception else (_dd_steps[-1]["l"] if _dd_steps else 1)
_dd_steps.append({
    "f": end_f,
    "l": end_l,
    "ev": "end",
    "fn": "<module>",
    "st": _dd_steps[-1]["st"] if _dd_steps else [],
    "o": [int(out_lens[0]), int(out_lens[1])],
})

_dd_result_json = json.dumps({
    "steps": _dd_steps,
    "status": _dd_status,
    "exception": _dd_exception,
    "truncated": _dd_truncated,
})
\`;

    await pyodide.runPythonAsync(tracerPy);
    const pyResult = JSON.parse(pyodide.globals.get('_dd_result_json'));

    const trace = {
      version: 1,
      language: 'python',
      entryFileId,
      files: files.map((f) => ({ fileId: f.fileId, path: f.path, hash: f.hash })),
      steps: pyResult.steps,
      stdout: stdoutBuf,
      stderr: stderrBuf,
      status: pyResult.status,
      ...(pyResult.exception ? { exception: pyResult.exception } : {}),
      truncated: Boolean(pyResult.truncated || outputTruncated),
      durationMs: Date.now() - startedAt,
      recorder: { name: 'pyodide-tracer', version: '1.0.0' },
    };

    self.postMessage({ type: 'result', trace });
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err?.message || 'Failed to run Python debugger',
    });
  }
};
`;
}

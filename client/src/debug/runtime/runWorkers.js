const MAX_RUN_OUTPUT_BYTES = 65536; // 64 KB per stream

/**
 * Builds the Web Worker script for plain JavaScript execution (no step recording).
 * Blocks network/worker APIs and captures console output + stdin lines.
 */
export function buildJsRunWorkerCode() {
  return `
(function() {
  var MAX_OUTPUT = ${MAX_RUN_OUTPUT_BYTES};

  function stripNetworkGlobals() {
    var blocked = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'SharedWorker'];
    for (var i = 0; i < blocked.length; i++) {
      try {
        Object.defineProperty(self, blocked[i], {
          value: undefined,
          writable: false,
          configurable: false
        });
      } catch (e) {
        try { self[blocked[i]] = undefined; } catch (_e) {}
      }
    }
  }

  function formatArg(val) {
    if (typeof val === 'string') return val;
    if (val === undefined) return 'undefined';
    if (val === null) return 'null';
    if (val instanceof Error) return val.stack || (val.name + ': ' + val.message);
    try { return JSON.stringify(val); } catch (e) { return String(val); }
  }

  self.onmessage = function(e) {
    var msg = e.data;
    if (!msg || msg.type !== 'run') return;

    var files = msg.files || [];
    var entryPath = msg.entryPath || '';
    var entryFile = files.find(function(f) { return f.path === entryPath; }) || files[0];
    var code = entryFile ? String(entryFile.content || '') : '';
    var stdinLines = String(msg.stdin || '').split(/\\r?\\n/);
    var stdinIdx = 0;

    var stdout = '';
    var stderr = '';
    var truncated = false;

    function appendOut(target, text) {
      var str = String(text);
      if (target === 'stdout') {
        if (stdout.length + str.length > MAX_OUTPUT) {
          stdout += str.slice(0, Math.max(0, MAX_OUTPUT - stdout.length));
          truncated = true;
        } else {
          stdout += str;
        }
      } else {
        if (stderr.length + str.length > MAX_OUTPUT) {
          stderr += str.slice(0, Math.max(0, MAX_OUTPUT - stderr.length));
          truncated = true;
        } else {
          stderr += str;
        }
      }
    }

    var sandboxConsole = {
      log: function() { appendOut('stdout', Array.prototype.slice.call(arguments).map(formatArg).join(' ') + '\\n'); },
      info: function() { appendOut('stdout', Array.prototype.slice.call(arguments).map(formatArg).join(' ') + '\\n'); },
      warn: function() { appendOut('stderr', Array.prototype.slice.call(arguments).map(formatArg).join(' ') + '\\n'); },
      error: function() { appendOut('stderr', Array.prototype.slice.call(arguments).map(formatArg).join(' ') + '\\n'); }
    };

    function readLine() {
      if (stdinIdx >= stdinLines.length) return null;
      return stdinLines[stdinIdx++];
    }

    function prompt(label) {
      if (label !== undefined) appendOut('stdout', String(label) + '\\n');
      var line = readLine();
      return line === null ? '' : line;
    }

    stripNetworkGlobals();

    var startedAt = Date.now();
    var status = 'completed';
    var exitCode = 0;

    try {
      var fn = new Function(
        'console',
        'readLine',
        'prompt',
        'fetch',
        'XMLHttpRequest',
        'WebSocket',
        'EventSource',
        'importScripts',
        'Worker',
        'SharedWorker',
        code
      );
      fn(sandboxConsole, readLine, prompt);
    } catch (err) {
      status = 'failed';
      exitCode = 1;
      appendOut('stderr', (err && (err.stack || err.message)) ? (err.stack || err.message) + '\\n' : String(err) + '\\n');
    }

    self.postMessage({
      type: 'run_result',
      result: {
        status: status,
        stdout: stdout,
        stderr: stderr,
        truncated: truncated,
        exitCode: exitCode,
        timeMs: Math.max(0, Date.now() - startedAt)
      }
    });
  };
})();
`;
}

/**
 * Builds the Web Worker script for plain Python execution via Pyodide (no step recording).
 * Writes project files under /project, blocks network APIs, and captures stdout/stderr/stdin.
 */
export function buildPythonRunWorkerCode() {
  return `
(function() {
  var MAX_OUTPUT = ${MAX_RUN_OUTPUT_BYTES};

  function stripNetworkGlobals() {
    var blocked = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'SharedWorker'];
    for (var i = 0; i < blocked.length; i++) {
      try {
        Object.defineProperty(self, blocked[i], {
          value: undefined,
          writable: false,
          configurable: false
        });
      } catch (e) {
        try { self[blocked[i]] = undefined; } catch (_e) {}
      }
    }
  }

  self.onmessage = async function(e) {
    var msg = e.data;
    if (!msg || msg.type !== 'run') return;

    var stdout = '';
    var stderr = '';
    var truncated = false;

    function appendOut(target, text) {
      var str = String(text);
      if (target === 'stdout') {
        if (stdout.length + str.length > MAX_OUTPUT) {
          stdout += str.slice(0, Math.max(0, MAX_OUTPUT - stdout.length));
          truncated = true;
        } else {
          stdout += str;
        }
      } else {
        if (stderr.length + str.length > MAX_OUTPUT) {
          stderr += str.slice(0, Math.max(0, MAX_OUTPUT - stderr.length));
          truncated = true;
        } else {
          stderr += str;
        }
      }
    }

    try {
      self.postMessage({ type: 'progress', message: 'Loading Python runtime...' });
      importScripts(msg.pyodideUrl);
      var indexUrl = msg.pyodideUrl.slice(0, msg.pyodideUrl.lastIndexOf('/') + 1);
      var pyodide = await self.loadPyodide({ indexURL: indexUrl });

      stripNetworkGlobals();

      pyodide.setStdout({
        batched: function(line) { appendOut('stdout', line + '\\n'); }
      });
      pyodide.setStderr({
        batched: function(line) { appendOut('stderr', line + '\\n'); }
      });

      var stdinLines = String(msg.stdin || '').split(/\\r?\\n/);
      var stdinIdx = 0;
      pyodide.setStdin({
        stdin: function() {
          if (stdinIdx >= stdinLines.length) return undefined;
          return stdinLines[stdinIdx++] + '\\n';
        }
      });

      try { pyodide.FS.mkdirTree('/project'); } catch (_e) {}
      var files = msg.files || [];
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        var fullPath = '/project/' + String(f.path || '').replace(/^\\/+/, '');
        var dir = fullPath.slice(0, fullPath.lastIndexOf('/'));
        if (dir) {
          try { pyodide.FS.mkdirTree(dir); } catch (_e2) {}
        }
        pyodide.FS.writeFile(fullPath, String(f.content || ''), { encoding: 'utf8' });
      }

      var entryRealPath = '/project/' + String(msg.entryPath || 'main.py').replace(/^\\/+/, '');
      pyodide.globals.set('__dd_entry__', entryRealPath);

      var startedAt = Date.now();
      var status = 'completed';
      var exitCode = 0;

      try {
        await pyodide.runPythonAsync(
          "import sys, traceback\\n" +
          "if '/project' not in sys.path: sys.path.insert(0, '/project')\\n" +
          "with open(__dd_entry__, 'r', encoding='utf-8') as _f:\\n" +
          "    _src = _f.read()\\n" +
          "_code = compile(_src, __dd_entry__, 'exec')\\n" +
          "exec(_code, {'__name__': '__main__', '__file__': __dd_entry__})\\n"
        );
      } catch (pyErr) {
        status = 'failed';
        exitCode = 1;
        appendOut('stderr', (pyErr && pyErr.message) ? pyErr.message + '\\n' : String(pyErr) + '\\n');
      }

      self.postMessage({
        type: 'run_result',
        result: {
          status: status,
          stdout: stdout,
          stderr: stderr,
          truncated: truncated,
          exitCode: exitCode,
          timeMs: Math.max(0, Date.now() - startedAt)
        }
      });
    } catch (err) {
      self.postMessage({
        type: 'error',
        message: (err && err.message) ? err.message : 'Python runtime failed to load'
      });
    }
  };
})();
`;
}

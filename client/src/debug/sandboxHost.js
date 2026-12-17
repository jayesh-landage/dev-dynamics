import { buildJsWorkerCode } from './runtime/jsWorker.js';
import { buildPythonWorkerCode } from './runtime/pythonWorker.js';
import { buildJsRunWorkerCode, buildPythonRunWorkerCode } from './runtime/runWorkers.js';

const DEFAULT_PYODIDE_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js';
const DEFAULT_BABEL_URL = 'https://unpkg.com/@babel/standalone@7.26.5/babel.min.js';

function getOrigin(urlStr) {
  try {
    return new URL(urlStr).origin;
  } catch {
    return '';
  }
}

function buildSandboxHtml(workerCode, cspOrigins) {
  const originList = [...new Set(cspOrigins.filter(Boolean))].join(' ');
  const csp = [
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob: ${originList}`,
    "worker-src blob:",
    `connect-src ${originList}`,
  ].join('; ');

  const escapedWorkerCode = JSON.stringify(workerCode);

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="${csp}" />
</head>
<body>
<script>
(function() {
  var workerCode = ${escapedWorkerCode};
  var blob = new Blob([workerCode], { type: 'application/javascript' });
  var workerUrl = URL.createObjectURL(blob);
  var worker = new Worker(workerUrl);

  worker.onmessage = function(e) {
    window.parent.postMessage(e.data, '*');
  };
  worker.onerror = function(err) {
    window.parent.postMessage({ type: 'error', message: err && err.message ? err.message : 'Worker execution failed' }, '*');
  };
  window.addEventListener('message', function(e) {
    if (e.data && e.data.type === 'run') {
      worker.postMessage(e.data);
    }
  });
})();
</script>
</body>
</html>`;
}

/**
 * Computes SHA-256 hex digest of a string in the browser using Web Crypto API.
 * @param {string} text
 * @returns {Promise<string>}
 */
export async function sha256Hex(text) {
  const data = new TextEncoder().encode(text || '');
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Runs user code inside an isolated, opaque-origin sandboxed iframe + Web Worker
 * and returns the recorded debug trace.
 *
 * @param {{
 *   language: 'python'|'javascript',
 *   files: Array<{ fileId: string, path: string, content: string, hash: string }>,
 *   entryFileId: string,
 *   entryPath: string,
 *   stdin?: string,
 *   onProgress?: (message: string) => void,
 *   signal?: AbortSignal
 * }} options
 * @returns {Promise<object>}
 */
export function runInDebugSandbox({
  language,
  files,
  entryFileId,
  entryPath,
  stdin = '',
  onProgress,
  signal,
}) {
  const pyodideUrl = import.meta.env.VITE_PYODIDE_URL || DEFAULT_PYODIDE_URL;
  const babelUrl = import.meta.env.VITE_BABEL_URL || DEFAULT_BABEL_URL;
  const maxSteps = Number(import.meta.env.VITE_DEBUG_MAX_STEPS || 2000);
  const maxRuntimeMs = Number(import.meta.env.VITE_DEBUG_MAX_RUNTIME_MS || 15000);

  const workerCode =
    language === 'python' ? buildPythonWorkerCode() : buildJsWorkerCode();

  const cspOrigins =
    language === 'python' ? [getOrigin(pyodideUrl)] : [getOrigin(babelUrl)];

  const html = buildSandboxHtml(workerCode, cspOrigins);

  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.style.display = 'none';
    iframe.setAttribute('aria-hidden', 'true');

    let settled = false;
    let timeoutId = null;

    const cleanup = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      window.removeEventListener('message', handleMessage);
      signal?.removeEventListener('abort', handleAbort);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Debug recording cancelled'));
    };

    const handleMessage = (event) => {
      if (event.source !== iframe.contentWindow) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'progress') {
        onProgress?.(String(msg.message || 'Recording...'));
        return;
      }

      if (msg.type === 'error') {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(String(msg.message || 'Debug runtime failed')));
        return;
      }

      if (msg.type === 'result') {
        if (settled) return;
        settled = true;
        cleanup();

        const trace = msg.trace;
        if (!trace || trace.version !== 1 || !Array.isArray(trace.steps)) {
          reject(new Error('Invalid trace returned from debug sandbox'));
          return;
        }
        resolve(trace);
      }
    };

    window.addEventListener('message', handleMessage);
    signal?.addEventListener('abort', handleAbort);

    timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      const entryFile = files.find((f) => f.fileId === entryFileId) || files[0];
      resolve({
        version: 1,
        language,
        entryFileId,
        files: [{ fileId: entryFile.fileId, path: entryFile.path, hash: entryFile.hash }],
        steps: [
          {
            f: 0,
            l: 1,
            ev: 'end',
            fn: '<module>',
            st: [],
            o: [0, 0],
          },
        ],
        stdout: '',
        stderr: `Execution timed out after ${maxRuntimeMs} ms`,
        status: 'time_limit',
        truncated: true,
        durationMs: maxRuntimeMs,
        recorder: { name: `${language}-sandbox`, version: '1.0.0' },
      });
    }, maxRuntimeMs);

    iframe.onload = () => {
      iframe.contentWindow?.postMessage(
        {
          type: 'run',
          language,
          files,
          entryFileId,
          entryPath,
          stdin,
          pyodideUrl,
          babelUrl,
          limits: {
            maxSteps,
            maxOutputBytes: 102400,
          },
        },
        '*'
      );
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}

/**
 * Runs JavaScript or Python code in an isolated, opaque-origin sandboxed iframe + Web Worker
 * (no step recording) with hard timeout termination.
 *
 * @param {{
 *   language: 'python'|'javascript',
 *   files: Array<{ path: string, content: string }>,
 *   entryPath: string,
 *   stdin?: string,
 *   onProgress?: (message: string) => void,
 *   signal?: AbortSignal
 * }} options
 * @returns {Promise<{ status: string, stdout: string, stderr: string, truncated: boolean, exitCode: number, timeMs: number }>}
 */
export function runInPlainSandbox({
  language,
  files,
  entryPath,
  stdin = '',
  onProgress,
  signal,
}) {
  const pyodideUrl = import.meta.env.VITE_PYODIDE_URL || DEFAULT_PYODIDE_URL;
  const maxRuntimeMs = Number(import.meta.env.VITE_RUN_MAX_RUNTIME_MS || 10000);

  const workerCode =
    language === 'python' ? buildPythonRunWorkerCode() : buildJsRunWorkerCode();
  const cspOrigins = language === 'python' ? [getOrigin(pyodideUrl)] : [];
  const html = buildSandboxHtml(workerCode, cspOrigins);

  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts');
    iframe.style.display = 'none';
    iframe.setAttribute('aria-hidden', 'true');

    let settled = false;
    let timeoutId = null;

    const cleanup = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      window.removeEventListener('message', handleMessage);
      signal?.removeEventListener('abort', handleAbort);
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Execution cancelled'));
    };

    const handleMessage = (event) => {
      if (event.source !== iframe.contentWindow) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'progress') {
        onProgress?.(String(msg.message || 'Running...'));
        return;
      }

      if (msg.type === 'error') {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          status: 'error',
          stdout: '',
          stderr: String(msg.message || 'Sandbox execution failed'),
          truncated: false,
          exitCode: 1,
          timeMs: 0,
        });
        return;
      }

      if (msg.type === 'run_result' && msg.result) {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({
          status: ['completed', 'failed', 'timeout', 'error'].includes(msg.result.status)
            ? msg.result.status
            : 'error',
          stdout: String(msg.result.stdout || ''),
          stderr: String(msg.result.stderr || ''),
          truncated: Boolean(msg.result.truncated),
          exitCode: typeof msg.result.exitCode === 'number' ? msg.result.exitCode : 0,
          timeMs: typeof msg.result.timeMs === 'number' ? msg.result.timeMs : 0,
        });
      }
    };

    window.addEventListener('message', handleMessage);
    signal?.addEventListener('abort', handleAbort);

    timeoutId = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({
        status: 'timeout',
        stdout: '',
        stderr: `Execution timed out after ${maxRuntimeMs} ms`,
        truncated: false,
        exitCode: 124,
        timeMs: maxRuntimeMs,
      });
    }, maxRuntimeMs);

    iframe.onload = () => {
      iframe.contentWindow?.postMessage(
        {
          type: 'run',
          language,
          files,
          entryPath,
          stdin,
          pyodideUrl,
        },
        '*'
      );
    };

    iframe.srcdoc = html;
    document.body.appendChild(iframe);
  });
}

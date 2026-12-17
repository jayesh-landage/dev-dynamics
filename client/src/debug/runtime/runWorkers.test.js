import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { buildJsRunWorkerCode } from './runWorkers.js';

function executeJsWorkerCode(code, { stdin = '' } = {}) {
  const messages = [];
  const selfObj = {
    fetch: () => 'real-fetch',
    XMLHttpRequest: function XMLHttpRequest() {},
    WebSocket: function WebSocket() {},
    EventSource: function EventSource() {},
    importScripts: () => {},
    Worker: function Worker() {},
    SharedWorker: function SharedWorker() {},
    postMessage: (msg) => messages.push(msg),
    onmessage: null,
  };
  selfObj.self = selfObj;
  selfObj.Object = Object;
  selfObj.Array = Array;
  selfObj.String = String;
  selfObj.Error = Error;
  selfObj.JSON = JSON;
  selfObj.Math = Math;
  selfObj.Date = Date;
  selfObj.Function = Function;

  const context = vm.createContext(selfObj);
  vm.runInContext(buildJsRunWorkerCode(), context);

  context.onmessage({
    data: {
      type: 'run',
      entryPath: 'main.js',
      files: [{ path: 'main.js', content: code }],
      stdin,
    },
  });

  return messages.find((m) => m.type === 'run_result')?.result;
}

describe('browser JS run worker', () => {
  it('captures console stdout/stderr and reads stdin via readLine/prompt', () => {
    const res = executeJsWorkerCode(
      `
      const name = readLine();
      console.log("Hello", name);
      console.error("Warn line");
      `,
      { stdin: 'DevDynamics\n' }
    );

    expect(res.status).toBe('completed');
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toBe('Hello DevDynamics\n');
    expect(res.stderr).toBe('Warn line\n');
  });

  it('blocks network/worker globals inside the sandbox', () => {
    const res = executeJsWorkerCode(`
      console.log(typeof fetch, typeof XMLHttpRequest, typeof WebSocket, typeof Worker);
      fetch("https://example.com");
    `);

    expect(res.stdout).toBe('undefined undefined undefined undefined\n');
    expect(res.status).toBe('failed');
    expect(res.exitCode).toBe(1);
  });

  it('truncates output exceeding 64 KB and sets truncated = true', () => {
    const res = executeJsWorkerCode(`
      console.log("x".repeat(70000));
    `);

    expect(res.truncated).toBe(true);
    expect(res.stdout.length).toBeLessThanOrEqual(65536);
  });
});

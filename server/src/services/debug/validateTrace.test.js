import { describe, expect, it } from 'vitest';
import { validateTrace } from './validateTrace.js';

function makeValidTrace(overrides = {}) {
  return {
    version: 1,
    language: 'python',
    entryFileId: 'file-1',
    files: [{ fileId: 'file-1', path: 'main.py', hash: 'a'.repeat(64) }],
    steps: [
      {
        f: 0,
        l: 1,
        ev: 'line',
        fn: '<module>',
        st: [{ fn: '<module>', f: 0, l: 1, vars: [{ n: 'x', t: 'int', v: '1' }] }],
        o: [0, 0],
      },
      {
        f: 0,
        l: 1,
        ev: 'end',
        fn: '<module>',
        st: [],
        o: [2, 0],
      },
    ],
    stdout: '1\n',
    stderr: '',
    status: 'completed',
    truncated: false,
    durationMs: 12,
    recorder: { name: 'pyodide-tracer', version: '1.0.0' },
    ...overrides,
  };
}

describe('validateTrace', () => {
  it('accepts a valid trace', () => {
    const trace = makeValidTrace();
    expect(validateTrace(trace, 2000)).toEqual(trace);
  });

  it('rejects unknown root keys', () => {
    expect(() => validateTrace(makeValidTrace({ extra: 123 }))).toThrow(/unknown key/i);
  });

  it('rejects out-of-bounds file index and invalid line numbers', () => {
    const bad = makeValidTrace();
    bad.steps[0].f = 5;
    expect(() => validateTrace(bad)).toThrow(/out of bounds/i);

    const badLine = makeValidTrace();
    badLine.steps[0].l = 0;
    expect(() => validateTrace(badLine)).toThrow(/must be >= 1/i);
  });

  it('rejects traces exceeding maxSteps', () => {
    expect(() => validateTrace(makeValidTrace(), 1)).toThrow(/exceed DEBUG_MAX_STEPS/i);
  });

  it('rejects Var nesting deeper than 3', () => {
    const deep = makeValidTrace();
    deep.steps[0].st[0].vars = [
      {
        n: 'a',
        t: 'dict',
        v: '{...}',
        c: [
          {
            n: 'b',
            t: 'dict',
            v: '{...}',
            c: [
              {
                n: 'c',
                t: 'dict',
                v: '{...}',
                c: [{ n: 'd', t: 'dict', v: '{...}', c: [{ n: 'e', t: 'int', v: '1' }] }],
              },
            ],
          },
        ],
      },
    ];
    expect(() => validateTrace(deep)).toThrow(/nesting depth exceeds max 3/i);
  });
});

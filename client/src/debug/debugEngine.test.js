import { describe, expect, it } from 'vitest';
import {
  continueForward,
  diffVars,
  initialStep,
  resolveWatch,
  reverseContinue,
  stepBack,
  stepInto,
  stepOut,
  stepOver,
} from './debugEngine.js';

function makeTrace() {
  return {
    version: 1,
    language: 'python',
    entryFileId: 'f1',
    files: [
      { fileId: 'f1', path: 'main.py', hash: 'a'.repeat(64) },
      { fileId: 'f2', path: 'helper.py', hash: 'b'.repeat(64) },
    ],
    steps: [
      // 0: main.py:1 depth 1
      { f: 0, l: 1, ev: 'line', fn: '<module>', st: [{ fn: '<module>', f: 0, l: 1, vars: [{ n: 'x', t: 'int', v: '1' }] }], o: [0, 0] },
      // 1: main.py:2 calls helper depth 1
      { f: 0, l: 2, ev: 'line', fn: '<module>', st: [{ fn: '<module>', f: 0, l: 2, vars: [{ n: 'x', t: 'int', v: '1' }] }], o: [0, 0] },
      // 2: helper.py:1 inside helper depth 2
      { f: 1, l: 1, ev: 'line', fn: 'add', st: [{ fn: 'add', f: 1, l: 1, vars: [{ n: 'a', t: 'int', v: '2' }] }, { fn: '<module>', f: 0, l: 2, vars: [] }], o: [0, 0] },
      // 3: helper.py:2 inside helper depth 2 (breakpoint here)
      { f: 1, l: 2, ev: 'line', fn: 'add', st: [{ fn: 'add', f: 1, l: 2, vars: [{ n: 'a', t: 'int', v: '3' }] }, { fn: '<module>', f: 0, l: 2, vars: [] }], o: [0, 0] },
      // 4: helper.py:2 return depth 2
      { f: 1, l: 2, ev: 'return', fn: 'add', st: [{ fn: 'add', f: 1, l: 2, vars: [] }, { fn: '<module>', f: 0, l: 2, vars: [] }], o: [0, 0] },
      // 5: main.py:3 back in main depth 1
      { f: 0, l: 3, ev: 'line', fn: '<module>', st: [{ fn: '<module>', f: 0, l: 3, vars: [{ n: 'x', t: 'int', v: '1' }, { n: 'y', t: 'int', v: '3' }] }], o: [2, 0] },
      // 6: end
      { f: 0, l: 3, ev: 'end', fn: '<module>', st: [], o: [2, 0] },
    ],
    stdout: '3\n',
    stderr: '',
    status: 'completed',
    truncated: false,
    durationMs: 5,
    recorder: { name: 'test', version: '1.0' },
  };
}

describe('debugEngine', () => {
  it('handles empty traces safely', () => {
    const empty = { files: [], steps: [] };
    expect(stepInto(empty, 0)).toBe(0);
    expect(stepOver(empty, 0)).toBe(0);
    expect(stepOut(empty, 0)).toBe(0);
    expect(stepBack(empty, 0)).toBe(0);
    expect(continueForward(empty, 0, [])).toBe(0);
    expect(reverseContinue(empty, 0, [])).toBe(0);
    expect(initialStep(empty, [])).toBe(0);
  });

  it('steps into, over, out, and back across multiple files', () => {
    const trace = makeTrace();
    expect(stepInto(trace, 1)).toBe(2);
    expect(stepOver(trace, 1)).toBe(5); // skips helper call frames
    expect(stepOut(trace, 2)).toBe(5); // exits helper back to main
    expect(stepBack(trace, 2)).toBe(1);
    expect(stepBack(trace, 0)).toBe(0);
  });

  it('continues forward and reverse to breakpoints across files', () => {
    const trace = makeTrace();
    const bps = [{ fileId: 'f2', line: 2, enabled: true }];
    expect(initialStep(trace, bps)).toBe(3);
    expect(continueForward(trace, 0, bps)).toBe(3);
    expect(continueForward(trace, 3, bps)).toBe(6); // reaches end step
    expect(reverseContinue(trace, 5, bps)).toBe(3);
    expect(reverseContinue(trace, 3, bps)).toBe(0);
  });

  it('resolves watch expressions and detects not_captured / not_defined', () => {
    const vars = [
      {
        n: 'user',
        t: 'object',
        v: '{...}',
        c: [
          { n: 'name', t: 'string', v: '"Ravi"' },
          { n: 'deep', t: 'object', v: '{...}' }, // no children -> truncated at depth
        ],
      },
      { n: 'arr', t: 'list', v: '[1, 2]', m: true, c: [{ n: '0', t: 'int', v: '1' }] },
    ];
    expect(resolveWatch('user.name', vars, []).value).toBe('"Ravi"');
    expect(resolveWatch('arr[0]', vars, []).value).toBe('1');
    expect(resolveWatch('user.deep.x', vars, []).status).toBe('not_captured');
    expect(resolveWatch('arr[1]', vars, []).status).toBe('not_captured');
    expect(resolveWatch('missing', vars, []).status).toBe('not_defined');
  });

  it('diffs variables for change highlighting', () => {
    const prev = [{ n: 'x', t: 'int', v: '1' }];
    const curr = [
      { n: 'x', t: 'int', v: '2' },
      { n: 'y', t: 'int', v: '3' },
    ];
    const diff = diffVars(prev, curr);
    expect(diff[0].changeStatus).toBe('changed');
    expect(diff[1].changeStatus).toBe('new');
  });
});

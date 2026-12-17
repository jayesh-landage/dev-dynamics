import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

const ROOT_KEYS = new Set([
  'version',
  'language',
  'entryFileId',
  'files',
  'steps',
  'stdout',
  'stderr',
  'status',
  'exception',
  'truncated',
  'durationMs',
  'recorder',
]);

const FILE_KEYS = new Set(['fileId', 'path', 'hash']);
const STEP_KEYS = new Set(['f', 'l', 'ev', 'fn', 'st', 'g', 'rv', 'exc', 'o']);
const FRAME_KEYS = new Set(['fn', 'f', 'l', 'vars']);
const VAR_KEYS = new Set(['n', 't', 'v', 'c', 'm']);
const EXC_KEYS = new Set(['type', 'message', 'traceback', 'f', 'l']);
const STEP_EXC_KEYS = new Set(['type', 'message']);
const RECORDER_KEYS = new Set(['name', 'version']);

const ALLOWED_LANGUAGES = new Set(['python', 'javascript']);
const ALLOWED_EVENTS = new Set(['line', 'return', 'exception', 'end']);
const ALLOWED_STATUSES = new Set([
  'completed',
  'exception',
  'step_limit',
  'time_limit',
  'syntax_error',
  'error',
]);

const MAX_VAR_NODES = 250000;
const MAX_OUTPUT_CHARS = 110 * 1024;

function fail(message) {
  throw new ApiError(422, `Invalid debug trace: ${message}`);
}

function assertAllowedKeys(obj, allowed, label) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    fail(`${label} must be an object`);
  }
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      fail(`unknown key "${key}" in ${label}`);
    }
  }
}

function assertString(val, maxLen, label) {
  if (typeof val !== 'string') fail(`${label} must be a string`);
  if (val.length > maxLen) fail(`${label} exceeds max length (${maxLen})`);
}

function validateVar(v, depth, state) {
  state.nodes += 1;
  if (state.nodes > MAX_VAR_NODES) {
    fail('trace exceeds maximum variable node cap');
  }
  assertAllowedKeys(v, VAR_KEYS, 'Var');
  assertString(v.n, 150, 'Var.n');
  assertString(v.t, 80, 'Var.t');
  assertString(v.v, 250, 'Var.v');

  if (v.m !== undefined && typeof v.m !== 'boolean') {
    fail('Var.m must be a boolean');
  }
  if (v.c !== undefined) {
    if (!Array.isArray(v.c)) fail('Var.c must be an array');
    if (depth >= 3) fail('Var nesting depth exceeds max 3');
    if (v.c.length > 20) fail('Var.c exceeds max 20 children');
    for (const child of v.c) {
      validateVar(child, depth + 1, state);
    }
  }
}

/**
 * Strictly validates an untrusted debug trace payload from the browser sandbox.
 * Throws ApiError(422) on any structural, type, range, or unknown-key violation.
 *
 * @param {unknown} trace
 * @param {number} [maxSteps=env.DEBUG_MAX_STEPS]
 * @returns {object}
 */
export function validateTrace(trace, maxSteps = env.DEBUG_MAX_STEPS) {
  assertAllowedKeys(trace, ROOT_KEYS, 'trace');

  if (trace.version !== 1) fail('version must be 1');
  if (!ALLOWED_LANGUAGES.has(trace.language)) fail('unsupported language');
  assertString(trace.entryFileId, 128, 'entryFileId');
  if (!trace.entryFileId) fail('entryFileId is required');

  if (!Array.isArray(trace.files) || trace.files.length === 0 || trace.files.length > 500) {
    fail('files must be a non-empty array (max 500)');
  }
  for (let i = 0; i < trace.files.length; i++) {
    const file = trace.files[i];
    assertAllowedKeys(file, FILE_KEYS, `files[${i}]`);
    assertString(file.fileId, 128, `files[${i}].fileId`);
    assertString(file.path, 500, `files[${i}].path`);
    assertString(file.hash, 128, `files[${i}].hash`);
  }

  if (!Array.isArray(trace.steps)) fail('steps must be an array');
  if (trace.steps.length > maxSteps) {
    fail(`steps (${trace.steps.length}) exceed DEBUG_MAX_STEPS (${maxSteps})`);
  }

  const fileCount = trace.files.length;
  const varState = { nodes: 0 };

  for (let i = 0; i < trace.steps.length; i++) {
    const step = trace.steps[i];
    assertAllowedKeys(step, STEP_KEYS, `steps[${i}]`);

    if (!Number.isInteger(step.f) || step.f < 0 || step.f >= fileCount) {
      fail(`steps[${i}].f out of bounds`);
    }
    if (!Number.isInteger(step.l) || step.l < 1) {
      fail(`steps[${i}].l must be >= 1`);
    }
    if (!ALLOWED_EVENTS.has(step.ev)) {
      fail(`steps[${i}].ev is invalid`);
    }
    assertString(step.fn, 200, `steps[${i}].fn`);

    if (!Array.isArray(step.st) || step.st.length > 20) {
      fail(`steps[${i}].st must be an array of at most 20 frames`);
    }
    for (let j = 0; j < step.st.length; j++) {
      const frame = step.st[j];
      assertAllowedKeys(frame, FRAME_KEYS, `steps[${i}].st[${j}]`);
      assertString(frame.fn, 200, `frame.fn`);
      if (!Number.isInteger(frame.f) || frame.f < 0 || frame.f >= fileCount) {
        fail(`frame.f out of bounds`);
      }
      if (!Number.isInteger(frame.l) || frame.l < 1) {
        fail(`frame.l must be >= 1`);
      }
      if (!Array.isArray(frame.vars) || frame.vars.length > 30) {
        fail(`frame.vars must have at most 30 variables`);
      }
      for (const v of frame.vars) {
        validateVar(v, 0, varState);
      }
    }

    if (step.g !== undefined) {
      if (!Array.isArray(step.g) || step.g.length > 30) {
        fail(`steps[${i}].g must have at most 30 globals`);
      }
      for (const v of step.g) {
        validateVar(v, 0, varState);
      }
    }

    if (step.rv !== undefined) {
      validateVar(step.rv, 0, varState);
    }

    if (step.exc !== undefined) {
      assertAllowedKeys(step.exc, STEP_EXC_KEYS, `steps[${i}].exc`);
      assertString(step.exc.type, 120, 'step.exc.type');
      assertString(step.exc.message, 2000, 'step.exc.message');
    }

    if (
      !Array.isArray(step.o) ||
      step.o.length !== 2 ||
      !Number.isInteger(step.o[0]) ||
      step.o[0] < 0 ||
      !Number.isInteger(step.o[1]) ||
      step.o[1] < 0
    ) {
      fail(`steps[${i}].o must be [stdoutLen, stderrLen]`);
    }
  }

  assertString(trace.stdout, MAX_OUTPUT_CHARS, 'stdout');
  assertString(trace.stderr, MAX_OUTPUT_CHARS, 'stderr');

  if (!ALLOWED_STATUSES.has(trace.status)) fail('invalid trace status');

  if (trace.exception !== undefined && trace.exception !== null) {
    assertAllowedKeys(trace.exception, EXC_KEYS, 'exception');
    assertString(trace.exception.type, 120, 'exception.type');
    assertString(trace.exception.message, 2000, 'exception.message');
    if (trace.exception.traceback !== undefined) {
      assertString(trace.exception.traceback, 16000, 'exception.traceback');
    }
    if (
      trace.exception.f !== undefined &&
      (!Number.isInteger(trace.exception.f) || trace.exception.f < 0 || trace.exception.f >= fileCount)
    ) {
      fail('exception.f out of bounds');
    }
    if (
      trace.exception.l !== undefined &&
      (!Number.isInteger(trace.exception.l) || trace.exception.l < 1)
    ) {
      fail('exception.l must be >= 1');
    }
  }

  if (typeof trace.truncated !== 'boolean') fail('truncated must be boolean');
  if (typeof trace.durationMs !== 'number' || !Number.isFinite(trace.durationMs) || trace.durationMs < 0) {
    fail('durationMs must be a non-negative number');
  }

  assertAllowedKeys(trace.recorder, RECORDER_KEYS, 'recorder');
  assertString(trace.recorder.name, 80, 'recorder.name');
  assertString(trace.recorder.version, 40, 'recorder.version');

  return trace;
}

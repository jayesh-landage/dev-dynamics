// Bridges y-monaco's static monaco-editor import to the global monaco instance
// loaded at runtime by @monaco-editor/react without bundling monaco-editor twice.

function getMonaco() {
  if (!globalThis.monaco) {
    throw new Error('Monaco editor is not initialized yet');
  }
  return globalThis.monaco;
}

export const Selection = new Proxy(function Selection() {}, {
  get(_target, prop) {
    return getMonaco().Selection[prop];
  },
  construct(_target, args) {
    return new (getMonaco().Selection)(...args);
  },
});

export const Range = new Proxy(function Range() {}, {
  get(_target, prop) {
    return getMonaco().Range[prop];
  },
  construct(_target, args) {
    return new (getMonaco().Range)(...args);
  },
});

export const SelectionDirection = new Proxy(
  {},
  {
    get(_target, prop) {
      return getMonaco().SelectionDirection[prop];
    },
  }
);


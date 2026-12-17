const LANGUAGE_MAP = {
  javascript: { monacoId: 'javascript', label: 'JavaScript', extension: '.js' },
  typescript: { monacoId: 'typescript', label: 'TypeScript', extension: '.ts' },
  python: { monacoId: 'python', label: 'Python', extension: '.py' },
  cpp: { monacoId: 'cpp', label: 'C++', extension: '.cpp' },
  c: { monacoId: 'c', label: 'C', extension: '.c' },
  java: { monacoId: 'java', label: 'Java', extension: '.java' },
  go: { monacoId: 'go', label: 'Go', extension: '.go' },
  rust: { monacoId: 'rust', label: 'Rust', extension: '.rs' },
  php: { monacoId: 'php', label: 'PHP', extension: '.php' },
  ruby: { monacoId: 'ruby', label: 'Ruby', extension: '.rb' },
  json: { monacoId: 'json', label: 'JSON', extension: '.json' },
  markdown: { monacoId: 'markdown', label: 'Markdown', extension: '.md' },
  html: { monacoId: 'html', label: 'HTML', extension: '.html' },
  css: { monacoId: 'css', label: 'CSS', extension: '.css' },
  yaml: { monacoId: 'yaml', label: 'YAML', extension: '.yml' },
  plaintext: { monacoId: 'plaintext', label: 'Plain Text', extension: '.txt' },
};

/**
 * Returns Monaco language id, display label, and extension for a DevDynamics language key.
 * @param {string} language
 * @returns {{ monacoId: string, label: string, extension: string }}
 */
export function getLanguageMeta(language) {
  return LANGUAGE_MAP[language] || LANGUAGE_MAP.plaintext;
}

/**
 * Returns the Monaco editor language identifier for a room/file language.
 * @param {string} language
 * @returns {string}
 */
export function getMonacoLanguage(language) {
  return getLanguageMeta(language).monacoId;
}

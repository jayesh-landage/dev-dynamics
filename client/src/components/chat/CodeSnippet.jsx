import { ArrowDownToLine, Check, Copy } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { insertCodeIntoActiveEditor } from '../../utils/editorBridge.js';

export function CodeSnippet({ code, language = 'plaintext', isViewer = false }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error('Failed to copy code');
    }
  };

  const handleInsert = () => {
    const ok = insertCodeIntoActiveEditor(code);
    if (ok) {
      toast.success('Inserted into editor');
    } else {
      toast.error('Open a file in the editor first');
    }
  };

  return (
    <div className="my-1.5 overflow-hidden rounded-xl border border-border-strong bg-code-bg">
      <div className="flex items-center justify-between border-b border-border-default bg-surface-2/90 px-2.5 py-1 text-[11px]">
        <span className="font-mono font-medium text-accent">{language || 'code'}</span>
        <div className="flex items-center gap-1">
          {!isViewer && (
            <button
              type="button"
              onClick={handleInsert}
              aria-label="Insert into editor"
              title="Insert into editor at cursor"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-content-muted hover:bg-hover hover:text-content transition-colors"
            >
              <ArrowDownToLine className="h-3 w-3 text-accent" aria-hidden="true" />
              <span>Insert</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy code snippet"
            title="Copy code"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-content-muted hover:bg-hover hover:text-content transition-colors"
          >
            {copied ? (
              <Check className="h-3 w-3 text-success" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      <pre className="max-h-56 overflow-x-auto p-2.5 font-mono text-xs leading-relaxed text-code-text">
        <code>{code}</code>
      </pre>
    </div>
  );
}


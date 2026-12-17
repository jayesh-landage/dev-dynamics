import { Check, Copy, CornerDownLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { insertCodeIntoActiveEditor } from '../../utils/editorBridge.js';

export function AICodeBlock({ code, language = 'plaintext', isViewer }) {
  const [copied, setCopied] = useState(false);
  const [colorizedHtml, setColorizedHtml] = useState(null);

  useEffect(() => {
    let active = true;
    if (globalThis.monaco?.editor?.colorize && code && code.length < 10000) {
      globalThis.monaco.editor
        .colorize(code, language || 'plaintext', {})
        .then((html) => {
          if (active) setColorizedHtml(html);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [code, language]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Failed to copy code');
    }
  };

  const handleInsert = () => {
    const ok = insertCodeIntoActiveEditor(code);
    if (ok) toast.success('Inserted into editor');
    else toast.error('Open an editable file first');
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-border-default bg-code-bg">
      <div className="flex items-center justify-between border-b border-border-default bg-surface-2/80 px-2.5 py-1">
        <span className="font-mono text-[10px] uppercase tracking-wider text-content-muted">
          {language || 'code'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-content-muted hover:bg-hover hover:text-content"
          >
            {copied ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          {!isViewer && (
            <button
              type="button"
              onClick={handleInsert}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-accent hover:bg-accent/15"
            >
              <CornerDownLeft className="h-3 w-3" />
              <span>Insert</span>
            </button>
          )}
        </div>
      </div>

      {colorizedHtml ? (
        <pre
          className="max-h-60 overflow-auto p-2.5 font-mono text-[11px] leading-relaxed text-code-text"
          // Output comes strictly from Monaco's local tokenizer
          dangerouslySetInnerHTML={{ __html: colorizedHtml }}
        />
      ) : (
        <pre className="max-h-60 overflow-auto whitespace-pre p-2.5 font-mono text-[11px] leading-relaxed text-code-text">
          {code}
        </pre>
      )}
    </div>
  );
}

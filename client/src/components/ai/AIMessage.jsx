import { Bot, Check, Copy, Layers, Loader2, RotateCcw, Share2, User } from 'lucide-react';
import { useState } from 'react';
import toast from 'react-hot-toast';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useAIStore } from '../../store/aiStore.js';
import { applySuggestionToEditor, checkEditStale } from '../../utils/applyEdit.js';
import { AICodeBlock } from './AICodeBlock.jsx';
import { CitationChip } from './CitationChip.jsx';
import { EditSuggestionCard } from './EditSuggestionCard.jsx';

const PHASE_LABELS = {
  retrieving: 'Searching your code...',
  thinking: 'Thinking...',
  writing: 'Writing answer...',
};

function formatPhase(phase) {
  if (!phase) return 'Thinking...';
  if (phase.startsWith('using_tool:')) {
    const tool = phase.slice('using_tool:'.length);
    return `Using ${tool}...`;
  }
  return PHASE_LABELS[phase] || 'Thinking...';
}

export function AIMessage({
  roomId,
  message,
  isViewer,
  isLastAssistant,
  streamPhase,
  streamNote,
  onRegenerate,
  onReAskEdit,
}) {
  const shareToChat = useAIStore((state) => state.shareToChat);
  const setEditStatus = useAIStore((state) => state.setEditStatus);
  const [copied, setCopied] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isApplyingAll, setIsApplyingAll] = useState(false);

  const isUser = message.role === 'user';
  const isStreaming = message.status === 'streaming';
  const proposedEdits = (message.edits || []).filter((e) => e.status === 'proposed');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Failed to copy answer');
    }
  };

  const handleShare = async () => {
    if (isSharing || !message.content?.trim()) return;
    setIsSharing(true);
    try {
      await shareToChat(roomId, message._id);
      toast.success('Shared answer to room chat');
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Failed to share to chat');
    } finally {
      setIsSharing(false);
    }
  };

  const handleApplyAll = async () => {
    if (isViewer || isApplyingAll || proposedEdits.length === 0) return;
    setIsApplyingAll(true);
    let appliedCount = 0;
    try {
      for (const edit of proposedEdits) {
        if (edit.createFile) continue;
        const check = await checkEditStale(edit);
        if (check.missing || check.stale) {
          toast.error(`Skipped "${edit.filePath}": file changed or missing`);
          continue;
        }
        const res = await applySuggestionToEditor(roomId, edit);
        if (res.ok) {
          await setEditStatus(roomId, edit.editId, 'applied');
          appliedCount += 1;
        } else {
          toast.error(res.message || `Failed on ${edit.filePath}`);
        }
      }
      if (appliedCount > 0) {
        toast.success(`Applied ${appliedCount} suggestion(s)`);
      }
    } finally {
      setIsApplyingAll(false);
    }
  };

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-indigo-600/90 px-3 py-2 text-xs text-white shadow-sm">
          <div className="mb-1 flex items-center gap-1 text-[10px] text-indigo-200">
            <User className="h-3 w-3" />
            <span>You</span>
            {message.action && message.action !== 'ask' && (
              <span className="rounded bg-indigo-500/50 px-1 uppercase">{message.action}</span>
            )}
          </div>
          <p className="whitespace-pre-wrap break-words leading-relaxed">{message.content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-border-default/80 bg-surface/50 p-3 text-xs text-content">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-indigo-300">
          <Bot className="h-3.5 w-3.5" />
          <span>DevDynamics AI</span>
          {isStreaming && (
            <span className="inline-flex items-center gap-1 rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-200">
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
              {formatPhase(streamPhase)}
            </span>
          )}
          {message.status === 'stopped' && (
            <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-content-muted">
              Stopped
            </span>
          )}
        </div>

        {!isStreaming && message.content && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleCopy}
              title="Copy answer"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-content-muted hover:bg-hover hover:text-content"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={handleShare}
              disabled={isSharing}
              title="Share to room chat"
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-content-muted hover:bg-hover hover:text-content"
            >
              <Share2 className="h-3 w-3" />
              <span>Share</span>
            </button>
            {isLastAssistant && onRegenerate && (
              <button
                type="button"
                onClick={onRegenerate}
                title="Regenerate answer"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-content-muted hover:bg-hover hover:text-content"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {isStreaming && streamNote && (
        <p className="text-[11px] text-amber-300/90">{streamNote}</p>
      )}

      {message.status === 'error' && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-300">
          {message.errorMessage || 'AI request failed'}
        </div>
      )}

      {message.content && (
        <div className="prose dark:prose-invert prose-xs max-w-none break-words leading-relaxed text-content">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              a: ({ href, children }) => {
                const safe = href && /^https?:\/\//i.test(href);
                if (!safe) return <span>{children}</span>;
                return (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent underline hover:text-accent-hover"
                  >
                    {children}
                  </a>
                );
              },
              blockquote: ({ children }) => (
                <blockquote className="my-2 border-l-2 border-accent/60 bg-surface-2/60 pl-3 py-1 text-content-muted italic rounded-r">
                  {children}
                </blockquote>
              ),
              table: ({ children }) => (
                <div className="my-2 overflow-x-auto rounded-lg border border-border-default">
                  <table className="w-full border-collapse text-left text-[11px]">{children}</table>
                </div>
              ),
              th: ({ children }) => (
                <th className="border-b border-border-default bg-surface-2 px-2.5 py-1.5 font-semibold text-content">
                  {children}
                </th>
              ),
              td: ({ children }) => (
                <td className="border-b border-border-default/60 px-2.5 py-1.5 text-content-muted">
                  {children}
                </td>
              ),
              code: ({ className, children }) => {
                const raw = String(children || '').replace(/\n$/, '');
                const match = /language-(\w+)/.exec(className || '');
                const isBlock = Boolean(match) || raw.includes('\n');
                if (isBlock) {
                  return (
                    <AICodeBlock
                      code={raw}
                      language={match ? match[1] : 'plaintext'}
                      isViewer={isViewer}
                    />
                  );
                }
                return (
                  <code className="rounded bg-code-bg border border-border-default px-1 py-0.5 font-mono text-[11px] text-accent">
                    {children}
                  </code>
                );
              },
              pre: ({ children }) => <>{children}</>,
            }}
          >
            {message.content}
          </ReactMarkdown>
          {isStreaming && (
            <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-indigo-400 align-middle" />
          )}
        </div>
      )}

      {message.citations?.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1.5 border-t border-border-default/70 pt-2">
          {message.citations.map((cit, i) => (
            <CitationChip
              key={`${cit.filePath}:${cit.startLine}-${cit.endLine}:${i}`}
              citation={cit}
            />
          ))}
        </div>
      )}

      {message.edits?.length > 0 && (
        <div className="mt-1 space-y-2 border-t border-border-default/70 pt-2">
          {!isViewer && proposedEdits.length > 1 && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={isApplyingAll}
                onClick={handleApplyAll}
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Layers className="h-3 w-3" />
                <span>Apply all ({proposedEdits.length})</span>
              </button>
            </div>
          )}
          {message.edits.map((edit) => (
            <EditSuggestionCard
              key={edit.editId}
              roomId={roomId}
              edit={edit}
              isViewer={isViewer}
              onReAsk={onReAskEdit}
            />
          ))}
        </div>
      )}
    </div>
  );
}

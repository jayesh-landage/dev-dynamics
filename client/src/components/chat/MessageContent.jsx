import { Fragment } from 'react';
import { CodeSnippet } from './CodeSnippet.jsx';

const FENCED_CODE_REGEX = /```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g;
const URL_REGEX = /(https?:\/\/[^\s<>"']+)/g;

function renderTextWithLinks(text) {
  const lines = text.split('\n');
  return lines.map((line, lineIdx) => {
    const parts = line.split(URL_REGEX);
    return (
      <Fragment key={lineIdx}>
        {parts.map((part, partIdx) => {
          if (part.startsWith('http://') || part.startsWith('https://')) {
            try {
              const parsed = new URL(part);
              if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                return (
                  <a
                    key={partIdx}
                    href={parsed.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-accent/70 underline-offset-2 text-accent hover:text-accent-hover break-all"
                  >
                    {part}
                  </a>
                );
              }
            } catch {
              // Render invalid URLs as plain text
            }
          }
          return <Fragment key={partIdx}>{part}</Fragment>;
        })}
        {lineIdx < lines.length - 1 && <br />}
      </Fragment>
    );
  });
}

export function MessageContent({ message, isViewer }) {
  if (message.deletedAt) {
    return <p className="italic text-content-subtle">This message was deleted</p>;
  }

  if (message.type === 'code') {
    return (
      <CodeSnippet
        code={message.text}
        language={message.language || 'plaintext'}
        isViewer={isViewer}
      />
    );
  }

  const text = message.text || '';
  const segments = [];
  let lastIndex = 0;

  FENCED_CODE_REGEX.lastIndex = 0;
  let match = FENCED_CODE_REGEX.exec(text);
  while (match !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: text.slice(lastIndex, match.index) });
    }
    segments.push({
      kind: 'code',
      language: match[1] || 'plaintext',
      value: match[2].replace(/\n$/, ''),
    });
    lastIndex = match.index + match[0].length;
    match = FENCED_CODE_REGEX.exec(text);
  }

  if (lastIndex < text.length) {
    segments.push({ kind: 'text', value: text.slice(lastIndex) });
  }

  return (
    <div className="space-y-1 text-xs leading-relaxed break-words">
      {segments.map((seg, idx) =>
        seg.kind === 'code' ? (
          <CodeSnippet
            key={idx}
            code={seg.value}
            language={seg.language}
            isViewer={isViewer}
          />
        ) : (
          <p key={idx} className="whitespace-pre-wrap">
            {renderTextWithLinks(seg.value)}
          </p>
        )
      )}
    </div>
  );
}


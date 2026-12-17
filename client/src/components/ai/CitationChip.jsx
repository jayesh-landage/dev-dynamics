import { FileCode2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useFileStore } from '../../store/fileStore.js';
import { highlightRangeInActiveEditor } from '../../utils/editorBridge.js';

export function CitationChip({ citation }) {
  const files = useFileStore((state) => state.files);
  const activeFileId = useFileStore((state) => state.activeFileId);
  const openFile = useFileStore((state) => state.openFile);

  const targetFile = files.find(
    (f) => f.type === 'file' && f.path === citation.filePath
  );
  const exists = Boolean(targetFile);

  const label = `${citation.filePath}:${citation.startLine}${
    citation.endLine && citation.endLine !== citation.startLine
      ? `-${citation.endLine}`
      : ''
  }`;

  const handleClick = () => {
    if (!targetFile) {
      toast.error(`File "${citation.filePath}" no longer exists`);
      return;
    }
    const switching = activeFileId !== targetFile._id;
    openFile(targetFile._id);
    setTimeout(
      () => {
        highlightRangeInActiveEditor(citation.startLine, citation.endLine);
      },
      switching ? 140 : 15
    );
  };

  return (
    <button
      type="button"
      disabled={!exists}
      onClick={handleClick}
      title={exists ? `Open ${label}` : `${citation.filePath} no longer exists`}
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] transition-colors ${
        exists
          ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300 hover:bg-indigo-500/20'
          : 'cursor-not-allowed border-border-default bg-surface text-content-subtle line-through'
      }`}
    >
      <FileCode2 className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

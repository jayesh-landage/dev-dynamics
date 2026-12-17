import {
  Braces,
  FileCode,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  Palette,
} from 'lucide-react';

export function FileIcon({ name = '', type = 'file', isOpen = false, className = 'h-4 w-4' }) {
  if (type === 'folder') {
    return isOpen ? (
      <FolderOpen className={`${className} shrink-0 text-amber-400`} aria-hidden="true" />
    ) : (
      <Folder className={`${className} shrink-0 text-amber-400/90`} aria-hidden="true" />
    );
  }

  const ext = name.split('.').pop()?.toLowerCase() || '';

  if (['js', 'jsx', 'mjs', 'cjs'].includes(ext)) {
    return <FileCode2 className={`${className} shrink-0 text-yellow-400`} aria-hidden="true" />;
  }
  if (['ts', 'tsx'].includes(ext)) {
    return <FileCode2 className={`${className} shrink-0 text-sky-400`} aria-hidden="true" />;
  }
  if (ext === 'py') {
    return <FileCode className={`${className} shrink-0 text-emerald-400`} aria-hidden="true" />;
  }
  if (['html', 'htm'].includes(ext)) {
    return <Globe className={`${className} shrink-0 text-orange-400`} aria-hidden="true" />;
  }
  if (ext === 'css') {
    return <Palette className={`${className} shrink-0 text-indigo-400`} aria-hidden="true" />;
  }
  if (['json', 'yml', 'yaml'].includes(ext)) {
    return <Braces className={`${className} shrink-0 text-amber-300`} aria-hidden="true" />;
  }
  if (['md', 'txt'].includes(ext)) {
    return <FileText className={`${className} shrink-0 text-content-muted`} aria-hidden="true" />;
  }

  return <FileCode className={`${className} shrink-0 text-violet-400`} aria-hidden="true" />;
}


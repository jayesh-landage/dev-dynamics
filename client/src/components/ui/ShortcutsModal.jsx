import { Modal } from './Modal.jsx';

const GROUPS = [
  {
    title: 'General & Panels',
    items: [
      ['Command Palette', 'Ctrl / Cmd + K'],
      ['Quick Open File', 'Ctrl / Cmd + P'],
      ['Keyboard Shortcuts', '?'],
    ],
  },
  {
    title: 'Editor',
    items: [
      ['Save Notice (Auto-saved)', 'Ctrl / Cmd + S'],
      ['Stop Follow Mode', 'Escape'],
      ['Rename / Delete File (Explorer)', 'F2 / Delete'],
    ],
  },
  {
    title: 'Run & Debugger',
    items: [
      ['Run Active File', 'Ctrl / Cmd + Enter'],
      ['Start Debugging / Continue', 'F5'],
      ['Stop Debugging', 'Shift + F5'],
      ['Toggle Breakpoint', 'F9'],
      ['Step Over', 'F10'],
      ['Step Into', 'F11 / Alt + Shift + I'],
      ['Step Out', 'Shift + F11 / Alt + Shift + O'],
      ['Step Back', 'Alt + Left'],
    ],
  },
  {
    title: 'Chat & AI',
    items: [
      ['Send Message / AI Prompt', 'Enter'],
      ['New Line in Composer', 'Shift + Enter'],
    ],
  },
];

export function ShortcutsModal({ isOpen, onClose }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Keyboard Shortcuts" size="md">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
        {GROUPS.map((group) => (
          <div key={group.title} className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-accent">
              {group.title}
            </h3>
            <div className="space-y-1.5">
              {group.items.map(([label, keys]) => (
                <div
                  key={label}
                  className="flex items-center justify-between gap-2 rounded border border-border-default bg-app-bg px-2.5 py-1.5"
                >
                  <span className="text-content-muted">{label}</span>
                  <kbd className="shrink-0 rounded border border-border-strong bg-surface px-1.5 py-0.5 font-mono text-[10px] text-content">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

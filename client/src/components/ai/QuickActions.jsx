import { Bug, Code2, MessageSquareText, Sparkles, TestTube2, Zap } from 'lucide-react';
import { Tooltip } from '../ui/Tooltip.jsx';

const QUICK_ACTIONS = [
  {
    id: 'explain',
    label: 'Explain selection',
    icon: Sparkles,
    needsSelection: true,
    question: 'Explain the selected code.',
  },
  {
    id: 'fix',
    label: 'Fix this error',
    icon: Bug,
    needsErrorRun: true,
    question: 'Diagnose and fix the error from my last code run.',
  },
  {
    id: 'tests',
    label: 'Generate tests',
    icon: TestTube2,
    question: 'Generate unit tests for the current code.',
  },
  {
    id: 'refactor',
    label: 'Refactor',
    icon: Code2,
    question: 'Refactor this code to be cleaner and more modular.',
  },
  {
    id: 'comment',
    label: 'Add comments',
    icon: MessageSquareText,
    question: 'Add concise docstrings and comments to this code.',
  },
  {
    id: 'optimize',
    label: 'Optimize',
    icon: Zap,
    question: 'Optimize this code for performance and clarity.',
  },
];

export function QuickActions({ hasSelection, hasErrorRun, disabled, onSelect }) {
  return (
    <div className="flex flex-wrap gap-1 pb-2">
      {QUICK_ACTIONS.map((item) => {
        const Icon = item.icon;
        const missingSelection = item.needsSelection && !hasSelection;
        const missingError = item.needsErrorRun && !hasErrorRun;
        const isDisabled = disabled || missingSelection || missingError;

        let tip = item.label;
        if (missingSelection) tip = 'Select code in the editor first';
        else if (missingError) tip = 'Run code that produces an error first';

        return (
          <Tooltip key={item.id} content={tip} position="top">
            <button
              type="button"
              disabled={isDisabled}
              onClick={() => onSelect(item.id, item.question)}
              className="inline-flex items-center gap-1 rounded-md border border-border-default bg-surface/80 px-2 py-1 text-[11px] text-content-muted transition-colors hover:border-indigo-500/40 hover:bg-hover hover:text-content disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Icon className="h-3 w-3 text-indigo-400" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

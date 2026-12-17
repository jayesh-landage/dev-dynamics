import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  Play,
  Rewind,
  RotateCcw,
  Square,
  StepBack,
} from 'lucide-react';
import { Tooltip } from '../ui/Tooltip.jsx';

export function DebugToolbar({
  isController,
  isOwner,
  controllerName,
  onContinue,
  onStepOver,
  onStepInto,
  onStepOut,
  onStepBack,
  onReverseContinue,
  onRestart,
  onStop,
}) {
  const stepDisabled = !isController;
  const stopDisabled = !isController && !isOwner;
  const observerTip = `${controllerName || 'Controller'} is controlling this session`;

  const buttons = [
    {
      label: 'Continue',
      tip: isController ? 'Continue (F5)' : observerTip,
      icon: Play,
      onClick: onContinue,
      disabled: stepDisabled,
      accent: 'text-emerald-400',
    },
    {
      label: 'Step Over',
      tip: isController ? 'Step Over (F10)' : observerTip,
      icon: ArrowRight,
      onClick: onStepOver,
      disabled: stepDisabled,
    },
    {
      label: 'Step Into',
      tip: isController ? 'Step Into (F11 or Alt+Shift+I)' : observerTip,
      icon: ArrowDownToLine,
      onClick: onStepInto,
      disabled: stepDisabled,
    },
    {
      label: 'Step Out',
      tip: isController ? 'Step Out (Shift+F11 or Alt+Shift+O)' : observerTip,
      icon: ArrowUpFromLine,
      onClick: onStepOut,
      disabled: stepDisabled,
    },
    {
      label: 'Step Back',
      tip: isController ? 'Step Back (Alt+Left)' : observerTip,
      icon: StepBack,
      onClick: onStepBack,
      disabled: stepDisabled,
    },
    {
      label: 'Reverse Continue',
      tip: isController ? 'Reverse Continue' : observerTip,
      icon: Rewind,
      onClick: onReverseContinue,
      disabled: stepDisabled,
    },
    {
      label: 'Restart',
      tip: isController ? 'Restart & re-record trace' : observerTip,
      icon: RotateCcw,
      onClick: onRestart,
      disabled: stepDisabled,
    },
    {
      label: 'Stop',
      tip: !stopDisabled ? 'Stop Debugging (Shift+F5)' : observerTip,
      icon: Square,
      onClick: onStop,
      disabled: stopDisabled,
      accent: 'text-rose-400',
    },
  ];

  return (
    <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Debugger controls">
      {buttons.map(({ label, tip, icon: Icon, onClick, disabled, accent }) => (
        <Tooltip key={label} content={tip} position="bottom">
          <span>
            <button
              type="button"
              disabled={disabled}
              onClick={onClick}
              aria-label={label}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-border-default bg-surface px-2 text-xs text-content transition-colors hover:bg-hover disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Icon className={`h-3.5 w-3.5 ${accent || 'text-content-muted'}`} aria-hidden="true" />
              <span className="hidden xl:inline">{label}</span>
            </button>
          </span>
        </Tooltip>
      ))}
    </div>
  );
}

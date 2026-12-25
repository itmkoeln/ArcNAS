import React from 'react';
import { Check, ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';

export interface DsmWizardStep {
  id: string;
  title: string;
  subtitle?: string;
  description?: string;
  canProceed?: boolean;
  content?: React.ReactNode;
}

export interface DsmQnapWizardProps {
  /** 'modal' renders a centered DSM/QNAP dialog overlay; 'inline' renders a framed card directly in a view */
  variant?: 'modal' | 'inline';
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  steps: DsmWizardStep[];
  currentStep: number; // 0-indexed
  onStepChange: (nextStep: number) => void;
  canProceed?: boolean;
  busy?: boolean;
  isSubmitting?: boolean;
  submitLabel?: string;
  finishLabel?: string;
  busyLabel?: string;
  onSubmit?: () => void;
  onFinish?: () => void;
  onClose?: () => void;
  onCancel?: () => void;
  footerHint?: React.ReactNode;
  maxWidthClass?: string;
  children?: React.ReactNode;
}

export const DsmQnapWizard: React.FC<DsmQnapWizardProps> = ({
  variant = 'modal',
  title,
  subtitle,
  icon,
  steps,
  currentStep,
  onStepChange,
  canProceed = true,
  busy = false,
  isSubmitting = false,
  submitLabel,
  finishLabel,
  busyLabel = 'Wird ausgeführt…',
  onSubmit,
  onFinish,
  onClose,
  onCancel,
  footerHint,
  maxWidthClass = 'max-w-4xl',
  children,
}) => {
  const safeIdx = Math.max(0, Math.min(steps.length - 1, currentStep));
  const activeStep = steps[safeIdx];
  const isFirst = safeIdx === 0;
  const isLast = safeIdx === steps.length - 1;
  const effectiveBusy = busy || isSubmitting;
  const effectiveCanProceed = activeStep?.canProceed !== undefined ? activeStep.canProceed && canProceed : canProceed;
  const effectiveClose = onClose || onCancel;
  const effectiveSubmit = onSubmit || onFinish || (() => {});
  const effectiveSubmitLabel = submitLabel || finishLabel || 'Übernehmen';
  const activeStepSubtitle = activeStep?.subtitle || activeStep?.description;

  const shell = (
    <div
      className={`bg-white dark:bg-[#0A0A0A] border border-slate-200 dark:border-white/[0.1] rounded-xl overflow-hidden flex flex-col ${
        variant === 'modal' ? `w-full ${maxWidthClass} max-h-[90vh] shadow-2xl` : 'w-full'
      }`}
    >
      {/* Top DSM/QNAP Wizard Title Bar */}
      <div className="px-5 py-4 bg-slate-50/90 dark:bg-[#0E1117] border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {icon && (
            <div className="w-9 h-9 rounded-lg bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 border border-[#0067C0]/20 dark:border-[#4CC2FF]/25 flex items-center justify-center text-[#0067C0] dark:text-[#4CC2FF] shrink-0">
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{subtitle}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            Schritt {safeIdx + 1} / {steps.length}
          </span>
          {effectiveClose && (
            <button
              type="button"
              onClick={effectiveClose}
              disabled={effectiveBusy}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] disabled:opacity-40"
              aria-label="Assistent schließen"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body: Left Step Rail + Right Step Content */}
      <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden">
        {/* Left DSM/QNAP Vertical Stepper Rail */}
        <aside className="md:w-60 shrink-0 bg-slate-50/60 dark:bg-[#07090D] border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/[0.08] p-3 md:p-4 overflow-x-auto md:overflow-y-auto">
          <ol className="flex md:flex-col gap-1.5 min-w-max md:min-w-0">
            {steps.map((step, idx) => {
              const isCompleted = idx < safeIdx;
              const isCurrent = idx === safeIdx;
              const canJump = !effectiveBusy && idx < safeIdx;
              return (
                <li key={step.id}>
                  <button
                    type="button"
                    disabled={!canJump && !isCurrent}
                    onClick={() => {
                      if (canJump) onStepChange(idx);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors flex items-start gap-2.5 ${
                      isCurrent
                        ? 'border-[#0067C0] dark:border-[#4CC2FF] bg-[#0067C0]/10 dark:bg-[#4CC2FF]/12 text-slate-900 dark:text-white'
                        : isCompleted
                        ? 'border-transparent hover:bg-slate-200/50 dark:hover:bg-white/[0.04] text-slate-700 dark:text-slate-300 cursor-pointer'
                        : 'border-transparent text-slate-400 dark:text-slate-500 cursor-default'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full text-[11px] font-mono font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                        isCompleted
                          ? 'bg-emerald-600 text-white'
                          : isCurrent
                          ? 'bg-[#0067C0] dark:bg-[#4CC2FF] text-white dark:text-[#041320]'
                          : 'bg-slate-200 dark:bg-white/[0.09] text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isCompleted ? <Check className="w-3 h-3" /> : idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-tight truncate">{step.title}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5 hidden md:block">
                        {step.subtitle || step.description}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>

        {/* Right Active Step Workspace */}
        <div className="flex-1 min-w-0 overflow-y-auto p-5 sm:p-6 space-y-4">
          <div className="pb-3 border-b border-slate-100 dark:border-white/[0.07]">
            <div className="text-sm font-semibold text-slate-900 dark:text-white">
              {safeIdx + 1}. {activeStep?.title}
            </div>
            {activeStepSubtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeStepSubtitle}
              </p>
            )}
          </div>
          <div>{activeStep?.content !== undefined ? activeStep.content : children}</div>
        </div>
      </div>

      {/* Bottom DSM/QNAP Action Footer */}
      <div className="px-5 py-3.5 bg-slate-50/90 dark:bg-[#0E1117] border-t border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="text-[11px] text-slate-500 dark:text-slate-400 min-w-0">
          {footerHint}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          {effectiveClose && (
            <button
              type="button"
              disabled={effectiveBusy}
              onClick={effectiveClose}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/[0.12] rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.05] disabled:opacity-50"
            >
              Abbrechen
            </button>
          )}
          {!isFirst && (
            <button
              type="button"
              disabled={effectiveBusy}
              onClick={() => onStepChange(safeIdx - 1)}
              className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/[0.14] rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Zurück
            </button>
          )}
          {!isLast ? (
            <button
              type="button"
              disabled={!effectiveCanProceed || effectiveBusy}
              onClick={() => onStepChange(safeIdx + 1)}
              className="inline-flex items-center gap-1 px-4 py-1.5 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#00549e] dark:bg-[#0078D4] dark:hover:bg-[#1890EB] rounded-lg disabled:opacity-45"
            >
              Weiter
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={!effectiveCanProceed || effectiveBusy}
              onClick={effectiveSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 rounded-lg disabled:opacity-45"
            >
              {effectiveBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {effectiveBusy ? busyLabel : effectiveSubmitLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  if (variant === 'inline') {
    return shell;
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      {shell}
    </div>
  );
};

export interface WizardSummaryItem {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}

export const WizardSummaryGrid: React.FC<{ items: WizardSummaryItem[]; title?: string }> = ({
  items,
  title = 'Konfigurations-Zusammenfassung',
}) => (
  <div className="rounded-xl border border-slate-200 dark:border-white/[0.09] overflow-hidden bg-slate-50/50 dark:bg-[#06080B]">
    <div className="px-4 py-2.5 bg-slate-100/80 dark:bg-white/[0.04] border-b border-slate-200 dark:border-white/[0.08] text-xs font-semibold text-slate-800 dark:text-slate-100">
      {title}
    </div>
    <dl className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-xs">
      {items.map((item) => (
        <div
          key={item.label}
          className="px-4 py-2.5 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-3 items-baseline"
        >
          <dt className="text-slate-500 dark:text-slate-400 font-medium">{item.label}</dt>
          <dd
            className={`sm:col-span-2 text-slate-900 dark:text-slate-100 break-all ${
              item.mono ? 'font-mono text-[11.5px]' : 'font-medium'
            }`}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  </div>
);

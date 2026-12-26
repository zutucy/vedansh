import React, { useEffect, useRef } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  CloudOff,
  Loader2,
  X,
} from 'lucide-react';
import type { ProjectStatus } from '../../lib/voiceover';
import { getProjectStatusLabel } from '../../lib/voiceover';

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

export function PrimaryButton({
  className = '',
  loading = false,
  children,
  disabled,
  type = 'button',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#e06834] px-4 text-sm font-semibold text-[#fffaf7] whitespace-nowrap shrink-0 transition-all duration-150 hover:bg-[#eb7846] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function SecondaryButton({
  className = '',
  loading = false,
  children,
  disabled,
  type = 'button',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#1c1c20] px-4 text-sm font-medium text-[#f4f3ef] whitespace-nowrap shrink-0 transition-all duration-150 hover:border-white/20 hover:bg-[#232329] active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-45 ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function IconButton({
  className = '',
  children,
  type = 'button',
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-[#161619] text-[#a1a1aa] shrink-0 transition-all duration-150 hover:border-white/20 hover:bg-[#222227] hover:text-[#f4f3ef] active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 border-b border-white/[0.07] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-[#f4f3ef] sm:text-[28px] [text-wrap:balance]">
          {title}
        </h1>
        {description && (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[#a1a1aa]">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
    </div>
  );
}

export function StatusText({ status }: { status: ProjectStatus }) {
  const label = getProjectStatusLabel(status);
  const colorClass =
    status === 'exported' || status === 'voiced'
      ? 'text-[#3fb68b]'
      : status === 'analyzing'
      ? 'text-[#d99b3c]'
      : status === 'error'
      ? 'text-[#e25c5c]'
      : 'text-[#a1a1aa]';
  return <span className={`text-xs font-medium whitespace-nowrap ${colorClass}`}>{label}</span>;
}

export type SaveIndicatorState = 'saved' | 'saving' | 'dirty' | 'error';

export function SaveIndicator({
  state,
  onRetry,
}: {
  state: SaveIndicatorState;
  onRetry?: () => void;
}) {
  if (state === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[#a1a1aa] whitespace-nowrap" role="status">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        Saving…
      </span>
    );
  }
  if (state === 'dirty') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[#d99b3c] whitespace-nowrap" role="status">
        Unsaved changes
      </span>
    );
  }
  if (state === 'error') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[#e25c5c] whitespace-nowrap" role="alert">
        <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
        Save failed
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="underline underline-offset-2 hover:text-[#f4f3ef]"
          >
            Retry
          </button>
        )}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[#767681] whitespace-nowrap" role="status">
      <Check className="h-3.5 w-3.5 text-[#3fb68b]" aria-hidden="true" />
      Saved
    </span>
  );
}

export function AudioSlider({
  id,
  label,
  valueLabel,
  value,
  min,
  max,
  step,
  disabled,
  hint,
  onChange,
}: {
  id: string;
  label: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  hint?: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-sm">
        <label htmlFor={id} className="font-medium text-[#d4d4d8]">
          {label}
        </label>
        <span className="font-mono text-xs font-medium tabular-nums text-[#f4f3ef]">
          {valueLabel}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="vedansh-slider"
      />
      {hint && <p className="text-xs text-[#767681]">{hint}</p>}
    </div>
  );
}

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="presentation"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        className="glass-panel w-full max-w-md rounded-2xl p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-dialog-title" className="font-display text-lg font-bold text-[#f4f3ef]">
          {title}
        </h2>
        <p id="confirm-dialog-desc" className="mt-2 text-sm leading-relaxed text-[#a1a1aa]">
          {description}
        </p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="inline-flex h-9 items-center justify-center rounded-lg border border-white/10 bg-[#1c1c20] px-4 text-sm font-medium text-[#f4f3ef] transition-colors hover:bg-[#25252b]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`inline-flex h-9 items-center justify-center rounded-lg px-4 text-sm font-semibold text-white transition-colors ${
              destructive
                ? 'bg-[#d94646] hover:bg-[#e25c5c]'
                : 'bg-[#e06834] hover:bg-[#eb7846]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToastNotifications({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-20 z-50 flex w-full max-w-sm flex-col gap-2 md:bottom-5 md:right-5"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          className="glass-panel pointer-events-auto flex items-start gap-3 rounded-xl px-4 py-3 text-sm shadow-xl"
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#3fb68b]" aria-hidden="true" />
          ) : toast.tone === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#e25c5c]" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#c8bba8]" aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1 leading-snug text-[#f4f3ef]">{toast.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="text-[#767681] hover:text-[#f4f3ef]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#141417]/60 px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.05] text-[#a1a1aa]">
        {icon}
      </div>
      <h3 className="font-display text-base font-semibold text-[#f4f3ef]">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-[#a1a1aa]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = 'Loading Vedansh…' }: { label?: string }) {
  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 text-sm text-[#a1a1aa]">
      <Loader2 className="h-5 w-5 animate-spin text-[#e06834]" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-2xl border border-[#e25c5c]/30 bg-[#e25c5c]/[0.06] px-6 py-10 text-center"
    >
      <AlertCircle className="mb-2.5 h-6 w-6 text-[#e25c5c]" aria-hidden="true" />
      <h3 className="font-display text-base font-semibold text-[#f4f3ef]">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[#d4b0b0]">{message}</p>
      {onRetry && (
        <SecondaryButton className="mt-5" onClick={onRetry}>
          Try Again
        </SecondaryButton>
      )}
    </div>
  );
}

/*
 * Copyright (c) 2026 Vedansh Mandloi
 * See LICENSE for terms of use.
 */

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface VedanshSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  meta?: string;
  keywords?: string;
}

interface VedanshSelectProps<T extends string = string> {
  id?: string;
  label?: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<VedanshSelectOption<T>>;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  compact?: boolean;
  ariaLabel?: string;
}

export function VedanshSelect<T extends string = string>({
  id,
  label,
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  searchable,
  searchPlaceholder = 'Search…',
  disabled = false,
  className = '',
  triggerClassName = '',
  compact = false,
  ariaLabel,
}: VedanshSelectProps<T>) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const listboxId = `${controlId}-listbox`;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
    placement: 'bottom' | 'top';
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const showSearch = searchable ?? options.length >= 10;

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => {
      const hay = `${opt.label} ${opt.description ?? ''} ${opt.meta ?? ''} ${opt.keywords ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  const computePosition = () => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const gap = 6;
    const desiredMax = Math.min(320, Math.max(180, window.innerHeight * 0.45));
    const spaceBelow = window.innerHeight - rect.bottom - gap - 12;
    const spaceAbove = rect.top - gap - 12;
    const openAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
    const maxHeight = Math.max(140, Math.min(desiredMax, openAbove ? spaceAbove : spaceBelow));
    const width = Math.max(rect.width, compact ? 190 : rect.width);
    let left = rect.left;
    if (left + width > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - width - 12);
    }

    setCoords({
      top: openAbove ? rect.top - gap : rect.bottom + gap,
      left,
      width,
      maxHeight,
      placement: openAbove ? 'top' : 'bottom',
    });
  };

  useEffect(() => {
    if (!open) return;
    computePosition();
    const idx = filtered.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);

    const onResizeOrScroll = () => computePosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyGlobal = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyGlobal);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyGlobal);
    };
  }, [open, filtered.length, value]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    if (showSearch) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open, showSearch]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    itemRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const selectOption = (opt: VedanshSelectOption<T>) => {
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(filtered.length - 1, prev < 0 ? 0 : prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev <= 0 ? 0 : prev - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(Math.max(0, filtered.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIndex];
      if (target) selectOption(target);
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const popover =
    open && coords
      ? createPortal(
          <div
            ref={popoverRef}
            data-vedansh-select-popover={controlId}
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              top: coords.placement === 'bottom' ? `${coords.top}px` : undefined,
              bottom:
                coords.placement === 'top'
                  ? `${window.innerHeight - coords.top}px`
                  : undefined,
              maxHeight: `${coords.maxHeight}px`,
              zIndex: 9999,
            }}
            className="animate-select-in flex flex-col overflow-hidden rounded-[10px] border border-white/[0.12] bg-[#18181c] shadow-[0_18px_48px_rgba(0,0,0,0.65)]"
            onKeyDown={handleKeyDown}
          >
            {showSearch && (
              <div className="border-b border-white/[0.08] p-2">
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#767681]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActiveIndex(0);
                    }}
                    placeholder={searchPlaceholder}
                    className="h-8 w-full rounded-[7px] border border-white/[0.08] bg-[#111114] pl-8 pr-2.5 text-[12.5px] text-[#f4f3ef] placeholder-[#767681] focus:border-[#e06834] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <ul
              id={listboxId}
              role="listbox"
              aria-label={label || ariaLabel || placeholder}
              className="flex-1 overflow-y-auto p-1.5"
            >
              {filtered.length === 0 ? (
                <li className="px-3 py-4 text-center text-[12px] text-[#767681]">
                  No matching options
                </li>
              ) : (
                filtered.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isActive = idx === activeIndex;
                  return (
                    <li key={opt.value} role="option" aria-selected={isSelected}>
                      <button
                        ref={(el) => {
                          itemRefs.current[idx] = el;
                        }}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => selectOption(opt)}
                        className={`flex w-full items-start justify-between gap-2.5 rounded-[7px] px-2.5 py-2 text-left transition-colors ${
                          isSelected
                            ? 'bg-[#e06834]/12 text-[#f4f3ef]'
                            : isActive
                            ? 'bg-white/[0.07] text-[#f4f3ef]'
                            : 'text-[#d8d7d3] hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[13px] font-medium leading-tight">
                              {opt.label}
                            </span>
                            {opt.meta && (
                              <span className="shrink-0 text-[10.5px] font-mono text-[#8e8e98]">
                                {opt.meta}
                              </span>
                            )}
                          </div>
                          {opt.description && (
                            <p className="mt-0.5 truncate text-[11.5px] text-[#8e8e98]">
                              {opt.description}
                            </p>
                          )}
                        </div>
                        <span
                          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center ${
                            isSelected ? 'text-[#e06834]' : 'text-transparent'
                          }`}
                        >
                          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>,
          document.body,
        )
      : null;

  return (
    <div className={`min-w-0 ${className}`}>
      {label && (
        <label
          htmlFor={controlId}
          className="mb-1.5 block text-[12px] font-medium text-[#b4b4bc]"
        >
          {label}
        </label>
      )}
      <button
        ref={triggerRef}
        id={controlId}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleKeyDown}
        className={`flex w-full items-center justify-between gap-2 rounded-[10px] border bg-[#141417] text-left transition-colors focus:outline-none focus-visible:border-[#e06834] focus-visible:ring-1 focus-visible:ring-[#e06834]/50 disabled:cursor-not-allowed disabled:opacity-45 ${
          compact ? 'h-9 px-3 text-[12.5px]' : 'h-10 px-3.5 text-[13.5px]'
        } ${
          open
            ? 'border-[#e06834] text-[#f4f3ef]'
            : 'border-white/[0.11] text-[#f4f3ef] hover:border-white/[0.22]'
        } ${triggerClassName}`}
      >
        <span className={`min-w-0 flex-1 truncate ${selectedOption ? 'text-[#f4f3ef]' : 'text-[#767681]'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-[#8e8e98] transition-transform duration-150 ${
            open ? 'rotate-180 text-[#e06834]' : ''
          }`}
        />
      </button>
      {popover}
    </div>
  );
}

interface VedanshCheckboxProps {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  className?: string;
}

export function VedanshCheckbox({
  id,
  checked,
  onChange,
  label,
  description,
  disabled = false,
  className = '',
}: VedanshCheckboxProps) {
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <label
      htmlFor={inputId}
      className={`group flex items-start gap-3 ${
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'
      } ${className}`}
    >
      <span className="relative mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center">
        <input
          id={inputId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={`flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition-all duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-[#e06834]/60 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#111113] ${
            checked
              ? 'border-[#e06834] bg-[#e06834] text-[#0c0c0d]'
              : 'border-white/[0.22] bg-[#141417] text-transparent group-hover:border-white/[0.38]'
          }`}
        >
          <Check
            className={`h-3 w-3 stroke-[3] transition-transform duration-150 ${
              checked ? 'scale-100' : 'scale-50'
            }`}
          />
        </span>
      </span>
      <span className="min-w-0 flex-1 select-none">
        <span className="block text-[13px] font-medium leading-snug text-[#f4f3ef]">
          {label}
        </span>
        {description && (
          <span className="mt-0.5 block text-[12px] leading-relaxed text-[#8e8e98]">
            {description}
          </span>
        )}
      </span>
    </label>
  );
}

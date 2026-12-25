import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { AutocompleteOption } from '../data/worldLocaleCatalog';

interface AutocompleteSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: AutocompleteOption[];
  placeholder?: string;
  ariaLabel?: string;
  darkSurfaceOnly?: boolean;
  maxResults?: number;
  allowCustomValue?: boolean;
  className?: string;
}

export const AutocompleteSelect: React.FC<AutocompleteSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Suchen...',
  ariaLabel,
  darkSurfaceOnly = false,
  maxResults = 60,
  allowCustomValue = false,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, maxResults);
    const terms = q.split(/\s+/).filter(Boolean);
    const scored: Array<{ opt: AutocompleteOption; score: number }> = [];
    for (const opt of options) {
      const valLow = opt.value.toLowerCase();
      const lblLow = opt.label.toLowerCase();
      const hay = `${valLow} ${lblLow} ${(opt.sublabel || '').toLowerCase()} ${(opt.meta || '').toLowerCase()} ${(opt.keywords || '').toLowerCase()}`;
      if (!terms.every((t) => hay.includes(t))) continue;
      let score = 0;
      if (valLow === q || lblLow === q) score += 100;
      else if (valLow.startsWith(q) || lblLow.startsWith(q)) score += 50;
      else if (valLow.includes(q)) score += 20;
      scored.push({ opt, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, maxResults).map((s) => s.opt);
  }, [options, query, maxResults]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [open]);

  const commitOption = (nextVal: string) => {
    onChange(nextVal);
    setOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((idx) => (filtered.length > 0 ? Math.min(idx + 1, filtered.length - 1) : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((idx) => Math.max(idx - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[highlightIndex]) {
        commitOption(filtered[highlightIndex].value);
      } else if (allowCustomValue && query.trim()) {
        commitOption(query.trim());
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setQuery('');
      inputRef.current?.blur();
    }
  };

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.children[highlightIndex] as HTMLElement | undefined;
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [highlightIndex, open]);

  const displayText = open
    ? query
    : selectedOption
    ? selectedOption.meta && selectedOption.meta !== selectedOption.label
      ? `${selectedOption.label} (${selectedOption.meta})`
      : selectedOption.label
    : value;

  const inputBaseClasses = darkSurfaceOnly
    ? 'bg-[#080A0D] border-white/[0.14] text-white placeholder:text-slate-500 focus:border-[#4CC2FF]'
    : 'bg-white dark:bg-[#141414] border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#0067C0] dark:focus:border-[#4CC2FF]';

  const dropdownClasses = darkSurfaceOnly
    ? 'bg-[#0D0F13] border-white/[0.16] text-slate-100'
    : 'bg-white dark:bg-[#0D0D0D] border-slate-200 dark:border-white/[0.14] text-slate-900 dark:text-slate-100';

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-label={ariaLabel}
          value={displayText}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery('');
          }}
          onChange={(e) => {
            if (!open) setOpen(true);
            setQuery(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          className={`w-full pl-8 pr-12 py-2 text-xs rounded-lg border outline-none transition-colors font-mono ${inputBaseClasses}`}
        />
        <div className="absolute right-2 flex items-center gap-1">
          {open && query && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Suche leeren"
              onMouseDown={(e) => {
                e.preventDefault();
                setQuery('');
                inputRef.current?.focus();
              }}
              className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Auswahl öffnen"
            onMouseDown={(e) => {
              e.preventDefault();
              if (open) {
                setOpen(false);
                setQuery('');
              } else {
                setOpen(true);
                setQuery('');
                inputRef.current?.focus();
              }
            }}
            className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>

      {open && (
        <div
          className={`absolute left-0 right-0 mt-1 z-50 rounded-lg border shadow-xl overflow-hidden ${dropdownClasses}`}
        >
          <div className="px-2.5 py-1.5 text-[10px] font-mono text-slate-400 border-b border-slate-100 dark:border-white/[0.08] flex items-center justify-between">
            <span>
              {query.trim()
                ? `${filtered.length} Treffer für „${query.trim()}“`
                : `${options.length} Einträge verfügbar — tippen zum Filtern`}
            </span>
            <span className="opacity-75">↑↓ Enter</span>
          </div>
          <div ref={listRef} className="max-h-56 overflow-y-auto divide-y divide-slate-100/70 dark:divide-white/[0.05]">
            {filtered.length === 0 ? (
              <div className="px-3 py-3 text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2">
                <span>Kein passender Eintrag gefunden.</span>
                {allowCustomValue && query.trim() && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commitOption(query.trim());
                    }}
                    className="font-mono text-[#0067C0] dark:text-[#4CC2FF] hover:underline shrink-0"
                  >
                    „{query.trim()}“ übernehmen
                  </button>
                )}
              </div>
            ) : (
              filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onMouseEnter={() => setHighlightIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commitOption(opt.value);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-3 text-xs transition-colors ${
                      isHighlighted
                        ? darkSurfaceOnly
                          ? 'bg-white/[0.09] text-white'
                          : 'bg-[#0067C0]/10 dark:bg-[#4CC2FF]/15 text-slate-950 dark:text-white'
                        : darkSurfaceOnly
                        ? 'text-slate-200'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{opt.label}</div>
                      {opt.sublabel && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {opt.sublabel}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {opt.meta && (
                        <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                          {opt.meta}
                        </span>
                      )}
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-[#0067C0] dark:text-[#4CC2FF]" />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

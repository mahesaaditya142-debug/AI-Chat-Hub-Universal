import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronsUpDown, Search } from 'lucide-react';
import {
  AUTO_ROUTER_ID,
  AUTO_ROUTER_MODEL,
  EXPANDED_MODELS,
  formatContextWindow,
  formatPricePerM,
  getModelById,
} from '../../shared/modelsCatalog';
import type { ModelCatalogItem } from '../../shared/types';

interface ModelComboboxProps {
  value: string;
  onChange: (modelId: string) => void;
  includeAutoRouter?: boolean;
  label?: string;
  className?: string;
  disabled?: boolean;
}

export function ModelCombobox({
  value,
  onChange,
  includeAutoRouter = true,
  label = 'Pilih model',
  className = '',
  disabled = false,
}: ModelComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(() => getModelById(value), [value]);

  const filtered = useMemo<ModelCatalogItem[]>(() => {
    const q = query.trim().toLowerCase();
    const base = includeAutoRouter ? [AUTO_ROUTER_MODEL, ...EXPANDED_MODELS] : EXPANDED_MODELS;
    if (!q) return base.slice(0, 80);
    return base
      .filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          m.provider.toLowerCase().includes(q)
      )
      .slice(0, 80);
  }, [query, includeAutoRouter]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', onOutside);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  return (
    <div className={`relative ${className}`} ref={rootRef}>
      <button
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 text-left text-sm font-medium text-slate-900 shadow-xs hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500"
      >
        <span className="truncate">{selected.name}</span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 min-w-[290px] rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari dari 2.875 model atau provider..."
              aria-label="Cari model"
              className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <ul role="listbox" aria-label="Daftar model" className="max-h-72 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <li className="px-4 py-6 text-center text-xs text-slate-500">
                Tidak ada model yang cocok dengan &ldquo;{query}&rdquo;.
              </li>
            ) : (
              filtered.map((m) => {
                const isSelected = m.id === value || (value === AUTO_ROUTER_ID && m.id === AUTO_ROUTER_ID);
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(m.id);
                        setOpen(false);
                        setQuery('');
                      }}
                      className={`flex w-full items-start justify-between gap-2 px-3 py-2 text-left transition-colors cursor-pointer ${
                        isSelected ? 'bg-violet-50 text-violet-900' : 'hover:bg-slate-50 text-slate-900'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">{m.name}</span>
                          {!m.isActive && (
                            <span className="text-[11px] font-medium text-amber-700 shrink-0">Nonaktif</span>
                          )}
                          {m.deprecatedNotice && (
                            <span className="text-[11px] font-medium text-rose-600 shrink-0">Dialihkan</span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                          <span>{m.provider}</span>
                          {m.id !== AUTO_ROUTER_ID && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatContextWindow(m.contextWindow)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{formatPricePerM(m.inputPricePerM)}</span>
                            </>
                          )}
                        </div>
                      </div>
                      {isSelected && <Check className="mt-1 h-4 w-4 shrink-0 text-violet-600" />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
          <div className="border-t border-slate-100 px-3 py-1.5 text-[11px] text-slate-500 tabular-nums">
            Menampilkan {filtered.length} dari {EXPANDED_MODELS.length.toLocaleString('id-ID')} model katalog
          </div>
        </div>
      )}
    </div>
  );
}

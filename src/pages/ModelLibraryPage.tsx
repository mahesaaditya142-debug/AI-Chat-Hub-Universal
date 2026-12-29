import { useMemo, useState } from 'react';
import { MessageSquare, Search } from 'lucide-react';
import {
  CATALOG_PROVIDERS,
  CATALOG_STATS,
  filterCatalogModels,
  formatContextWindow,
  formatPricePerM,
} from '../../shared/modelsCatalog';
import type { ModelVariantSuffix } from '../../shared/types';

interface ModelLibraryPageProps {
  onChatWithModel: (modelId: string) => void;
}

const PAGE_SIZE = 30;

function cleanDescription(text: string): string {
  return text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
}

export function ModelLibraryPage({ onChatWithModel }: ModelLibraryPageProps) {
  const [search, setSearch] = useState('');
  const [provider, setProvider] = useState('all');
  const [capability, setCapability] = useState<
    'all' | 'vision' | 'thinking' | 'reasoning' | 'active' | 'inactive' | 'deprecated'
  >('all');
  const [variant, setVariant] = useState<'all' | ModelVariantSuffix>('all');
  const [sort, setSort] = useState<'catalog' | 'name' | 'context' | 'price_asc' | 'price_desc'>('catalog');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const { items, total } = useMemo(
    () =>
      filterCatalogModels({
        search,
        provider,
        capability,
        variant,
        sort,
        offset: 0,
        limit: visibleCount,
      }),
    [search, provider, capability, variant, sort, visibleCount]
  );

  const hasMore = items.length < total;

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 md:px-10 space-y-6">
      {/* Header matching model-matchup-chat-hub */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-950">Model Library</h1>
          <p className="mt-1 text-sm text-slate-600">
            Browse and search the entire arsenal of AI capabilities.
          </p>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder="Search models..."
            aria-label="Search models"
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
          />
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter provider"
            value={provider}
            onChange={(e) => {
              setProvider(e.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-violet-400 focus:outline-none"
          >
            <option value="all">Semua Provider ({CATALOG_PROVIDERS.length})</option>
            {CATALOG_PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter kapabilitas"
            value={capability}
            onChange={(e) => {
              setCapability(e.target.value as typeof capability);
              setVisibleCount(PAGE_SIZE);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-violet-400 focus:outline-none"
          >
            <option value="all">Semua Status & Kapabilitas</option>
            <option value="active">Aktif ({CATALOG_STATS.active})</option>
            <option value="inactive">Nonaktif ({CATALOG_STATS.inactive})</option>
            <option value="deprecated">Dialihkan / Dihentikan</option>
            <option value="vision">Vision</option>
            <option value="thinking">Thinking</option>
            <option value="reasoning">Reasoning</option>
          </select>

          <select
            aria-label="Filter varian mode"
            value={variant}
            onChange={(e) => {
              setVariant(e.target.value as typeof variant);
              setVisibleCount(PAGE_SIZE);
            }}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-violet-400 focus:outline-none"
          >
            <option value="all">Semua Varian</option>
            <option value="base">Base</option>
            <option value="fast">Fast</option>
            <option value="thinking">Thinking</option>
            <option value="reasoning">Reasoning</option>
          </select>

          <select
            aria-label="Urutkan model"
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:border-violet-400 focus:outline-none"
          >
            <option value="catalog">Urutan Katalog</option>
            <option value="name">Nama (A–Z)</option>
            <option value="context">Konteks Terbesar</option>
            <option value="price_asc">Harga Terendah</option>
            <option value="price_desc">Harga Tertinggi</option>
          </select>
        </div>

        <p className="text-sm font-medium text-slate-600 tabular-nums">{total} models</p>
      </div>

      {/* Model grid */}
      {items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-700">Tidak ada model ditemukan.</p>
          <p className="mt-1 text-xs text-slate-500">Coba ubah kata kunci pencarian atau reset filter.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((m) => (
            <article
              key={m.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 transition-shadow hover:shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span className="font-semibold tracking-wide text-slate-600 uppercase truncate">
                    {m.provider}
                  </span>
                  <span className={m.isActive ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                    {m.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>

                <h2 className="mt-2.5 text-base font-bold text-slate-950 leading-snug">{m.name}</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 line-clamp-3">
                  {m.description ? cleanDescription(m.description) : 'Model bahasa umum serbaguna.'}
                </p>

                {m.deprecatedNotice && (
                  <p className="mt-2 text-[11px] text-rose-600 line-clamp-2">{m.deprecatedNotice}</p>
                )}
              </div>

              <div className="mt-4 space-y-3">
                {/* Clean unboxed typographic metadata */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-600 tabular-nums">
                  {m.supportsVision && (
                    <>
                      <span>Vision</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  {m.supportsThinking && (
                    <>
                      <span>Thinking</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  {m.supportsReasoning && (
                    <>
                      <span>Reasoning</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>{formatContextWindow(m.contextWindow)}</span>
                </div>

                <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-600 font-mono tabular-nums">
                  <span>Input: {formatPricePerM(m.inputPricePerM)}</span>
                  <span>Output: {formatPricePerM(m.outputPricePerM)}</span>
                </div>

                <button
                  type="button"
                  onClick={() => onChatWithModel(m.id)}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 transition-colors cursor-pointer"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Gunakan di Chat</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            className="rounded-lg border border-slate-200 bg-white px-6 py-2.5 text-sm font-semibold text-slate-900 shadow-xs hover:bg-slate-50 cursor-pointer"
          >
            Show more
          </button>
        </div>
      )}
    </div>
  );
}

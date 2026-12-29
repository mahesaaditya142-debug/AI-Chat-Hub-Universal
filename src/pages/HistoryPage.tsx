import { useEffect, useState } from 'react';
import { History, MessageSquare, Search, Trash2 } from 'lucide-react';
import type { ConversationRecord } from '../../shared/types';
import { api } from '../utils/api';

interface HistoryPageProps {
  refreshSignal: number;
  onOpenConversation: (conv: ConversationRecord) => void;
}

export function HistoryPage({ refreshSignal, onOpenConversation }: HistoryPageProps) {
  const [items, setItems] = useState<ConversationRecord[]>([]);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('all');
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.getHistory({ search: search || undefined, kind });
      setItems(res.items);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshSignal, search, kind]);

  const handleDelete = async (id: string) => {
    await api.deleteConversation(id);
    setItems((prev) => prev.filter((c) => c.id !== id));
  };

  const handleClear = async () => {
    await api.clearHistory();
    setItems([]);
  };

  return (
    <div className="mx-auto max-w-4xl px-6 py-8 md:px-10 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-950">
            <History className="h-6 w-6 text-violet-600" />
            <span>Riwayat Chat</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600 tabular-nums">
            {items.length} percakapan tersimpan di perangkat ini.
          </p>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Hapus semua</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari percakapan..."
            aria-label="Cari riwayat percakapan"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
          {[
            { id: 'all', label: 'Semua' },
            { id: 'direct', label: 'Chat' },
            { id: 'battle', label: 'Battle' },
            { id: 'compare', label: 'Compare' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setKind(opt.id)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                kind === opt.id ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-700">Belum ada riwayat percakapan.</p>
          <p className="mt-1 text-xs text-slate-500">
            Riwayat disimpan otomatis di perangkat ini saat kamu mengirim pesan.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-slate-50 transition-colors"
            >
              <button
                type="button"
                onClick={() => onOpenConversation(item)}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-950 truncate">
                  <MessageSquare className="h-4 w-4 text-violet-600 shrink-0" />
                  <span className="truncate">{item.title}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 tabular-nums">
                  <span className="capitalize">{item.kind}</span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize">{item.responseMode}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.messages.length} pesan</span>
                  <span aria-hidden="true">·</span>
                  <span>{new Date(item.updatedAt).toLocaleString('id-ID')}</span>
                </div>
              </button>
              <button
                type="button"
                aria-label={`Hapus percakapan ${item.title}`}
                onClick={() => handleDelete(item.id)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

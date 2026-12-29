import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, MessageSquare, RefreshCw, Search, Trophy } from 'lucide-react';
import type { LeaderboardCategory, LeaderboardEntry } from '../../shared/types';
import { formatContextWindow, formatPricePerM } from '../../shared/modelsCatalog';
import { api } from '../utils/api';

interface LeaderboardPageProps {
  onChatWithModel: (modelId: string) => void;
}

const CATEGORIES: Array<{ id: LeaderboardCategory; label: string }> = [
  { id: 'overall', label: 'Overall' },
  { id: 'coding', label: 'Coding' },
  { id: 'hard_prompts', label: 'Hard Prompts' },
  { id: 'reasoning', label: 'Reasoning' },
  { id: 'math', label: 'Math' },
  { id: 'creative', label: 'Creative' },
  { id: 'vision', label: 'Vision' },
  { id: 'instruction_following', label: 'Instruction' },
  { id: 'multi_turn', label: 'Multi-Turn' },
];

type RankedRow = LeaderboardEntry & { rank: number; score: number };

export function LeaderboardPage({ onChatWithModel }: LeaderboardPageProps) {
  const [category, setCategory] = useState<LeaderboardCategory>('overall');
  const [license, setLicense] = useState<'all' | 'Proprietary' | 'Open-Weight'>('all');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<RankedRow[]>([]);
  const [syncedAt, setSyncedAt] = useState('');
  const [source, setSource] = useState('LMArena Community & Benchmark Snapshot');
  const [totalVotes, setTotalVotes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (cat: LeaderboardCategory, lic: string, q: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getLeaderboard({
        category: cat,
        license: lic === 'all' ? undefined : lic,
        search: q || undefined,
      });
      setRows(res.entries);
      setSyncedAt(res.syncedAt);
      setSource(res.source);
      setTotalVotes(res.totalVotes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat leaderboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      load(category, license, search);
    }, 120);
    return () => clearTimeout(timer);
  }, [category, license, search]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await api.syncLeaderboard();
      await load(category, license, search);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyinkronkan snapshot.');
    } finally {
      setSyncing(false);
    }
  };

  const minScore = rows.length > 0 ? Math.min(...rows.map((r) => r.score)) - 20 : 1200;
  const maxScore = rows.length > 0 ? Math.max(...rows.map((r) => r.score)) + 10 : 1500;
  const spread = Math.max(1, maxScore - minScore);

  return (
    <div className="mx-auto max-w-6xl px-6 py-8 md:px-10 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-950">
            <Trophy className="h-6 w-6 text-violet-600" />
            <span>Leaderboard</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Peringkat model AI berdasarkan skor ELO arena, vote komunitas, dan sinkronisasi benchmark lintas kategori.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSync}
          disabled={syncing}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-xs hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Menyinkronkan…' : 'Sinkronkan Snapshot'}</span>
        </button>
      </div>

      {/* Summary metrics strip */}
      <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-3 divide-y divide-slate-100 sm:divide-y-0 sm:divide-x">
        <div className="pt-2 sm:pt-0 sm:pr-4">
          <div className="text-xs font-medium text-slate-500">Model Terperingkat</div>
          <div className="mt-1 text-2xl font-bold text-slate-950 tabular-nums">{rows.length}</div>
          <div className="mt-0.5 text-xs text-slate-400">{source}</div>
        </div>
        <div className="pt-3 sm:pt-0 sm:px-5">
          <div className="text-xs font-medium text-slate-500">Total Vote Arena</div>
          <div className="mt-1 text-2xl font-bold text-violet-600 tabular-nums">
            {totalVotes.toLocaleString('id-ID')}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">Termasuk vote langsung Battle Arena</div>
        </div>
        <div className="pt-3 sm:pt-0 sm:pl-5">
          <div className="text-xs font-medium text-slate-500">Pembaruan Snapshot</div>
          <div className="mt-1 text-lg font-bold text-slate-950 tabular-nums font-mono">
            {syncedAt ? new Date(syncedAt).toISOString().slice(0, 10) : '—'}
          </div>
          <div className="mt-0.5 text-xs text-slate-400">Anti-manipulasi aktif (K=32 ELO)</div>
        </div>
      </div>

      {/* Category tabs */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-3">
        {CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-violet-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Filter toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari model atau organisasi..."
            aria-label="Cari model di leaderboard"
            className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
          />
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
          {(['all', 'Proprietary', 'Open-Weight'] as const).map((lic) => (
            <button
              key={lic}
              type="button"
              onClick={() => setLicense(lic)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                license === lic ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {lic === 'all' ? 'Semua' : lic}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* High-density tabular leaderboard */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="px-4 py-3 w-12 text-right whitespace-nowrap">Rank</th>
                <th className="px-4 py-3 min-w-[200px] whitespace-nowrap">Model</th>
                <th className="px-4 py-3 hidden md:table-cell whitespace-nowrap">Lisensi</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Skor ELO</th>
                <th className="px-4 py-3 w-36 hidden lg:table-cell whitespace-nowrap">Distribusi</th>
                <th className="px-4 py-3 text-right hidden sm:table-cell whitespace-nowrap">95% CI</th>
                <th className="px-4 py-3 text-right hidden md:table-cell whitespace-nowrap">Win Rate</th>
                <th className="px-4 py-3 text-right hidden lg:table-cell whitespace-nowrap">Votes</th>
                <th className="px-4 py-3 text-right hidden xl:table-cell whitespace-nowrap">Konteks</th>
                <th className="px-4 py-3 text-right hidden xl:table-cell whitespace-nowrap">Harga In</th>
                <th className="px-4 py-3 text-right w-20 whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={11} className="px-4 py-3">
                      <div className="h-5 w-full animate-pulse rounded bg-slate-100" />
                    </td>
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-10 text-center text-sm text-slate-500">
                    Tidak ada model yang sesuai dengan filter.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const pct = Math.max(8, Math.min(100, ((row.score - minScore) / spread) * 100));
                  const sameOrg =
                    row.organization.toLowerCase().replace(/[^a-z0-9]/g, '') ===
                    row.provider.toLowerCase().replace(/[^a-z0-9]/g, '');
                  return (
                    <tr key={row.modelId} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-500 tabular-nums whitespace-nowrap">
                        {row.rank}
                      </td>
                      <td className="px-4 py-3 min-w-[200px]">
                        <div className="font-semibold text-slate-950 whitespace-nowrap">{row.modelName}</div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 whitespace-nowrap">
                          <span>{row.organization}</span>
                          {!sameOrg && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="capitalize">{row.provider}</span>
                            </>
                          )}
                          {row.trend !== 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                className={`inline-flex items-center gap-0.5 font-mono tabular-nums ${
                                  row.trend > 0 ? 'text-emerald-600' : 'text-rose-600'
                                }`}
                              >
                                {row.trend > 0 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
                                {Math.abs(row.trend)}
                              </span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 hidden md:table-cell text-xs text-slate-600 whitespace-nowrap">
                        {row.license}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-950 tabular-nums whitespace-nowrap">
                        {row.score}
                      </td>
                      <td className="px-4 py-3 hidden lg:table-cell">
                        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-violet-600 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-500 tabular-nums hidden sm:table-cell">
                        ±{row.ci95}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-700 tabular-nums hidden md:table-cell">
                        {row.winRate.toFixed(1)}%
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums hidden lg:table-cell">
                        {row.votes.toLocaleString('id-ID')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums hidden xl:table-cell">
                        {formatContextWindow(row.contextWindow).replace(' Context', '')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-slate-600 tabular-nums hidden xl:table-cell">
                        {formatPricePerM(row.inputPricePerM)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onChatWithModel(row.modelId)}
                          aria-label={`Chat dengan ${row.modelName}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700 cursor-pointer"
                        >
                          <MessageSquare className="h-3 w-3" />
                          <span>Chat</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

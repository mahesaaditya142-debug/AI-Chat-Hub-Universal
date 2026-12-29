import { useRef, useState } from 'react';
import { Gauge, Play, Plus, Trash2, Zap } from 'lucide-react';
import type { BenchmarkModelResult, UserSettings } from '../../shared/types';
import { ModelCombobox } from '../components/ModelCombobox';
import { SafeMarkdown } from '../components/MessageView';
import { streamSsePost } from '../utils/api';

interface BenchmarkPageProps {
  settings: UserSettings;
}

const PRESET_PROMPTS = [
  'Jelaskan cara kerja fotosintesis dalam tiga kalimat.',
  'Tulis fungsi JavaScript untuk membalik urutan kata dalam kalimat.',
  'Sebutkan lima ide usaha kecil dengan modal di bawah lima juta rupiah.',
];

export function BenchmarkPage({ settings }: BenchmarkPageProps) {
  const [modelIds, setModelIds] = useState<string[]>([
    'anthropic/claude-3.5-sonnet',
    'openai/gpt-4o',
    'google/gemini-2.5-flash',
  ]);
  const [prompt, setPrompt] = useState(PRESET_PROMPTS[0]);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<BenchmarkModelResult[]>([]);
  const [fastestId, setFastestId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const addModel = () => {
    if (modelIds.length >= 6) return;
    setModelIds((prev) => [...prev, 'deepseek/deepseek-r2']);
  };

  const removeModel = (idx: number) => {
    if (modelIds.length <= 1) return;
    setModelIds((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateModel = (idx: number, value: string) => {
    setModelIds((prev) => prev.map((m, i) => (i === idx ? value : m)));
  };

  const runBenchmark = async () => {
    if (!prompt.trim() || running) return;
    setRunning(true);
    setError(null);
    setFastestId(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamSsePost(
        '/api/benchmark/run',
        {
          prompt: prompt.trim(),
          modelIds,
          responseMode: settings.defaultResponseMode || 'fast',
        },
        (evt) => {
          if (evt.event === 'init') {
            const d = evt.data as { results: BenchmarkModelResult[] };
            setResults(d.results);
          } else if (evt.event === 'status') {
            const d = evt.data as { index: number; status: BenchmarkModelResult['status'] };
            setResults((prev) => prev.map((r, i) => (i === d.index ? { ...r, status: d.status } : r)));
          } else if (evt.event === 'ttfb') {
            const d = evt.data as { index: number; ttfbMs: number };
            setResults((prev) => prev.map((r, i) => (i === d.index ? { ...r, ttfbMs: d.ttfbMs } : r)));
          } else if (evt.event === 'delta') {
            const d = evt.data as { index: number; text: string };
            setResults((prev) =>
              prev.map((r, i) =>
                i === d.index ? { ...r, content: r.content + d.text, charCount: r.content.length + d.text.length } : r
              )
            );
          } else if (evt.event === 'modelDone') {
            const d = evt.data as { index: number; result: BenchmarkModelResult };
            setResults((prev) => prev.map((r, i) => (i === d.index ? d.result : r)));
          } else if (evt.event === 'modelError') {
            const d = evt.data as { index: number; error: string };
            setResults((prev) =>
              prev.map((r, i) => (i === d.index ? { ...r, status: 'error', error: d.error } : r))
            );
          } else if (evt.event === 'done') {
            const d = evt.data as { fastestModelId: string | null };
            setFastestId(d.fastestModelId);
          }
        },
        controller.signal
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setError(err instanceof Error ? err.message : 'Gagal menjalankan uji benchmark.');
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 md:px-10 space-y-6">
      <div>
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-950">
          <Gauge className="h-6 w-6 text-violet-600" />
          <span>Benchmark</span>
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Kirim soal yang sama ke beberapa model sekaligus, lalu lihat siapa yang paling cepat.
        </p>
      </div>

      {/* Config panel matching model-matchup-chat-hub */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="space-y-3">
          <label className="text-sm font-semibold text-slate-900">Model yang diuji</label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {modelIds.map((mId, idx) => (
              <div key={`${idx}`} className="flex items-center gap-2">
                <div className="flex-1">
                  <ModelCombobox
                    value={mId}
                    onChange={(val) => updateModel(idx, val)}
                    includeAutoRouter={false}
                    label={`Model benchmark ${idx + 1}`}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeModel(idx)}
                  disabled={modelIds.length <= 1}
                  aria-label={`Hapus model ${idx + 1}`}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
          {modelIds.length < 6 && (
            <button
              type="button"
              onClick={addModel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah model</span>
            </button>
          )}
        </div>

        <div className="space-y-2.5">
          <label htmlFor="benchmark-prompt" className="text-sm font-semibold text-slate-900">
            Soal
          </label>
          <textarea
            id="benchmark-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Tulis soal yang akan diberikan ke semua model..."
            className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-100"
          />
          <div className="flex flex-wrap gap-2">
            {PRESET_PROMPTS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setPrompt(preset)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-100 transition-colors text-left cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-xs text-rose-600">{error}</p>}

        <button
          type="button"
          onClick={runBenchmark}
          disabled={running || !prompt.trim()}
          className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-violet-700 disabled:opacity-50 transition-colors cursor-pointer"
        >
          <Play className="h-4 w-4" />
          <span>{running ? 'Menguji model…' : 'Mulai uji'}</span>
        </button>
      </section>

      {/* Results grid */}
      {results.length > 0 && (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {results.map((res, idx) => {
            const isFastest = fastestId && res.modelId === fastestId && res.status === 'done';
            return (
              <article
                key={`${res.modelId}-${idx}`}
                className={`flex flex-col rounded-xl border bg-white p-5 ${
                  isFastest ? 'border-emerald-400' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wide">
                      {res.provider}
                    </div>
                    <h3 className="truncate text-sm font-bold text-slate-950">{res.modelName}</h3>
                  </div>
                  {isFastest && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 shrink-0">
                      <Zap className="h-3.5 w-3.5" />
                      <span>Tercepat</span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 py-3 border-b border-slate-100 text-xs">
                  <div>
                    <div className="text-slate-400">TTFB</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums">
                      {res.ttfbMs ? `${(res.ttfbMs / 1000).toFixed(2)}s` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Total</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums">
                      {res.totalMs ? `${(res.totalMs / 1000).toFixed(2)}s` : res.status === 'streaming' ? '…' : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Kecepatan</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums">
                      {res.charsPerSec ? `${res.charsPerSec} c/s` : '—'}
                    </div>
                  </div>
                </div>

                <div className="mt-3 max-h-64 overflow-y-auto text-sm">
                  {res.status === 'error' ? (
                    <p className="text-xs text-rose-600">{res.error}</p>
                  ) : res.content ? (
                    <SafeMarkdown content={res.content} />
                  ) : (
                    <p className="text-xs text-slate-400">Menunggu respons…</p>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}

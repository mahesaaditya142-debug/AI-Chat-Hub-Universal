import { useRef, useState } from 'react';
import { Award, RotateCcw, Swords } from 'lucide-react';
import type { AttachmentItem, BattleVoteChoice, ChatMessage, UserSettings } from '../../shared/types';
import { ChatComposer } from '../components/ChatComposer';
import { MessageView } from '../components/MessageView';
import { api, streamSsePost } from '../utils/api';

interface BattleArenaPageProps {
  settings: UserSettings;
  onConversationSaved?: () => void;
}

interface RevealResult {
  modelA: { id: string; name: string; provider: string; eloBefore: number; eloAfter: number; delta: number };
  modelB: { id: string; name: string; provider: string; eloBefore: number; eloAfter: number; delta: number };
  vote: BattleVoteChoice;
}

export function BattleArenaPage({ settings, onConversationSaved }: BattleArenaPageProps) {
  const [battleId, setBattleId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [msgA, setMsgA] = useState<ChatMessage | null>(null);
  const [msgB, setMsgB] = useState<ChatMessage | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [voting, setVoting] = useState(false);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [reveal, setReveal] = useState<RevealResult | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const handleSend = async (payload: {
    prompt: string;
    attachments: AttachmentItem[];
    codeMode: boolean;
    webSearch: boolean;
  }) => {
    setReveal(null);
    setVoteError(null);
    setPrompt(payload.prompt || 'Lampiran multimodal');
    setStreaming(true);

    const aId = crypto.randomUUID();
    const bId = crypto.randomUUID();
    setMsgA({ id: aId, role: 'assistant', content: '', responseMode: settings.defaultResponseMode, createdAt: new Date().toISOString() });
    setMsgB({ id: bId, role: 'assistant', content: '', responseMode: settings.defaultResponseMode, createdAt: new Date().toISOString() });

    const controller = new AbortController();
    abortRef.current = controller;

    let currentBattleId = '';
    let finalA = '';
    let finalB = '';

    try {
      await streamSsePost(
        '/api/battle/stream',
        {
          prompt: payload.prompt,
          responseMode: settings.defaultResponseMode,
          attachments: payload.attachments,
          codeMode: payload.codeMode,
          webSearch: payload.webSearch,
        },
        (evt) => {
          if (evt.event === 'meta') {
            const d = evt.data as { battleId: string };
            currentBattleId = d.battleId;
            setBattleId(d.battleId);
          } else if (evt.event === 'delta') {
            const d = evt.data as { slot: 'A' | 'B'; text: string };
            if (d.slot === 'A') {
              finalA += d.text;
              setMsgA((prev) => (prev ? { ...prev, content: prev.content + d.text } : prev));
            } else {
              finalB += d.text;
              setMsgB((prev) => (prev ? { ...prev, content: prev.content + d.text } : prev));
            }
          } else if (evt.event === 'slotDone') {
            const d = evt.data as { slot: 'A' | 'B'; totalMs: number };
            if (d.slot === 'A') setMsgA((prev) => (prev ? { ...prev, latencyMs: d.totalMs } : prev));
            else setMsgB((prev) => (prev ? { ...prev, latencyMs: d.totalMs } : prev));
          } else if (evt.event === 'slotError') {
            const d = evt.data as { slot: 'A' | 'B'; error: string };
            if (d.slot === 'A') setMsgA((prev) => (prev ? { ...prev, error: d.error } : prev));
            else setMsgB((prev) => (prev ? { ...prev, error: d.error } : prev));
          }
        },
        controller.signal
      );

      if (currentBattleId) {
        await api.saveConversation({
          id: currentBattleId,
          kind: 'battle',
          title: `Battle: ${(payload.prompt || 'Lampiran').slice(0, 50)}`,
          responseMode: settings.defaultResponseMode,
          messages: [
            { id: crypto.randomUUID(), role: 'user', content: payload.prompt, createdAt: new Date().toISOString() },
            { id: aId, role: 'assistant', content: finalA, createdAt: new Date().toISOString() },
          ],
          messagesB: [{ id: bId, role: 'assistant', content: finalB, createdAt: new Date().toISOString() }],
          battleRevealed: false,
        }).catch(() => {});
        onConversationSaved?.();
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const errMsg = err instanceof Error ? err.message : 'Gagal memulai pertarungan.';
        setMsgA((prev) => (prev ? { ...prev, error: errMsg } : prev));
        setMsgB((prev) => (prev ? { ...prev, error: errMsg } : prev));
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleVote = async (vote: BattleVoteChoice) => {
    if (!battleId || voting || reveal) return;
    setVoting(true);
    setVoteError(null);
    try {
      const res = await api.voteBattle(battleId, vote);
      setReveal({ modelA: res.modelA, modelB: res.modelB, vote: res.vote });
      setMsgA((prev) => (prev ? { ...prev, modelName: res.modelA.name } : prev));
      setMsgB((prev) => (prev ? { ...prev, modelName: res.modelB.name } : prev));
    } catch (err) {
      setVoteError(err instanceof Error ? err.message : 'Vote gagal diproses.');
    } finally {
      setVoting(false);
    }
  };

  const resetBattle = () => {
    abortRef.current?.abort();
    setBattleId(null);
    setPrompt(null);
    setMsgA(null);
    setMsgB(null);
    setReveal(null);
    setVoteError(null);
    setStreaming(false);
  };

  const canVote = Boolean(battleId && !streaming && !reveal && msgA && msgB && !msgA.error && !msgB.error);

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col md:h-screen">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:px-6">
        <div className="flex items-center gap-2.5">
          <Swords className="h-5 w-5 text-violet-600" />
          <h1 className="text-base font-bold text-slate-950">Battle Arena</h1>
        </div>
        {(prompt || reveal) && (
          <button
            type="button"
            onClick={resetBattle}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Ronde Baru</span>
          </button>
        )}
      </header>

      {prompt && (
        <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-sm text-slate-800 md:px-6">
          <span className="font-semibold text-slate-500 mr-2">Soal:</span>
          <span>{prompt}</span>
        </div>
      )}

      {/* Dual Blind Arena Panels */}
      <div className="grid flex-1 grid-cols-1 divide-y divide-slate-200 overflow-hidden md:grid-cols-2 md:divide-y-0 md:divide-x">
        <section className="flex flex-col overflow-hidden bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-2.5">
            <span className="text-xs font-bold tracking-wider text-slate-600 uppercase">
              {reveal ? reveal.modelA.name : 'Model A'}
            </span>
            {reveal && (
              <span className="text-xs font-mono tabular-nums text-slate-600">
                ELO {reveal.modelA.eloAfter}{' '}
                <span className={reveal.modelA.delta >= 0 ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
                  ({reveal.modelA.delta >= 0 ? '+' : ''}
                  {reveal.modelA.delta})
                </span>
              </span>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-5">
            {msgA ? (
              <MessageView message={msgA} hideModelName={!reveal} compact />
            ) : (
              <p className="text-sm text-slate-400">
                Kirim pertanyaan di bawah untuk memulai pertarungan anonim dua model AI.
              </p>
            )}
          </div>
        </section>

        <section className="flex flex-col overflow-hidden bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-2.5">
            <span className="text-xs font-bold tracking-wider text-slate-600 uppercase">
              {reveal ? reveal.modelB.name : 'Model B'}
            </span>
            {reveal && (
              <span className="text-xs font-mono tabular-nums text-slate-600">
                ELO {reveal.modelB.eloAfter}{' '}
                <span className={reveal.modelB.delta >= 0 ? 'text-emerald-600 font-semibold' : 'text-rose-600 font-semibold'}>
                  ({reveal.modelB.delta >= 0 ? '+' : ''}
                  {reveal.modelB.delta})
                </span>
              </span>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-5">
            {msgB ? (
              <MessageView message={msgB} hideModelName={!reveal} compact />
            ) : (
              <p className="text-sm text-slate-400">
                Identitas kedua model disembunyikan sampai Anda memberikan suara pemenang.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Voting bar */}
      {(canVote || voteError || reveal) && (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 md:px-6">
          {reveal ? (
            <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
              <div className="flex items-center gap-2 font-medium text-emerald-700">
                <Award className="h-4 w-4" />
                <span>
                  Vote tercatat ({reveal.vote === 'a' ? `${reveal.modelA.name} menang` : reveal.vote === 'b' ? `${reveal.modelB.name} menang` : reveal.vote === 'tie' ? 'Seri' : 'Keduanya kurang baik'}). Rating ELO leaderboard telah diperbarui.
                </span>
              </div>
              <button
                type="button"
                onClick={resetBattle}
                className="font-semibold text-violet-700 hover:underline cursor-pointer"
              >
                Lanjut ronde berikutnya
              </button>
            </div>
          ) : (
            <div className="mx-auto max-w-4xl space-y-2">
              {voteError && <p className="text-center text-xs text-rose-600">{voteError}</p>}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button
                  type="button"
                  disabled={!canVote || voting}
                  onClick={() => handleVote('a')}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:border-violet-400 hover:bg-violet-50 disabled:opacity-40 cursor-pointer"
                >
                  A lebih baik
                </button>
                <button
                  type="button"
                  disabled={!canVote || voting}
                  onClick={() => handleVote('tie')}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  Seri
                </button>
                <button
                  type="button"
                  disabled={!canVote || voting}
                  onClick={() => handleVote('both_bad')}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
                >
                  Keduanya buruk
                </button>
                <button
                  type="button"
                  disabled={!canVote || voting}
                  onClick={() => handleVote('b')}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:border-violet-400 hover:bg-violet-50 disabled:opacity-40 cursor-pointer"
                >
                  B lebih baik
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <ChatComposer
        placeholder="Mulai pertarungan..."
        onSend={handleSend}
        streaming={streaming}
        onStop={() => abortRef.current?.abort()}
      />
    </div>
  );
}

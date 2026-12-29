import { useRef, useState } from 'react';
import { Columns2, RotateCcw } from 'lucide-react';
import type { AttachmentItem, ChatMessage, UserSettings } from '../../shared/types';
import { getModelById } from '../../shared/modelsCatalog';
import { ModelCombobox } from '../components/ModelCombobox';
import { ChatComposer } from '../components/ChatComposer';
import { MessageView } from '../components/MessageView';
import { api, streamSsePost } from '../utils/api';

interface CompareModelsPageProps {
  settings: UserSettings;
  onConversationSaved?: () => void;
}

export function CompareModelsPage({ settings, onConversationSaved }: CompareModelsPageProps) {
  const [convId, setConvId] = useState(() => crypto.randomUUID());
  const [modelAId, setModelAId] = useState('anthropic/claude-3.5-sonnet');
  const [modelBId, setModelBId] = useState('openai/gpt-4o');
  const [messagesA, setMessagesA] = useState<ChatMessage[]>([]);
  const [messagesB, setMessagesB] = useState<ChatMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const handleSend = async (payload: {
    prompt: string;
    attachments: AttachmentItem[];
    codeMode: boolean;
    webSearch: boolean;
  }) => {
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: payload.prompt || 'Lampiran terkirim',
      attachments: payload.attachments.map(({ base64: _b, ...rest }) => rest),
      createdAt: new Date().toISOString(),
    };
    const mA = getModelById(modelAId);
    const mB = getModelById(modelBId);
    const aId = crypto.randomUUID();
    const bId = crypto.randomUUID();

    const startA: ChatMessage[] = [
      ...messagesA,
      userMsg,
      { id: aId, role: 'assistant', content: '', modelId: mA.id, modelName: mA.name, responseMode: settings.defaultResponseMode, createdAt: new Date().toISOString() },
    ];
    const startB: ChatMessage[] = [
      ...messagesB,
      userMsg,
      { id: bId, role: 'assistant', content: '', modelId: mB.id, modelName: mB.name, responseMode: settings.defaultResponseMode, createdAt: new Date().toISOString() },
    ];
    setMessagesA(startA);
    setMessagesB(startB);
    setStreaming(true);

    const historyA = messagesA.slice(-8).map((m) => ({ role: m.role === 'user' ? ('user' as const) : ('assistant' as const), content: m.content }));
    const historyB = messagesB.slice(-8).map((m) => ({ role: m.role === 'user' ? ('user' as const) : ('assistant' as const), content: m.content }));

    const controller = new AbortController();
    abortRef.current = controller;

    let latestA = startA;
    let latestB = startB;

    try {
      await streamSsePost(
        '/api/compare/stream',
        {
          prompt: payload.prompt,
          modelAId,
          modelBId,
          responseMode: settings.defaultResponseMode,
          historyA,
          historyB,
          attachments: payload.attachments,
          codeMode: payload.codeMode,
          webSearch: payload.webSearch,
        },
        (evt) => {
          if (evt.event === 'meta') {
            const d = evt.data as {
              slotA: { modelId: string; modelName: string; redirectedFrom?: string };
              slotB: { modelId: string; modelName: string; redirectedFrom?: string };
            };
            setMessagesA((prev) => {
              latestA = prev.map((m) => (m.id === aId ? { ...m, modelId: d.slotA.modelId, modelName: d.slotA.modelName, redirectedFrom: d.slotA.redirectedFrom } : m));
              return latestA;
            });
            setMessagesB((prev) => {
              latestB = prev.map((m) => (m.id === bId ? { ...m, modelId: d.slotB.modelId, modelName: d.slotB.modelName, redirectedFrom: d.slotB.redirectedFrom } : m));
              return latestB;
            });
          } else if (evt.event === 'delta') {
            const d = evt.data as { slot: 'A' | 'B'; text: string };
            if (d.slot === 'A') {
              setMessagesA((prev) => {
                latestA = prev.map((m) => (m.id === aId ? { ...m, content: m.content + d.text } : m));
                return latestA;
              });
            } else {
              setMessagesB((prev) => {
                latestB = prev.map((m) => (m.id === bId ? { ...m, content: m.content + d.text } : m));
                return latestB;
              });
            }
          } else if (evt.event === 'slotDone') {
            const d = evt.data as { slot: 'A' | 'B'; totalMs: number; ttfbMs: number; tokensApprox: number };
            if (d.slot === 'A') {
              setMessagesA((prev) => {
                latestA = prev.map((m) => (m.id === aId ? { ...m, latencyMs: d.totalMs, ttfbMs: d.ttfbMs, tokensApprox: d.tokensApprox } : m));
                return latestA;
              });
            } else {
              setMessagesB((prev) => {
                latestB = prev.map((m) => (m.id === bId ? { ...m, latencyMs: d.totalMs, ttfbMs: d.ttfbMs, tokensApprox: d.tokensApprox } : m));
                return latestB;
              });
            }
          } else if (evt.event === 'slotError') {
            const d = evt.data as { slot: 'A' | 'B'; error: string };
            if (d.slot === 'A') {
              setMessagesA((prev) => {
                latestA = prev.map((m) => (m.id === aId ? { ...m, error: d.error } : m));
                return latestA;
              });
            } else {
              setMessagesB((prev) => {
                latestB = prev.map((m) => (m.id === bId ? { ...m, error: d.error } : m));
                return latestB;
              });
            }
          }
        },
        controller.signal
      );

      await api.saveConversation({
        id: convId,
        kind: 'compare',
        title: `Compare: ${(payload.prompt || 'Lampiran').slice(0, 50)}`,
        modelId: modelAId,
        modelBId,
        responseMode: settings.defaultResponseMode,
        messages: latestA,
        messagesB: latestB,
      }).catch(() => {});
      onConversationSaved?.();
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : 'Gagal membandingkan model.';
        setMessagesA((prev) => prev.map((m) => (m.id === aId ? { ...m, error: msg } : m)));
        setMessagesB((prev) => prev.map((m) => (m.id === bId ? { ...m, error: msg } : m)));
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const reset = () => {
    abortRef.current?.abort();
    setConvId(crypto.randomUUID());
    setMessagesA([]);
    setMessagesB([]);
    setStreaming(false);
  };

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col md:h-screen">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:px-6">
        <div className="flex items-center gap-2.5">
          <Columns2 className="h-5 w-5 text-violet-600" />
          <h1 className="text-base font-bold text-slate-950">Compare Models</h1>
        </div>
        {(messagesA.length > 0 || messagesB.length > 0) && (
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Bersihkan</span>
          </button>
        )}
      </header>

      <div className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-white px-4 py-2.5 md:grid-cols-2 md:px-6">
        <ModelCombobox value={modelAId} onChange={setModelAId} label="Pilih model 1" />
        <ModelCombobox value={modelBId} onChange={setModelBId} label="Pilih model 2" />
      </div>

      <div className="grid flex-1 grid-cols-1 divide-y divide-slate-200 overflow-hidden md:grid-cols-2 md:divide-y-0 md:divide-x">
        <div className="overflow-y-auto bg-white p-5 space-y-5">
          {messagesA.length === 0 ? (
            <p className="text-sm text-slate-400">Respons dari {getModelById(modelAId).name} akan tampil di sini.</p>
          ) : (
            messagesA.map((m) => <MessageView key={m.id} message={m} compact />)
          )}
        </div>
        <div className="overflow-y-auto bg-white p-5 space-y-5">
          {messagesB.length === 0 ? (
            <p className="text-sm text-slate-400">Respons dari {getModelById(modelBId).name} akan tampil di sini.</p>
          ) : (
            messagesB.map((m) => <MessageView key={m.id} message={m} compact />)
          )}
        </div>
      </div>

      <ChatComposer
        placeholder="Kirim pesan ke kedua model..."
        onSend={handleSend}
        streaming={streaming}
        onStop={() => abortRef.current?.abort()}
      />
    </div>
  );
}

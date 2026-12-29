import { useEffect, useRef, useState } from 'react';
import { Bot, MessageSquare, RotateCcw } from 'lucide-react';
import type { AttachmentItem, ChatMessage, ConversationRecord, ResponseMode, UserSettings } from '../../shared/types';
import { getModelById, resolveEffectiveMode } from '../../shared/modelsCatalog';
import { ModelCombobox } from '../components/ModelCombobox';
import { ChatComposer } from '../components/ChatComposer';
import { MessageView } from '../components/MessageView';
import { api, streamSsePost } from '../utils/api';

interface DirectChatPageProps {
  settings: UserSettings;
  initialModelId?: string;
  loadedConversation?: ConversationRecord | null;
  onConversationSaved?: () => void;
}

const MODE_OPTIONS: Array<{ value: ResponseMode; label: string }> = [
  { value: 'fast', label: 'Fast' },
  { value: 'reasoning', label: 'Reasoning' },
  { value: 'thinking', label: 'Thinking' },
];

export function DirectChatPage({
  settings,
  initialModelId,
  loadedConversation,
  onConversationSaved,
}: DirectChatPageProps) {
  const [convId, setConvId] = useState<string>(() => loadedConversation?.id || crypto.randomUUID());
  const [modelId, setModelId] = useState<string>(
    loadedConversation?.modelId || initialModelId || settings.defaultModelId || 'openrouter/auto'
  );
  const [mode, setMode] = useState<ResponseMode>(
    loadedConversation?.responseMode || settings.defaultResponseMode || 'fast'
  );
  const [messages, setMessages] = useState<ChatMessage[]>(loadedConversation?.messages ?? []);
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (loadedConversation) {
      setConvId(loadedConversation.id);
      setModelId(loadedConversation.modelId || settings.defaultModelId || 'openrouter/auto');
      setMode(loadedConversation.responseMode || 'fast');
      setMessages(loadedConversation.messages || []);
    }
  }, [loadedConversation, settings.defaultModelId]);

  useEffect(() => {
    if (initialModelId && !loadedConversation) {
      setModelId(initialModelId);
    }
  }, [initialModelId, loadedConversation]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const currentModel = getModelById(modelId);
  const effectiveMode = resolveEffectiveMode(currentModel, mode);
  const modeLocked = Boolean(currentModel.lockedMode);

  const persist = async (nextMessages: ChatMessage[], targetModelId: string, targetMode: ResponseMode) => {
    const title =
      nextMessages.find((m) => m.role === 'user')?.content.slice(0, 64) || 'Percakapan Baru';
    try {
      await api.saveConversation({
        id: convId,
        kind: 'direct',
        title,
        modelId: targetModelId,
        responseMode: targetMode,
        messages: nextMessages,
      });
      onConversationSaved?.();
    } catch {
      // ignore background save failure
    }
  };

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
      codeMode: payload.codeMode,
      webSearch: payload.webSearch,
      createdAt: new Date().toISOString(),
    };
    const assistantId = crypto.randomUUID();
    const placeholderAssistant: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      modelId: currentModel.id,
      modelName: currentModel.name,
      responseMode: effectiveMode,
      createdAt: new Date().toISOString(),
    };

    const nextBase = [...messages, userMsg, placeholderAssistant];
    setMessages(nextBase);
    setStreaming(true);

    const history = messages.slice(-10).map((m) => ({
      role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
      content: m.content,
    }));

    const controller = new AbortController();
    abortRef.current = controller;

    let finalMessages = nextBase;

    try {
      await streamSsePost(
        '/api/chat/stream',
        {
          prompt: payload.prompt,
          modelId,
          responseMode: mode,
          history,
          attachments: payload.attachments,
          codeMode: payload.codeMode,
          webSearch: payload.webSearch,
          customInstructions: settings.customInstructions,
        },
        (evt) => {
          setMessages((prev) => {
            const updated = prev.map((msg) => {
              if (msg.id !== assistantId) return msg;
              if (evt.event === 'meta') {
                const d = evt.data as {
                  modelId: string;
                  modelName: string;
                  effectiveMode: ResponseMode;
                  redirectedFrom?: string;
                };
                return {
                  ...msg,
                  modelId: d.modelId,
                  modelName: d.modelName,
                  responseMode: d.effectiveMode,
                  redirectedFrom: d.redirectedFrom,
                };
              }
              if (evt.event === 'delta') {
                const d = evt.data as { text: string };
                return { ...msg, content: msg.content + d.text };
              }
              if (evt.event === 'citations') {
                const d = evt.data as { citations: ChatMessage['citations'] };
                return { ...msg, citations: d.citations };
              }
              if (evt.event === 'done') {
                const d = evt.data as {
                  totalMs: number;
                  ttfbMs: number;
                  tokensApprox: number;
                  effectiveMode: ResponseMode;
                  citations?: ChatMessage['citations'];
                };
                return {
                  ...msg,
                  latencyMs: d.totalMs,
                  ttfbMs: d.ttfbMs,
                  tokensApprox: d.tokensApprox,
                  responseMode: d.effectiveMode,
                  citations: d.citations ?? msg.citations,
                };
              }
              if (evt.event === 'error') {
                const d = evt.data as { error: string };
                return { ...msg, error: d.error };
              }
              return msg;
            });
            finalMessages = updated;
            return updated;
          });
        },
        controller.signal
      );
      await persist(finalMessages, modelId, effectiveMode);
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        const msgText = err instanceof Error ? err.message : 'Gagal menghubungi server.';
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, error: msgText } : m))
        );
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const resetChat = () => {
    abortRef.current?.abort();
    setConvId(crypto.randomUUID());
    setMessages([]);
    setStreaming(false);
  };

  return (
    <div className="flex h-[calc(100vh-3.5rem)] flex-col md:h-screen">
      {/* Header matching model-matchup-chat-hub */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 md:px-6">
        <div className="flex items-center gap-2.5 min-w-0">
          <MessageSquare className="h-5 w-5 text-violet-600 shrink-0" />
          <h1 className="text-base font-bold text-slate-950 whitespace-nowrap">Direct Chat</h1>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={resetChat}
              className="ml-2 inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Baru</span>
            </button>
          )}
        </div>

        <div
          role="radiogroup"
          aria-label="Mode respons"
          className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
        >
          {MODE_OPTIONS.map((opt) => {
            const active = effectiveMode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={modeLocked && opt.value !== effectiveMode}
                onClick={() => setMode(opt.value)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  active
                    ? 'bg-white text-slate-950 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="w-full sm:w-64">
          <ModelCombobox value={modelId} onChange={setModelId} label="Pilih model chat" />
        </div>
      </header>

      {currentModel.deprecatedNotice && (
        <div className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">
          {currentModel.deprecatedNotice}
        </div>
      )}

      {/* Messages area */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6 md:px-6">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
            <Bot className="h-12 w-12 stroke-[1.5] text-slate-300" />
            <p className="mt-3 text-sm font-medium text-slate-500">Pilih model dan mulai percakapan</p>
            <p className="mt-1 text-xs text-slate-400">
              Mode aktif: <strong className="capitalize text-slate-600">{effectiveMode}</strong> ·{' '}
              {currentModel.name}
            </p>
          </div>
        ) : (
          <div className="mx-auto max-w-4xl space-y-6">
            {messages.map((m) => (
              <MessageView key={m.id} message={m} />
            ))}
          </div>
        )}
      </div>

      <ChatComposer
        placeholder="Ketik pesan..."
        onSend={handleSend}
        streaming={streaming}
        onStop={() => abortRef.current?.abort()}
      />
    </div>
  );
}

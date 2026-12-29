import { useState, type ReactNode } from 'react';
import { Brain, Check, ChevronDown, ChevronRight, Copy, ExternalLink, Volume2 } from 'lucide-react';
import type { ChatMessage } from '../../shared/types';
import { splitThinkingBlock } from '../../shared/personas';
import { api } from '../utils/api';

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.85em] text-slate-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="my-3 overflow-hidden rounded-lg border border-slate-200 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[11px] text-slate-400">
        <span className="font-mono">{lang || 'code'}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Disalin' : 'Salin'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function SafeMarkdown({ content }: { content: string }) {
  const segments = content.split(/```(\w*)\n([\s\S]*?)```/g);
  const nodes: ReactNode[] = [];

  for (let i = 0; i < segments.length; i += 3) {
    const prose = segments[i];
    if (prose) {
      const blocks = prose.split(/\n{2,}/);
      blocks.forEach((block, bi) => {
        const trimmed = block.trim();
        if (!trimmed) return;
        const lines = trimmed.split('\n');
        if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
          nodes.push(
            <ul key={`${i}-${bi}`} className="my-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-slate-800">
              {lines.map((l, li) => (
                <li key={li}>{renderInline(l.replace(/^\s*[-*]\s+/, ''))}</li>
              ))}
            </ul>
          );
        } else if (lines.every((l) => /^\s*\d+\.\s+/.test(l))) {
          nodes.push(
            <ol key={`${i}-${bi}`} className="my-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-slate-800">
              {lines.map((l, li) => (
                <li key={li}>{renderInline(l.replace(/^\s*\d+\.\s+/, ''))}</li>
              ))}
            </ol>
          );
        } else if (trimmed.startsWith('### ')) {
          nodes.push(
            <h4 key={`${i}-${bi}`} className="mt-3 mb-1 text-sm font-semibold text-slate-900">
              {renderInline(trimmed.slice(4))}
            </h4>
          );
        } else if (trimmed.startsWith('## ')) {
          nodes.push(
            <h3 key={`${i}-${bi}`} className="mt-4 mb-1.5 text-base font-semibold text-slate-900">
              {renderInline(trimmed.slice(3))}
            </h3>
          );
        } else {
          nodes.push(
            <p key={`${i}-${bi}`} className="my-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {renderInline(trimmed)}
            </p>
          );
        }
      });
    }
    if (i + 2 < segments.length) {
      nodes.push(<CodeBlock key={`code-${i}`} lang={segments[i + 1]} code={segments[i + 2]} />);
    }
  }

  return <div className="space-y-0.5">{nodes}</div>;
}

export function MessageView({
  message,
  hideModelName = false,
  compact = false,
}: {
  message: ChatMessage;
  hideModelName?: boolean;
  compact?: boolean;
}) {
  const [thinkOpen, setThinkOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);

  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div
          className={`max-w-[85%] rounded-2xl rounded-br-sm bg-violet-600 px-4 py-2.5 text-sm leading-relaxed text-white ${
            compact ? 'text-[13px]' : ''
          }`}
        >
          <p className="whitespace-pre-wrap">{message.content}</p>
          {message.attachments && message.attachments.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-violet-100">
              {message.attachments.map((att) => (
                <span key={att.id}>Lampiran: {att.name}</span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  const parsed = splitThinkingBlock(message.content || '');
  const thinkingText = message.thinking || parsed.thinking;
  const visibleContent = parsed.content || (thinkingText ? '' : message.content);

  const handleCopy = async () => {
    await navigator.clipboard?.writeText(visibleContent || message.content).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleSpeak = async () => {
    if (ttsLoading || !visibleContent) return;
    setTtsLoading(true);
    setTtsError(null);
    try {
      const res = await api.synthesizeSpeech(visibleContent);
      const audio = new Audio(`data:${res.mimeType};base64,${res.base64}`);
      await audio.play();
    } catch (err) {
      setTtsError(err instanceof Error ? err.message : 'Gagal memutar suara.');
    } finally {
      setTtsLoading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
        {!hideModelName && message.modelName && (
          <span className="font-semibold text-slate-900">{message.modelName}</span>
        )}
        {message.responseMode && (
          <>
            {!hideModelName && message.modelName && <span aria-hidden="true">·</span>}
            <span className="capitalize">{message.responseMode}</span>
          </>
        )}
        {message.latencyMs ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-mono">{(message.latencyMs / 1000).toFixed(2)}s</span>
          </>
        ) : null}
        {message.tokensApprox ? (
          <>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-mono">~{message.tokensApprox} tok</span>
          </>
        ) : null}
      </div>

      {message.redirectedFrom && (
        <p className="text-xs text-amber-700">
          Model <strong>{message.redirectedFrom}</strong> dihentikan; dialihkan otomatis ke{' '}
          <strong>{message.modelName}</strong>.
        </p>
      )}

      {message.error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
          {message.error}
        </div>
      ) : (
        <div className="space-y-2">
          {thinkingText && (
            <div className="rounded-lg border border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setThinkOpen((o) => !o)}
                className="flex w-full items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
              >
                <Brain className="h-3.5 w-3.5 text-violet-600" />
                <span>Proses Berpikir</span>
                {thinkOpen ? (
                  <ChevronDown className="ml-auto h-3.5 w-3.5 text-slate-400" />
                ) : (
                  <ChevronRight className="ml-auto h-3.5 w-3.5 text-slate-400" />
                )}
              </button>
              {thinkOpen && (
                <div className="border-t border-slate-200 px-3 py-2.5 text-xs leading-relaxed text-slate-600 whitespace-pre-wrap">
                  {thinkingText}
                </div>
              )}
            </div>
          )}

          {visibleContent ? (
            <SafeMarkdown content={visibleContent} />
          ) : (
            <p className="text-sm text-slate-400">Sedang menyusun jawaban…</p>
          )}

          {message.citations && message.citations.length > 0 && (
            <div className="pt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600">
              <span className="font-medium text-slate-500">Sumber:</span>
              {message.citations.map((c, idx) => (
                <a
                  key={`${c.url}-${idx}`}
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-violet-700 hover:underline"
                >
                  <span className="max-w-[180px] truncate">{c.title || c.url}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              ))}
            </div>
          )}

          {visibleContent && (
            <div className="flex items-center gap-2 pt-0.5 text-xs text-slate-400">
              <button
                type="button"
                onClick={handleCopy}
                aria-label="Salin jawaban"
                className="inline-flex items-center gap-1 rounded px-1.5 py-1 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Disalin' : 'Salin'}</span>
              </button>
              <button
                type="button"
                onClick={handleSpeak}
                disabled={ttsLoading}
                aria-label="Bacakan jawaban"
                className="inline-flex items-center gap-1 rounded px-1.5 py-1 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>{ttsLoading ? 'Memuat audio…' : 'Suara'}</span>
              </button>
              {ttsError && <span className="text-rose-600">{ttsError}</span>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

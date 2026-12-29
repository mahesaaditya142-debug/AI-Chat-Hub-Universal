import { useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { Code2, Globe, Image as ImageIcon, Mic, Paperclip, Send, Square, Video, X } from 'lucide-react';
import type { AttachmentItem } from '../../shared/types';
import { api } from '../utils/api';

interface ChatComposerProps {
  placeholder: string;
  onSend: (payload: {
    prompt: string;
    attachments: AttachmentItem[];
    codeMode: boolean;
    webSearch: boolean;
  }) => void;
  disabled?: boolean;
  streaming?: boolean;
  onStop?: () => void;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Gagal membaca file'));
    reader.readAsDataURL(file);
  });
}

export function ChatComposer({ placeholder, onSend, disabled, streaming, onStop }: ChatComposerProps) {
  const [text, setText] = useState('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [codeMode, setCodeMode] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const handleFiles = async (e: ChangeEvent<HTMLInputElement>, kind: AttachmentItem['kind']) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    const added: AttachmentItem[] = [];
    for (const f of files.slice(0, 3)) {
      if (f.size > 10 * 1024 * 1024) {
        setNotice(`"${f.name}" melebihi batas 10 MB.`);
        continue;
      }
      try {
        const base64 = await readAsDataUrl(f);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: f.name,
          mimeType: f.type || 'application/octet-stream',
          size: f.size,
          kind,
          base64,
        });
      } catch {
        setNotice(`Gagal memuat "${f.name}".`);
      }
    }
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added].slice(0, 5));
      setNotice(null);
    }
  };

  const handleMicToggle = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      audioInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) chunksRef.current.push(evt.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        setTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          const res = await api.transcribeAudio(base64, blob.type || 'audio/webm');
          if (res.text) {
            setText((prev) => (prev ? `${prev} ${res.text}` : res.text));
          }
          setNotice(null);
        } catch (err) {
          setNotice(err instanceof Error ? err.message : 'Transkripsi audio gagal.');
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      audioInputRef.current?.click();
    }
  };

  const canSend = (text.trim().length > 0 || attachments.length > 0) && !disabled && !streaming;

  const submit = () => {
    if (!canSend) return;
    onSend({
      prompt: text.trim(),
      attachments,
      codeMode,
      webSearch,
    });
    setText('');
    setAttachments([]);
    setNotice(null);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="border-t border-slate-200 bg-white px-4 py-3 md:px-6">
      <div className="mx-auto max-w-4xl">
        {(attachments.length > 0 || codeMode || webSearch || notice || transcribing || recording) && (
          <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
            {codeMode && (
              <span className="font-medium text-violet-700">Mode kode aktif</span>
            )}
            {webSearch && (
              <span className="font-medium text-blue-700">Pencarian web aktif</span>
            )}
            {recording && <span className="font-medium text-rose-600">Merekam audio… klik ikon mikrofon untuk selesai</span>}
            {transcribing && <span className="text-slate-500">Mentranskripsikan audio…</span>}
            {notice && <span className="text-amber-700">{notice}</span>}
            {attachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700"
              >
                <span className="max-w-[160px] truncate">{att.name}</span>
                <button
                  type="button"
                  aria-label={`Hapus lampiran ${att.name}`}
                  onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-xs focus-within:border-violet-400 focus-within:ring-2 focus-within:ring-violet-100 transition-all">
          <div className="flex items-center gap-0.5 pb-0.5 pr-1 border-r border-slate-100">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.md,.csv,.json"
              className="hidden"
              onChange={(e) => handleFiles(e, 'file')}
            />
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handleFiles(e, 'image')}
            />
            <input
              ref={videoInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => handleFiles(e, 'video')}
            />
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => handleFiles(e, 'audio')}
            />

            <button
              type="button"
              disabled={disabled}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Lampirkan file"
              title="Lampirkan file"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => imageInputRef.current?.click()}
              aria-label="Lampirkan gambar"
              title="Lampirkan gambar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
            >
              <ImageIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setCodeMode((v) => !v)}
              aria-label="Mode kode"
              aria-pressed={codeMode}
              title="Mode kode"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-40 cursor-pointer ${
                codeMode ? 'bg-violet-100 text-violet-700' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Code2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setWebSearch((v) => !v)}
              aria-label="Pencarian web"
              aria-pressed={webSearch}
              title="Pencarian web"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-40 cursor-pointer ${
                webSearch ? 'bg-blue-100 text-blue-700' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Globe className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => videoInputRef.current?.click()}
              aria-label="Lampirkan video"
              title="Lampirkan video"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40 cursor-pointer"
            >
              <Video className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={disabled || transcribing}
              onClick={handleMicToggle}
              aria-label="Lampirkan audio"
              title="Rekam atau lampirkan audio"
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:opacity-40 cursor-pointer ${
                recording ? 'bg-rose-100 text-rose-600' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Mic className="h-4 w-4" />
            </button>
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            rows={1}
            placeholder={placeholder}
            aria-label={placeholder}
            className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent py-1.5 px-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
          />

          {streaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Hentikan respons"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              aria-label="Kirim"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-600 text-white hover:bg-violet-700 disabled:bg-violet-200 disabled:text-white disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

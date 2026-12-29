import { GoogleGenAI } from '@google/genai';
import type { AttachmentItem, CitationItem, ModelCatalogItem, ResponseMode } from '../shared/types';
import { buildSystemInstruction } from '../shared/personas';

// Shared Gemini client using server-side GEMINI_API_KEY
export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
    retryOptions: {
      attempts: 1,
    },
  },
});

// Dedicated v1beta client for audio transcription and TTS (gemini-3.5-transcribe / gemini-3.8-flash-lite-tts)
export const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
    retryOptions: {
      attempts: 1,
    },
  },
});

export interface StreamCallbacks {
  onDelta: (text: string) => void;
  onCitations?: (citations: CitationItem[]) => void;
  onFirstToken?: (ttfbMs: number) => void;
}

export interface StreamResult {
  fullText: string;
  effectiveMode: ResponseMode;
  ttfbMs: number;
  totalMs: number;
  citations: CitationItem[];
}

export interface HistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

function buildMultimodalInput(
  prompt: string,
  history: HistoryTurn[],
  attachments: AttachmentItem[]
): string | Array<Record<string, unknown>> {
  const hasAttachments = attachments.some((a) => Boolean(a.base64));
  const hasHistory = history.length > 0;

  if (!hasAttachments && !hasHistory) {
    return prompt;
  }

  const userContent: Array<Record<string, unknown>> = [];
  for (const att of attachments) {
    if (!att.base64) continue;
    const cleanData = att.base64.includes(',') ? att.base64.split(',')[1] : att.base64;
    if (att.kind === 'image') {
      userContent.push({ type: 'image', mime_type: att.mimeType || 'image/png', data: cleanData });
    } else if (att.kind === 'audio') {
      userContent.push({ type: 'audio', mime_type: att.mimeType || 'audio/mp3', data: cleanData });
    } else if (att.kind === 'video') {
      userContent.push({ type: 'video', mime_type: att.mimeType || 'video/mp4', data: cleanData });
    } else {
      userContent.push({ type: 'document', mime_type: att.mimeType || 'application/pdf', data: cleanData });
    }
  }
  userContent.push({ type: 'text', text: prompt });

  if (!hasHistory) {
    return userContent;
  }

  const turns: Array<Record<string, unknown>> = [];
  for (const h of history.slice(-12)) {
    if (h.role === 'user') {
      turns.push({ type: 'user_input', content: [{ type: 'text', text: h.content }] });
    } else {
      turns.push({ type: 'model_output', content: [{ type: 'text', text: h.content }] });
    }
  }
  turns.push({ type: 'user_input', content: userContent });
  return turns;
}

export async function streamModelResponse(
  params: {
    model: ModelCatalogItem;
    prompt: string;
    requestedMode: ResponseMode;
    customInstructions?: string;
    history?: HistoryTurn[];
    attachments?: AttachmentItem[];
    codeMode?: boolean;
    webSearch?: boolean;
  },
  callbacks: StreamCallbacks
): Promise<StreamResult> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi di server. Periksa panel Settings > Secrets untuk mengaktifkan respons AI.'
    );
  }

  const { systemInstruction, effectiveMode, thinkingLevel } = buildSystemInstruction({
    model: params.model,
    requestedMode: params.requestedMode,
    customInstructions: params.customInstructions,
    codeMode: params.codeMode,
    webSearch: params.webSearch,
  });

  const input = buildMultimodalInput(
    params.prompt,
    params.history ?? [],
    params.attachments ?? []
  );

  const startedAt = Date.now();
  let ttfbMs = 0;
  let fullText = '';
  const citations: CitationItem[] = [];
  const seenUrls = new Set<string>();

  const requestPayload: Record<string, unknown> = {
    model: 'gemini-helium',
    input,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: thinkingLevel,
    },
    stream: true,
    store: false,
  };

  if (params.webSearch) {
    requestPayload.tools = [{ type: 'google_search' }];
  }

  const stream = (await ai.interactions.create(
    requestPayload as unknown as Parameters<typeof ai.interactions.create>[0]
  )) as AsyncIterable<{
    event_type?: string;
    delta?: { type?: string; text?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> };
    interaction?: {
      steps?: Array<{
        type?: string;
        content?: Array<{
          type?: string;
          annotations?: Array<{ type?: string; url?: string; title?: string }>;
        }>;
      }>;
    };
  }>;

  for await (const event of stream) {
    if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
      if (ttfbMs === 0) {
        ttfbMs = Date.now() - startedAt;
        callbacks.onFirstToken?.(ttfbMs);
      }
      fullText += event.delta.text;
      callbacks.onDelta(event.delta.text);
    }
    if (event.event_type === 'interaction.completed' && event.interaction?.steps) {
      for (const step of event.interaction.steps) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                  seenUrls.add(ann.url);
                  citations.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }
    }
  }

  if (citations.length > 0) {
    callbacks.onCitations?.(citations);
  }

  const totalMs = Date.now() - startedAt;
  if (ttfbMs === 0) ttfbMs = totalMs;

  return {
    fullText,
    effectiveMode,
    ttfbMs,
    totalMs,
    citations,
  };
}

export async function generateAudioTranscription(base64Audio: string, mimeType: string): Promise<string> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di server.');
  }
  const cleanData = base64Audio.includes(',') ? base64Audio.split(',')[1] : base64Audio;
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: cleanData,
        mime_type: mimeType || 'audio/webm',
      },
      {
        type: 'text',
        text: 'Transkripsikan audio ini secara akurat sesuai bahasa yang diucapkan.',
      },
    ],
    store: false,
  });
  return interaction.output_text?.trim() ?? '';
}

export async function generateSpeechWavBase64(text: string): Promise<{ base64: string; mimeType: string }> {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY belum dikonfigurasi di server.');
  }
  const truncated = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim().slice(0, 1200);
  if (!truncated) {
    throw new Error('Teks kosong untuk diubah menjadi suara.');
  }
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: truncated,
        annotations: [
          {
            type: 'speech_metadata',
            style: 'Clear, natural, articulate assistant voice',
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: 'id-ID',
          voice: 'Kore',
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('Model TTS tidak mengembalikan data audio.');
  }
  return {
    base64: audio.data,
    mimeType: audio.mime_type || 'audio/wav',
  };
}

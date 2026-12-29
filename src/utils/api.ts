import type {
  AccountState,
  AuthUser,
  BattleVoteChoice,
  ConversationRecord,
  LeaderboardCategory,
  LeaderboardEntry,
  ModelCatalogItem,
  ModelCatalogStats,
  ModelNotification,
  UserSettings,
} from '../../shared/types';

// In-memory auth session token (never stored in localStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

// Persistent non-auth device workspace ID for Guest Mode continuity
const GUEST_KEY = 'ach_guest_device_id';
export function getGuestId(): string {
  try {
    let existing = window.localStorage.getItem(GUEST_KEY);
    if (!existing) {
      existing = `dev-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      window.localStorage.setItem(GUEST_KEY, existing);
    }
    return existing;
  } catch {
    return 'default-device';
  }
}

export function buildHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Guest-Id': getGuestId(),
    ...extra,
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  return headers;
}

export async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: buildHeaders({
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request gagal (${res.status})`);
  }
  return data as T;
}

export interface SseEvent {
  event: string;
  data: unknown;
}

export async function streamSsePost(
  url: string,
  body: unknown,
  onEvent: (evt: SseEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: buildHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error((errBody as { error?: string }).error || `Streaming gagal (${res.status})`);
  }

  const reader = res.body?.getReader();
  if (!reader) throw new Error('Stream tidak tersedia.');

  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIndex = buffer.indexOf('\n\n');
    while (sepIndex !== -1) {
      const chunk = buffer.slice(0, sepIndex);
      buffer = buffer.slice(sepIndex + 2);
      const lines = chunk.split('\n');
      let eventName = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (dataStr) {
        try {
          onEvent({ event: eventName, data: JSON.parse(dataStr) });
        } catch {
          // ignore malformed partial frame
        }
      }
      sepIndex = buffer.indexOf('\n\n');
    }
  }
}

// Convenience typed endpoints
export const api = {
  getMe: () => apiJson<AccountState>('/api/auth/me'),
  register: (payload: { email: string; password: string; name?: string }) =>
    apiJson<{ token: string; user: AuthUser; migratedConversations: number }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ ...payload, guestId: getGuestId() }),
    }),
  login: (payload: { email: string; password: string }) =>
    apiJson<{ token: string; user: AuthUser; migratedConversations: number }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ ...payload, guestId: getGuestId() }),
    }),
  logout: () => apiJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getSettings: () => apiJson<UserSettings>('/api/settings'),
  saveSettings: (settings: Partial<UserSettings>) =>
    apiJson<UserSettings>('/api/settings', { method: 'PUT', body: JSON.stringify(settings) }),

  getHistory: (params?: { search?: string; kind?: string }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.kind) q.set('kind', params.kind);
    return apiJson<{ items: ConversationRecord[] }>(`/api/history?${q.toString()}`);
  },
  saveConversation: (conv: Partial<ConversationRecord>) =>
    apiJson<ConversationRecord>('/api/history', { method: 'POST', body: JSON.stringify(conv) }),
  deleteConversation: (id: string) =>
    apiJson<{ ok: boolean }>(`/api/history/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  clearHistory: () => apiJson<{ ok: boolean }>('/api/history', { method: 'DELETE' }),

  getModels: (params: Record<string, string | number>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) q.set(k, String(v));
    return apiJson<{ items: ModelCatalogItem[]; total: number; stats: ModelCatalogStats }>(
      `/api/models?${q.toString()}`
    );
  },
  getModelNotifications: () =>
    apiJson<{ notifications: ModelNotification[]; unreadCount: number }>('/api/models/notifications'),

  getLeaderboard: (params: { category: LeaderboardCategory; search?: string; license?: string; provider?: string }) => {
    const q = new URLSearchParams({ category: params.category });
    if (params.search) q.set('search', params.search);
    if (params.license) q.set('license', params.license);
    if (params.provider) q.set('provider', params.provider);
    return apiJson<{
      category: LeaderboardCategory;
      syncedAt: string;
      source: string;
      totalModelsRanked: number;
      totalVotes: number;
      entries: Array<LeaderboardEntry & { rank: number; score: number }>;
    }>(`/api/leaderboard?${q.toString()}`);
  },
  syncLeaderboard: () =>
    apiJson<{ ok: boolean; syncedAt: string; totalRanked: number }>('/api/leaderboard/sync', {
      method: 'POST',
    }),

  voteBattle: (battleId: string, vote: BattleVoteChoice) =>
    apiJson<{
      battleId: string;
      vote: BattleVoteChoice;
      modelA: { id: string; name: string; provider: string; eloBefore: number; eloAfter: number; delta: number };
      modelB: { id: string; name: string; provider: string; eloBefore: number; eloAfter: number; delta: number };
    }>(`/api/battle/${encodeURIComponent(battleId)}/vote`, {
      method: 'POST',
      body: JSON.stringify({ vote }),
    }),

  transcribeAudio: (base64: string, mimeType: string) =>
    apiJson<{ text: string }>('/api/media/transcribe', {
      method: 'POST',
      body: JSON.stringify({ base64, mimeType }),
    }),
  synthesizeSpeech: (text: string) =>
    apiJson<{ base64: string; mimeType: string }>('/api/media/tts', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
};

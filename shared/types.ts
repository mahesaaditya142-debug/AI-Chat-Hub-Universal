export type ResponseMode = 'fast' | 'reasoning' | 'thinking';

export type ModelVariantSuffix = 'base' | 'fast' | 'thinking' | 'reasoning';

export interface BaseModelRecord {
  id: string;
  name: string;
  provider: string;
  description: string;
  slogan?: string;
  contextWindow: number;
  maxOutputTokens: number;
  inputPricePerM: number;
  outputPricePerM: number;
  supportsVision: boolean;
  supportsThinking: boolean;
  supportsReasoning: boolean;
  category: string;
  isActive: boolean;
  generation?: string;
}

export interface ModelCatalogItem extends BaseModelRecord {
  baseId: string;
  variant: ModelVariantSuffix;
  lockedMode?: ResponseMode;
  deprecatedNotice?: string;
  redirectToId?: string;
  redirectToName?: string;
}

export interface ModelCatalogStats {
  total: number;
  active: number;
  inactive: number;
  providers: number;
  baseCount: number;
}

export interface ModelNotification {
  id: string;
  title: string;
  body: string;
  created_at: string;
  kind: 'deprecated' | 'new' | 'update';
  targetModelName?: string;
  replacementModelName?: string;
}

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'file' | 'image' | 'video' | 'audio';
  url?: string;
  base64?: string;
}

export interface CitationItem {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  thinking?: string;
  modelId?: string;
  modelName?: string;
  responseMode?: ResponseMode;
  latencyMs?: number;
  ttfbMs?: number;
  tokensApprox?: number;
  citations?: CitationItem[];
  attachments?: AttachmentItem[];
  codeMode?: boolean;
  webSearch?: boolean;
  redirectedFrom?: string;
  createdAt: string;
  error?: string;
}

export type ConversationKind = 'direct' | 'battle' | 'compare' | 'benchmark';

export interface ConversationRecord {
  id: string;
  ownerId: string;
  kind: ConversationKind;
  title: string;
  modelId?: string;
  modelBId?: string;
  responseMode: ResponseMode;
  messages: ChatMessage[];
  messagesB?: ChatMessage[];
  battleRevealed?: boolean;
  battleVote?: BattleVoteChoice;
  updatedAt: string;
  createdAt: string;
}

export type BattleVoteChoice = 'a' | 'b' | 'tie' | 'both_bad';

export interface BattleRecord {
  id: string;
  ownerId: string;
  prompt: string;
  modelAId: string;
  modelBId: string;
  responseA: string;
  responseB: string;
  thinkingA?: string;
  thinkingB?: string;
  vote?: BattleVoteChoice;
  revealed: boolean;
  eloBeforeA?: number;
  eloAfterA?: number;
  eloBeforeB?: number;
  eloAfterB?: number;
  createdAt: string;
}

export interface BenchmarkModelResult {
  modelId: string;
  modelName: string;
  provider: string;
  responseMode: ResponseMode;
  content: string;
  thinking?: string;
  ttfbMs: number;
  totalMs: number;
  charCount: number;
  charsPerSec: number;
  status: 'pending' | 'streaming' | 'done' | 'error';
  error?: string;
}

export interface BenchmarkRunRecord {
  id: string;
  ownerId: string;
  prompt: string;
  modelIds: string[];
  results: BenchmarkModelResult[];
  fastestModelId?: string;
  createdAt: string;
}

export type LeaderboardCategory =
  | 'overall'
  | 'coding'
  | 'hard_prompts'
  | 'reasoning'
  | 'math'
  | 'creative'
  | 'vision'
  | 'instruction_following'
  | 'multi_turn';

export interface LeaderboardEntry {
  modelId: string;
  modelName: string;
  provider: string;
  elo: number;
  ci95: number;
  votes: number;
  wins: number;
  losses: number;
  ties: number;
  winRate: number;
  contextWindow: number;
  inputPricePerM: number;
  outputPricePerM: number;
  license: 'Proprietary' | 'Open-Weight';
  supportsVision: boolean;
  supportsThinking: boolean;
  categories: Record<LeaderboardCategory, number>;
  organization: string;
  trend: number;
  isLiveUpdated?: boolean;
}

export interface UserSettings {
  defaultModelId: string;
  defaultResponseMode: ResponseMode;
  customInstructions: string;
  streamEnabled: boolean;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'user' | 'admin';
  mode: 'account';
  createdAt: string;
}

export interface AccountState {
  mode: 'guest' | 'account';
  guestId: string;
  user: AuthUser | null;
}

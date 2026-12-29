import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AuthUser,
  BattleRecord,
  BenchmarkRunRecord,
  ConversationRecord,
  LeaderboardEntry,
  UserSettings,
} from '../shared/types';
import { computeCi95 } from '../shared/elo';
import { getModelById } from '../shared/modelsCatalog';
import lmarenaSnapshot from '../shared/lmarenaSnapshot.json';

export interface StoredUser extends AuthUser {
  passwordHash: string;
  passwordSalt: string;
}

export interface StoredSession {
  tokenHash: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface RecentVoteRecord {
  voterKey: string;
  battleId: string;
  createdAtMs: number;
}

export interface DatabaseSchema {
  users: StoredUser[];
  sessions: StoredSession[];
  settings: Record<string, UserSettings>;
  conversations: ConversationRecord[];
  battles: BattleRecord[];
  benchmarkRuns: BenchmarkRunRecord[];
  eloRatings: Record<string, LeaderboardEntry>;
  recentVotes: RecentVoteRecord[];
  lastSyncedAt: string;
  syncSource: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

export const DEFAULT_USER_SETTINGS: UserSettings = {
  defaultModelId: 'openrouter/auto',
  defaultResponseMode: 'fast',
  customInstructions: '',
  streamEnabled: true,
};

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function buildInitialEloRatings(): Record<string, LeaderboardEntry> {
  const map: Record<string, LeaderboardEntry> = {};
  for (const raw of lmarenaSnapshot.entries) {
    const model = getModelById(raw.modelId);
    const totalDecisive = raw.wins + raw.losses + raw.ties;
    const winRate =
      totalDecisive > 0 ? Number((((raw.wins + raw.ties * 0.5) / totalDecisive) * 100).toFixed(1)) : 50;
    map[raw.modelId] = {
      modelId: raw.modelId,
      modelName: raw.modelName,
      provider: raw.provider,
      organization: raw.organization,
      license: raw.license as 'Proprietary' | 'Open-Weight',
      elo: raw.elo,
      ci95: raw.ci95,
      votes: raw.votes,
      wins: raw.wins,
      losses: raw.losses,
      ties: raw.ties,
      winRate,
      contextWindow: model.contextWindow,
      inputPricePerM: model.inputPricePerM,
      outputPricePerM: model.outputPricePerM,
      supportsVision: model.supportsVision,
      supportsThinking: model.supportsThinking,
      categories: raw.categories,
      trend: raw.trend,
      isLiveUpdated: false,
    };
  }
  return map;
}

function createEmptyDb(): DatabaseSchema {
  return {
    users: [],
    sessions: [],
    settings: {},
    conversations: [],
    battles: [],
    benchmarkRuns: [],
    eloRatings: buildInitialEloRatings(),
    recentVotes: [],
    lastSyncedAt: lmarenaSnapshot.syncedAt,
    syncSource: lmarenaSnapshot.source,
  };
}

let dbCache: DatabaseSchema | null = null;

export function getDb(): DatabaseSchema {
  if (dbCache) return dbCache;
  ensureDirs();
  if (fs.existsSync(DB_PATH)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')) as Partial<DatabaseSchema>;
      const initial = createEmptyDb();
      dbCache = {
        ...initial,
        ...parsed,
        eloRatings:
          parsed.eloRatings && Object.keys(parsed.eloRatings).length > 0
            ? { ...initial.eloRatings, ...parsed.eloRatings }
            : initial.eloRatings,
      };
      return dbCache;
    } catch {
      dbCache = createEmptyDb();
      saveDb();
      return dbCache;
    }
  }
  dbCache = createEmptyDb();
  saveDb();
  return dbCache;
}

export function saveDb(): void {
  if (!dbCache) return;
  ensureDirs();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(dbCache, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt ?? crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function ensureLeaderboardEntry(modelId: string): LeaderboardEntry {
  const db = getDb();
  const existing = db.eloRatings[modelId];
  if (existing) return existing;

  const model = getModelById(modelId);
  const baseElo = 1200;
  const entry: LeaderboardEntry = {
    modelId: model.id,
    modelName: model.name,
    provider: model.provider,
    organization: model.provider,
    license: /openai|anthropic|google|xai|cohere|perplexity|amazon|writer/i.test(model.provider)
      ? 'Proprietary'
      : 'Open-Weight',
    elo: baseElo,
    ci95: computeCi95(0),
    votes: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    winRate: 50,
    contextWindow: model.contextWindow,
    inputPricePerM: model.inputPricePerM,
    outputPricePerM: model.outputPricePerM,
    supportsVision: model.supportsVision,
    supportsThinking: model.supportsThinking,
    categories: {
      overall: baseElo,
      coding: baseElo,
      hard_prompts: baseElo,
      reasoning: baseElo,
      math: baseElo,
      creative: baseElo,
      vision: baseElo,
      instruction_following: baseElo,
      multi_turn: baseElo,
    },
    trend: 0,
    isLiveUpdated: true,
  };
  db.eloRatings[modelId] = entry;
  return entry;
}

export function migrateGuestDataToUser(guestOwnerId: string, userOwnerId: string): number {
  const db = getDb();
  let migrated = 0;

  for (const conv of db.conversations) {
    if (conv.ownerId === guestOwnerId) {
      conv.ownerId = userOwnerId;
      migrated++;
    }
  }
  for (const battle of db.battles) {
    if (battle.ownerId === guestOwnerId) {
      battle.ownerId = userOwnerId;
    }
  }
  for (const run of db.benchmarkRuns) {
    if (run.ownerId === guestOwnerId) {
      run.ownerId = userOwnerId;
    }
  }
  if (!db.settings[userOwnerId] && db.settings[guestOwnerId]) {
    db.settings[userOwnerId] = { ...db.settings[guestOwnerId] };
  }
  if (migrated > 0 || db.settings[guestOwnerId]) {
    saveDb();
  }
  return migrated;
}

export function sanitizeUser(user: StoredUser): AuthUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    mode: 'account',
    createdAt: user.createdAt,
  };
}

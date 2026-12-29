import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, type Request, type Response } from 'express';
import {
  UPLOADS_DIR,
  DEFAULT_USER_SETTINGS,
  ensureLeaderboardEntry,
  getDb,
  hashPassword,
  hashSessionToken,
  migrateGuestDataToUser,
  sanitizeUser,
  saveDb,
  verifyPassword,
  type StoredUser,
} from './db';
import {
  generateAudioTranscription,
  generateSpeechWavBase64,
  streamModelResponse,
  type HistoryTurn,
} from './ai';
import {
  AUTO_ROUTER_ID,
  getModelById,
  pickRandomBattlePair,
  resolveModelRedirect,
  selectAutoRouterModel,
} from '../shared/modelsCatalog';
import { checkVoteIntegrity, computeCi95, computeEloUpdate } from '../shared/elo';
import type {
  AttachmentItem,
  BattleVoteChoice,
  BenchmarkModelResult,
  ConversationRecord,
  ResponseMode,
  UserSettings,
} from '../shared/types';

function writeSse(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function getAuthenticatedUser(req: Request): StoredUser | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const rawToken = authHeader.slice(7).trim();
  if (!rawToken) return null;
  const tokenHash = hashSessionToken(rawToken);
  const db = getDb();
  const session = db.sessions.find((s) => s.tokenHash === tokenHash);
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() < Date.now()) {
    db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
    saveDb();
    return null;
  }
  return db.users.find((u) => u.id === session.userId) ?? null;
}

function resolveOwnerId(req: Request): { ownerId: string; user: StoredUser | null; guestId: string } {
  const user = getAuthenticatedUser(req);
  const rawGuest =
    typeof req.headers['x-guest-id'] === 'string' && req.headers['x-guest-id'].trim()
      ? req.headers['x-guest-id'].trim().slice(0, 80)
      : 'default-device';
  const safeGuest = rawGuest.replace(/[^a-zA-Z0-9_-]/g, '') || 'default-device';
  if (user) {
    return { ownerId: `user:${user.id}`, user, guestId: safeGuest };
  }
  return { ownerId: `guest:${safeGuest}`, user: null, guestId: safeGuest };
}

function sanitizeResponseMode(val: unknown): ResponseMode {
  if (val === 'thinking' || val === 'reasoning' || val === 'fast') return val;
  return 'fast';
}

export function createAppRouter(): Router {
  const router = Router();

  // ---- Dual-Mode Auth (Guest/Device + Registered Account) ----
  router.get('/auth/me', (req, res) => {
    const { user, guestId } = resolveOwnerId(req);
    res.json({
      mode: user ? 'account' : 'guest',
      guestId,
      user: user ? sanitizeUser(user) : null,
    });
  });

  router.post('/auth/register', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const guestId =
      typeof req.body?.guestId === 'string'
        ? req.body.guestId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80)
        : '';

    if (!email || !email.includes('@') || email.length > 160) {
      res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
      return;
    }

    const db = getDb();
    if (db.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'Email sudah terdaftar. Silakan masuk.' });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const isFirst = db.users.length === 0;
    const user: StoredUser = {
      id: crypto.randomUUID(),
      email,
      name: (name || email.split('@')[0]).slice(0, 80),
      role: isFirst ? 'admin' : 'user',
      mode: 'account',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
    };
    db.users.push(user);

    const token = crypto.randomBytes(32).toString('hex');
    db.sessions.push({
      tokenHash: hashSessionToken(token),
      userId: user.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString(),
    });
    saveDb();

    let migratedCount = 0;
    if (guestId) {
      migratedCount = migrateGuestDataToUser(`guest:${guestId}`, `user:${user.id}`);
    }

    res.status(201).json({
      token,
      user: sanitizeUser(user),
      migratedConversations: migratedCount,
    });
  });

  router.post('/auth/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const guestId =
      typeof req.body?.guestId === 'string'
        ? req.body.guestId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80)
        : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
      return;
    }

    const db = getDb();
    const user = db.users.find((u) => u.email === email);
    if (!user || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({ error: 'Email atau kata sandi tidak cocok.' });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    db.sessions.push({
      tokenHash: hashSessionToken(token),
      userId: user.id,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString(),
    });
    saveDb();

    let migratedCount = 0;
    if (guestId) {
      migratedCount = migrateGuestDataToUser(`guest:${guestId}`, `user:${user.id}`);
    }

    res.json({
      token,
      user: sanitizeUser(user),
      migratedConversations: migratedCount,
    });
  });

  router.post('/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const tokenHash = hashSessionToken(authHeader.slice(7).trim());
      const db = getDb();
      db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
      saveDb();
    }
    res.json({ ok: true });
  });

  // ---- Settings ----
  router.get('/settings', (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    res.json(db.settings[ownerId] ?? DEFAULT_USER_SETTINGS);
  });

  router.put('/settings', (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    const prev = db.settings[ownerId] ?? DEFAULT_USER_SETTINGS;
    const next: UserSettings = {
      defaultModelId:
        typeof req.body?.defaultModelId === 'string' && req.body.defaultModelId.trim()
          ? req.body.defaultModelId.trim().slice(0, 160)
          : prev.defaultModelId,
      defaultResponseMode: req.body?.defaultResponseMode
        ? sanitizeResponseMode(req.body.defaultResponseMode)
        : prev.defaultResponseMode,
      customInstructions:
        typeof req.body?.customInstructions === 'string'
          ? req.body.customInstructions.slice(0, 2000)
          : prev.customInstructions,
      streamEnabled:
        typeof req.body?.streamEnabled === 'boolean' ? req.body.streamEnabled : prev.streamEnabled,
    };
    db.settings[ownerId] = next;
    saveDb();
    res.json(next);
  });

  // ---- History / Conversations ----
  router.get('/history', (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const kind = typeof req.query.kind === 'string' ? req.query.kind : 'all';

    let items = db.conversations.filter((c) => c.ownerId === ownerId);
    if (kind !== 'all') {
      items = items.filter((c) => c.kind === kind);
    }
    if (search) {
      items = items.filter(
        (c) =>
          c.title.toLowerCase().includes(search) ||
          c.messages.some((m) => m.content.toLowerCase().includes(search))
      );
    }
    items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    res.json({ items });
  });

  router.post('/history', (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    const body = req.body as Partial<ConversationRecord>;
    if (!body?.id) {
      res.status(400).json({ error: 'ID percakapan wajib ada.' });
      return;
    }
    const existingIdx = db.conversations.findIndex((c) => c.id === body.id && c.ownerId === ownerId);
    const now = new Date().toISOString();
    const record: ConversationRecord = {
      id: String(body.id).slice(0, 80),
      ownerId,
      kind: body.kind === 'battle' || body.kind === 'compare' || body.kind === 'benchmark' ? body.kind : 'direct',
      title: String(body.title || 'Percakapan Baru').slice(0, 120),
      modelId: body.modelId ? String(body.modelId).slice(0, 160) : AUTO_ROUTER_ID,
      modelBId: body.modelBId ? String(body.modelBId).slice(0, 160) : undefined,
      responseMode: sanitizeResponseMode(body.responseMode),
      messages: Array.isArray(body.messages) ? body.messages.slice(-100) : [],
      messagesB: Array.isArray(body.messagesB) ? body.messagesB.slice(-100) : undefined,
      battleRevealed: Boolean(body.battleRevealed),
      battleVote: body.battleVote,
      createdAt: existingIdx >= 0 ? db.conversations[existingIdx].createdAt : now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      db.conversations[existingIdx] = record;
    } else {
      db.conversations.unshift(record);
    }
    saveDb();
    res.json(record);
  });

  router.delete('/history/:id', (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    const before = db.conversations.length;
    db.conversations = db.conversations.filter((c) => !(c.id === req.params.id && c.ownerId === ownerId));
    if (db.conversations.length !== before) saveDb();
    res.json({ ok: true });
  });

  router.delete('/history', (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    db.conversations = db.conversations.filter((c) => c.ownerId !== ownerId);
    saveDb();
    res.json({ ok: true });
  });

  // ---- Direct Chat SSE Stream ----
  router.post('/chat/stream', async (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    const settings = db.settings[ownerId] ?? DEFAULT_USER_SETTINGS;

    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const requestedModelId =
      typeof req.body?.modelId === 'string' ? req.body.modelId : settings.defaultModelId;
    const requestedMode = sanitizeResponseMode(req.body?.responseMode ?? settings.defaultResponseMode);
    const history: HistoryTurn[] = Array.isArray(req.body?.history) ? req.body.history : [];
    const attachments: AttachmentItem[] = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
    const codeMode = Boolean(req.body?.codeMode);
    const webSearch = Boolean(req.body?.webSearch);
    const customInstructions =
      typeof req.body?.customInstructions === 'string'
        ? req.body.customInstructions
        : settings.customInstructions;

    if (!prompt && attachments.length === 0) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const redirected = resolveModelRedirect(requestedModelId);
    const resolvedModel =
      redirected.model.id === AUTO_ROUTER_ID
        ? selectAutoRouterModel(prompt, requestedMode)
        : redirected.model;

    writeSse(res, 'meta', {
      modelId: resolvedModel.id,
      modelName: resolvedModel.name,
      provider: resolvedModel.provider,
      requestedMode,
      effectiveMode: resolvedModel.lockedMode ?? requestedMode,
      redirectedFrom: redirected.redirectedFrom,
      redirectNotice: redirected.notice,
      autoRouted: requestedModelId === AUTO_ROUTER_ID,
    });

    try {
      const result = await streamModelResponse(
        {
          model: resolvedModel,
          prompt: prompt || 'Jelaskan lampiran ini.',
          requestedMode,
          customInstructions,
          history,
          attachments,
          codeMode,
          webSearch,
        },
        {
          onDelta: (text) => writeSse(res, 'delta', { text }),
          onCitations: (citations) => writeSse(res, 'citations', { citations }),
        }
      );

      writeSse(res, 'done', {
        ttfbMs: result.ttfbMs,
        totalMs: result.totalMs,
        effectiveMode: result.effectiveMode,
        tokensApprox: Math.max(1, Math.round(result.fullText.length / 4)),
        citations: result.citations,
      });
    } catch (err) {
      writeSse(res, 'error', {
        error: err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.',
      });
    } finally {
      res.end();
    }
  });

  // ---- Compare Models SSE Stream ----
  router.post('/compare/stream', async (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    const settings = db.settings[ownerId] ?? DEFAULT_USER_SETTINGS;

    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const modelAId = typeof req.body?.modelAId === 'string' ? req.body.modelAId : 'anthropic/claude-3.5-sonnet';
    const modelBId = typeof req.body?.modelBId === 'string' ? req.body.modelBId : 'openai/gpt-4o';
    const requestedMode = sanitizeResponseMode(req.body?.responseMode ?? settings.defaultResponseMode);
    const historyA: HistoryTurn[] = Array.isArray(req.body?.historyA) ? req.body.historyA : [];
    const historyB: HistoryTurn[] = Array.isArray(req.body?.historyB) ? req.body.historyB : [];
    const attachments: AttachmentItem[] = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
    const codeMode = Boolean(req.body?.codeMode);
    const webSearch = Boolean(req.body?.webSearch);

    if (!prompt && attachments.length === 0) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const rA = resolveModelRedirect(modelAId);
    const rB = resolveModelRedirect(modelBId);
    const modelA = rA.model.id === AUTO_ROUTER_ID ? selectAutoRouterModel(prompt, requestedMode) : rA.model;
    const modelB = rB.model.id === AUTO_ROUTER_ID ? selectAutoRouterModel(prompt, requestedMode) : rB.model;

    writeSse(res, 'meta', {
      slotA: { modelId: modelA.id, modelName: modelA.name, provider: modelA.provider, redirectedFrom: rA.redirectedFrom },
      slotB: { modelId: modelB.id, modelName: modelB.name, provider: modelB.provider, redirectedFrom: rB.redirectedFrom },
    });

    const runSlot = async (slot: 'A' | 'B', model: typeof modelA, history: HistoryTurn[]) => {
      try {
        const result = await streamModelResponse(
          {
            model,
            prompt: prompt || 'Jelaskan lampiran ini.',
            requestedMode,
            customInstructions: settings.customInstructions,
            history,
            attachments,
            codeMode,
            webSearch,
          },
          {
            onDelta: (text) => writeSse(res, 'delta', { slot, text }),
            onCitations: (citations) => writeSse(res, 'citations', { slot, citations }),
          }
        );
        writeSse(res, 'slotDone', {
          slot,
          ttfbMs: result.ttfbMs,
          totalMs: result.totalMs,
          tokensApprox: Math.max(1, Math.round(result.fullText.length / 4)),
        });
      } catch (err) {
        writeSse(res, 'slotError', {
          slot,
          error: err instanceof Error ? err.message : 'Gagal menghasilkan respons.',
        });
      }
    };

    await Promise.all([runSlot('A', modelA, historyA), runSlot('B', modelB, historyB)]);
    writeSse(res, 'done', { ok: true });
    res.end();
  });

  // ---- Battle Arena (Blind Pair + Vote + ELO + Anti-Manipulation) ----
  router.post('/battle/stream', async (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    const settings = db.settings[ownerId] ?? DEFAULT_USER_SETTINGS;

    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const requestedMode = sanitizeResponseMode(req.body?.responseMode ?? settings.defaultResponseMode);
    const attachments: AttachmentItem[] = Array.isArray(req.body?.attachments) ? req.body.attachments : [];
    const codeMode = Boolean(req.body?.codeMode);
    const webSearch = Boolean(req.body?.webSearch);

    if (!prompt && attachments.length === 0) {
      res.status(400).json({ error: 'Pesan pertarungan tidak boleh kosong.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const [modelA, modelB] = pickRandomBattlePair();
    const battleId = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    writeSse(res, 'meta', { battleId, anonymous: true });

    let respA = '';
    let respB = '';

    const runSlot = async (slot: 'A' | 'B', model: typeof modelA) => {
      try {
        const result = await streamModelResponse(
          {
            model,
            prompt: prompt || 'Jelaskan lampiran ini.',
            requestedMode,
            customInstructions: settings.customInstructions,
            attachments,
            codeMode,
            webSearch,
          },
          {
            onDelta: (text) => {
              if (slot === 'A') respA += text;
              else respB += text;
              writeSse(res, 'delta', { slot, text });
            },
            onCitations: (citations) => writeSse(res, 'citations', { slot, citations }),
          }
        );
        writeSse(res, 'slotDone', { slot, ttfbMs: result.ttfbMs, totalMs: result.totalMs });
      } catch (err) {
        writeSse(res, 'slotError', {
          slot,
          error: err instanceof Error ? err.message : 'Gagal menghasilkan respons.',
        });
      }
    };

    await Promise.all([runSlot('A', modelA), runSlot('B', modelB)]);

    db.battles.unshift({
      id: battleId,
      ownerId,
      prompt: prompt || 'Lampiran multimodal',
      modelAId: modelA.id,
      modelBId: modelB.id,
      responseA: respA,
      responseB: respB,
      revealed: false,
      createdAt,
    });
    saveDb();

    writeSse(res, 'done', { battleId });
    res.end();
  });

  router.post('/battle/:id/vote', (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    const battle = db.battles.find((b) => b.id === req.params.id);
    if (!battle) {
      res.status(404).json({ error: 'Pertarungan tidak ditemukan.' });
      return;
    }

    const vote = req.body?.vote as BattleVoteChoice;
    if (vote !== 'a' && vote !== 'b' && vote !== 'tie' && vote !== 'both_bad') {
      res.status(400).json({ error: 'Pilihan vote tidak valid.' });
      return;
    }

    const nowMs = Date.now();
    const oneMinuteAgo = nowMs - 60_000;
    db.recentVotes = db.recentVotes.filter((v) => v.createdAtMs >= oneMinuteAgo);
    const recentInWindow = db.recentVotes.filter((v) => v.voterKey === ownerId).length;

    const integrity = checkVoteIntegrity({
      voterKey: ownerId,
      battleId: battle.id,
      alreadyVoted: Boolean(battle.vote),
      recentVotesInWindow: recentInWindow,
      timeSinceBattleCreatedMs: nowMs - new Date(battle.createdAt).getTime(),
    });

    if (!integrity.allowed) {
      res.status(429).json({ error: integrity.reason });
      return;
    }

    const entryA = ensureLeaderboardEntry(battle.modelAId);
    const entryB = ensureLeaderboardEntry(battle.modelBId);
    const eloBeforeA = entryA.elo;
    const eloBeforeB = entryB.elo;
    const { afterA, afterB, deltaA, deltaB } = computeEloUpdate(eloBeforeA, eloBeforeB, vote);

    entryA.elo = afterA;
    entryA.categories.overall = afterA;
    entryA.votes += 1;
    entryA.ci95 = computeCi95(entryA.votes);
    entryA.trend += deltaA;
    entryA.isLiveUpdated = true;

    entryB.elo = afterB;
    entryB.categories.overall = afterB;
    entryB.votes += 1;
    entryB.ci95 = computeCi95(entryB.votes);
    entryB.trend += deltaB;
    entryB.isLiveUpdated = true;

    if (vote === 'a') {
      entryA.wins += 1;
      entryB.losses += 1;
    } else if (vote === 'b') {
      entryB.wins += 1;
      entryA.losses += 1;
    } else if (vote === 'tie') {
      entryA.ties += 1;
      entryB.ties += 1;
    }

    const totalA = entryA.wins + entryA.losses + entryA.ties;
    const totalB = entryB.wins + entryB.losses + entryB.ties;
    entryA.winRate = totalA > 0 ? Number((((entryA.wins + entryA.ties * 0.5) / totalA) * 100).toFixed(1)) : 50;
    entryB.winRate = totalB > 0 ? Number((((entryB.wins + entryB.ties * 0.5) / totalB) * 100).toFixed(1)) : 50;

    battle.vote = vote;
    battle.revealed = true;
    battle.eloBeforeA = eloBeforeA;
    battle.eloAfterA = afterA;
    battle.eloBeforeB = eloBeforeB;
    battle.eloAfterB = afterB;
    db.recentVotes.push({ voterKey: ownerId, battleId: battle.id, createdAtMs: nowMs });
    saveDb();

    const modelA = getModelById(battle.modelAId);
    const modelB = getModelById(battle.modelBId);

    res.json({
      battleId: battle.id,
      vote,
      modelA: { id: modelA.id, name: modelA.name, provider: modelA.provider, eloBefore: eloBeforeA, eloAfter: afterA, delta: deltaA },
      modelB: { id: modelB.id, name: modelB.name, provider: modelB.provider, eloBefore: eloBeforeB, eloAfter: afterB, delta: deltaB },
    });
  });

  // ---- Benchmark Multi-Model Runner (SSE) ----
  router.post('/benchmark/run', async (req, res) => {
    const { ownerId } = resolveOwnerId(req);
    const db = getDb();
    const settings = db.settings[ownerId] ?? DEFAULT_USER_SETTINGS;

    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const modelIds: string[] = Array.isArray(req.body?.modelIds)
      ? req.body.modelIds.filter((id: unknown): id is string => typeof id === 'string').slice(0, 6)
      : [];
    const requestedMode = sanitizeResponseMode(req.body?.responseMode ?? 'fast');

    if (!prompt) {
      res.status(400).json({ error: 'Soal benchmark tidak boleh kosong.' });
      return;
    }
    if (modelIds.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu model untuk diuji.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const runId = crypto.randomUUID();
    const results: BenchmarkModelResult[] = modelIds.map((id) => {
      const m = resolveModelRedirect(id).model;
      return {
        modelId: m.id,
        modelName: m.name,
        provider: m.provider,
        responseMode: m.lockedMode ?? requestedMode,
        content: '',
        ttfbMs: 0,
        totalMs: 0,
        charCount: 0,
        charsPerSec: 0,
        status: 'pending',
      };
    });

    writeSse(res, 'init', { runId, results });

    await Promise.all(
      results.map(async (item, index) => {
        const model = getModelById(item.modelId);
        item.status = 'streaming';
        writeSse(res, 'status', { index, status: 'streaming' });
        try {
          const streamRes = await streamModelResponse(
            {
              model,
              prompt,
              requestedMode,
              customInstructions: settings.customInstructions,
            },
            {
              onFirstToken: (ttfbMs) => {
                item.ttfbMs = ttfbMs;
                writeSse(res, 'ttfb', { index, ttfbMs });
              },
              onDelta: (text) => {
                item.content += text;
                item.charCount = item.content.length;
                writeSse(res, 'delta', { index, text });
              },
            }
          );
          item.ttfbMs = streamRes.ttfbMs;
          item.totalMs = streamRes.totalMs;
          item.charCount = streamRes.fullText.length;
          item.charsPerSec =
            streamRes.totalMs > 0
              ? Number(((streamRes.fullText.length / streamRes.totalMs) * 1000).toFixed(1))
              : 0;
          item.status = 'done';
          writeSse(res, 'modelDone', { index, result: item });
        } catch (err) {
          item.status = 'error';
          item.error = err instanceof Error ? err.message : 'Gagal menjalankan benchmark.';
          writeSse(res, 'modelError', { index, error: item.error });
        }
      })
    );

    const finished = results.filter((r) => r.status === 'done' && r.totalMs > 0);
    const fastest = finished.sort((a, b) => a.totalMs - b.totalMs)[0];

    db.benchmarkRuns.unshift({
      id: runId,
      ownerId,
      prompt,
      modelIds: results.map((r) => r.modelId),
      results,
      fastestModelId: fastest?.modelId,
      createdAt: new Date().toISOString(),
    });
    db.benchmarkRuns = db.benchmarkRuns.slice(0, 50);
    saveDb();

    writeSse(res, 'done', { runId, fastestModelId: fastest?.modelId ?? null });
    res.end();
  });

  // ---- Media Upload / Download / Transcribe / TTS ----
  router.post('/media/upload', (req, res) => {
    const rawName = typeof req.body?.name === 'string' ? req.body.name : 'upload.bin';
    const base64 = typeof req.body?.base64 === 'string' ? req.body.base64 : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'application/octet-stream';
    if (!base64) {
      res.status(400).json({ error: 'Data berkas kosong.' });
      return;
    }

    const cleanBase64 = base64.includes(',') ? base64.split(',')[1] : base64;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length > 12 * 1024 * 1024) {
      res.status(413).json({ error: 'Ukuran berkas maksimal 12MB.' });
      return;
    }

    const ext = path.extname(rawName).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    const filename = `${crypto.randomUUID()}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Nama berkas tidak valid.' });
      return;
    }
    fs.writeFileSync(targetPath, buffer);
    res.json({
      filename,
      mimeType,
      size: buffer.length,
      url: `/api/media/${encodeURIComponent(filename)}`,
    });
  });

  router.get('/media/:filename', (req, res) => {
    const filename = path.basename(req.params.filename);
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Berkas tidak ditemukan.' });
      return;
    }
    res.sendFile(targetPath);
  });

  router.post('/media/transcribe', async (req, res) => {
    try {
      const base64 = typeof req.body?.base64 === 'string' ? req.body.base64 : '';
      const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
      if (!base64) {
        res.status(400).json({ error: 'Data audio tidak ditemukan.' });
        return;
      }
      const text = await generateAudioTranscription(base64, mimeType);
      res.json({ text });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal mentranskripsi audio.' });
    }
  });

  router.post('/media/tts', async (req, res) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text : '';
      if (!text.trim()) {
        res.status(400).json({ error: 'Teks kosong.' });
        return;
      }
      const audio = await generateSpeechWavBase64(text);
      res.json(audio);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menghasilkan audio TTS.' });
    }
  });

  return router;
}

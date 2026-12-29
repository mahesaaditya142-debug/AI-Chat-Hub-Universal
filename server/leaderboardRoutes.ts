import { Router } from 'express';
import {
  CATALOG_PROVIDERS,
  CATALOG_STATS,
  MODEL_NOTIFICATIONS,
  filterCatalogModels,
  getModelById,
} from '../shared/modelsCatalog';
import { getProviderPersona } from '../shared/personas';
import type { LeaderboardCategory } from '../shared/types';
import { ensureLeaderboardEntry, getDb, saveDb } from './db';

const VALID_CATEGORIES = new Set<LeaderboardCategory>([
  'overall',
  'coding',
  'hard_prompts',
  'reasoning',
  'math',
  'creative',
  'vision',
  'instruction_following',
  'multi_turn',
]);

export function createLeaderboardRouter(): Router {
  const router = Router();

  // Model catalog endpoints (exact 2,875 models, 2,861 active, 160 providers)
  router.get('/models/stats', (_req, res) => {
    res.json(CATALOG_STATS);
  });

  router.get('/models/providers', (_req, res) => {
    res.json({ providers: CATALOG_PROVIDERS, count: CATALOG_PROVIDERS.length });
  });

  router.get('/models/notifications', (_req, res) => {
    res.json({
      notifications: MODEL_NOTIFICATIONS,
      unreadCount: MODEL_NOTIFICATIONS.length,
    });
  });

  router.get('/models', (req, res) => {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const provider = typeof req.query.provider === 'string' ? req.query.provider : 'all';
    const capability = (typeof req.query.capability === 'string'
      ? req.query.capability
      : 'all') as 'all' | 'vision' | 'thinking' | 'reasoning' | 'active' | 'inactive' | 'deprecated';
    const variant = (typeof req.query.variant === 'string'
      ? req.query.variant
      : 'all') as 'all' | 'base' | 'fast' | 'thinking' | 'reasoning';
    const sort = (typeof req.query.sort === 'string'
      ? req.query.sort
      : 'catalog') as 'catalog' | 'name' | 'context' | 'price_asc' | 'price_desc';
    const offset = Number.parseInt(String(req.query.offset ?? '0'), 10) || 0;
    const limit = Math.min(200, Math.max(1, Number.parseInt(String(req.query.limit ?? '30'), 10) || 30));

    const result = filterCatalogModels({ search, provider, capability, variant, sort, offset, limit });
    res.json({
      items: result.items,
      total: result.total,
      stats: CATALOG_STATS,
    });
  });

  router.get('/personas', (req, res) => {
    const provider = typeof req.query.provider === 'string' ? req.query.provider : 'openai';
    res.json(getProviderPersona(provider));
  });

  // Leaderboard endpoint
  router.get('/leaderboard', (req, res) => {
    const db = getDb();
    const rawCat = typeof req.query.category === 'string' ? req.query.category : 'overall';
    const category: LeaderboardCategory = VALID_CATEGORIES.has(rawCat as LeaderboardCategory)
      ? (rawCat as LeaderboardCategory)
      : 'overall';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const license = typeof req.query.license === 'string' ? req.query.license : 'all';
    const provider = typeof req.query.provider === 'string' ? req.query.provider.toLowerCase() : 'all';

    let entries = Object.values(db.eloRatings).map((e) => ({
      ...e,
      score: e.categories[category] ?? e.elo,
    }));

    if (license === 'Proprietary' || license === 'Open-Weight') {
      entries = entries.filter((e) => e.license === license);
    }
    if (provider !== 'all') {
      entries = entries.filter((e) => e.provider.toLowerCase() === provider);
    }
    if (search) {
      entries = entries.filter(
        (e) =>
          e.modelName.toLowerCase().includes(search) ||
          e.provider.toLowerCase().includes(search) ||
          e.organization.toLowerCase().includes(search)
      );
    }

    entries.sort((a, b) => b.score - a.score || b.votes - a.votes);

    const ranked = entries.map((e, idx) => ({
      rank: idx + 1,
      ...e,
    }));

    const totalVotes = Object.values(db.eloRatings).reduce((acc, e) => acc + e.votes, 0);

    res.json({
      category,
      syncedAt: db.lastSyncedAt,
      source: db.syncSource,
      totalModelsRanked: ranked.length,
      totalVotes,
      entries: ranked,
    });
  });

  router.post('/leaderboard/sync', (_req, res) => {
    const db = getDb();
    db.lastSyncedAt = new Date().toISOString();
    // Refresh catalog metadata on each ranked entry
    for (const key of Object.keys(db.eloRatings)) {
      const m = getModelById(key);
      if (m && m.id !== 'openrouter/auto') {
        db.eloRatings[key].contextWindow = m.contextWindow;
        db.eloRatings[key].inputPricePerM = m.inputPricePerM;
        db.eloRatings[key].outputPricePerM = m.outputPricePerM;
        db.eloRatings[key].supportsVision = m.supportsVision;
        db.eloRatings[key].supportsThinking = m.supportsThinking;
      }
    }
    saveDb();
    res.json({
      ok: true,
      syncedAt: db.lastSyncedAt,
      totalRanked: Object.keys(db.eloRatings).length,
    });
  });

  router.get('/leaderboard/model/:id', (req, res) => {
    const entry = ensureLeaderboardEntry(decodeURIComponent(req.params.id));
    res.json(entry);
  });

  router.get('/benchmarks/history', (_req, res) => {
    const db = getDb();
    res.json({ runs: db.benchmarkRuns.slice(0, 30) });
  });

  return router;
}

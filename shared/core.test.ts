import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CATALOG_STATS,
  filterCatalogModels,
  resolveEffectiveMode,
  resolveModelRedirect,
} from './modelsCatalog';
import { buildSystemInstruction, splitThinkingBlock } from './personas';
import { checkVoteIntegrity, computeEloUpdate } from './elo';

test('catalog matches exact reference counts (2875 total, 2861 active, 160 providers)', () => {
  assert.equal(CATALOG_STATS.total, 2875);
  assert.equal(CATALOG_STATS.active, 2861);
  assert.equal(CATALOG_STATS.inactive, 14);
  assert.equal(CATALOG_STATS.providers, 160);
});

test('variant expansion matches reference site search counts', () => {
  const gpt1Exact = filterCatalogModels({ search: 'openai/gpt-1', limit: 100 });
  assert.equal(gpt1Exact.total, 2);
  assert.equal(filterCatalogModels({ search: 'Kimi K3.2 Flash', limit: 100 }).total, 4);
  assert.equal(filterCatalogModels({ search: 'Claude Opus 5.6', limit: 100 }).total, 8);
});

test('deprecation redirect resolves replacement model cleanly', () => {
  const res = filterCatalogModels({ search: 'Gemini 3.1 Flash Lite Preview', limit: 10 });
  assert.ok(res.items.length > 0);
  const redir = resolveModelRedirect(res.items[0].id);
  assert.equal(redir.redirectedFrom, 'Gemini 3.1 Flash Lite Preview');
  assert.ok(redir.notice?.includes('dihentikan'));
});

test('model suffix locks response mode and layers custom instructions on top of persona', () => {
  const thinkingVariant = filterCatalogModels({ search: 'Kimi K3.2 Flash (Thinking)', limit: 5 }).items[0];
  assert.ok(thinkingVariant);
  assert.equal(resolveEffectiveMode(thinkingVariant, 'fast'), 'thinking');

  const built = buildSystemInstruction({
    model: thinkingVariant,
    requestedMode: 'fast',
    customInstructions: 'Selalu sertakan contoh TypeScript.',
  });
  assert.equal(built.effectiveMode, 'thinking');
  assert.equal(built.thinkingLevel, 'high');
  assert.match(built.systemInstruction, /Moonshot Kimi/);
  assert.match(built.systemInstruction, /<think>/);
  assert.match(built.systemInstruction, /Selalu sertakan contoh TypeScript/);
});

test('splitThinkingBlock separates thought process from final answer', () => {
  const out = splitThinkingBlock('<think>Menganalisis langkah 1 dan 2</think>\n\nJawaban akhir: 42');
  assert.equal(out.thinking, 'Menganalisis langkah 1 dan 2');
  assert.equal(out.content, 'Jawaban akhir: 42');
});

test('ELO updates and anti-manipulation checks work properly', () => {
  const win = computeEloUpdate(1400, 1400, 'a');
  assert.equal(win.afterA, 1416);
  assert.equal(win.afterB, 1384);

  const tie = computeEloUpdate(1400, 1400, 'tie');
  assert.equal(tie.deltaA, 0);
  assert.equal(tie.deltaB, 0);

  assert.equal(
    checkVoteIntegrity({
      voterKey: 'guest:1',
      battleId: 'b1',
      alreadyVoted: true,
      recentVotesInWindow: 0,
      timeSinceBattleCreatedMs: 5000,
    }).allowed,
    false
  );
  assert.equal(
    checkVoteIntegrity({
      voterKey: 'guest:1',
      battleId: 'b2',
      alreadyVoted: false,
      recentVotesInWindow: 0,
      timeSinceBattleCreatedMs: 100,
    }).allowed,
    false
  );
  assert.equal(
    checkVoteIntegrity({
      voterKey: 'guest:1',
      battleId: 'b3',
      alreadyVoted: false,
      recentVotesInWindow: 1,
      timeSinceBattleCreatedMs: 4000,
    }).allowed,
    true
  );
});

import type { BattleVoteChoice } from './types';

export const DEFAULT_ELO = 1200;
export const ELO_K_FACTOR = 32;

export function expectedScore(ratingA: number, ratingB: number): number {
  return 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
}

export function computeEloUpdate(
  ratingA: number,
  ratingB: number,
  vote: BattleVoteChoice,
  kFactor = ELO_K_FACTOR
): { afterA: number; afterB: number; deltaA: number; deltaB: number } {
  const expA = expectedScore(ratingA, ratingB);
  const expB = 1 - expA;

  let scoreA = 0.5;
  let scoreB = 0.5;
  let effectiveK = kFactor;

  if (vote === 'a') {
    scoreA = 1;
    scoreB = 0;
  } else if (vote === 'b') {
    scoreA = 0;
    scoreB = 1;
  } else if (vote === 'tie') {
    scoreA = 0.5;
    scoreB = 0.5;
  } else if (vote === 'both_bad') {
    // Both penalized slightly relative to expectation
    scoreA = 0.35;
    scoreB = 0.35;
    effectiveK = Math.round(kFactor * 0.5);
  }

  const deltaA = Math.round(effectiveK * (scoreA - expA));
  const deltaB = Math.round(effectiveK * (scoreB - expB));
  return {
    afterA: ratingA + deltaA,
    afterB: ratingB + deltaB,
    deltaA,
    deltaB,
  };
}

export function computeCi95(votes: number): number {
  if (votes <= 0) return 45;
  // Standard Bradley-Terry approximation scaled smoothly by sample size
  return Math.max(4, Math.min(45, Math.round(450 / Math.sqrt(votes + 10))));
}

export interface VoteCheckInput {
  voterKey: string;
  battleId: string;
  alreadyVoted: boolean;
  recentVotesInWindow: number;
  timeSinceBattleCreatedMs: number;
  maxVotesPerMinute?: number;
  minDecisionMs?: number;
}

export interface VoteCheckResult {
  allowed: boolean;
  reason?: string;
}

export function checkVoteIntegrity(input: VoteCheckInput): VoteCheckResult {
  const maxVotes = input.maxVotesPerMinute ?? 15;
  const minDecisionMs = input.minDecisionMs ?? 800;

  if (!input.voterKey || !input.battleId) {
    return { allowed: false, reason: 'Identitas vote tidak valid.' };
  }
  if (input.alreadyVoted) {
    return { allowed: false, reason: 'Pertarungan ini sudah dinilai.' };
  }
  if (input.timeSinceBattleCreatedMs < minDecisionMs) {
    return {
      allowed: false,
      reason: 'Harap tinjau jawaban kedua model sejenak sebelum memilih.',
    };
  }
  if (input.recentVotesInWindow >= maxVotes) {
    return {
      allowed: false,
      reason: 'Terlalu banyak vote dalam waktu singkat. Coba lagi sebentar lagi.',
    };
  }
  return { allowed: true };
}

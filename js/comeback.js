(function (root) {
  "use strict";

  const COMEBACK_CONFIG = {
    enabled: true,

    // Only activate once at least this fraction of playable tiles are already used
    minUsedFraction: 0.5,

    // Eligible tile value caps
    tenXOnlyValue: 100,
    fiveXMaxValue: 200,
    twoXMaxValue: Infinity,

    // Max times each dynamic multiplier can trigger per board
    maxPerBoard: { 10: 2, 5: 3, 2: 5 },

    // Minimum normal tiles between big boosts (5x or 10x); bypassed in endgame clutch
    bigBoostCooldownTiles: 1,

    // Endgame clutch: when <= endgameTiles remain, gap >= endgameMinGap, and
    // gap exceeds remaining base points, add endgameBonusChance to eligible rolls
    endgameTiles: 3,
    endgameMinGap: 1500,
    endgameBonusChance: 0.125,

    // Score-gap tiers (gap = max team score - min team score), checked top-down
    tiers: [
      { name: "Massive (4000+)",    minGap: 4000, chance10x: 0.35, chance5x: 0.375, chance2x: 0.375 },
      { name: "Huge (3000-3999)",   minGap: 3000, chance10x: 0.25, chance5x: 0.275, chance2x: 0.275 },
      { name: "Big (2000-2999)",    minGap: 2000, chance10x: 0.15, chance5x: 0.175, chance2x: 0.20 },
      { name: "Medium (1000-1999)", minGap: 1000, chance10x: 0.00, chance5x: 0.125, chance2x: 0.175 },
      { name: "Close (<1000)",      minGap: 0,    chance10x: 0.00, chance5x: 0.00,  chance2x: 0.15 }
    ]
  };

  function numericValue(v, fallback) {
    const n = typeof v === "number"
      ? v
      : Number(String(v === null || v === undefined ? "" : v).replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) ? n : fallback;
  }

  function createFreshState() {
    return {
      counts: { 2: 0, 5: 0, 10: 0 },
      tilesSinceBigBoost: 99
    };
  }

  function normalizeState(comeback, usedCount) {
    if (!comeback || typeof comeback !== "object" || usedCount === 0) {
      return createFreshState();
    }
    const counts = comeback.counts && typeof comeback.counts === "object"
      ? comeback.counts
      : {};
    return {
      counts: {
        2: Number(counts[2]) || 0,
        5: Number(counts[5]) || 0,
        10: Number(counts[10]) || 0
      },
      tilesSinceBigBoost: typeof comeback.tilesSinceBigBoost === "number"
        ? comeback.tilesSinceBigBoost
        : 99
    };
  }

  function getScoreGap(teams) {
    if (!Array.isArray(teams) || teams.length < 2) return 0;
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < teams.length; i++) {
      const s = Number(teams[i] && teams[i].score) || 0;
      if (s < min) min = s;
      if (s > max) max = s;
    }
    return Math.max(0, max - min);
  }

  function getBoardProgress(board) {
    let total = 0;
    let used = 0;
    let remainingBase = 0;
    const cats = (board && board.game && Array.isArray(board.game.categories))
      ? board.game.categories
      : [];
    const usedMap = (board && board.used && typeof board.used === "object")
      ? board.used
      : {};

    for (let ci = 0; ci < cats.length; ci++) {
      const clues = (cats[ci] && Array.isArray(cats[ci].clues)) ? cats[ci].clues : [];
      for (let qi = 0; qi < clues.length; qi++) {
        const clue = clues[qi];
        if (!clue) continue;
        total += 1;
        if (usedMap[ci + ":" + qi]) {
          used += 1;
        } else {
          remainingBase += numericValue(clue.value, (qi + 1) * 100);
        }
      }
    }

    return {
      total: total,
      used: used,
      remaining: Math.max(0, total - used),
      usedFraction: total > 0 ? used / total : 0,
      remainingBase: remainingBase
    };
  }

  function rollMultiplier(params) {
    const opts = params || {};
    const cfg = opts.config || COMEBACK_CONFIG;
    const board = opts.board;
    const teams = opts.teams || [];
    const base = Number(opts.baseValue) || 0;
    const clue = opts.clue;
    const enabled = opts.enabled !== false;
    const rng = typeof opts.rng === "function" ? opts.rng : Math.random;

    const usedCount = board && board.used ? Object.keys(board.used).length : 0;
    const cb = normalizeState(board && board.comeback, usedCount);

    if (!cfg.enabled || !enabled || !clue || clue.dailyDouble) {
      return { multiplier: 1, nextComeback: cb };
    }

    const progress = getBoardProgress(board);
    if (progress.usedFraction < cfg.minUsedFraction) {
      return { multiplier: 1, nextComeback: cb };
    }

    const gap = getScoreGap(teams);
    const tier = cfg.tiers.find(t => gap >= t.minGap) || cfg.tiers[cfg.tiers.length - 1];

    const endgameClutch =
      progress.remaining <= cfg.endgameTiles &&
      gap >= cfg.endgameMinGap &&
      gap > progress.remainingBase;
    const bonus = endgameClutch ? cfg.endgameBonusChance : 0;

    const canBigBoost =
      cb.tilesSinceBigBoost >= cfg.bigBoostCooldownTiles ||
      (endgameClutch && gap >= 2000);

    let chosen = 1;

    // 1) Try 10x (strictly $100 tiles only)
    if (
      canBigBoost &&
      base === cfg.tenXOnlyValue &&
      tier.chance10x > 0 &&
      (cb.counts[10] || 0) < (cfg.maxPerBoard[10] || 0)
    ) {
      if (rng() < Math.min(0.95, tier.chance10x + bonus)) chosen = 10;
    }

    // 2) Try 5x (strictly <= $200 tiles)
    if (
      chosen === 1 &&
      canBigBoost &&
      base <= cfg.fiveXMaxValue &&
      tier.chance5x > 0 &&
      (cb.counts[5] || 0) < (cfg.maxPerBoard[5] || 0)
    ) {
      if (rng() < Math.min(0.95, tier.chance5x + bonus)) chosen = 5;
    }

    // 3) Try 2x (any tile <= twoXMaxValue)
    if (
      chosen === 1 &&
      base <= cfg.twoXMaxValue &&
      tier.chance2x > 0 &&
      (cb.counts[2] || 0) < (cfg.maxPerBoard[2] || 0)
    ) {
      if (rng() < Math.min(0.95, tier.chance2x + bonus)) chosen = 2;
    }

    const next = {
      counts: {
        2: cb.counts[2] || 0,
        5: cb.counts[5] || 0,
        10: cb.counts[10] || 0
      },
      tilesSinceBigBoost: cb.tilesSinceBigBoost
    };

    if (chosen >= 5) {
      next.counts[chosen] = (next.counts[chosen] || 0) + 1;
      next.tilesSinceBigBoost = 0;
    } else {
      if (chosen === 2) next.counts[2] = (next.counts[2] || 0) + 1;
      next.tilesSinceBigBoost += 1;
    }

    return { multiplier: chosen, nextComeback: next };
  }

  const Comeback = {
    CONFIG: COMEBACK_CONFIG,
    createFreshState: createFreshState,
    normalizeState: normalizeState,
    getScoreGap: getScoreGap,
    getBoardProgress: getBoardProgress,
    rollMultiplier: rollMultiplier
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = Comeback;
  } else {
    root.Trivia = root.Trivia || {};
    root.Trivia.Comeback = Comeback;
    root.COMEBACK_CONFIG = COMEBACK_CONFIG;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

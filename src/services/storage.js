import { createCardState, reviewCard } from './srs.js';

const STORAGE_KEY = 'chessmaster_state_v1';

export const DEFAULT_STATE = {
  settings: {
    lang: 'th',
    theme: 'dark',
    boardTheme: 'green',
    soundEnabled: true,
    showCoordinates: true,
    engineDepth: 2,
    engineType: 'stockfish',
    dailyGoal: 5,
  },
  srs: {},
  customLines: [],
  puzzleStats: {
    rating: 1200,
    solvedIds: [],
    failedIds: [],
    streak: 0,
    bestStreak: 0,
  },
  reviewedGames: [],
  dailyActivity: {
    date: '',
    drills: 0,
    puzzles: 0,
    reviews: 0,
  },
  streakDays: 0,
  lastActiveDate: '',
};

let memoryFallback = null;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function getStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const testKey = '__chessmaster_test__';
      window.localStorage.setItem(testKey, '1');
      window.localStorage.removeItem(testKey);
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function getTodayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getTodayKey(d);
}

function mergeState(raw) {
  const base = clone(DEFAULT_STATE);
  if (!raw || typeof raw !== 'object') return base;

  return {
    ...base,
    ...raw,
    settings: {
      ...base.settings,
      ...(raw.settings && typeof raw.settings === 'object' ? raw.settings : {}),
    },
    srs: raw.srs && typeof raw.srs === 'object' ? { ...raw.srs } : {},
    customLines: Array.isArray(raw.customLines) ? raw.customLines : [],
    puzzleStats: {
      ...base.puzzleStats,
      ...(raw.puzzleStats && typeof raw.puzzleStats === 'object' ? raw.puzzleStats : {}),
      solvedIds: Array.isArray(raw.puzzleStats?.solvedIds) ? raw.puzzleStats.solvedIds : [],
      failedIds: Array.isArray(raw.puzzleStats?.failedIds) ? raw.puzzleStats.failedIds : [],
    },
    reviewedGames: Array.isArray(raw.reviewedGames) ? raw.reviewedGames : [],
    dailyActivity: {
      ...base.dailyActivity,
      ...(raw.dailyActivity && typeof raw.dailyActivity === 'object' ? raw.dailyActivity : {}),
    },
    streakDays: typeof raw.streakDays === 'number' ? raw.streakDays : 0,
    lastActiveDate: typeof raw.lastActiveDate === 'string' ? raw.lastActiveDate : '',
  };
}

function touchActivity(state, field) {
  const today = getTodayKey();
  const yesterday = getYesterdayKey();

  if (state.dailyActivity.date !== today) {
    state.dailyActivity = {
      date: today,
      drills: 0,
      puzzles: 0,
      reviews: 0,
    };
  }

  if (field && typeof state.dailyActivity[field] === 'number') {
    state.dailyActivity[field] += 1;
  }

  if (state.lastActiveDate === today) {
    // Already counted today
    return state;
  }

  if (state.lastActiveDate === yesterday) {
    state.streakDays = (state.streakDays || 0) + 1;
  } else {
    state.streakDays = 1;
  }
  state.lastActiveDate = today;
  return state;
}

export function loadState() {
  const storage = getStorage();
  if (!storage) {
    return memoryFallback ? mergeState(memoryFallback) : clone(DEFAULT_STATE);
  }

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return clone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return mergeState(parsed);
  } catch {
    return memoryFallback ? mergeState(memoryFallback) : clone(DEFAULT_STATE);
  }
}

export function saveState(state) {
  const normalized = mergeState(state);
  memoryFallback = clone(normalized);

  const storage = getStorage();
  if (!storage) return false;

  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

export function updateSettings(patch) {
  const state = loadState();
  state.settings = {
    ...state.settings,
    ...(patch && typeof patch === 'object' ? patch : {}),
  };
  saveState(state);
  return state.settings;
}

export function getLineProgress(lineId) {
  const state = loadState();
  return state.srs[lineId] || createCardState(lineId);
}

export function recordLineAttempt(lineId, quality) {
  const state = loadState();
  const current = state.srs[lineId] || createCardState(lineId);
  const updated = reviewCard(current, quality);
  state.srs[lineId] = updated;
  touchActivity(state, 'drills');
  saveState(state);
  return updated;
}

export function recordPuzzleResult(puzzleId, solved, puzzleRating = 1200) {
  const state = loadState();
  const stats = state.puzzleStats;
  const currentRating = Number(stats.rating) || 1200;
  const targetRating = Number(puzzleRating) || 1200;

  // Elo-style rating update (K = 24)
  const expected = 1 / (1 + Math.pow(10, (targetRating - currentRating) / 400));
  const actual = solved ? 1 : 0;
  const delta = Math.round(24 * (actual - expected));
  stats.rating = Math.max(400, Math.min(3000, currentRating + delta));

  if (solved) {
    if (!stats.solvedIds.includes(puzzleId)) {
      stats.solvedIds = [...stats.solvedIds, puzzleId];
    }
    stats.failedIds = stats.failedIds.filter((id) => id !== puzzleId);
    stats.streak = (stats.streak || 0) + 1;
    stats.bestStreak = Math.max(stats.bestStreak || 0, stats.streak);
  } else {
    if (!stats.solvedIds.includes(puzzleId) && !stats.failedIds.includes(puzzleId)) {
      stats.failedIds = [...stats.failedIds, puzzleId];
    }
    stats.streak = 0;
  }

  touchActivity(state, 'puzzles');
  saveState(state);
  return { ...stats, ratingDelta: delta };
}

export function saveReviewedGame(gameSummary) {
  const state = loadState();
  const id = gameSummary?.id || `game_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const entry = {
    ...gameSummary,
    id,
    savedAt: gameSummary?.savedAt || Date.now(),
  };

  const filtered = state.reviewedGames.filter((g) => g.id !== id);
  // Keep newest 50 reviewed games so localStorage stays lightweight
  state.reviewedGames = [entry, ...filtered].slice(0, 50);
  touchActivity(state, 'reviews');
  saveState(state);
  return entry;
}

export function deleteReviewedGame(id) {
  const state = loadState();
  state.reviewedGames = state.reviewedGames.filter((g) => g.id !== id);
  saveState(state);
  return state.reviewedGames;
}

export function addCustomLine(lineObj) {
  const state = loadState();
  const id = lineObj?.id || `custom_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const entry = {
    ...lineObj,
    id,
    createdAt: lineObj?.createdAt || Date.now(),
  };

  const filtered = state.customLines.filter((l) => l.id !== id);
  state.customLines = [entry, ...filtered];
  saveState(state);
  return entry;
}

export function deleteCustomLine(id) {
  const state = loadState();
  state.customLines = state.customLines.filter((l) => l.id !== id);
  if (state.srs[id]) {
    delete state.srs[id];
  }
  saveState(state);
  return state.customLines;
}

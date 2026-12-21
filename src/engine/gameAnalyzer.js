import { Chess } from 'chess.js';
import {
  MATE_SCORE,
  evaluatePosition,
  getMaterialBalance,
  getTopLines,
  scoreToWinProb,
} from './chessEngine.js';
import {
  CLASSIFICATIONS,
  classifyMove,
  computeAccuracy,
  getMoveExplanation,
} from './moveClassifier.js';

// Compact opening book built dynamically into position keys (board + turn + castling)
const OPENING_LINES = [
  // Open Games (1. e4 e5)
  'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O',
  'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O',
  'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5',
  'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 O-O',
  'e4 e5 Nf3 Nc6 d4 exd4 Nxd4',
  'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4',
  'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5',
  'e4 e5 Nf3 d6 d4',
  'e4 e5 Nc3 Nf6 Bc4',
  'e4 e5 f4 exf4',
  // Sicilian
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6',
  'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6',
  'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4',
  'e4 c5 Nf3 e6 d4 cxd4 Nxd4',
  'e4 c5 c3 d5 exd5 Qxd5',
  // French
  'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3',
  'e4 e6 d4 d5 Nc3 Bb4 e5 c5',
  'e4 e6 d4 d5 Nd2',
  // Caro-Kann
  'e4 c6 d4 d5 e5 Bf5 Nf3 e6',
  'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5',
  'e4 c6 d4 d5 exd5 cxd5',
  // Scandinavian / Pirc / Modern / Alekhine
  'e4 d5 exd5 Qxd5 Nc3 Qa5 d4',
  'e4 d5 exd5 Nf6 d4',
  'e4 d6 d4 Nf6 Nc3 g6',
  'e4 g6 d4 Bg7',
  'e4 Nf6 e5 Nd5',
  // Queen's Pawn Games (1. d4)
  'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3',
  'd4 d5 c4 dxc4 Nf3 Nf6 e3',
  'd4 d5 c4 c6 Nf3 Nf6 Nc3',
  'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6',
  'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6',
  'd4 Nf6 c4 g6 Nc3 d5',
  'd4 Nf6 c4 e6 Nc3 Bb4 e3',
  'd4 Nf6 c4 e6 Nf3 d5',
  'd4 Nf6 Bf4 d5 e3',
  // Flank Openings
  'c4 e5 Nc3 Nf6 Nf3 Nc6',
  'c4 c5 Nc3 Nc6 Nf3',
  'c4 Nf6 Nc3 e6',
  'Nf3 d5 d4 Nf6 c4',
  'Nf3 Nf6 g3 d5 Bg2',
];

function posBookKey(fen) {
  const parts = fen.trim().split(/\s+/);
  return `${parts[0]} ${parts[1]} ${parts[2]}`;
}

let BOOK_POSITIONS = null;
function getBookPositions() {
  if (BOOK_POSITIONS) return BOOK_POSITIONS;
  BOOK_POSITIONS = new Set();
  for (const line of OPENING_LINES) {
    const c = new Chess();
    BOOK_POSITIONS.add(posBookKey(c.fen()));
    for (const san of line.split(' ')) {
      try {
        const res = c.move(san);
        if (!res) break;
        BOOK_POSITIONS.add(posBookKey(c.fen()));
      } catch {
        break;
      }
    }
  }
  return BOOK_POSITIONS;
}

function emptyCounts() {
  const obj = {};
  for (const key of Object.keys(CLASSIFICATIONS)) {
    obj[key] = 0;
  }
  return obj;
}

function estimateRatingFromAccuracy(accuracy) {
  if (!Number.isFinite(accuracy) || accuracy <= 0) return 400;
  const clamped = Math.max(0, Math.min(100, accuracy));
  const elo = 400 + Math.pow(clamped / 100, 2.8) * 2400;
  return Math.max(400, Math.min(2800, Math.round(elo / 10) * 10));
}

function detectSacrifice(fenBefore, move, fenAfter, bestReplySan) {
  // Only non-pawn pieces qualify as dramatic sacrifices
  const pieceType = move.piece;
  if (pieceType === 'p' || pieceType === 'k') return false;

  const isWhite = move.color === 'w';
  const pieceVals = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const movedVal = pieceVals[pieceType] || 0;
  const capturedVal = move.captured ? pieceVals[move.captured] || 0 : 0;

  // Material immediately before the move (mover perspective)
  const balBefore = getMaterialBalance(fenBefore);
  const matBefore = isWhite ? balBefore.diff : -balBefore.diff;

  // Simulate opponent's best reply (from search PV) to see if material drops
  if (bestReplySan) {
    try {
      const c = new Chess(fenAfter);
      const reply = c.move(bestReplySan);
      if (reply) {
        const balAfterReply = getMaterialBalance(c.fen());
        const matAfterReply = isWhite ? balAfterReply.diff : -balAfterReply.diff;
        // Genuine material drop of at least 1 pawn (often 2+ for exchange/piece sac)
        if (matBefore - matAfterReply >= 1 && (reply.to === move.to || matBefore - matAfterReply >= 2)) {
          return true;
        }
      }
    } catch {
      // ignore invalid reply simulation
    }
  }

  // Fallback: capturing a lower-value piece on a square attacked by opponent
  if (movedVal > capturedVal + 1) {
    try {
      const c = new Chess(fenAfter);
      const oppCaptures = c.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured);
      if (oppCaptures.length > 0) {
        return true;
      }
    } catch {
      // ignore
    }
  }

  return false;
}

function normalizeSanSimple(san) {
  if (!san || typeof san !== 'string') return '';
  return san.trim().replace(/[!?]+$/, '');
}

function parseGameInput(pgnOrMoves, options = {}) {
  const defaultFen = new Chess().fen();
  let headers = {};
  let startingFen = options.startingFen || options.fen || defaultFen;
  let moves = [];

  if (typeof pgnOrMoves === 'string') {
    const chess = new Chess();
    // Try loading as PGN first
    let loaded = false;
    try {
      chess.loadPgn(pgnOrMoves.trim());
      moves = chess.history({ verbose: true });
      headers = typeof chess.getHeaders === 'function' ? chess.getHeaders() : (typeof chess.header === 'function' ? chess.header() : {});
      if (headers && headers.FEN) {
        startingFen = headers.FEN;
      } else {
        // Check if chess started from a non-standard position via SetUp/FEN
        const fenMatch = pgnOrMoves.match(/\[FEN\s+"([^"]+)"\]/);
        if (fenMatch && fenMatch[1]) startingFen = fenMatch[1];
      }
      loaded = true;
    } catch {
      loaded = false;
    }

    if (!loaded) {
      // Fallback: treat as space-separated SAN/UCI move list
      const tokens = pgnOrMoves
        .replace(/\{[^}]*\}/g, ' ')
        .replace(/\d+\.+/g, ' ')
        .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      const replay = new Chess(startingFen);
      for (const tok of tokens) {
        const res = replay.move(tok);
        if (!res) break;
        moves.push(res);
      }
    }
  } else if (Array.isArray(pgnOrMoves)) {
    const replay = new Chess(startingFen);
    for (const item of pgnOrMoves) {
      if (!item) continue;
      let res = null;
      if (typeof item === 'string') {
        const trimmed = item.trim();
        if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(trimmed)) {
          res = replay.move({
            from: trimmed.slice(0, 2).toLowerCase(),
            to: trimmed.slice(2, 4).toLowerCase(),
            promotion: trimmed[4] ? trimmed[4].toLowerCase() : undefined,
          });
        } else {
          res = replay.move(trimmed);
        }
      } else if (typeof item === 'object') {
        res = replay.move(item.san || { from: item.from, to: item.to, promotion: item.promotion });
      }
      if (!res) {
        throw new Error(`Illegal move in move list: ${JSON.stringify(item)}`);
      }
      moves.push(res);
    }
  } else if (pgnOrMoves && typeof pgnOrMoves.history === 'function') {
    // Chess instance: read-only, never mutate caller
    moves = pgnOrMoves.history({ verbose: true });
    headers =
      typeof pgnOrMoves.getHeaders === 'function'
        ? pgnOrMoves.getHeaders()
        : typeof pgnOrMoves.header === 'function'
        ? pgnOrMoves.header()
        : {};
    if (headers && headers.FEN) {
      startingFen = headers.FEN;
    }
  } else {
    throw new Error('Expected PGN string, move array, or Chess instance');
  }

  return { headers, startingFen, moves };
}

function buildGameSkeleton(parsed) {
  const replay = new Chess(parsed.startingFen);
  const plies = [];
  for (let i = 0; i < parsed.moves.length; i++) {
    const m = parsed.moves[i];
    const fenBefore = replay.fen();
    const played = replay.move({
      from: m.from,
      to: m.to,
      promotion: m.promotion || undefined,
    });
    if (!played) break;
    const fenAfter = replay.fen();
    plies.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: played.color,
      san: played.san,
      from: played.from,
      to: played.to,
      piece: played.piece,
      captured: played.captured || null,
      promotion: played.promotion || undefined,
      uci: `${played.from}${played.to}${played.promotion || ''}`,
      fenBefore,
      fenAfter,
      isCheckmate: replay.isCheckmate(),
      isDraw: replay.isDraw(),
    });
  }
  return plies;
}

function analyzeSinglePly(step, ctx, topLinesBefore, topLinesAfter) {
  const { bookMoves, bookSet, state } = ctx;
  const isWhite = step.color === 'w';
  const playedNorm = normalizeSanSimple(step.san);

  const bestLine = topLinesBefore[0] || null;
  const secondLine = topLinesBefore[1] || null;

  const beforeScore = bestLine ? bestLine.score : evaluatePosition(step.fenBefore);
  const beforeMate = bestLine ? bestLine.mate : null;
  const winProbBefore = scoreToWinProb(beforeScore, beforeMate);

  const bestMoveSan = bestLine ? bestLine.san : step.san;
  const bestMoveUci = bestLine ? bestLine.uci : step.uci;
  const bestMoveFrom = bestLine ? bestLine.from : step.from;
  const bestMoveTo = bestLine ? bestLine.to : step.to;
  const bestPv = bestLine ? bestLine.pv : [step.san];

  const isEngineBest = bestMoveSan && normalizeSanSimple(bestMoveSan) === playedNorm;

  // Evaluate resulting position at the EXACT same depth as before-eval (zero odd-even horizon mismatch!)
  let afterScore;
  let afterMate = null;
  let replyPv = [];

  if (step.isCheckmate) {
    afterScore = isWhite ? MATE_SCORE - 1 : -(MATE_SCORE - 1);
    afterMate = isWhite ? 1 : -1;
    replyPv = [step.san];
  } else if (step.isDraw) {
    afterScore = 0;
    afterMate = null;
    replyPv = [step.san];
  } else if (topLinesAfter && topLinesAfter[0]) {
    afterScore = topLinesAfter[0].score;
    afterMate = topLinesAfter[0].mate;
    replyPv = topLinesAfter[0].pv || [];
  } else if (bestLine) {
    afterScore = bestLine.score;
    afterMate = bestLine.mate;
    replyPv = bestLine.pv;
  } else {
    afterScore = evaluatePosition(step.fenAfter);
  }

  const winProbAfter = scoreToWinProb(afterScore, afterMate);

  const bestMoverWp = isWhite ? winProbBefore : 100 - winProbBefore;
  const afterMoverWp = isWhite ? winProbAfter : 100 - winProbAfter;
  const winProbLoss = isEngineBest
    ? 0
    : Math.max(0, Math.round((bestMoverWp - afterMoverWp) * 10) / 10);

  // Opening book detection
  const afterKey = posBookKey(step.fenAfter);
  const isBook =
    state.stillInBook &&
    step.ply <= bookMoves &&
    winProbLoss <= 6.0 &&
    bookSet.has(afterKey);
  if (!isBook && step.ply <= bookMoves) {
    state.stillInBook = false;
  }

  // Missed mate check (mover had forced mate before, lost it after)
  const hadForcedMate =
    beforeMate !== null && ((isWhite && beforeMate > 0) || (!isWhite && beforeMate < 0));
  const keptForcedMate =
    afterMate !== null && ((isWhite && afterMate > 0) || (!isWhite && afterMate < 0));
  const wasMateMissed = hadForcedMate && !keptForcedMate;

  // Only good move / sacrifice flags
  const secondBestEval = secondLine
    ? { score: secondLine.score, mate: secondLine.mate, winProb: secondLine.winProb }
    : null;
  const isOnlyGoodMove =
    secondLine !== null &&
    Math.abs(
      (isWhite ? bestLine.winProb : 100 - bestLine.winProb) -
        (isWhite ? secondLine.winProb : 100 - secondLine.winProb)
    ) >= 12;

  const firstReplySan = !isEngineBest ? replyPv[0] : (replyPv[0] || bestPv[1] || null);
  let wasInCheckBefore = false;
  try {
    wasInCheckBefore = new Chess(step.fenBefore).inCheck();
  } catch {
    wasInCheckBefore = false;
  }
  const isSacrifice =
    !isBook &&
    !wasInCheckBefore &&
    winProbLoss <= 2.5 &&
    detectSacrifice(step.fenBefore, step, step.fenAfter, firstReplySan);

  const classification = classifyMove({
    beforeEval: { score: beforeScore, mate: beforeMate, winProb: winProbBefore },
    afterEval: { score: afterScore, mate: afterMate, winProb: winProbAfter },
    bestEval: { score: beforeScore, mate: beforeMate, winProb: winProbBefore },
    bestMoveSan,
    playedMoveSan: step.san,
    isWhite,
    isBook,
    isOnlyGoodMove,
    isSacrifice,
    wasMateMissed,
    secondBestEval,
    opponentBlundered: state.prevOpponentBlundered,
  });

  state.prevOpponentBlundered =
    classification === 'blunder' || (classification === 'mistake' && winProbLoss >= 15);

  const explanationCtx = {
    playedMoveSan: step.san,
    bestMoveSan,
    beforeScore,
    afterScore,
    beforeMate,
    afterMate,
    winProbLoss,
  };

  return {
    ply: step.ply,
    moveNumber: step.moveNumber,
    color: step.color,
    san: step.san,
    from: step.from,
    to: step.to,
    uci: step.uci,
    fenBefore: step.fenBefore,
    fenAfter: step.fenAfter,
    classification,
    beforeScore,
    afterScore,
    beforeMate,
    afterMate,
    winProbBefore: Math.round(winProbBefore * 10) / 10,
    winProbAfter: Math.round(winProbAfter * 10) / 10,
    winProbLoss,
    bestMoveSan,
    bestMoveUci,
    bestMoveFrom,
    bestMoveTo,
    pv: bestPv,
    explanationTh: getMoveExplanation(classification, explanationCtx, 'th'),
    explanationEn: getMoveExplanation(classification, explanationCtx, 'en'),
  };
}

function finalizeAnalysis(headers, startingFen, analyzedMoves) {
  const whiteLosses = [];
  const blackLosses = [];
  const counts = {
    white: emptyCounts(),
    black: emptyCounts(),
  };

  const startScore = evaluatePosition(startingFen);
  const evalHistory = [
    {
      ply: 0,
      san: null,
      color: null,
      score: startScore,
      mate: null,
      winProb: Math.round(scoreToWinProb(startScore) * 10) / 10,
      fen: startingFen,
    },
  ];

  const criticalCandidates = [];
  const priorityMap = {
    brilliant: 95,
    blunder: 90,
    miss: 80,
    mistake: 60,
    great: 55,
    inaccuracy: 30,
  };

  for (const m of analyzedMoves) {
    const sideKey = m.color === 'w' ? 'white' : 'black';
    counts[sideKey][m.classification] = (counts[sideKey][m.classification] || 0) + 1;

    if (m.classification !== 'book') {
      if (m.color === 'w') whiteLosses.push(m.winProbLoss);
      else blackLosses.push(m.winProbLoss);
    }

    evalHistory.push({
      ply: m.ply,
      san: m.san,
      color: m.color,
      score: m.afterScore,
      mate: m.afterMate,
      winProb: m.winProbAfter,
      fen: m.fenAfter,
    });

    const pScore = priorityMap[m.classification] || 0;
    if (pScore > 0) {
      criticalCandidates.push({
        ply: m.ply,
        severity: pScore + m.winProbLoss,
      });
    }
  }

  criticalCandidates.sort((a, b) => b.severity - a.severity);
  const criticalMoments = criticalCandidates
    .slice(0, 8)
    .map((c) => c.ply)
    .sort((a, b) => a - b);

  const whiteAcc = computeAccuracy(whiteLosses);
  const blackAcc = computeAccuracy(blackLosses);

  return {
    headers,
    moves: analyzedMoves,
    evalHistory,
    accuracy: {
      white: whiteAcc,
      black: blackAcc,
    },
    counts,
    criticalMoments,
    estimatedRating: {
      white: estimateRatingFromAccuracy(whiteAcc),
      black: estimateRatingFromAccuracy(blackAcc),
    },
    startingFen,
  };
}

function computeTopLinesSafe(fen, depth, shouldCancel) {
  return getTopLines(fen, {
    multiPv: 2,
    depth,
    timeLimitMs: 1200,
    shouldCancel,
  });
}

/**
 * Analyze a full chess game (PGN string, move array, or Chess instance) synchronously.
 */
export function analyzeGame(pgnOrMoves, options = {}) {
  const { depth = 2, bookMoves = 6, onProgress = null, shouldCancel = null } = options;
  const parsed = parseGameInput(pgnOrMoves, options);
  const plies = buildGameSkeleton(parsed);
  const total = plies.length;
  const clampedDepth = Math.max(1, Math.min(5, depth));

  const ctx = {
    depth: clampedDepth,
    bookMoves,
    bookSet: getBookPositions(),
    shouldCancel,
    state: {
      stillInBook: true,
      prevOpponentBlundered: false,
    },
  };

  const analyzedMoves = [];
  let prevTopLines = total > 0 ? computeTopLinesSafe(plies[0].fenBefore, clampedDepth, shouldCancel) : [];

  for (let i = 0; i < total; i++) {
    if (shouldCancel && shouldCancel()) {
      throw new Error('Cancelled');
    }
    const step = plies[i];
    const nextTopLines =
      step.isCheckmate || step.isDraw
        ? []
        : computeTopLinesSafe(step.fenAfter, clampedDepth, shouldCancel);
    const moveObj = analyzeSinglePly(step, ctx, prevTopLines, nextTopLines);
    prevTopLines = nextTopLines;
    analyzedMoves.push(moveObj);
    if (onProgress) {
      onProgress({
        progress: Math.round(((i + 1) / total) * 100),
        current: i + 1,
        total,
        move: moveObj,
      });
    }
  }

  return finalizeAnalysis(parsed.headers, parsed.startingFen, analyzedMoves);
}

/**
 * Async game analyzer yielding between plies so Web Worker CANCEL messages interrupt immediately.
 * Supports optional `options.evaluateTopLines(fen)` to plug in Stockfish 19 WASM cleanly.
 */
export async function analyzeGameAsync(pgnOrMoves, options = {}) {
  const {
    depth = 2,
    bookMoves = 6,
    onProgress = null,
    shouldCancel = null,
    evaluateTopLines = null,
  } = options;
  const parsed = parseGameInput(pgnOrMoves, options);
  const plies = buildGameSkeleton(parsed);
  const total = plies.length;
  const clampedDepth = Math.max(1, Math.min(5, depth));

  const ctx = {
    depth: clampedDepth,
    bookMoves,
    bookSet: getBookPositions(),
    shouldCancel,
    state: {
      stillInBook: true,
      prevOpponentBlundered: false,
    },
  };

  const evalPosition = async (fen) => {
    if (typeof evaluateTopLines === 'function') {
      return evaluateTopLines(fen);
    }
    return computeTopLinesSafe(fen, clampedDepth, shouldCancel);
  };

  const analyzedMoves = [];
  let prevTopLines = total > 0 ? await evalPosition(plies[0].fenBefore) : [];

  for (let i = 0; i < total; i++) {
    if (shouldCancel && shouldCancel()) {
      throw new Error('Cancelled');
    }
    const step = plies[i];
    const nextTopLines =
      step.isCheckmate || step.isDraw
        ? []
        : await evalPosition(step.fenAfter);
    const moveObj = analyzeSinglePly(step, ctx, prevTopLines, nextTopLines);
    prevTopLines = nextTopLines;
    analyzedMoves.push(moveObj);
    if (onProgress) {
      onProgress({
        progress: Math.round(((i + 1) / total) * 100),
        current: i + 1,
        total,
        move: moveObj,
      });
    }
    // Yield to macrotask queue so worker receives CANCEL promptly
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return finalizeAnalysis(parsed.headers, parsed.startingFen, analyzedMoves);
}

/**
 * Convenience alias for analyzing a PGN string.
 */
export function analyzePgn(pgn, options = {}) {
  return analyzeGame(pgn, options);
}

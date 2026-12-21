import { Chess } from 'chess.js';
import { MATE_SCORE, scoreToWinProb } from './chessEngine.js';

/**
 * Resolve URL for the single-threaded Stockfish 19 Lite WASM worker script.
 * Works on root domains (localhost) AND subpaths (GitHub Pages /chessmaster-th/).
 */
export function getStockfishWorkerUrl() {
  if (typeof window === 'undefined') return './engine/stockfish-19-lite-single.js';
  const cleanHref = window.location.href.split(/[?#]/)[0];
  const baseDir = cleanHref.endsWith('/')
    ? cleanHref
    : cleanHref.slice(0, cleanHref.lastIndexOf('/') + 1);
  return `${baseDir}engine/stockfish-19-lite-single.js`;
}

export function isStockfishSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof WebAssembly !== 'undefined'
  );
}

/**
 * Map app depth setting (1..3) to crisp, mobile-friendly Stockfish depth.
 */
export function mapAnalysisDepth(appDepth = 2) {
  const d = Math.max(1, Math.min(3, Number(appDepth) || 2));
  if (d === 1) return 7;
  if (d === 2) return 10;
  return 13;
}

export function mapReviewDepth(appDepth = 2) {
  const d = Math.max(1, Math.min(3, Number(appDepth) || 2));
  if (d === 1) return 5;
  if (d === 2) return 7;
  return 10;
}

/**
 * Map PlayView bot preset to Stockfish UCI Skill Level (0..20) + depth + movetime.
 */
export function mapBotPresetToStockfish(skillLevel1to10 = 5, baseDepth = 2) {
  const s = Math.max(1, Math.min(10, Number(skillLevel1to10) || 5));
  if (s <= 2) return { skillLevel: 0, depth: 2, movetime: 200 };
  if (s <= 4) return { skillLevel: 4, depth: 4, movetime: 300 };
  if (s <= 6) return { skillLevel: 9, depth: 7, movetime: 450 };
  if (s <= 8) return { skillLevel: 14, depth: 10, movetime: 650 };
  return { skillLevel: 20, depth: Math.max(12, baseDepth + 10), movetime: 900 };
}

function uciToMoveObj(uci) {
  if (!uci || uci === '(none)' || uci.length < 4) return null;
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length >= 5 ? uci[4].toLowerCase() : undefined,
    uci,
  };
}

function uciPvToSan(fen, uciMoves = [], maxLen = 10) {
  const chess = new Chess(fen);
  const sans = [];
  const limit = Math.min(uciMoves.length, maxLen);
  for (let i = 0; i < limit; i++) {
    const parsed = uciToMoveObj(uciMoves[i]);
    if (!parsed) break;
    try {
      const m = chess.move({
        from: parsed.from,
        to: parsed.to,
        promotion: parsed.promotion,
      });
      if (!m) break;
      sans.push(m.san);
    } catch {
      break;
    }
  }
  return sans;
}

function parseInfoLine(line) {
  if (!line.startsWith('info ')) return null;
  if (!line.includes(' pv ')) return null;
  // Skip upperbound/lowerbound partial aspirations so eval stays steady
  if (line.includes(' upperbound') || line.includes(' lowerbound')) return null;

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const multiPvMatch = line.match(/\bmultipv\s+(\d+)/);
  const nodesMatch = line.match(/\bnodes\s+(\d+)/);
  const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
  const pvMatch = line.match(/\bpv\s+(.+)$/);

  if (!pvMatch || !scoreMatch) return null;

  const pvUci = pvMatch[1].trim().split(/\s+/).filter(Boolean);
  if (pvUci.length === 0) return null;

  return {
    depth: depthMatch ? Number(depthMatch[1]) : 1,
    rank: multiPvMatch ? Number(multiPvMatch[1]) : 1,
    nodes: nodesMatch ? Number(nodesMatch[1]) : 0,
    scoreType: scoreMatch[1],
    scoreValue: Number(scoreMatch[2]),
    pvUci,
  };
}

function normalizeEvalToWhite(scoreType, scoreValue, turn) {
  const sign = turn === 'w' ? 1 : -1;
  if (scoreType === 'mate') {
    const mateWhite = scoreValue * sign;
    const scoreWhite =
      mateWhite > 0
        ? MATE_SCORE - Math.abs(mateWhite) * 100
        : -MATE_SCORE + Math.abs(mateWhite) * 100;
    return { score: scoreWhite, mate: mateWhite === 0 ? (turn === 'w' ? -1 : 1) : mateWhite };
  }
  return { score: scoreValue * sign, mate: null };
}

function buildTopLinesFromMap(fen, turn, pvMap, lastDepth, maxPvLen = 10) {
  const ranks = Array.from(pvMap.keys()).sort((a, b) => a - b);
  const results = [];
  for (const rank of ranks) {
    const info = pvMap.get(rank);
    if (!info || !info.pvUci?.length) continue;
    const uci = info.pvUci[0];
    const parsed = uciToMoveObj(uci);
    if (!parsed) continue;
    const sanPv = uciPvToSan(fen, info.pvUci, maxPvLen);
    if (sanPv.length === 0) continue;
    const { score, mate } = normalizeEvalToWhite(info.scoreType, info.scoreValue, turn);
    results.push({
      rank,
      move: parsed,
      uci,
      san: sanPv[0],
      from: parsed.from,
      to: parsed.to,
      promotion: parsed.promotion,
      score,
      mate,
      winProb: scoreToWinProb(score, mate),
      pv: sanPv,
      depth: info.depth || lastDepth || 1,
      nodes: info.nodes || 0,
    });
  }
  return results;
}

function defaultHashMb() {
  if (typeof window === 'undefined') return 8;
  const isMobileOrTablet =
    (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
    window.innerWidth < 1024;
  return isMobileOrTablet ? 8 : 16;
}

/**
 * Create a managed single-threaded Stockfish 19 Lite WASM worker session.
 * Terminating cleanly frees WASM memory on unmount.
 */
export function createStockfishClient(options = {}) {
  if (!isStockfishSupported()) {
    throw new Error('Stockfish WASM is not supported in this browser.');
  }

  const hashMb = options.hashMb || defaultHashMb();
  const url = options.workerUrl || getStockfishWorkerUrl();
  const worker = new Worker(url);

  let ready = false;
  let terminated = false;
  let activeJob = null;
  let initPromise = null;
  let lastMultiPv = null;
  let lastSkillLevel = null;

  const lineListeners = new Set();

  worker.onmessage = (event) => {
    const line = String(event.data || '').trim();
    if (!line) return;
    for (const fn of Array.from(lineListeners)) {
      fn(line);
    }
  };

  worker.onerror = (err) => {
    const msg = err?.message || 'Stockfish worker failed to load';
    if (activeJob) {
      const job = activeJob;
      activeJob = null;
      job.reject(new Error(msg));
    }
    for (const fn of Array.from(lineListeners)) {
      fn(`__ERROR__:${msg}`);
    }
  };

  const waitForLine = (predicate, timeoutMs = 15000) =>
    new Promise((resolve, reject) => {
      if (terminated) {
        reject(new Error('Stockfish terminated'));
        return;
      }
      const timer = setTimeout(() => {
        lineListeners.delete(handler);
        reject(new Error('Stockfish timed out'));
      }, timeoutMs);

      const handler = (line) => {
        if (line.startsWith('__ERROR__:')) {
          clearTimeout(timer);
          lineListeners.delete(handler);
          reject(new Error(line.slice(10)));
          return;
        }
        if (predicate(line)) {
          clearTimeout(timer);
          lineListeners.delete(handler);
          resolve(line);
        }
      };
      lineListeners.add(handler);
    });

  const init = () => {
    if (ready) return Promise.resolve();
    if (initPromise) return initPromise;

    initPromise = (async () => {
      const uciWait = waitForLine((l) => l === 'uciok', 15000);
      worker.postMessage('uci');
      await uciWait;

      worker.postMessage(`setoption name Hash value ${hashMb}`);
      worker.postMessage('setoption name Ponder value false');

      const readyWait = waitForLine((l) => l === 'readyok', 10000);
      worker.postMessage('isready');
      await readyWait;

      ready = true;
    })();

    return initPromise;
  };

  const stopActive = () => {
    if (!activeJob) return;
    const prev = activeJob;
    activeJob = null;
    prev.cancelled = true;
    try {
      worker.postMessage('stop');
    } catch {
      // ignore
    }
    if (prev.cleanup) prev.cleanup();
    prev.reject(new Error('Cancelled'));
  };

  const runSearch = async ({
    fen,
    multiPv = 1,
    depth = 10,
    movetime = 1500,
    skillLevel = 20,
    onUpdate = null,
    shouldCancel = null,
  }) => {
    if (terminated) throw new Error('Stockfish terminated');
    await init();

    // Terminal positions (checkmate / stalemate / insufficient material) return immediately
    const chess = new Chess(fen);
    const turn = chess.turn();
    if (chess.isGameOver()) {
      if (chess.isCheckmate()) {
        const mateWhite = turn === 'w' ? -1 : 1;
        const scoreWhite = mateWhite > 0 ? MATE_SCORE : -MATE_SCORE;
        return { bestMove: null, score: scoreWhite, mate: mateWhite, depth: 0, nodes: 0, pv: [], lines: [] };
      }
      return { bestMove: null, score: 0, mate: null, depth: 0, nodes: 0, pv: [], lines: [] };
    }

    stopActive();

    const clampedMultiPv = Math.max(1, Math.min(5, Number(multiPv) || 1));
    const clampedSkill = Math.max(0, Math.min(20, Number(skillLevel) ?? 20));
    const clampedDepth = Math.max(1, Math.min(22, Number(depth) || 10));
    const clampedTime = Math.max(80, Math.min(10000, Number(movetime) || 1500));

    if (lastMultiPv !== clampedMultiPv) {
      worker.postMessage(`setoption name MultiPV value ${clampedMultiPv}`);
      lastMultiPv = clampedMultiPv;
    }
    if (lastSkillLevel !== clampedSkill) {
      worker.postMessage(`setoption name Skill Level value ${clampedSkill}`);
      lastSkillLevel = clampedSkill;
    }

    // Drain any prior stopped command before launching the new position
    const readyWait = waitForLine((l) => l === 'readyok', 5000);
    worker.postMessage('isready');
    await readyWait;

    if (shouldCancel?.() || terminated) {
      throw new Error('Cancelled');
    }

    return new Promise((resolve, reject) => {
      const pvMap = new Map();
      let lastDepth = 0;
      let lastNodes = 0;
      let lastEmitAt = 0;
      let lastDepthEmitted = 0;

      const job = {
        cancelled: false,
        reject,
        cleanup: null,
      };
      activeJob = job;

      const timeout = setTimeout(() => {
        if (activeJob !== job) return;
        try {
          worker.postMessage('stop');
        } catch {
          // ignore
        }
      }, clampedTime + 1500);

      const handler = (line) => {
        if (job.cancelled || activeJob !== job) return;
        if (shouldCancel?.()) {
          stopActive();
          return;
        }
        if (line.startsWith('__ERROR__:')) {
          cleanup();
          activeJob = null;
          reject(new Error(line.slice(10)));
          return;
        }

        const info = parseInfoLine(line);
        if (info) {
          // Track latest info per rank; reset map if a higher depth starts? Wait:
          // Stockfish always outputs multipv 1..K for each depth, so overwriting by rank keeps latest!
          pvMap.set(info.rank, info);
          lastDepth = Math.max(lastDepth, info.depth);
          lastNodes = Math.max(lastNodes, info.nodes);

          if (onUpdate && info.depth >= 5) {
            const now = Date.now();
            if (now - lastEmitAt >= 260 && info.depth > lastDepthEmitted) {
              lastEmitAt = now;
              lastDepthEmitted = info.depth;
              const liveLines = buildTopLinesFromMap(fen, turn, pvMap, lastDepth, 6);
              if (liveLines.length > 0) onUpdate(liveLines);
            }
          }
          return;
        }

        if (line.startsWith('bestmove ')) {
          cleanup();
          activeJob = null;
          const parts = line.split(/\s+/);
          const bestUci = parts[1];
          const lines = buildTopLinesFromMap(fen, turn, pvMap, lastDepth);
          let bestMoveObj = null;
          if (lines[0] && (!bestUci || bestUci === '(none)' || lines[0].uci === bestUci)) {
            bestMoveObj = {
              from: lines[0].from,
              to: lines[0].to,
              san: lines[0].san,
              promotion: lines[0].promotion,
              uci: lines[0].uci,
            };
          } else {
            const parsed = uciToMoveObj(bestUci);
            if (parsed) {
              const sans = uciPvToSan(fen, [bestUci], 1);
              if (sans[0]) {
                bestMoveObj = {
                  from: parsed.from,
                  to: parsed.to,
                  san: sans[0],
                  promotion: parsed.promotion,
                  uci: bestUci,
                };
              }
            }
          }

          const top = lines[0];
          resolve({
            bestMove: bestMoveObj,
            score: top?.score ?? 0,
            mate: top?.mate ?? null,
            depth: top?.depth ?? lastDepth,
            nodes: top?.nodes ?? lastNodes,
            pv: top?.pv ?? (bestMoveObj ? [bestMoveObj.san] : []),
            lines,
          });
        }
      };

      const cleanup = () => {
        clearTimeout(timeout);
        lineListeners.delete(handler);
      };
      job.cleanup = cleanup;

      lineListeners.add(handler);
      worker.postMessage(`position fen ${fen}`);
      worker.postMessage(`go depth ${clampedDepth} movetime ${clampedTime}`);
    });
  };

  return {
    init,
    stop: stopActive,
    terminate: () => {
      terminated = true;
      stopActive();
      lineListeners.clear();
      try {
        worker.terminate();
      } catch {
        // ignore
      }
    },
    searchBestMove: (fen, opts = {}) =>
      runSearch({
        fen,
        multiPv: 1,
        depth: opts.depth ?? 10,
        movetime: opts.movetime ?? opts.timeLimitMs ?? 800,
        skillLevel: opts.skillLevel ?? 20,
        shouldCancel: opts.shouldCancel,
      }),
    getTopLines: async (fen, opts = {}) => {
      const res = await runSearch({
        fen,
        multiPv: opts.multiPv ?? 3,
        depth: opts.depth ?? 12,
        movetime: opts.movetime ?? opts.timeLimitMs ?? 1200,
        skillLevel: 20,
        onUpdate: opts.onUpdate,
        shouldCancel: opts.shouldCancel,
      });
      return res.lines;
    },
  };
}

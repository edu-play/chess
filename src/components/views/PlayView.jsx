import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  Bot,
  Play,
  Undo2,
  Lightbulb,
  FlipVertical2,
  Flag,
  RotateCcw,
  FileSearch2,
  AlertTriangle,
  Sparkles,
  Trophy,
  Handshake,
  ShieldAlert,
  X,
} from 'lucide-react';
import ChessBoard from '../board/ChessBoard';
import EvalBar from '../board/EvalBar';
import MoveList from '../board/MoveList';
import { playMoveSound } from '../board/sound';
import {
  evaluatePosition,
  scoreToWinProb,
  searchBestMove,
  getMaterialBalance,
  getCapturedPieces,
} from '../../engine/chessEngine';
import EngineWorker from '../../engine/engineWorker?worker';
import {
  createStockfishClient,
  isStockfishSupported,
  mapBotPresetToStockfish,
} from '../../engine/stockfishClient';
import './CoreViews.css';

const BOT_LEVELS = [
  {
    id: 'beginner',
    elo: 800,
    nameTh: 'มือใหม่ (บอทต้นกล้า)',
    nameEn: 'Beginner',
    descTh: 'เดินพลาดบ่อย เหมาะฝึกจับกินฟรี',
    descEn: 'Friendly & forgiving, great for learning',
    depth: 1,
    skillLevel: 2,
    timeLimitMs: 300,
  },
  {
    id: 'club',
    elo: 1200,
    nameTh: 'ชมรม (บอทนนท์)',
    nameEn: 'Club',
    descTh: 'เข้าใจพื้นฐาน Opening และแทคติกง่ายๆ',
    descEn: 'Solid fundamentals with occasional slips',
    depth: 2,
    skillLevel: 4,
    timeLimitMs: 450,
  },
  {
    id: 'intermediate',
    elo: 1500,
    nameTh: 'ระดับกลาง (บอทก้อง)',
    nameEn: 'Intermediate',
    descTh: 'เล่นมีแผน ชอบวางหมากกดดันกลางกระดาน',
    descEn: 'Active plans and sharper tactics',
    depth: 2,
    skillLevel: 6,
    timeLimitMs: 650,
  },
  {
    id: 'advanced',
    elo: 1800,
    nameTh: 'ขั้นสูง (บอทสิริ)',
    nameEn: 'Advanced',
    descTh: 'คำนวณลึก ป้องกันเหนียวแน่น',
    descEn: 'Strong tactical awareness and defense',
    depth: 3,
    skillLevel: 8,
    timeLimitMs: 900,
  },
  {
    id: 'master',
    elo: 2100,
    nameTh: 'มาสเตอร์ (บอทปราณ)',
    nameEn: 'Master',
    descTh: 'เต็มกำลังเอนจิน ท้าทายทุกจังหวะ',
    descEn: 'Full engine strength for a serious test',
    depth: 3,
    skillLevel: 10,
    timeLimitMs: 1250,
  },
];

const PIECE_UNICODE = {
  p: '♟',
  n: '♞',
  b: '♝',
  r: '♜',
  q: '♛',
};

function renderCaptured(list) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const order = { q: 5, r: 4, b: 3, n: 2, p: 1 };
  const sorted = [...list].sort((a, b) => (order[b.toLowerCase()] || 0) - (order[a.toLowerCase()] || 0));
  return sorted.map((p) => PIECE_UNICODE[p.toLowerCase()] || '').join('');
}

function buildPgnFromMoves(moveList, whiteName, blackName, resultStr) {
  const g = new Chess();
  if (typeof g.setHeader === 'function') {
    g.setHeader('Event', 'ChessMaster Study vs Coach Bot');
    g.setHeader('Date', new Date().toISOString().slice(0, 10).replace(/-/g, '.'));
    g.setHeader('White', whiteName);
    g.setHeader('Black', blackName);
    g.setHeader('Result', resultStr || '*');
  } else if (typeof g.header === 'function') {
    g.header(
      'Event', 'ChessMaster Study vs Coach Bot',
      'Date', new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
      'White', whiteName,
      'Black', blackName,
      'Result', resultStr || '*'
    );
  }
  for (const m of moveList) {
    try {
      g.move(m.san || { from: m.from, to: m.to, promotion: m.promotion });
    } catch {
      break;
    }
  }
  return g.pgn();
}

export default function PlayView({ state, lang = 'th', onNavigate }) {
  const settings = state?.settings || {};
  const boardTheme = settings.boardTheme || 'green';
  const showCoordinates = settings.showCoordinates !== false;

  const [botId, setBotId] = useState('club');
  const [sideChoice, setSideChoice] = useState('w'); // 'w' | 'b' | 'random'
  const [coachMode, setCoachMode] = useState(true);

  const [gameStarted, setGameStarted] = useState(false);
  const [playerSide, setPlayerSide] = useState('w');
  const [orientation, setOrientation] = useState('w');

  const chessRef = useRef(new Chess());
  const [fen, setFen] = useState(() => chessRef.current.fen());
  const [moves, setMoves] = useState([]); // [{ ply, san, from, to, color, promotion }]
  const [lastMove, setLastMove] = useState(null);
  const [botThinking, setBotThinking] = useState(false);
  const [hintArrow, setHintArrow] = useState(null);
  const [coachToast, setCoachToast] = useState(null);
  const [evalState, setEvalState] = useState({ score: 0, mate: null });
  const [gameOver, setGameOver] = useState(null); // { outcome: 'win'|'loss'|'draw', result: '1-0'|'0-1'|'1/2-1/2', reasonTh, reasonEn, pgn }

  const preferredEngine = settings.engineType || 'stockfish';
  const useStockfishPref = preferredEngine === 'stockfish' && isStockfishSupported();

  const workerRef = useRef(null);
  const sfClientRef = useRef(null);
  const sfFailedRef = useRef(false);
  const reqIdRef = useRef(0);
  const pendingRef = useRef(new Map());
  const botTimerRef = useRef(null);

  const selectedBot = useMemo(
    () => BOT_LEVELS.find((b) => b.id === botId) || BOT_LEVELS[1],
    [botId]
  );

  // Clean up Stockfish & lazy JS EngineWorker on unmount
  useEffect(() => {
    return () => {
      if (botTimerRef.current) clearTimeout(botTimerRef.current);
      if (sfClientRef.current) {
        try {
          sfClientRef.current.terminate();
        } catch {
          // ignore
        }
        sfClientRef.current = null;
      }
      if (workerRef.current) {
        try {
          workerRef.current.terminate();
        } catch {
          // ignore
        }
        workerRef.current = null;
      }
      pendingRef.current.clear();
    };
  }, []);

  const ensureJsWorker = useCallback(() => {
    if (workerRef.current) return workerRef.current;
    try {
      const worker = new EngineWorker();
      worker.onmessage = (e) => {
        const { id, type, result, error } = e.data || {};
        const pending = pendingRef.current.get(id);
        if (!pending) return;
        if (type === 'RESULT') {
          pendingRef.current.delete(id);
          pending.resolve(result);
        } else if (type === 'ERROR') {
          pendingRef.current.delete(id);
          pending.reject(new Error(error || 'Engine worker error'));
        }
      };
      worker.onerror = () => {
        workerRef.current = null;
      };
      workerRef.current = worker;
      return worker;
    } catch {
      workerRef.current = null;
      return null;
    }
  }, []);

  const queryEngineBest = useCallback(
    async (targetFen, options = {}) => {
      // Try Stockfish 19 WASM first when enabled
      if (useStockfishPref && !sfFailedRef.current) {
        try {
          if (!sfClientRef.current) {
            sfClientRef.current = createStockfishClient();
          }
          const sfOpts = mapBotPresetToStockfish(options.skillLevel ?? 10, options.depth ?? 2);
          const sfRes = await sfClientRef.current.searchBestMove(targetFen, {
            depth: sfOpts.depth,
            movetime: Math.min(options.timeLimitMs || sfOpts.movetime, 1000),
            skillLevel: sfOpts.skillLevel,
          });
          if (sfRes) return sfRes;
        } catch (err) {
          if (err?.message === 'Cancelled') return null;
          sfFailedRef.current = true;
          try {
            sfClientRef.current?.terminate();
          } catch {
            // ignore
          }
          sfClientRef.current = null;
        }
      }

      const worker = ensureJsWorker();
      if (worker) {
        return new Promise((resolve) => {
          const id = ++reqIdRef.current;
          const timeout = setTimeout(() => {
            pendingRef.current.delete(id);
            try {
              resolve(searchBestMove(targetFen, options));
            } catch {
              resolve(null);
            }
          }, Math.max(2500, (options.timeLimitMs || 1000) + 1800));

          pendingRef.current.set(id, {
            resolve: (res) => {
              clearTimeout(timeout);
              resolve(res);
            },
            reject: (err) => {
              clearTimeout(timeout);
              const msg = String(err?.message || err || '');
              if (msg === 'Cancelled') {
                resolve(null);
                return;
              }
              try {
                resolve(searchBestMove(targetFen, options));
              } catch {
                resolve(null);
              }
            },
          });

          try {
            worker.postMessage({ id, type: 'EVAL_BEST', fen: targetFen, options });
          } catch {
            clearTimeout(timeout);
            pendingRef.current.delete(id);
            try {
              resolve(searchBestMove(targetFen, options));
            } catch {
              resolve(null);
            }
          }
        });
      }

      return new Promise((resolve) => {
        setTimeout(() => {
          try {
            resolve(searchBestMove(targetFen, options));
          } catch {
            resolve(null);
          }
        }, 20);
      });
    },
    [ensureJsWorker, useStockfishPref]
  );

  const cancelPendingBot = useCallback(() => {
    if (botTimerRef.current) {
      clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    if (sfClientRef.current) {
      try {
        sfClientRef.current.stop();
      } catch {
        // ignore
      }
    }
    if (workerRef.current) {
      try {
        workerRef.current.postMessage({ type: 'CANCEL' });
      } catch {
        // ignore
      }
    }
    pendingRef.current.clear();
    setBotThinking(false);
  }, []);

  const finishGame = useCallback(
    (outcome, resultStr, reasonTh, reasonEn, finalMoves, pSide) => {
      const whiteName = pSide === 'w' ? (lang === 'th' ? 'คุณ' : 'You') : `${selectedBot.nameEn} (${selectedBot.elo})`;
      const blackName = pSide === 'b' ? (lang === 'th' ? 'คุณ' : 'You') : `${selectedBot.nameEn} (${selectedBot.elo})`;
      const pgn = buildPgnFromMoves(finalMoves, whiteName, blackName, resultStr);
      playMoveSound('gameOver');
      setGameOver({ outcome, result: resultStr, reasonTh, reasonEn, pgn });
      setBotThinking(false);
    },
    [lang, selectedBot]
  );

  const checkGameOver = useCallback(
    (game, finalMoves, pSide) => {
      if (!game.isGameOver()) return false;
      if (game.isCheckmate()) {
        // Side to move is checkmated
        const loser = game.turn();
        const winner = loser === 'w' ? 'b' : 'w';
        const outcome = winner === pSide ? 'win' : 'loss';
        const resultStr = winner === 'w' ? '1-0' : '0-1';
        finishGame(
          outcome,
          resultStr,
          winner === pSide ? 'รุกจน! คุณเป็นฝ่ายชนะ' : 'รุกจน! บอทเป็นฝ่ายชนะ',
          winner === pSide ? 'Checkmate! You win.' : 'Checkmate! Bot wins.',
          finalMoves,
          pSide
        );
        return true;
      }
      let reasonTh = 'เสมอ';
      let reasonEn = 'Draw';
      if (game.isStalemate()) {
        reasonTh = 'อับ (Stalemate) — เสมอกัน';
        reasonEn = 'Draw by stalemate';
      } else if (game.isThreefoldRepetition()) {
        reasonTh = 'เดินซ้ำตำแหน่ง 3 ครั้ง — เสมอกัน';
        reasonEn = 'Draw by threefold repetition';
      } else if (game.isInsufficientMaterial()) {
        reasonTh = 'ตัวหมากไม่เพียงพอที่จะรุกจน — เสมอกัน';
        reasonEn = 'Draw by insufficient material';
      }
      finishGame('draw', '1/2-1/2', reasonTh, reasonEn, finalMoves, pSide);
      return true;
    },
    [finishGame]
  );

  const playSoundForMove = (moveObj, game) => {
    if (game.isCheckmate() || game.isCheck()) {
      playMoveSound('check');
    } else if (moveObj.promotion) {
      playMoveSound('promote');
    } else if (moveObj.flags && (moveObj.flags.includes('k') || moveObj.flags.includes('q'))) {
      playMoveSound('castle');
    } else if (moveObj.captured) {
      playMoveSound('capture');
    } else {
      playMoveSound('move');
    }
  };

  const triggerBotMove = useCallback(
    (currentFen, pSide, currentMoves) => {
      setBotThinking(true);
      botTimerRef.current = setTimeout(async () => {
        const res = await queryEngineBest(currentFen, {
          depth: selectedBot.depth,
          timeLimitMs: selectedBot.timeLimitMs,
          skillLevel: selectedBot.skillLevel,
        });

        const game = chessRef.current;
        if (game.fen() !== currentFen || game.isGameOver()) {
          setBotThinking(false);
          return;
        }

        let played = null;
        if (res?.bestMove?.from && res?.bestMove?.to) {
          try {
            played = game.move({
              from: res.bestMove.from,
              to: res.bestMove.to,
              promotion: res.bestMove.promotion || 'q',
            });
          } catch {
            played = null;
          }
        }
        if (!played) {
          const legal = game.moves({ verbose: true });
          if (legal.length > 0) {
            const pick = legal[Math.floor(Math.random() * legal.length)];
            played = game.move(pick);
          }
        }

        setBotThinking(false);
        if (!played) return;

        const nextMoves = [
          ...currentMoves,
          {
            ply: currentMoves.length + 1,
            san: played.san,
            from: played.from,
            to: played.to,
            color: played.color,
            promotion: played.promotion,
          },
        ];

        setFen(game.fen());
        setMoves(nextMoves);
        setLastMove({ from: played.from, to: played.to });
        setHintArrow(null);
        playSoundForMove(played, game);

        try {
          const score = res?.score ?? evaluatePosition(game.fen());
          setEvalState({ score, mate: res?.mate ?? null });
        } catch {
          // ignore
        }

        checkGameOver(game, nextMoves, pSide);
      }, 320);
    },
    [checkGameOver, queryEngineBest, selectedBot]
  );

  const startNewGame = useCallback(() => {
    cancelPendingBot();
    const resolvedSide =
      sideChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : sideChoice;

    chessRef.current = new Chess();
    const startFen = chessRef.current.fen();

    setPlayerSide(resolvedSide);
    setOrientation(resolvedSide);
    setFen(startFen);
    setMoves([]);
    setLastMove(null);
    setHintArrow(null);
    setCoachToast(null);
    setEvalState({ score: 0, mate: null });
    setGameOver(null);
    setGameStarted(true);

    if (resolvedSide === 'b') {
      triggerBotMove(startFen, resolvedSide, []);
    }
  }, [cancelPendingBot, sideChoice, triggerBotMove]);

  const handlePlayerMove = useCallback(
    ({ from, to, promotion }) => {
      if (!gameStarted || gameOver || botThinking) return false;
      const game = chessRef.current;
      if (game.turn() !== playerSide) return false;

      const fenBefore = game.fen();
      let beforeScore = 0;
      let bestBefore = null;
      if (coachMode) {
        try {
          beforeScore = evaluatePosition(fenBefore);
        } catch {
          beforeScore = 0;
        }
      }

      let moveObj = null;
      try {
        moveObj = game.move({ from, to, promotion: promotion || 'q' });
      } catch {
        return false;
      }
      if (!moveObj) return false;

      const nextFen = game.fen();
      const nextMoves = [
        ...moves,
        {
          ply: moves.length + 1,
          san: moveObj.san,
          from: moveObj.from,
          to: moveObj.to,
          color: moveObj.color,
          promotion: moveObj.promotion,
        },
      ];

      setFen(nextFen);
      setMoves(nextMoves);
      setLastMove({ from: moveObj.from, to: moveObj.to });
      setHintArrow(null);
      setCoachToast(null);
      playSoundForMove(moveObj, game);

      // Quick live eval update
      let afterScore = 0;
      try {
        afterScore = evaluatePosition(nextFen);
        setEvalState({ score: afterScore, mate: null });
      } catch {
        // ignore
      }

      // Coach Mode blunder detection (non-blocking; sequences cleanly before bot turn to avoid worker cancellation)
      const shouldCheckCoach = coachMode && !game.isGameOver();
      let loss = 0;
      if (shouldCheckCoach) {
        const beforeProb = scoreToWinProb(beforeScore);
        const afterProb = scoreToWinProb(afterScore);
        loss = playerSide === 'w' ? beforeProb - afterProb : afterProb - beforeProb;
      }

      if (!checkGameOver(game, nextMoves, playerSide)) {
        if (shouldCheckCoach && loss >= 14) {
          queryEngineBest(fenBefore, { depth: 2, timeLimitMs: 320, skillLevel: 10 }).then((res) => {
            bestBefore = res?.bestMove;
            const isBlunder = loss >= 22;
            const altSan = bestBefore?.san;
            if (!altSan || altSan !== moveObj.san) {
              setCoachToast({
                severity: isBlunder ? 'blunder' : 'mistake',
                arrow: bestBefore ? { from: bestBefore.from, to: bestBefore.to } : null,
                playedSan: moveObj.san,
                bestSan: altSan,
                messageTh: isBlunder
                  ? `ตา ${moveObj.san} อาจเป็น Blunder!${altSan ? ` ลองดู ${altSan} แทน` : ''}`
                  : `ตา ${moveObj.san} เสียเปรียบพอสมควร${altSan ? ` (${altSan} ดีกว่า)` : ''}`,
                messageEn: isBlunder
                  ? `${moveObj.san} looks like a blunder!${altSan ? ` Consider ${altSan}.` : ''}`
                  : `${moveObj.san} drops advantage.${altSan ? ` ${altSan} was stronger.` : ''}`,
              });
            }
            if (chessRef.current.fen() === nextFen && !chessRef.current.isGameOver()) {
              triggerBotMove(nextFen, playerSide, nextMoves);
            }
          });
        } else {
          triggerBotMove(nextFen, playerSide, nextMoves);
        }
      }
      return true;
    },
    [botThinking, checkGameOver, coachMode, gameOver, gameStarted, moves, playerSide, queryEngineBest, triggerBotMove]
  );

  const handleUndo = () => {
    if (!gameStarted || gameOver) return;
    cancelPendingBot();
    const game = chessRef.current;
    if (moves.length === 0) return;

    // Undo back to player's turn (usually 2 plies if bot already replied)
    let pliesToUndo = 0;
    if (game.turn() === playerSide && moves.length >= 2) {
      pliesToUndo = 2;
    } else if (game.turn() !== playerSide) {
      pliesToUndo = 1;
    }
    for (let i = 0; i < pliesToUndo; i++) {
      game.undo();
    }

    const nextMoves = moves.slice(0, moves.length - pliesToUndo);
    setMoves(nextMoves);
    setFen(game.fen());
    const last = nextMoves[nextMoves.length - 1];
    setLastMove(last ? { from: last.from, to: last.to } : null);
    setHintArrow(null);
    setCoachToast(null);
    try {
      setEvalState({ score: evaluatePosition(game.fen()), mate: null });
    } catch {
      // ignore
    }
  };

  const handleHint = async () => {
    if (!gameStarted || gameOver || botThinking) return;
    const game = chessRef.current;
    if (game.turn() !== playerSide) return;

    const res = await queryEngineBest(game.fen(), { depth: 2, timeLimitMs: 650, skillLevel: 10 });
    if (res?.bestMove?.from && res?.bestMove?.to) {
      setHintArrow({
        from: res.bestMove.from,
        to: res.bestMove.to,
        san: res.bestMove.san,
        color: '#26C2C9',
        showArrow: false,
      });
    }
  };

  const handleRevealHintArrow = () => {
    setHintArrow((prev) => (prev ? { ...prev, showArrow: true } : prev));
  };

  const handleResign = () => {
    if (!gameStarted || gameOver) return;
    cancelPendingBot();
    const resultStr = playerSide === 'w' ? '0-1' : '1-0';
    finishGame(
      'loss',
      resultStr,
      'คุณขอยอมแพ้',
      'You resigned.',
      moves,
      playerSide
    );
  };

  const handleReviewThisGame = () => {
    const pgn = gameOver?.pgn
      ? gameOver.pgn
      : buildPgnFromMoves(
          moves,
          playerSide === 'w' ? 'You' : `${selectedBot.nameEn} (${selectedBot.elo})`,
          playerSide === 'b' ? 'You' : `${selectedBot.nameEn} (${selectedBot.elo})`,
          '*'
        );
    onNavigate?.('review', {
      pgn,
      autoAnalyze: true,
      gameTitle:
        lang === 'th'
          ? `เกมกับ ${selectedBot.nameTh} (${selectedBot.elo})`
          : `Game vs ${selectedBot.nameEn} (${selectedBot.elo})`,
    });
  };

  const matInfo = useMemo(() => {
    try {
      return {
        balance: getMaterialBalance(fen),
        captured: getCapturedPieces(fen),
      };
    } catch {
      return { balance: { white: 0, black: 0, diff: 0 }, captured: { byWhite: [], byBlack: [] } };
    }
  }, [fen]);

  const arrows = useMemo(() => {
    const list = [];
    if (hintArrow?.showArrow) {
      list.push({ from: hintArrow.from, to: hintArrow.to, color: hintArrow.color || '#26C2C9' });
    }
    return list;
  }, [hintArrow]);

  const hintHighlightSquare = hintArrow && !hintArrow.showArrow ? hintArrow.from : null;

  const topIsWhite = orientation === 'b';
  const topSide = topIsWhite ? 'w' : 'b';
  const botIsTop = topSide !== playerSide;

  const renderPlayerStrip = (isBot) => {
    const side = isBot ? (playerSide === 'w' ? 'b' : 'w') : playerSide;
    const isTurn = gameStarted && !gameOver && chessRef.current.turn() === side;
    const capturedList = side === 'w' ? matInfo.captured.byWhite : matInfo.captured.byBlack;
    const diffForSide = side === 'w' ? matInfo.balance.diff : -matInfo.balance.diff;

    return (
      <div className={`cv-player-strip${isTurn ? ' cv-player-strip--active' : ''}`}>
        <div className="cv-player-left">
          <div className={`cv-avatar ${isBot ? 'cv-avatar--bot' : 'cv-avatar--user'}`}>
            {isBot ? <Bot size={18} /> : side === 'w' ? '♔' : '♚'}
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="cv-player-name">
              <span>
                {isBot
                  ? lang === 'th' ? selectedBot.nameTh : selectedBot.nameEn
                  : lang === 'th' ? 'คุณ' : 'You'}
              </span>
              {isBot && <span className="cv-elo-tag">{selectedBot.elo}</span>}
            </div>
            <div className="cv-captured-row">
              <span>{renderCaptured(capturedList)}</span>
              {diffForSide > 0 && <span className="cv-mat-diff">+{diffForSide}</span>}
            </div>
          </div>
        </div>
        {isBot && botThinking && (
          <span className="cv-thinking-dot">
            <span className="cv-pulse" />
            {lang === 'th' ? 'กำลังคิด...' : 'Thinking...'}
          </span>
        )}
      </div>
    );
  };

  return (
    <div className="cv-page">
      <div className="cv-play-header">
        <div>
          <h1 className="cv-page-title">
            <Bot size={22} color="var(--accent)" />
            {lang === 'th' ? 'เล่นกับโค้ชบอท' : 'Play vs Coach Bot'}
          </h1>
          <p className="cv-page-sub">
            {lang === 'th'
              ? 'ฝึกซ้อมออฟไลน์ 100% พร้อมโหมดโค้ชเตือน Blunder และส่งไปวิเคราะห์ต่อทันที'
              : '100% offline play with optional blunder coach and instant game review.'}
          </p>
        </div>

        {gameStarted && (
          <button
            type="button"
            className="cv-btn cv-btn--sm"
            onClick={() => {
              cancelPendingBot();
              setGameStarted(false);
              setGameOver(null);
            }}
          >
            <RotateCcw size={14} />
            <span>{lang === 'th' ? 'เปลี่ยนระดับบอท' : 'Change Bot'}</span>
          </button>
        )}
      </div>

      <div className="cv-play-layout">
        {/* ── Board Column ──────────────────────────────────────────────── */}
        <div className="cv-board-column">
          {renderPlayerStrip(botIsTop)}

          <div className="cv-board-stage">
            {coachMode && (
              <div className="cv-eval-col">
                <EvalBar
                  score={evalState.score}
                  mate={evalState.mate}
                  orientation={orientation}
                  showLabel
                />
              </div>
            )}
            <div className="cv-board-stage-inner">
              <ChessBoard
                fen={fen}
                orientation={orientation}
                onMove={handlePlayerMove}
                lastMove={lastMove}
                arrows={arrows}
                interactive={gameStarted && !gameOver && !botThinking}
                disabled={!gameStarted || !!gameOver}
                showCoordinates={showCoordinates}
                boardTheme={boardTheme}
                highlightSquare={hintHighlightSquare}
              />
            </div>
          </div>

          {renderPlayerStrip(!botIsTop)}

          {/* Coach Blunder Warning Toast */}
          {coachToast && (
            <div
              className={`cv-coach-toast${
                coachToast.severity === 'mistake' ? ' cv-coach-toast--mistake' : ''
              }`}
              role="alert"
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
                <AlertTriangle
                  size={18}
                  color={coachToast.severity === 'mistake' ? 'var(--cls-mistake)' : 'var(--cls-blunder)'}
                  style={{ flexShrink: 0, marginTop: '1px' }}
                />
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                    {lang === 'th' ? 'คำแนะนำจากโค้ช' : 'Coach Alert'}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {lang === 'th' ? coachToast.messageTh : coachToast.messageEn}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexShrink: 0 }}>
                {coachToast.arrow && (
                  <button
                    type="button"
                    className="cv-btn cv-btn--sm"
                    onClick={() =>
                      setHintArrow({
                        from: coachToast.arrow.from,
                        to: coachToast.arrow.to,
                        color: '#52B788',
                        showArrow: true,
                      })
                    }
                  >
                    {lang === 'th' ? 'ดูตาแนะนำ' : 'Show'}
                  </button>
                )}
                <button
                  type="button"
                  className="cv-modal-close"
                  onClick={() => setCoachToast(null)}
                  aria-label="Dismiss"
                >
                  <X size={15} />
                </button>
              </div>
            </div>
          )}

          {/* Controls */}
          <div className="cv-controls-bar">
            <button
              type="button"
              className="cv-btn cv-btn--sm"
              onClick={handleUndo}
              disabled={!gameStarted || !!gameOver || moves.length === 0}
              title={lang === 'th' ? 'ย้อนตา' : 'Undo'}
            >
              <Undo2 size={15} />
              <span>{lang === 'th' ? 'ย้อนตา' : 'Undo'}</span>
            </button>

            <button
              type="button"
              className={`cv-btn cv-btn--sm${hintArrow && !hintArrow.showArrow ? ' cv-btn--primary' : ''}`}
              onClick={hintArrow && !hintArrow.showArrow ? handleRevealHintArrow : handleHint}
              disabled={!gameStarted || !!gameOver || botThinking}
              title={
                hintArrow && !hintArrow.showArrow
                  ? lang === 'th'
                    ? 'เฉลยลูกศร'
                    : 'Show Arrow'
                  : lang === 'th'
                    ? 'คำใบ้'
                    : 'Hint'
              }
            >
              <Lightbulb size={15} />
              <span>
                {hintArrow && !hintArrow.showArrow
                  ? lang === 'th'
                    ? 'เฉลย'
                    : 'Reveal'
                  : lang === 'th'
                    ? 'คำใบ้'
                    : 'Hint'}
              </span>
            </button>

            <button
              type="button"
              className="cv-btn cv-btn--sm"
              onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
              title={lang === 'th' ? 'กลับกระดาน' : 'Flip'}
            >
              <FlipVertical2 size={15} />
              <span>{lang === 'th' ? 'กลับด้าน' : 'Flip'}</span>
            </button>

            <button
              type="button"
              className="cv-btn cv-btn--sm"
              onClick={startNewGame}
              title={lang === 'th' ? 'เริ่มเกมใหม่' : 'New Game'}
            >
              <RotateCcw size={15} />
              <span>{lang === 'th' ? 'ใหม่' : 'New'}</span>
            </button>

            <button
              type="button"
              className="cv-btn cv-btn--sm cv-btn--danger"
              onClick={handleResign}
              disabled={!gameStarted || !!gameOver}
              title={lang === 'th' ? 'ยอมแพ้' : 'Resign'}
            >
              <Flag size={15} />
              <span>{lang === 'th' ? 'ยอมแพ้' : 'Resign'}</span>
            </button>
          </div>
        </div>

        {/* ── Side Panel: Setup OR Active MoveList ──────────────────────── */}
        <div className="cv-play-side">
          {!gameStarted ? (
            <div className="cv-panel" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <span className="cv-field-label">
                  {lang === 'th' ? 'เลือกระดับความยากของบอท' : 'Select Bot Strength'}
                </span>
                <div className="cv-bot-grid">
                  {BOT_LEVELS.map((bot) => {
                    const active = bot.id === botId;
                    return (
                      <button
                        key={bot.id}
                        type="button"
                        className={`cv-bot-option${active ? ' cv-bot-option--active' : ''}`}
                        onClick={() => setBotId(bot.id)}
                      >
                        <div>
                          <div className="cv-bot-option-name">
                            {lang === 'th' ? bot.nameTh : bot.nameEn}
                          </div>
                          <div className="cv-bot-option-desc">
                            {lang === 'th' ? bot.descTh : bot.descEn}
                          </div>
                        </div>
                        <span className="cv-elo-tag">~{bot.elo}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="cv-field-label">
                  {lang === 'th' ? 'เลือกฝ่าย' : 'Play As'}
                </span>
                <div className="cv-segmented">
                  {[
                    { id: 'w', label: lang === 'th' ? '♔ ขาว' : '♔ White' },
                    { id: 'random', label: lang === 'th' ? 'สุ่ม' : 'Random' },
                    { id: 'b', label: lang === 'th' ? '♚ ดำ' : '♚ Black' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`cv-seg-btn${sideChoice === opt.id ? ' cv-seg-btn--active' : ''}`}
                      onClick={() => setSideChoice(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="cv-toggle-row" style={{ padding: '0.25rem 0' }}>
                <div className="cv-toggle-info">
                  <span className="cv-toggle-title" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Sparkles size={15} color="var(--gold)" />
                    {lang === 'th' ? 'โหมดโค้ช (Coach Mode)' : 'Coach Mode'}
                  </span>
                  <span className="cv-toggle-desc">
                    {lang === 'th'
                      ? 'แสดงแถบ Eval และแจ้งเตือนเมื่อเดิน Blunder'
                      : 'Live EvalBar + warning toast on blunders'}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={coachMode}
                  className={`cv-switch${coachMode ? ' cv-switch--on' : ''}`}
                  onClick={() => setCoachMode((v) => !v)}
                >
                  <span className="cv-switch-knob" />
                </button>
              </div>

              <button
                type="button"
                className="cv-btn cv-btn--primary cv-btn--lg cv-btn--full"
                onClick={startNewGame}
              >
                <Play size={18} />
                <span>{lang === 'th' ? 'เริ่มเกมเลย' : 'Start Game'}</span>
              </button>
            </div>
          ) : (
            <div className="cv-panel" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div className="cv-section-header" style={{ marginBottom: 0 }}>
                <h2 className="cv-section-title">
                  {lang === 'th' ? 'บันทึกการเดินหมาก' : 'Move List'}
                </h2>
                <button
                  type="button"
                  className="cv-btn cv-btn--sm"
                  onClick={() => setCoachMode((v) => !v)}
                >
                  <Sparkles size={13} color={coachMode ? 'var(--accent)' : 'var(--text-muted)'} />
                  <span>{coachMode ? (lang === 'th' ? 'โค้ชเปิด' : 'Coach ON') : (lang === 'th' ? 'โค้ชปิด' : 'Coach OFF')}</span>
                </button>
              </div>

              <div className="cv-movelist-wrap">
                <MoveList
                  moves={moves}
                  currentPly={moves.length}
                  onSelectPly={() => {}}
                  lang={lang}
                />
              </div>

              {moves.length > 0 && (
                <button
                  type="button"
                  className="cv-btn cv-btn--full"
                  onClick={handleReviewThisGame}
                >
                  <FileSearch2 size={16} />
                  <span>{lang === 'th' ? 'นำเกมนี้ไปวิเคราะห์' : 'Review This Game'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── Game Over Modal ─────────────────────────────────────────────── */}
      {gameOver && (
        <div className="cv-modal-backdrop" role="dialog" aria-modal="true">
          <div className="cv-modal cv-modal--sm">
            <div className="cv-modal-body">
              <div className="cv-gameover-hero">
                <div className={`cv-gameover-icon cv-gameover-icon--${gameOver.outcome}`}>
                  {gameOver.outcome === 'win' ? (
                    <Trophy size={30} />
                  ) : gameOver.outcome === 'draw' ? (
                    <Handshake size={30} />
                  ) : (
                    <ShieldAlert size={30} />
                  )}
                </div>
                <h2 className="cv-gameover-title">
                  {gameOver.outcome === 'win'
                    ? lang === 'th' ? 'ยอดเยี่ยม! คุณชนะแล้ว' : 'Victory!'
                    : gameOver.outcome === 'draw'
                      ? lang === 'th' ? 'จบเกมเสมอ' : 'Game Drawn'
                      : lang === 'th' ? 'จบเกม' : 'Game Over'}
                </h2>
                <p className="cv-gameover-reason">
                  {lang === 'th' ? gameOver.reasonTh : gameOver.reasonEn}
                </p>
              </div>

              <div className="cv-gameover-stats">
                <div className="cv-mini-stat">
                  <div className="cv-mini-stat-label">{lang === 'th' ? 'ผลการแข่งขัน' : 'Result'}</div>
                  <div className="cv-mini-stat-val">{gameOver.result}</div>
                </div>
                <div className="cv-mini-stat">
                  <div className="cv-mini-stat-label">{lang === 'th' ? 'จำนวนตา' : 'Moves'}</div>
                  <div className="cv-mini-stat-val">{Math.ceil(moves.length / 2)}</div>
                </div>
              </div>

              <button
                type="button"
                className="cv-btn cv-btn--primary cv-btn--lg cv-btn--full"
                onClick={handleReviewThisGame}
              >
                <FileSearch2 size={18} />
                <span>{lang === 'th' ? 'วิเคราะห์เกมนี้ (Review)' : 'Review This Game'}</span>
              </button>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="cv-btn"
                  onClick={startNewGame}
                >
                  <RotateCcw size={15} />
                  <span>{lang === 'th' ? 'เล่นอีกครั้ง' : 'Rematch'}</span>
                </button>
                <button
                  type="button"
                  className="cv-btn"
                  onClick={() => setGameOver(null)}
                >
                  <span>{lang === 'th' ? 'ดูกระดาน' : 'Inspect Board'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

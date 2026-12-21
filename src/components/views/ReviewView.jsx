import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  FileSearch,
  FlipVertical2,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react';
import ChessBoard from '../board/ChessBoard';
import EvalBar from '../board/EvalBar';
import MoveList from '../board/MoveList';
import EvalGraph from '../board/EvalGraph';
import { playMoveSound } from '../board/sound';
import { SAMPLE_GAMES } from '../../data/sampleGames';
import { CLASSIFICATIONS } from '../../engine/moveClassifier';
import { analyzeGame, analyzeGameAsync } from '../../engine/gameAnalyzer';
import { formatScore } from '../../engine/chessEngine';
import EngineWorker from '../../engine/engineWorker?worker';
import {
  createStockfishClient,
  isStockfishSupported,
  mapReviewDepth,
} from '../../engine/stockfishClient';
import { t } from '../../data/i18n';
import './TrainerViews.css';

const CLS_ORDER = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'blunder',
  'miss',
];

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function AccuracyRing({ value = 0, color = '#52B788' }) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  const r = 27;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 100);
  return (
    <div className="tv-ring-wrap">
      <svg width="66" height="66" viewBox="0 0 66 66" style={{ transform: 'rotate(-90deg)' }}>
        <circle cx="33" cy="33" r={r} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="6" />
        <circle
          cx="33"
          cy="33"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.5s ease' }}
        />
      </svg>
      <div className="tv-ring-value">{clamped.toFixed(1)}%</div>
    </div>
  );
}

export default function ReviewView({
  state = {},
  onUpdateState,
  lang = 'th',
  initialPayload = null,
}) {
  const isTh = lang === 'th';
  const boardTheme = state?.settings?.boardTheme || 'green';
  const showCoordinates = state?.settings?.showCoordinates !== false;
  const engineDepth = Math.min(3, Math.max(1, state?.settings?.engineDepth || 2));
  const preferredEngine = state?.settings?.engineType || 'stockfish';
  const useStockfishPref = preferredEngine === 'stockfish' && isStockfishSupported();
  const savedGames = state?.reviewedGames || [];

  const [pgnInput, setPgnInput] = useState('');
  const [pgnError, setPgnError] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [activeEngineLabel, setActiveEngineLabel] = useState(useStockfishPref ? 'Stockfish 19' : 'JS Engine');
  const [progress, setProgress] = useState({ pct: 0, current: 0, total: 0, move: '' });
  const [analysis, setAnalysis] = useState(null);
  const [activeMeta, setActiveMeta] = useState(null);
  const [currentPly, setCurrentPly] = useState(0);
  const [orientation, setOrientation] = useState('w');

  // Retry Mistake / Blunder interactive mode
  const [retryActive, setRetryActive] = useState(false);
  const [retryFen, setRetryFen] = useState('');
  const [retryResult, setRetryResult] = useState(null); // null | 'correct' | 'wrong'
  const [wrongMove, setWrongMove] = useState(null);

  const workerRef = useRef(null);
  const sfClientRef = useRef(null);
  const cancelRef = useRef(false);
  const wrongTimerRef = useRef(null);
  const lastPayloadPgnRef = useRef(null);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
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
      }
    };
  }, []);

  const persistReviewedGame = useCallback(
    (result, meta, pgn) => {
      if (typeof onUpdateState !== 'function' || !result) return;
      const whiteName = meta?.white || result.headers?.White || (isTh ? 'ขาว' : 'White');
      const blackName = meta?.black || result.headers?.Black || (isTh ? 'ดำ' : 'Black');
      const entry = {
        id: meta?.id || `rev_${Date.now()}`,
        titleTh: meta?.titleTh || `${whiteName} vs ${blackName}`,
        titleEn: meta?.titleEn || `${whiteName} vs ${blackName}`,
        white: whiteName,
        black: blackName,
        result: result.headers?.Result || meta?.result || '*',
        accuracy: result.accuracy,
        estimatedRating: result.estimatedRating,
        movesCount: result.moves?.length || 0,
        pgn,
        reviewedAt: Date.now(),
      };
      const today = getTodayStr();
      onUpdateState((prev) => {
        const list = (prev?.reviewedGames || []).filter((g) => g.pgn !== pgn);
        const prevDaily = prev?.dailyActivity || { date: today, drills: 0, puzzles: 0, reviews: 0 };
        const isSame = prevDaily.date === today;
        return {
          ...prev,
          reviewedGames: [entry, ...list].slice(0, 15),
          dailyActivity: {
            date: today,
            drills: isSame ? prevDaily.drills || 0 : 0,
            puzzles: isSame ? prevDaily.puzzles || 0 : 0,
            reviews: (isSame ? prevDaily.reviews || 0 : 0) + 1,
          },
          lastActiveDate: today,
        };
      });
    },
    [onUpdateState, isTh]
  );

  const runAnalysis = useCallback(
    async (pgn, meta = null) => {
      const cleaned = (pgn || '').trim();
      if (!cleaned) {
        setPgnError(isTh ? 'กรุณาวาง PGN ก่อนเริ่มวิเคราะห์' : 'Please paste a PGN first.');
        return;
      }

      // Validate PGN with chess.js first
      try {
        const checkChess = new Chess();
        checkChess.loadPgn(cleaned);
        if (checkChess.history().length === 0) throw new Error('Empty');
      } catch {
        setPgnError(isTh ? 'รูปแบบ PGN ไม่ถูกต้องหรือไม่พบตาเดิน' : 'Invalid PGN or no moves found.');
        return;
      }

      setPgnError('');
      setAnalyzing(true);
      setRetryActive(false);
      setRetryResult(null);
      setActiveMeta(meta);
      setProgress({ pct: 0, current: 0, total: 1, move: '' });
      cancelRef.current = false;

      const finish = (result) => {
        setAnalyzing(false);
        if (!result || cancelRef.current) return;
        setAnalysis(result);
        setCurrentPly(result.moves?.length > 0 ? 1 : 0);
        playMoveSound('correct');
        persistReviewedGame(result, meta, cleaned);
      };

      const onProgressUpdate = (p) => {
        if (typeof p === 'number') {
          setProgress((prev) => ({ ...prev, pct: Math.round(p) }));
        } else if (p) {
          setProgress({
            pct: Math.round(p.progress || 0),
            current: p.current || 0,
            total: p.total || 1,
            move: p.move || '',
          });
        }
      };

      // 1. Try Stockfish 19 Lite WASM first when enabled
      if (useStockfishPref) {
        let sfClient = null;
        try {
          if (sfClientRef.current) {
            try {
              sfClientRef.current.terminate();
            } catch {
              // ignore
            }
          }
          sfClient = createStockfishClient({ hashMb: 16 });
          sfClientRef.current = sfClient;
          setActiveEngineLabel('Stockfish 19');
          const sfDepth = mapReviewDepth(engineDepth);
          const sfTime = engineDepth === 1 ? 260 : engineDepth === 2 ? 480 : 800;

          const result = await analyzeGameAsync(cleaned, {
            depth: Math.min(2, engineDepth),
            bookMoves: 6,
            shouldCancel: () => cancelRef.current,
            onProgress: onProgressUpdate,
            evaluateTopLines: (fen) =>
              sfClient.getTopLines(fen, {
                multiPv: 2,
                depth: sfDepth,
                movetime: sfTime,
                shouldCancel: () => cancelRef.current,
              }),
          });
          sfClient.terminate();
          if (sfClientRef.current === sfClient) sfClientRef.current = null;
          finish(result);
          return;
        } catch (err) {
          if (sfClient) {
            try {
              sfClient.terminate();
            } catch {
              // ignore
            }
            if (sfClientRef.current === sfClient) sfClientRef.current = null;
          }
          if (cancelRef.current || err?.message === 'Cancelled') {
            setAnalyzing(false);
            return;
          }
          // Fall through gracefully to built-in JS engineWorker
        }
      }

      // 2. Fallback: JS Web Worker (or main thread)
      setActiveEngineLabel('JS Engine');
      let workerStarted = false;
      try {
        if (workerRef.current) {
          try {
            workerRef.current.terminate();
          } catch {
            // ignore
          }
        }
        const worker = new EngineWorker();
        workerRef.current = worker;
        const reqId = Date.now();
        workerStarted = true;

        worker.onmessage = (e) => {
          const msg = e.data;
          if (!msg || msg.id !== reqId) return;
          if (msg.type === 'PROGRESS') {
            onProgressUpdate(msg);
          } else if (msg.type === 'RESULT') {
            finish(msg.result);
            try {
              worker.terminate();
            } catch {
              // ignore
            }
            workerRef.current = null;
          } else if (msg.type === 'ERROR') {
            setAnalyzing(false);
            setPgnError(msg.error || (isTh ? 'วิเคราะห์ไม่สำเร็จ' : 'Analysis failed'));
          }
        };

        worker.onerror = () => {
          workerRef.current = null;
          runFallback();
        };

        worker.postMessage({
          id: reqId,
          type: 'ANALYZE_GAME',
          pgn: cleaned,
          options: { depth: Math.min(2, engineDepth), bookMoves: 6 },
        });
      } catch {
        workerStarted = false;
      }

      const runFallback = async () => {
        try {
          const result = await analyzeGame(cleaned, {
            depth: 1,
            bookMoves: 6,
            shouldCancel: () => cancelRef.current,
            onProgress: onProgressUpdate,
          });
          finish(result);
        } catch (err) {
          setAnalyzing(false);
          setPgnError(err?.message || (isTh ? 'เกิดข้อผิดพลาดในการวิเคราะห์' : 'Analysis error'));
        }
      };

      if (!workerStarted) {
        await runFallback();
      }
    },
    [engineDepth, isTh, persistReviewedGame, useStockfishPref]
  );

  // Auto-analyze if launched via initialPayload.pgn
  useEffect(() => {
    if (initialPayload?.pgn && initialPayload.pgn !== lastPayloadPgnRef.current) {
      lastPayloadPgnRef.current = initialPayload.pgn;
      setPgnInput(initialPayload.pgn);
      runAnalysis(initialPayload.pgn, initialPayload.meta || null);
    }
  }, [initialPayload, runAnalysis]);

  const handleCancel = () => {
    cancelRef.current = true;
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
        workerRef.current.postMessage({ type: 'CANCEL' });
        workerRef.current.terminate();
      } catch {
        // ignore
      }
      workerRef.current = null;
    }
    setAnalyzing(false);
  };

  const handleDeleteHistory = (id, e) => {
    e.stopPropagation();
    if (typeof onUpdateState === 'function') {
      onUpdateState((prev) => ({
        ...prev,
        reviewedGames: (prev?.reviewedGames || []).filter((g) => g.id !== id),
      }));
    }
  };

  // Current ply metadata
  const moves = analysis?.moves || [];
  const evalHistory = analysis?.evalHistory || [];
  const currentMoveObj = currentPly > 0 ? moves[currentPly - 1] : null;
  const startingFen = analysis?.startingFen || new Chess().fen();
  const displayFen = retryActive
    ? retryFen
    : currentMoveObj
      ? currentMoveObj.fenAfter
      : startingFen;

  const displayEvalNode = evalHistory[currentPly] || evalHistory[0] || { score: 0, mate: null, winProb: 50 };

  const classificationsMap = useMemo(() => {
    const map = {};
    for (const m of moves) {
      map[m.ply] = m.classification;
    }
    return map;
  }, [moves]);

  // Badges on board destination square
  const boardBadges = useMemo(() => {
    if (retryActive || !currentMoveObj) return {};
    const cls = CLASSIFICATIONS[currentMoveObj.classification];
    if (!cls || !currentMoveObj.to) return {};
    return {
      [currentMoveObj.to]: {
        symbol: cls.symbol,
        color: cls.color,
        label: isTh ? cls.labelTh : cls.labelEn,
      },
    };
  }, [retryActive, currentMoveObj, isTh]);

  // Best-move arrow overlay when viewing non-best move
  const boardArrows = useMemo(() => {
    if (retryActive || !currentMoveObj) return [];
    const weak = ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(currentMoveObj.classification);
    if (weak && currentMoveObj.bestMoveFrom && currentMoveObj.bestMoveTo) {
      return [{ from: currentMoveObj.bestMoveFrom, to: currentMoveObj.bestMoveTo, color: '#52B788' }];
    }
    return [];
  }, [retryActive, currentMoveObj]);

  const goToPly = useCallback(
    (ply) => {
      const clamped = Math.max(0, Math.min(moves.length, ply));
      setCurrentPly(clamped);
      setRetryActive(false);
      setRetryResult(null);
      setWrongMove(null);
    },
    [moves.length]
  );

  useEffect(() => {
    if (!analysis) return;
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPly(currentPly - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToPly(currentPly + 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        goToPly(moves.length);
      } else if (e.key === 'f' || e.key === 'F') {
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [analysis, currentPly, moves.length, goToPly]);

  const jumpToNextCritical = () => {
    const crits = analysis?.criticalMoments || [];
    const next = crits.find((p) => p > currentPly) ?? crits[0];
    if (typeof next === 'number') goToPly(next);
  };

  // Start interactive retry on a mistake/blunder/miss
  const canRetry =
    currentMoveObj &&
    ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(currentMoveObj.classification) &&
    currentMoveObj.bestMoveSan;

  const startRetry = () => {
    if (!canRetry) return;
    setRetryActive(true);
    setRetryFen(currentMoveObj.fenBefore);
    setRetryResult(null);
    setWrongMove(null);
    setOrientation(currentMoveObj.color === 'b' ? 'b' : 'w');
  };

  const handleRetryMove = ({ from, to, promotion }) => {
    if (!retryActive || !currentMoveObj) return false;
    const chess = new Chess(currentMoveObj.fenBefore);
    let attempt;
    try {
      attempt = chess.move({ from, to, promotion: promotion || 'q' });
    } catch {
      return false;
    }
    if (!attempt) return false;

    if (
      attempt.san === currentMoveObj.bestMoveSan ||
      (from === currentMoveObj.bestMoveFrom && to === currentMoveObj.bestMoveTo)
    ) {
      setRetryFen(chess.fen());
      setRetryResult('correct');
      playMoveSound('brilliant');
      return true;
    }

    setRetryResult('wrong');
    setWrongMove({ from, to });
    playMoveSound('wrong');
    if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
    wrongTimerRef.current = setTimeout(() => setWrongMove(null), 650);
    return false;
  };

  // ==================== RENDER: ANALYZING PROGRESS ====================
  if (analyzing) {
    return (
      <div className="tv-page">
        <div className="tv-card tv-empty" style={{ minHeight: 300 }}>
          <Loader2 size={42} className="tv-spin" color="#52B788" />
          <h2 className="tv-title" style={{ fontSize: '1.2rem' }}>
            {isTh
              ? `กำลังวิเคราะห์เกมด้วย ${activeEngineLabel}...`
              : `Analyzing your game with ${activeEngineLabel}...`}
          </h2>
          <p className="tv-muted" style={{ margin: 0 }}>
            {progress.total > 1
              ? isTh
                ? `ตาเดินที่ ${progress.current}/${progress.total} ${progress.move ? `(${progress.move})` : ''}`
                : `Move ${progress.current}/${progress.total} ${progress.move ? `(${progress.move})` : ''}`
              : isTh
                ? 'กำลังเตรียมเอนจิน...'
                : 'Preparing engine...'}
          </p>
          <div className="tv-progress-track" style={{ maxWidth: 360 }}>
            <div className="tv-progress-fill" style={{ width: `${Math.max(4, progress.pct)}%` }} />
          </div>
          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: '#52B788' }}>
            {progress.pct}%
          </span>
          <button className="tv-btn tv-btn-danger tv-btn-sm" onClick={handleCancel}>
            {isTh ? 'ยกเลิก' : 'Cancel'}
          </button>
        </div>
      </div>
    );
  }

  // ==================== RENDER: PICKER / LANDING ====================
  if (!analysis) {
    return (
      <div className="tv-page">
        <div className="tv-header">
          <div>
            <h1 className="tv-title">{t('review.title', lang) !== 'review.title' ? t('review.title', lang) : isTh ? 'วิเคราะห์เกม (Game Review)' : 'Game Review'}</h1>
            <p className="tv-subtitle">
              {isTh
                ? 'ตรวจความแม่นยำ หา Blunder และฝึกเดินตาที่ดีกว่าแบบ chess.com'
                : 'Accuracy score, move classifications, and interactive mistake retry.'}
            </p>
          </div>
        </div>

        {/* Paste Custom PGN */}
        <div className="tv-card">
          <div className="tv-card-header">
            <h3 className="tv-card-title">
              <FileSearch size={17} color="#52B788" />
              {isTh ? 'วาง PGN เกมของคุณเพื่อวิเคราะห์' : 'Paste Your PGN to Review'}
            </h3>
          </div>
          <textarea
            className="tv-textarea"
            rows={4}
            placeholder="1. e4 e5 2. Nf3 Nc6 3. Bc4 ..."
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
          />
          {pgnError && <p className="tv-error-text">{pgnError}</p>}
          <div className="tv-controls" style={{ justifyContent: 'flex-end' }}>
            <button className="tv-btn tv-btn-primary" onClick={() => runAnalysis(pgnInput)}>
              <Sparkles size={16} />
              {isTh ? 'เริ่มวิเคราะห์เกม' : 'Analyze Game'}
            </button>
          </div>
        </div>

        {/* 4 Classic / Instructive Sample Games */}
        <div className="tv-card-header">
          <h2 className="tv-card-title" style={{ fontSize: '1.02rem' }}>
            <Trophy size={17} color="#D4A843" />
            {isTh ? 'เกมตัวอย่างระดับตำนาน & เกมฝึกสอน' : 'Classic & Instructive Sample Games'}
          </h2>
        </div>

        <div className="tv-sample-grid">
          {(SAMPLE_GAMES || []).map((g) => (
            <button
              key={g.id}
              className="tv-sample-card"
              onClick={() => runAnalysis(g.pgn, g)}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span className="tv-badge tv-badge-eco">{g.eco || 'PGN'}</span>
                <span className="tv-badge">{g.year} • {g.result}</span>
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 700 }}>
                  {isTh ? g.titleTh : g.titleEn}
                </h3>
                <p className="tv-muted" style={{ margin: '2px 0 0' }}>
                  {g.white} vs {g.black}
                </p>
              </div>
              <p className="tv-opening-desc">{isTh ? g.descriptionTh : g.descriptionEn}</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#52B788', fontSize: '0.82rem', fontWeight: 600 }}>
                <Play size={14} /> {isTh ? 'วิเคราะห์เกมนี้' : 'Review This Game'}
              </div>
            </button>
          ))}
        </div>

        {/* Reviewed Games History */}
        {savedGames.length > 0 && (
          <div className="tv-card">
            <div className="tv-card-header">
              <h3 className="tv-card-title">
                <Clock size={16} />
                {isTh ? 'ประวัติเกมที่เคยวิเคราะห์' : 'Recent Reviewed Games'}
              </h3>
            </div>
            <div className="tv-line-list">
              {savedGames.map((g) => (
                <button
                  key={g.id}
                  className="tv-line-item"
                  onClick={() => runAnalysis(g.pgn, g)}
                >
                  <div className="tv-line-item-info">
                    <span className="tv-line-item-name">
                      {isTh ? g.titleTh || `${g.white} vs ${g.black}` : g.titleEn || `${g.white} vs ${g.black}`}
                    </span>
                    <span className="tv-line-item-meta">
                      <span>{g.result}</span>
                      <span>•</span>
                      <span style={{ color: '#F2EFE9' }}>
                        W: {Number(g.accuracy?.white || 0).toFixed(1)}%
                      </span>
                      <span>•</span>
                      <span style={{ color: '#A9A49A' }}>
                        B: {Number(g.accuracy?.black || 0).toFixed(1)}%
                      </span>
                    </span>
                  </div>
                  <span
                    role="button"
                    tabIndex={0}
                    className="tv-btn tv-btn-ghost tv-btn-icon"
                    style={{ minWidth: 28, minHeight: 28, padding: 4 }}
                    onClick={(e) => handleDeleteHistory(g.id, e)}
                    aria-label={isTh ? 'ลบ' : 'Delete'}
                  >
                    <Trash2 size={14} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== RENDER: REVIEW RESULTS ====================
  const currentCls = currentMoveObj ? CLASSIFICATIONS[currentMoveObj.classification] : null;
  const whiteCounts = analysis.counts?.white || {};
  const blackCounts = analysis.counts?.black || {};
  const whiteAcc = analysis.accuracy?.white ?? 0;
  const blackAcc = analysis.accuracy?.black ?? 0;

  return (
    <div className="tv-page">
      <div className="tv-header">
        <div className="tv-header-left">
          <button
            className="tv-btn tv-btn-ghost tv-btn-icon"
            onClick={() => {
              setAnalysis(null);
              setRetryActive(false);
            }}
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="tv-title" style={{ fontSize: '1.15rem' }}>
              {activeMeta
                ? isTh
                  ? activeMeta.titleTh || `${activeMeta.white} vs ${activeMeta.black}`
                  : activeMeta.titleEn || `${activeMeta.white} vs ${activeMeta.black}`
                : `${analysis.headers?.White || 'White'} vs ${analysis.headers?.Black || 'Black'}`}
            </h1>
            <p className="tv-subtitle">
              {analysis.headers?.Result || activeMeta?.result || '*'} • {moves.length} {isTh ? 'ตาเดินครึ่ง (plies)' : 'plies'}
            </p>
          </div>
        </div>
        <div className="tv-header-actions">
          {(analysis.criticalMoments || []).length > 0 && (
            <button className="tv-btn tv-btn-gold tv-btn-sm" onClick={jumpToNextCritical}>
              <AlertTriangle size={14} />
              {isTh ? 'จุดเปลี่ยนเกม' : 'Critical Move'}
            </button>
          )}
        </div>
      </div>

      <div className="tv-layout">
        {/* Board Column */}
        <div className="tv-board-col">
          <div className="tv-eval-horizontal">
            <EvalBar
              score={displayEvalNode.score ?? 0}
              mate={displayEvalNode.mate ?? null}
              winProb={displayEvalNode.winProb ?? 50}
              orientation={orientation}
              horizontal
            />
          </div>

          <div className="tv-board-stage">
            <div className="tv-eval-vertical">
              <EvalBar
                score={displayEvalNode.score ?? 0}
                mate={displayEvalNode.mate ?? null}
                winProb={displayEvalNode.winProb ?? 50}
                orientation={orientation}
              />
            </div>
            <div className="tv-board-frame">
              <ChessBoard
                fen={displayFen}
                orientation={orientation}
                onMove={retryActive ? handleRetryMove : undefined}
                interactive={retryActive && retryResult !== 'correct'}
                lastMove={retryActive ? null : currentMoveObj ? { from: currentMoveObj.from, to: currentMoveObj.to } : null}
                arrows={boardArrows}
                badges={boardBadges}
                wrongMove={wrongMove}
                showCoordinates={showCoordinates}
                boardTheme={boardTheme}
              />
            </div>
          </div>

          {/* Nav Controls */}
          <div className="tv-nav-bar">
            <button className="tv-btn tv-btn-icon" onClick={() => goToPly(0)} disabled={currentPly === 0}>
              <ChevronsLeft size={18} />
            </button>
            <button className="tv-btn tv-btn-icon" onClick={() => goToPly(currentPly - 1)} disabled={currentPly === 0}>
              <ChevronLeft size={18} />
            </button>
            <button className="tv-btn tv-btn-icon" onClick={() => goToPly(currentPly + 1)} disabled={currentPly >= moves.length}>
              <ChevronRight size={18} />
            </button>
            <button className="tv-btn tv-btn-icon" onClick={() => goToPly(moves.length)} disabled={currentPly >= moves.length}>
              <ChevronsRight size={18} />
            </button>
            <button className="tv-btn tv-btn-icon" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}>
              <FlipVertical2 size={17} />
            </button>
            <button
              className="tv-btn tv-btn-icon"
              onClick={() => {
                setAnalysis(null);
                setRetryActive(false);
              }}
              title={isTh ? 'เลือกเกมใหม่' : 'New Review'}
            >
              <RotateCcw size={17} />
            </button>
          </div>
        </div>

        {/* Side Column */}
        <div className="tv-side-col">
          {/* Coach Explanation Card */}
          {currentMoveObj && currentCls ? (
            <div
              className="tv-coach-box"
              style={{ borderColor: currentCls.color }}
            >
              <div className="tv-coach-label" style={{ justifyContent: 'space-between', color: currentCls.color }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span className="tv-cls-pill" style={{ background: currentCls.color }}>
                    {currentCls.symbol}
                  </span>
                  {`${currentMoveObj.moveNumber}${currentMoveObj.color === 'b' ? '...' : '.'} ${currentMoveObj.san}`} —{' '}
                  {isTh ? currentCls.labelTh : currentCls.labelEn}
                </span>
                <span className="tv-badge">{formatScore(currentMoveObj.afterScore ?? 0, currentMoveObj.afterMate ?? null)}</span>
              </div>

              {retryActive ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <p className="tv-coach-text">
                    {retryResult === 'correct'
                      ? isTh
                        ? `ยอดเยี่ยม! ${currentMoveObj.bestMoveSan} คือตาที่ดีที่สุด!`
                        : `Brilliant! ${currentMoveObj.bestMoveSan} is the best move!`
                      : retryResult === 'wrong'
                        ? isTh
                          ? 'ยังไม่ดีที่สุด ลองหาตาที่แข็งแกร่งกว่านี้!'
                          : 'Not quite — try finding the stronger continuation!'
                        : isTh
                          ? `โหมดแก้ตัว: ลองหาตาที่ดีกว่า ${currentMoveObj.san} บนกระดาน`
                          : `Retry mode: Find a better move than ${currentMoveObj.san} on the board!`}
                  </p>
                  <div className="tv-controls">
                    <button
                      className="tv-btn tv-btn-sm"
                      onClick={() => {
                        setRetryActive(false);
                        setRetryResult(null);
                      }}
                    >
                      {isTh ? 'ออกจากโหมดแก้ตัว' : 'Exit Retry'}
                    </button>
                    {retryResult === 'correct' && (
                      <button className="tv-btn tv-btn-primary tv-btn-sm" onClick={jumpToNextCritical}>
                        {isTh ? 'จุดเปลี่ยนถัดไป' : 'Next Critical'}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <p className="tv-coach-text">
                    {isTh ? currentMoveObj.explanationTh : currentMoveObj.explanationEn}
                  </p>
                  {canRetry && (
                    <div className="tv-controls" style={{ marginTop: 4 }}>
                      <button className="tv-btn tv-btn-gold tv-btn-sm" onClick={startRetry}>
                        <RotateCcw size={14} />
                        {isTh ? 'ลองเดินแก้ตัว' : 'Retry Move'}
                      </button>
                      <span className="tv-muted">
                        {isTh ? `ตาที่ดีที่สุด: ${currentMoveObj.bestMoveSan}` : `Best: ${currentMoveObj.bestMoveSan}`}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="tv-coach-box">
              <div className="tv-coach-label">{isTh ? 'สรุปผลการวิเคราะห์' : 'Game Summary'}</div>
              <p className="tv-coach-text">
                {isTh
                  ? 'กดลูกศรซ้าย-ขวา หรือคลิกที่กราฟและรายการตาเดินเพื่อตรวจทุกจังหวะของเกม'
                  : 'Step through moves or click the eval graph to inspect every moment.'}
              </p>
            </div>
          )}

          {/* Accuracy Rings */}
          <div className="tv-accuracy-row">
            <div className="tv-accuracy-card">
              <AccuracyRing value={whiteAcc} color="#52B788" />
              <div className="tv-acc-info">
                <span className="tv-acc-side">{analysis.headers?.White || (isTh ? 'ขาว' : 'White')}</span>
                <span className="tv-acc-rating">
                  ~{analysis.estimatedRating?.white || 1200} Elo
                </span>
              </div>
            </div>
            <div className="tv-accuracy-card">
              <AccuracyRing value={blackAcc} color="#D4A843" />
              <div className="tv-acc-info">
                <span className="tv-acc-side">{analysis.headers?.Black || (isTh ? 'ดำ' : 'Black')}</span>
                <span className="tv-acc-rating">
                  ~{analysis.estimatedRating?.black || 1200} Elo
                </span>
              </div>
            </div>
          </div>

          {/* Eval Graph */}
          <div className="tv-card tv-card-tight">
            <EvalGraph
              evalHistory={evalHistory}
              currentPly={currentPly}
              onSelectPly={goToPly}
              classifications={classificationsMap}
              height={92}
            />
          </div>

          {/* Move List */}
          <div className="tv-card tv-card-tight">
            <div className="tv-movelist-wrap">
              <MoveList
                moves={moves}
                currentPly={currentPly}
                onSelectPly={goToPly}
                classifications={classificationsMap}
                lang={lang}
              />
            </div>
          </div>

          {/* Classification Breakdown Table */}
          <div className="tv-card tv-card-tight">
            <div className="tv-card-header">
              <h3 className="tv-card-title">{isTh ? 'สรุปคุณภาพตาเดิน' : 'Move Breakdown'}</h3>
              <div style={{ display: 'flex', gap: 18, fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', paddingRight: 8 }}>
                <span>W</span>
                <span>B</span>
              </div>
            </div>
            <div className="tv-cls-table">
              {CLS_ORDER.map((key) => {
                const cls = CLASSIFICATIONS[key];
                if (!cls) return null;
                const wc = whiteCounts[key] || 0;
                const bc = blackCounts[key] || 0;
                return (
                  <div key={key} className="tv-cls-row">
                    <span className="tv-cls-pill" style={{ background: cls.color }}>
                      {cls.symbol}
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {isTh ? cls.labelTh : cls.labelEn}
                    </span>
                    <span className={`tv-cls-count ${wc === 0 ? 'is-zero' : ''}`}>{wc}</span>
                    <span className={`tv-cls-count ${bc === 0 ? 'is-zero' : ''}`}>{bc}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

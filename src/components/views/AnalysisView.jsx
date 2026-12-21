import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ClipboardCopy,
  Cpu,
  FileSearch,
  FlipVertical2,
  Loader2,
  Navigation,
  RotateCcw,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import ChessBoard from '../board/ChessBoard';
import EvalBar from '../board/EvalBar';
import MoveList from '../board/MoveList';
import EvalGraph from '../board/EvalGraph';
import { playMoveSound } from '../board/sound';
import {
  evaluatePosition,
  formatScore,
  getCapturedPieces,
  getMaterialBalance,
  getTopLines,
  scoreToWinProb,
} from '../../engine/chessEngine';
import EngineWorker from '../../engine/engineWorker?worker';
import {
  createStockfishClient,
  isStockfishSupported,
  mapAnalysisDepth,
} from '../../engine/stockfishClient';
import { t } from '../../data/i18n';
import './TrainerViews.css';

const CAPTURED_UNICODE = {
  q: '♕',
  r: '♖',
  b: '♗',
  n: '♘',
  p: '♙',
};
const CAPTURED_UNICODE_BLACK = {
  q: '♛',
  r: '♜',
  b: '♝',
  n: '♞',
  p: '♟',
};

function buildTimelineFromChess(chess, startingFen = null) {
  const history = chess.history({ verbose: true });
  const walker = startingFen ? new Chess(startingFen) : new Chess();
  const initScore = safeEval(walker.fen());
  const timeline = [
    {
      ply: 0,
      moveNumber: 0,
      color: null,
      san: null,
      lastMove: null,
      fen: walker.fen(),
      score: initScore,
      mate: null,
      winProb: scoreToWinProb(initScore, null),
    },
  ];
  history.forEach((m, idx) => {
    walker.move(m);
    const fen = walker.fen();
    const sc = safeEval(fen);
    timeline.push({
      ply: idx + 1,
      moveNumber: Math.floor(idx / 2) + 1,
      color: m.color,
      san: m.san,
      lastMove: { from: m.from, to: m.to },
      fen,
      score: sc,
      mate: null,
      winProb: scoreToWinProb(sc, null),
    });
  });
  return timeline;
}

function safeEval(fen) {
  try {
    return evaluatePosition(fen);
  } catch {
    return 0;
  }
}

export default function AnalysisView({
  state = {},
  lang = 'th',
  onNavigate,
  initialPayload = null,
}) {
  const isTh = lang === 'th';
  const boardTheme = state?.settings?.boardTheme || 'green';
  const showCoordinates = state?.settings?.showCoordinates !== false;
  const engineDepth = Math.min(3, Math.max(1, state?.settings?.engineDepth || 2));
  const preferredEngine = state?.settings?.engineType || 'stockfish';
  const useStockfishPref = preferredEngine === 'stockfish' && isStockfishSupported();

  const [startingFen, setStartingFen] = useState(null);
  const [timeline, setTimeline] = useState(() => buildTimelineFromChess(new Chess()));
  const [currentPly, setCurrentPly] = useState(0);
  const [orientation, setOrientation] = useState('w');
  const [engineOn, setEngineOn] = useState(true);
  const [showBestArrow, setShowBestArrow] = useState(true);
  const [topLines, setTopLines] = useState([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeEngineLabel, setActiveEngineLabel] = useState(useStockfishPref ? 'Stockfish 19' : 'JS Engine');
  const [userArrows, setUserArrows] = useState([]);
  const [userCircles, setUserCircles] = useState([]);

  // Import Modal state
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const [toast, setToast] = useState('');

  const workerRef = useRef(null);
  const sfClientRef = useRef(null);
  const sfFailedRef = useRef(false);
  const reqIdRef = useRef(0);
  const fallbackTimerRef = useRef(null);
  const toastTimerRef = useRef(null);

  const currentNode = timeline[currentPly] || timeline[0];
  const currentFen = currentNode.fen;

  const showToast = useCallback((msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2000);
  }, []);

  // Load initialPayload FEN/PGN if provided
  useEffect(() => {
    if (!initialPayload) return;
    if (initialPayload.pgn) {
      try {
        const chess = new Chess();
        chess.loadPgn(initialPayload.pgn);
        setStartingFen(null);
        const tl = buildTimelineFromChess(chess);
        setTimeline(tl);
        setCurrentPly(tl.length - 1);
      } catch {
        // Ignore invalid initialPayload
      }
    } else if (initialPayload.fen) {
      try {
        const chess = new Chess(initialPayload.fen);
        setStartingFen(chess.fen());
        setTimeline(buildTimelineFromChess(chess, chess.fen()));
        setCurrentPly(0);
      } catch {
        // Ignore invalid FEN
      }
    }
  }, [initialPayload]);

  // Setup Web Worker safely with fallback
  useEffect(() => {
    let worker = null;
    try {
      worker = new EngineWorker();
      worker.onmessage = (e) => {
        const msg = e.data;
        if (!msg || msg.id !== reqIdRef.current) return;
        if (msg.type === 'RESULT') {
          setIsAnalyzing(false);
          if (Array.isArray(msg.result)) {
            setTopLines(msg.result);
            // Update current timeline node eval from best line
            if (msg.result[0]) {
              const best = msg.result[0];
              setTimeline((prev) =>
                prev.map((node) =>
                  node.ply === currentPlyRef.current
                    ? {
                        ...node,
                        score: best.score ?? node.score,
                        mate: best.mate ?? null,
                        winProb: best.winProb ?? scoreToWinProb(best.score ?? 0, best.mate ?? null),
                      }
                    : node
                )
              );
            }
          }
        } else if (msg.type === 'ERROR') {
          setIsAnalyzing(false);
        }
      };
      worker.onerror = () => {
        workerRef.current = null;
        setIsAnalyzing(false);
      };
      workerRef.current = worker;
    } catch {
      workerRef.current = null;
    }

    return () => {
      if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (sfClientRef.current) {
        try {
          sfClientRef.current.terminate();
        } catch {
          // ignore
        }
        sfClientRef.current = null;
      }
      if (worker) {
        try {
          worker.terminate();
        } catch {
          // ignore
        }
      }
      workerRef.current = null;
    };
  }, []);

  const currentPlyRef = useRef(currentPly);
  currentPlyRef.current = currentPly;

  // Trigger engine Top-3 Multi-PV on position change (debounced so rapid scrubbing stays smooth)
  useEffect(() => {
    if (!engineOn) {
      setIsAnalyzing(false);
      sfClientRef.current?.stop();
      return undefined;
    }

    const reqId = ++reqIdRef.current;
    setIsAnalyzing(true);
    setTopLines([]);

    if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);

    const applyBestLineToTimeline = (best) => {
      if (!best) return;
      setTimeline((prev) =>
        prev.map((node) =>
          node.ply === currentPlyRef.current
            ? {
                ...node,
                score: best.score ?? node.score,
                mate: best.mate ?? null,
                winProb: best.winProb ?? scoreToWinProb(best.score ?? 0, best.mate ?? null),
              }
            : node
        )
      );
    };

    const runJsFallback = () => {
      if (reqId !== reqIdRef.current) return;
      setActiveEngineLabel('JS Engine');

      if (workerRef.current) {
        try {
          workerRef.current.postMessage({ type: 'CANCEL' });
          workerRef.current.postMessage({
            id: reqId,
            type: 'TOP_LINES',
            fen: currentFen,
            options: { multiPv: 3, depth: engineDepth, timeLimitMs: 900 },
          });
          return;
        } catch {
          workerRef.current = null;
        }
      }

      fallbackTimerRef.current = setTimeout(() => {
        if (reqId !== reqIdRef.current) return;
        try {
          const lines = getTopLines(currentFen, {
            multiPv: 3,
            depth: Math.max(1, engineDepth - 1),
            timeLimitMs: 600,
          });
          if (reqId === reqIdRef.current) {
            setTopLines(Array.isArray(lines) ? lines : []);
            applyBestLineToTimeline(lines?.[0]);
          }
        } catch {
          // ignore fallback failure
        } finally {
          if (reqId === reqIdRef.current) setIsAnalyzing(false);
        }
      }, 20);
    };

    const debounceTimer = setTimeout(() => {
      if (reqId !== reqIdRef.current) return;

      if (useStockfishPref && !sfFailedRef.current) {
        try {
          if (!sfClientRef.current) {
            sfClientRef.current = createStockfishClient({ hashMb: 16 });
          }
          const sfDepth = mapAnalysisDepth(engineDepth);
          const sfTime = engineDepth === 1 ? 650 : engineDepth === 2 ? 1200 : 2200;
          setActiveEngineLabel('Stockfish 19');

          sfClientRef.current
            .getTopLines(currentFen, {
              multiPv: 3,
              depth: sfDepth,
              movetime: sfTime,
              onUpdate: (liveLines) => {
                if (reqId !== reqIdRef.current) return;
                setTopLines(liveLines);
                applyBestLineToTimeline(liveLines[0]);
              },
            })
            .then((lines) => {
              if (reqId !== reqIdRef.current) return;
              setTopLines(Array.isArray(lines) ? lines : []);
              applyBestLineToTimeline(lines?.[0]);
              setIsAnalyzing(false);
            })
            .catch((err) => {
              if (reqId !== reqIdRef.current) return;
              if (err?.message === 'Cancelled') return;
              // Stockfish failed -> gracefully fall back to built-in JS engine
              sfFailedRef.current = true;
              try {
                sfClientRef.current?.terminate();
              } catch {
                // ignore
              }
              sfClientRef.current = null;
              runJsFallback();
            });
          return;
        } catch {
          sfFailedRef.current = true;
        }
      }

      runJsFallback();
    }, 90);

    return () => {
      clearTimeout(debounceTimer);
      if (fallbackTimerRef.current) clearTimeout(fallbackTimerRef.current);
      if (sfClientRef.current) {
        try {
          sfClientRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, [currentFen, engineOn, engineDepth, useStockfishPref]);

  // Clear temporary drawn annotations when jumping positions
  const goToPly = useCallback(
    (ply) => {
      const clamped = Math.max(0, Math.min(timeline.length - 1, ply));
      if (clamped !== currentPly) {
        setCurrentPly(clamped);
        setUserArrows([]);
        setUserCircles([]);
      }
    },
    [timeline.length, currentPly]
  );

  // Keyboard shortcuts (Left/Right/Home/End/F)
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || importOpen) return;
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
        goToPly(timeline.length - 1);
      } else if (e.key === 'f' || e.key === 'F') {
        setOrientation((o) => (o === 'w' ? 'b' : 'w'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPly, timeline.length, goToPly, importOpen]);

  // Play a move onto timeline from currentPly
  const playMoveObj = useCallback(
    (moveInput) => {
      const chess = new Chess(currentFen);
      let res;
      try {
        res = chess.move(moveInput);
      } catch {
        return false;
      }
      if (!res) return false;

      if (res.san.includes('#')) playMoveSound('gameOver');
      else if (res.san.includes('+')) playMoveSound('check');
      else if (res.flags.includes('p')) playMoveSound('promote');
      else if (res.flags.includes('k') || res.flags.includes('q')) playMoveSound('castle');
      else if (res.flags.includes('c') || res.flags.includes('e')) playMoveSound('capture');
      else playMoveSound('move');

      const nextFen = chess.fen();
      const quickScore = safeEval(nextFen);
      const nextPly = currentPly + 1;
      const newNode = {
        ply: nextPly,
        moveNumber: Math.floor(currentPly / 2) + 1,
        color: res.color,
        san: res.san,
        lastMove: { from: res.from, to: res.to },
        fen: nextFen,
        score: quickScore,
        mate: null,
        winProb: scoreToWinProb(quickScore, null),
      };

      setTimeline((prev) => [...prev.slice(0, currentPly + 1), newNode]);
      setCurrentPly(nextPly);
      setUserArrows([]);
      setUserCircles([]);
      return true;
    },
    [currentFen, currentPly]
  );

  const handleBoardMove = useCallback(
    ({ from, to, promotion }) => playMoveObj({ from, to, promotion: promotion || 'q' }),
    [playMoveObj]
  );

  const handleUndo = () => {
    if (timeline.length <= 1) return;
    if (currentPly === timeline.length - 1) {
      setTimeline((prev) => prev.slice(0, -1));
      setCurrentPly((p) => Math.max(0, p - 1));
    } else {
      goToPly(currentPly - 1);
    }
  };

  const handleReset = () => {
    setStartingFen(null);
    setTimeline(buildTimelineFromChess(new Chess()));
    setCurrentPly(0);
    setUserArrows([]);
    setUserCircles([]);
  };

  // Build PGN string from current timeline
  const currentPgn = useMemo(() => {
    try {
      const chess = startingFen ? new Chess(startingFen) : new Chess();
      for (let i = 1; i < timeline.length; i++) {
        chess.move(timeline[i].san);
      }
      return chess.pgn();
    } catch {
      return '';
    }
  }, [timeline, startingFen]);

  const handleCopyFen = async () => {
    try {
      await navigator.clipboard.writeText(currentFen);
      showToast(isTh ? 'คัดลอก FEN แล้ว' : 'FEN copied!');
    } catch {
      showToast(currentFen);
    }
  };

  const handleCopyPgn = async () => {
    try {
      await navigator.clipboard.writeText(currentPgn || '*');
      showToast(isTh ? 'คัดลอก PGN แล้ว' : 'PGN copied!');
    } catch {
      showToast(isTh ? 'ไม่สามารถคัดลอกได้' : 'Copy failed');
    }
  };

  const handleExportToReview = () => {
    if (timeline.length < 2) {
      showToast(isTh ? 'กรุณาเดินหมากอย่างน้อย 1 ตาก่อนส่งวิเคราะห์' : 'Play at least 1 move before reviewing.');
      return;
    }
    if (typeof onNavigate === 'function') {
      onNavigate('review', { pgn: currentPgn });
    }
  };

  const handleImportSubmit = (e) => {
    e.preventDefault();
    setImportError('');
    const raw = importText.trim();
    if (!raw) {
      setImportError(isTh ? 'กรุณาวาง FEN หรือ PGN' : 'Please enter a FEN or PGN.');
      return;
    }

    // Try FEN first
    if (raw.split('/').length === 8 && raw.split(/\s+/).length >= 2) {
      try {
        const chess = new Chess(raw);
        setStartingFen(chess.fen());
        setTimeline(buildTimelineFromChess(chess, chess.fen()));
        setCurrentPly(0);
        setUserArrows([]);
        setUserCircles([]);
        setImportOpen(false);
        setImportText('');
        showToast(isTh ? 'นำเข้า FEN สำเร็จ' : 'FEN loaded!');
        return;
      } catch (err) {
        setImportError(isTh ? 'รูปแบบ FEN ไม่ถูกต้อง' : `Invalid FEN: ${err.message}`);
        return;
      }
    }

    // Try PGN
    try {
      const chess = new Chess();
      chess.loadPgn(raw);
      if (chess.history().length === 0) {
        throw new Error('No moves');
      }
      setStartingFen(null);
      const tl = buildTimelineFromChess(chess);
      setTimeline(tl);
      setCurrentPly(tl.length - 1);
      setUserArrows([]);
      setUserCircles([]);
      setImportOpen(false);
      setImportText('');
      showToast(isTh ? 'นำเข้า PGN สำเร็จ' : 'PGN loaded!');
    } catch {
      setImportError(isTh ? 'ไม่สามารถอ่าน FEN หรือ PGN นี้ได้' : 'Could not parse valid FEN or PGN.');
    }
  };

  // Combine user right-click arrows + engine best move arrow
  const mergedArrows = useMemo(() => {
    const arr = [...userArrows];
    if (engineOn && showBestArrow && topLines[0]?.from && topLines[0]?.to) {
      arr.push({ from: topLines[0].from, to: topLines[0].to, color: '#40A87A' });
    }
    return arr;
  }, [userArrows, engineOn, showBestArrow, topLines]);

  const handleArrowsChange = (nextArrows, nextCircles) => {
    if (Array.isArray(nextArrows)) setUserArrows(nextArrows);
    if (Array.isArray(nextCircles)) setUserCircles(nextCircles);
  };

  // Material balance & captured pieces
  const material = useMemo(() => {
    try {
      return getMaterialBalance(currentFen);
    } catch {
      return { white: 0, black: 0, diff: 0 };
    }
  }, [currentFen]);

  const captured = useMemo(() => {
    try {
      return getCapturedPieces(currentFen);
    } catch {
      return { byWhite: [], byBlack: [] };
    }
  }, [currentFen]);

  const moveListItems = useMemo(
    () =>
      timeline.slice(1).map((n) => ({
        ply: n.ply,
        moveNumber: n.moveNumber,
        color: n.color,
        san: n.san,
      })),
    [timeline]
  );

  const evalHistory = useMemo(
    () =>
      timeline.map((n) => ({
        ply: n.ply,
        san: n.san,
        color: n.color,
        score: n.score,
        mate: n.mate,
        winProb: n.winProb,
        fen: n.fen,
      })),
    [timeline]
  );

  const evalDisplayScore = topLines[0]?.score ?? currentNode.score ?? 0;
  const evalDisplayMate = topLines[0]?.mate ?? currentNode.mate ?? null;
  const evalDisplayWinProb = topLines[0]?.winProb ?? currentNode.winProb ?? scoreToWinProb(evalDisplayScore, evalDisplayMate);

  const topSide = orientation === 'w' ? 'b' : 'w';
  const bottomSide = orientation;

  const renderMaterialStrip = (side) => {
    const pieces = side === 'w' ? captured.byWhite || [] : captured.byBlack || [];
    const glyphs = side === 'w' ? CAPTURED_UNICODE_BLACK : CAPTURED_UNICODE;
    const diff = side === 'w' ? material.diff : -material.diff;
    return (
      <div className="tv-material-strip">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          <span className={`tv-turn-dot ${side === 'w' ? 'is-white' : 'is-black'}`} style={{ width: 10, height: 10, flexBasis: 10 }} />
          <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>
            {side === 'w' ? (isTh ? 'ขาว' : 'White') : isTh ? 'ดำ' : 'Black'}
          </span>
          <span className="tv-material-pieces">
            {pieces.map((p, i) => (
              <span key={`${p}_${i}`}>{glyphs[p.toLowerCase()] || ''}</span>
            ))}
          </span>
        </div>
        {diff > 0 && <span className="tv-material-diff">+{diff}</span>}
      </div>
    );
  };

  return (
    <div className="tv-page">
      <div className="tv-header">
        <div>
          <h1 className="tv-title">{t('analysis.title', lang) !== 'analysis.title' ? t('analysis.title', lang) : isTh ? 'กระดานวิเคราะห์' : 'Analysis Board'}</h1>
          <p className="tv-subtitle">
            {isTh ? 'วิเคราะห์ Top 3 ไลน์แบบเรียลไทม์ • คลิกขวาเพื่อวาดลูกศร' : 'Live Top 3 Multi-PV engine • Right-click to draw arrows.'}
          </p>
        </div>
        <div className="tv-header-actions">
          <button className="tv-btn tv-btn-sm" onClick={() => setImportOpen(true)}>
            <Upload size={15} />
            {isTh ? 'นำเข้า FEN/PGN' : 'Import'}
          </button>
          <button className="tv-btn tv-btn-primary tv-btn-sm" onClick={handleExportToReview}>
            <FileSearch size={15} />
            {isTh ? 'ส่งไป Game Review' : 'Game Review'}
          </button>
        </div>
      </div>

      <div className="tv-layout">
        {/* Board Column */}
        <div className="tv-board-col">
          {renderMaterialStrip(topSide)}

          <div className="tv-eval-horizontal">
            <EvalBar
              score={evalDisplayScore}
              mate={evalDisplayMate}
              winProb={evalDisplayWinProb}
              orientation={orientation}
              horizontal
            />
          </div>

          <div className="tv-board-stage">
            <div className="tv-eval-vertical">
              <EvalBar
                score={evalDisplayScore}
                mate={evalDisplayMate}
                winProb={evalDisplayWinProb}
                orientation={orientation}
              />
            </div>
            <div className="tv-board-frame">
              <ChessBoard
                fen={currentFen}
                orientation={orientation}
                onMove={handleBoardMove}
                lastMove={currentNode.lastMove}
                arrows={mergedArrows}
                circles={userCircles}
                onArrowsChange={handleArrowsChange}
                showCoordinates={showCoordinates}
                boardTheme={boardTheme}
              />
            </div>
          </div>

          {renderMaterialStrip(bottomSide)}

          {/* Navigation Toolbar */}
          <div className="tv-nav-bar">
            <button className="tv-btn tv-btn-icon" onClick={() => goToPly(0)} disabled={currentPly === 0} title="Home">
              <ChevronsLeft size={18} />
            </button>
            <button className="tv-btn tv-btn-icon" onClick={() => goToPly(currentPly - 1)} disabled={currentPly === 0} title="Prev (←)">
              <ChevronLeft size={18} />
            </button>
            <button className="tv-btn tv-btn-icon" onClick={() => goToPly(currentPly + 1)} disabled={currentPly >= timeline.length - 1} title="Next (→)">
              <ChevronRight size={18} />
            </button>
            <button className="tv-btn tv-btn-icon" onClick={() => goToPly(timeline.length - 1)} disabled={currentPly >= timeline.length - 1} title="End">
              <ChevronsRight size={18} />
            </button>
            <button className="tv-btn tv-btn-icon" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))} title="Flip (F)">
              <FlipVertical2 size={17} />
            </button>
            <button className="tv-btn tv-btn-icon" onClick={handleUndo} disabled={timeline.length <= 1} title="Undo">
              <Undo2 size={17} />
            </button>
          </div>

          <div className="tv-controls">
            <div className="tv-controls-group">
              <button className="tv-btn tv-btn-sm" onClick={handleCopyFen}>
                <ClipboardCopy size={14} /> FEN
              </button>
              <button className="tv-btn tv-btn-sm" onClick={handleCopyPgn}>
                <ClipboardCopy size={14} /> PGN
              </button>
            </div>
            <button className="tv-btn tv-btn-sm tv-btn-danger" onClick={handleReset}>
              <RotateCcw size={14} />
              {isTh ? 'รีเซ็ตกระดาน' : 'Reset'}
            </button>
          </div>
        </div>

        {/* Side Column */}
        <div className="tv-side-col">
          {/* Engine Top 3 PV Card */}
          <div className="tv-card">
            <div className="tv-card-header">
              <h3 className="tv-card-title">
                <Cpu size={16} color={engineOn ? '#52B788' : undefined} />
                {activeEngineLabel}
                {topLines[0]?.depth ? (
                  <span className="tv-badge tv-badge-accent" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}>
                    d{topLines[0].depth}
                  </span>
                ) : null}
                {isAnalyzing && <Loader2 size={14} className="tv-spin" color="#52B788" />}
              </h3>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  className={`tv-btn tv-btn-sm ${showBestArrow ? 'tv-btn-active' : ''}`}
                  onClick={() => setShowBestArrow((v) => !v)}
                  title={isTh ? 'แสดงลูกศรตาที่ดีที่สุด' : 'Show best move arrow'}
                >
                  <Navigation size={13} />
                </button>
                <button
                  className={`tv-btn tv-btn-sm ${engineOn ? 'tv-btn-active' : ''}`}
                  onClick={() => setEngineOn((v) => !v)}
                >
                  {engineOn ? (isTh ? 'เปิด' : 'ON') : isTh ? 'ปิด' : 'OFF'}
                </button>
              </div>
            </div>

            {!engineOn ? (
              <p className="tv-muted" style={{ margin: 0 }}>
                {isTh ? 'ปิดเอนจินอยู่ — กด "เปิด" เพื่อคำนวณตาที่ดีที่สุด' : 'Engine paused — toggle ON to analyze.'}
              </p>
            ) : topLines.length === 0 ? (
              <p className="tv-muted" style={{ margin: 0 }}>
                {isAnalyzing
                  ? isTh
                    ? 'กำลังวิเคราะห์ตำแหน่ง...'
                    : 'Calculating top lines...'
                  : isTh
                    ? 'เกมจบแล้ว ไม่มีตาเดินเพิ่มเติม'
                    : 'Position is terminal.'}
              </p>
            ) : (
              <div className="tv-pv-list">
                {topLines.map((line, idx) => {
                  const scoreStr = formatScore(line.score ?? 0, line.mate ?? null);
                  const isBlackBetter = line.mate !== null && line.mate !== undefined ? line.mate < 0 : (line.score ?? 0) < 0;
                  const pvText = Array.isArray(line.pv) && line.pv.length > 0 ? line.pv.slice(0, 7).join(' ') : line.san;

                  return (
                    <button
                      key={`${line.uci || line.san}_${idx}`}
                      className="tv-pv-row"
                      onClick={() => {
                        if (line.san) playMoveObj(line.san);
                      }}
                      title={isTh ? 'คลิกเพื่อเดินตานี้' : 'Click to play this move'}
                    >
                      <span
                        className={`tv-score-pill ${
                          line.mate ? 'is-mate' : isBlackBetter ? 'is-black' : ''
                        }`}
                      >
                        {scoreStr}
                      </span>
                      <span className="tv-pv-moves">{pvText}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Eval Advantage Graph */}
          <div className="tv-card tv-card-tight">
            <div className="tv-card-header">
              <h3 className="tv-card-title">{isTh ? 'กราฟความได้เปรียบ' : 'Evaluation Graph'}</h3>
              <span className="tv-badge">{formatScore(evalDisplayScore, evalDisplayMate)}</span>
            </div>
            <EvalGraph
              evalHistory={evalHistory}
              currentPly={currentPly}
              onSelectPly={goToPly}
              height={92}
            />
          </div>

          {/* Move List */}
          <div className="tv-card tv-card-tight">
            <div className="tv-card-header">
              <h3 className="tv-card-title">{isTh ? 'รายการตาเดิน' : 'Moves'}</h3>
              <span className="tv-muted">
                {currentPly}/{timeline.length - 1}
              </span>
            </div>
            <div className="tv-movelist-wrap">
              <MoveList
                moves={moveListItems}
                currentPly={currentPly}
                onSelectPly={goToPly}
                lang={lang}
              />
            </div>
          </div>
        </div>
      </div>

      {/* FEN / PGN Import Modal */}
      {importOpen && (
        <div className="tv-modal-backdrop" onClick={() => setImportOpen(false)}>
          <div className="tv-modal" onClick={(e) => e.stopPropagation()}>
            <div className="tv-card-header">
              <h2 className="tv-card-title" style={{ fontSize: '1.05rem' }}>
                <Upload size={18} />
                {isTh ? 'นำเข้า FEN หรือ PGN' : 'Import FEN or PGN'}
              </h2>
              <button className="tv-btn tv-btn-ghost tv-btn-icon" onClick={() => setImportOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleImportSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="tv-field">
                <label className="tv-label">
                  {isTh ? 'วาง FEN ตำแหน่งเดียว หรือ PGN ทั้งเกม' : 'Paste a single position FEN or a full game PGN'}
                </label>
                <textarea
                  className="tv-textarea"
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ..."
                  rows={6}
                  autoFocus
                />
                {importError && <p className="tv-error-text">{importError}</p>}
              </div>
              <div className="tv-controls" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="tv-btn" onClick={() => setImportOpen(false)}>
                  {isTh ? 'ยกเลิก' : 'Cancel'}
                </button>
                <button type="submit" className="tv-btn tv-btn-primary">
                  {isTh ? 'โหลดตำแหน่ง' : 'Load Position'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && <div className="tv-toast">{toast}</div>}
    </div>
  );
}

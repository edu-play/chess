import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Flame,
  Lightbulb,
  Puzzle,
  RotateCcw,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import ChessBoard from '../board/ChessBoard';
import { playMoveSound } from '../board/sound';
import { PUZZLES, PUZZLE_THEMES, getPuzzlesByTheme } from '../../data/puzzles';
import { t } from '../../data/i18n';
import './TrainerViews.css';

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function computeEloDelta(playerRating, puzzleRating, solved) {
  const k = 28;
  const expected = 1 / (1 + Math.pow(10, (puzzleRating - playerRating) / 400));
  return Math.round(k * ((solved ? 1 : 0) - expected));
}

function pickNextPuzzle(pool, solvedSet, playerRating, currentId) {
  if (!pool || pool.length === 0) return null;
  const unsolved = pool.filter((p) => !solvedSet.has(p.id) && p.id !== currentId);
  const candidates = unsolved.length > 0 ? unsolved : pool.filter((p) => p.id !== currentId);
  if (candidates.length === 0) return pool[0];

  // Prefer puzzles near the player's current rating
  const sorted = [...candidates].sort(
    (a, b) => Math.abs((a.rating || 1200) - playerRating) - Math.abs((b.rating || 1200) - playerRating)
  );
  const windowSize = Math.min(4, sorted.length);
  return sorted[Math.floor(Math.random() * windowSize)];
}

export default function PuzzlesView({ state = {}, onUpdateState, lang = 'th' }) {
  const isTh = lang === 'th';
  const boardTheme = state?.settings?.boardTheme || 'green';
  const showCoordinates = state?.settings?.showCoordinates !== false;
  const puzzleStats = state?.puzzleStats || {
    rating: 1200,
    solvedIds: [],
    failedIds: [],
    streak: 0,
    bestStreak: 0,
  };
  const dailyActivity = state?.dailyActivity || {};
  const dailySolved = dailyActivity.date === getTodayStr() ? dailyActivity.puzzles || 0 : 0;

  const [activeTheme, setActiveTheme] = useState('all');
  const [puzzle, setPuzzle] = useState(() => PUZZLES[0] || null);
  const [currentFen, setCurrentFen] = useState(() => PUZZLES[0]?.fen || new Chess().fen());
  const [stepIdx, setStepIdx] = useState(0);
  const [lastMove, setLastMove] = useState(null);
  const [wrongMove, setWrongMove] = useState(null);
  const [badges, setBadges] = useState({});
  const [hintLevel, setHintLevel] = useState(0); // 0 none, 1 highlight piece, 2 arrow
  const [status, setStatus] = useState('playing'); // 'playing' | 'solved' | 'failed'
  const [attemptFailed, setAttemptFailed] = useState(false);
  const [ratingDelta, setRatingDelta] = useState(null);
  const [isOppThinking, setIsOppThinking] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const oppTimerRef = useRef(null);
  const wrongTimerRef = useRef(null);

  const themePool = useMemo(() => {
    try {
      const list = getPuzzlesByTheme(activeTheme);
      return Array.isArray(list) && list.length > 0 ? list : PUZZLES;
    } catch {
      return PUZZLES;
    }
  }, [activeTheme]);

  useEffect(() => {
    return () => {
      if (oppTimerRef.current) clearTimeout(oppTimerRef.current);
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
    };
  }, []);

  const loadPuzzle = useCallback((nextPuzzle) => {
    if (!nextPuzzle) return;
    if (oppTimerRef.current) clearTimeout(oppTimerRef.current);
    if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
    setPuzzle(nextPuzzle);
    setCurrentFen(nextPuzzle.fen);
    setStepIdx(0);
    setLastMove(null);
    setWrongMove(null);
    setBadges({});
    setHintLevel(0);
    setStatus('playing');
    setAttemptFailed(false);
    setRatingDelta(null);
    setIsOppThinking(false);
    setFeedback(null);
  }, []);

  // Load initial puzzle matching theme/rating when theme changes
  const handleSelectTheme = (themeId) => {
    setActiveTheme(themeId);
    let pool = PUZZLES;
    try {
      pool = getPuzzlesByTheme(themeId);
    } catch {
      pool = PUZZLES;
    }
    const solvedSet = new Set(puzzleStats.solvedIds || []);
    const next = pickNextPuzzle(pool, solvedSet, puzzleStats.rating || 1200, puzzle?.id);
    if (next) loadPuzzle(next);
  };

  // Compute expected move metadata
  const expectedMoveInfo = useMemo(() => {
    if (!puzzle || status !== 'playing' || stepIdx >= puzzle.solution.length) return null;
    try {
      const chess = new Chess(currentFen);
      const san = puzzle.solution[stepIdx];
      const res = chess.move(san);
      return res ? { san, from: res.from, to: res.to } : null;
    } catch {
      return null;
    }
  }, [puzzle, status, stepIdx, currentFen]);

  // Persist puzzle result once per puzzle attempt
  const recordResult = useCallback(
    (solved) => {
      if (!puzzle) return;
      const pRating = puzzle.rating || 1200;
      const curRating = puzzleStats.rating || 1200;
      const delta = computeEloDelta(curRating, pRating, solved);
      setRatingDelta(delta);

      if (typeof onUpdateState === 'function') {
        const today = getTodayStr();
        onUpdateState((prev) => {
          const ps = prev?.puzzleStats || {
            rating: 1200,
            solvedIds: [],
            failedIds: [],
            streak: 0,
            bestStreak: 0,
          };
          const newRating = Math.max(400, (ps.rating || 1200) + delta);
          const solvedIds = solved
            ? Array.from(new Set([...(ps.solvedIds || []), puzzle.id]))
            : ps.solvedIds || [];
          const failedIds = !solved
            ? Array.from(new Set([...(ps.failedIds || []), puzzle.id]))
            : ps.failedIds || [];
          const newStreak = solved ? (ps.streak || 0) + 1 : 0;
          const bestStreak = Math.max(ps.bestStreak || 0, newStreak);

          const prevDaily = prev?.dailyActivity || { date: today, drills: 0, puzzles: 0, reviews: 0 };
          const isSame = prevDaily.date === today;

          return {
            ...prev,
            puzzleStats: {
              ...ps,
              rating: newRating,
              solvedIds,
              failedIds,
              streak: newStreak,
              bestStreak,
            },
            dailyActivity: {
              date: today,
              drills: isSame ? prevDaily.drills || 0 : 0,
              puzzles: (isSame ? prevDaily.puzzles || 0 : 0) + (solved ? 1 : 0),
              reviews: isSame ? prevDaily.reviews || 0 : 0,
            },
            lastActiveDate: today,
          };
        });
      }
    },
    [puzzle, puzzleStats.rating, onUpdateState]
  );

  // Handle user move on board
  const handleUserMove = useCallback(
    ({ from, to, promotion }) => {
      if (!puzzle || status !== 'playing' || isOppThinking || !expectedMoveInfo) return false;
      const chess = new Chess(currentFen);
      let attempt;
      try {
        attempt = chess.move({ from, to, promotion: promotion || 'q' });
      } catch {
        return false;
      }
      if (!attempt) return false;

      // Accept exact SAN or alternate mate-in-1 if it delivers checkmate!
      const isCorrect =
        attempt.san === expectedMoveInfo.san ||
        (stepIdx === puzzle.solution.length - 1 && chess.isCheckmate());

      if (isCorrect) {
        setCurrentFen(chess.fen());
        setLastMove({ from: attempt.from, to: attempt.to });
        setWrongMove(null);
        setHintLevel(0);

        const nextStep = stepIdx + 1;
        setBadges({
          [attempt.to]: {
            symbol: nextStep >= puzzle.solution.length ? '!' : '✓',
            color: nextStep >= puzzle.solution.length ? '#26C2C9' : '#40A87A',
            label: isTh ? 'ถูกต้อง' : 'Correct',
          },
        });

        if (nextStep >= puzzle.solution.length) {
          // Puzzle solved!
          setStepIdx(nextStep);
          setStatus('solved');
          playMoveSound('brilliant');
          if (!attemptFailed) {
            recordResult(true);
          }
          setFeedback({
            type: 'success',
            title: isTh ? 'แก้ปริศนาสำเร็จ!' : 'Puzzle Solved!',
            text: isTh ? puzzle.explanationTh : puzzle.explanationEn,
          });
        } else {
          // Auto-play opponent's forced reply
          playMoveSound('correct');
          setStepIdx(nextStep);
          setIsOppThinking(true);
          setFeedback({
            type: 'success',
            title: isTh ? `ดีมาก! ${attempt.san}` : `Nice! ${attempt.san}`,
            text: isTh ? 'เดินต่อเพื่อปิดเกม...' : 'Keep going — find the follow-up!',
          });

          const oppSan = puzzle.solution[nextStep];
          oppTimerRef.current = setTimeout(() => {
            const replyChess = new Chess(chess.fen());
            const reply = replyChess.move(oppSan);
            setIsOppThinking(false);
            if (reply) {
              setCurrentFen(replyChess.fen());
              setLastMove({ from: reply.from, to: reply.to });
              setBadges({});
              setStepIdx(nextStep + 1);
              playMoveSound(reply.flags.includes('c') ? 'capture' : 'move');
            }
          }, 520);
        }
        return true;
      }

      // Wrong move!
      playMoveSound('wrong');
      setWrongMove({ from, to });
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = setTimeout(() => setWrongMove(null), 650);

      if (!attemptFailed) {
        setAttemptFailed(true);
        recordResult(false);
      }
      setFeedback({
        type: 'error',
        title: isTh ? `ไม่ใช่ ${attempt.san}` : `Not ${attempt.san}`,
        text: isTh ? 'ยังไม่ถูก ลองมองหาตาโจมตีที่ดีกว่า หรือกดคำใบ้' : 'Not the best move. Look for forcing checks, captures, or threats!',
      });
      return false;
    },
    [puzzle, status, isOppThinking, expectedMoveInfo, currentFen, stepIdx, attemptFailed, recordResult, isTh]
  );

  const handleHint = () => {
    if (status !== 'playing' || !puzzle) return;
    setHintLevel((lvl) => (lvl === 1 ? 0 : 1));
    setFeedback({
      type: 'hint',
      title: isTh ? 'คำใบ้' : 'Hint',
      text: isTh ? puzzle.hintTh : puzzle.hintEn,
    });
  };

  const handleShowSolution = () => {
    if (!puzzle || isOppThinking) return;
    if (!attemptFailed && status === 'playing') {
      setAttemptFailed(true);
      recordResult(false);
    }

    // 1st click: show the cyan arrow on the board without ending the position
    if (hintLevel < 2 && status === 'playing' && expectedMoveInfo) {
      setHintLevel(2);
      setFeedback({
        type: 'hint',
        title: isTh ? `เฉลยตานี้: ${expectedMoveInfo.san}` : `Solution move: ${expectedMoveInfo.san}`,
        text: isTh
          ? 'เดินตามลูกศร หรือกด "เดินเฉลย" อีกครั้งเพื่อดูจนจบสาย'
          : 'Play along the arrow, or tap "Play Solution" to see the full line.',
      });
      return;
    }

    // 2nd click: play out the full solution sequence and show explanation
    setStatus('failed');
    setHintLevel(2);

    const chess = new Chess(puzzle.fen);
    let last = null;
    for (const san of puzzle.solution) {
      const res = chess.move(san);
      if (res) last = res;
    }
    setCurrentFen(chess.fen());
    if (last) {
      setLastMove({ from: last.from, to: last.to });
      setBadges({
        [last.to]: { symbol: '★', color: '#52B788', label: isTh ? 'เฉลย' : 'Solution' },
      });
    }
    setFeedback({
      type: 'hint',
      title: isTh ? `เฉลย: ${puzzle.solution.join(' → ')}` : `Solution: ${puzzle.solution.join(' → ')}`,
      text: isTh ? puzzle.explanationTh : puzzle.explanationEn,
    });
  };

  const handleNextPuzzle = () => {
    const solvedSet = new Set(puzzleStats.solvedIds || []);
    const next = pickNextPuzzle(themePool, solvedSet, puzzleStats.rating || 1200, puzzle?.id);
    if (next) loadPuzzle(next);
  };

  // Board arrows for Solution (hintLevel === 2) ONLY — never on Hint
  const arrows = useMemo(() => {
    if (hintLevel >= 2 && expectedMoveInfo && status === 'playing') {
      return [{ from: expectedMoveInfo.from, to: expectedMoveInfo.to, color: '#26C2C9' }];
    }
    return [];
  }, [hintLevel, expectedMoveInfo, status]);

  // Square highlight for Hint (hintLevel === 1) — matches green pulsing border style
  const highlightSquare = hintLevel === 1 && expectedMoveInfo && status === 'playing' ? expectedMoveInfo.from : null;

  if (!puzzle) {
    return (
      <div className="tv-page">
        <div className="tv-card tv-empty">
          <Puzzle size={32} />
          <p>{isTh ? 'ไม่พบปริศนาในหมวดนี้' : 'No puzzles found.'}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="tv-page">
      <div className="tv-header">
        <div className="tv-header-left">
          <div>
            <h1 className="tv-title">{t('puzzles.title', lang) !== 'puzzles.title' ? t('puzzles.title', lang) : isTh ? 'ปริศนาแทคติก' : 'Tactical Puzzles'}</h1>
            <p className="tv-subtitle">
              {isTh ? 'ฝึกสายตาและจังหวะโจมตีตามระดับเรตติ้งของคุณ' : 'Sharpen your tactical vision matched to your rating.'}
            </p>
          </div>
        </div>
        <div className="tv-header-actions">
          <span className="tv-badge tv-badge-eco">
            <Trophy size={13} /> {puzzleStats.rating || 1200}
            {ratingDelta !== null && (
              <span style={{ color: ratingDelta >= 0 ? '#52B788' : '#F07A7A', marginLeft: 4 }}>
                {ratingDelta >= 0 ? `+${ratingDelta}` : ratingDelta}
              </span>
            )}
          </span>
          <span className="tv-badge tv-badge-accent">
            <Flame size={13} /> {puzzleStats.streak || 0}
          </span>
        </div>
      </div>

      {/* Stats Strip */}
      <div className="tv-stats-grid">
        <div className="tv-stat-box">
          <span className="tv-stat-label">
            <Trophy size={14} /> {isTh ? 'เรตติ้งปริศนา' : 'Puzzle Rating'}
          </span>
          <span className="tv-stat-value is-gold">{puzzleStats.rating || 1200}</span>
        </div>
        <div className="tv-stat-box">
          <span className="tv-stat-label">
            <Flame size={14} /> {isTh ? 'สตรีคปัจจุบัน' : 'Current Streak'}
          </span>
          <span className="tv-stat-value is-accent">{puzzleStats.streak || 0}</span>
        </div>
        <div className="tv-stat-box">
          <span className="tv-stat-label">
            <Sparkles size={14} /> {isTh ? 'สตรีคสูงสุด' : 'Best Streak'}
          </span>
          <span className="tv-stat-value">{puzzleStats.bestStreak || 0}</span>
        </div>
        <div className="tv-stat-box">
          <span className="tv-stat-label">
            <CheckCircle2 size={14} /> {isTh ? 'แก้วันนี้' : 'Solved Today'}
          </span>
          <span className="tv-stat-value is-accent">{dailySolved}</span>
        </div>
      </div>

      {/* Theme Filter Pills */}
      <div className="tv-pill-scroll">
        {(PUZZLE_THEMES || []).map((th) => (
          <button
            key={th.id}
            className={`tv-pill ${activeTheme === th.id ? 'tv-pill-active' : ''}`}
            onClick={() => handleSelectTheme(th.id)}
          >
            {isTh ? th.labelTh : th.labelEn}
          </button>
        ))}
      </div>

      {/* Main 2-Col Layout */}
      <div className="tv-layout">
        <div className="tv-board-col">
          <div className="tv-board-frame">
            <ChessBoard
              fen={currentFen}
              orientation={puzzle.side}
              onMove={handleUserMove}
              lastMove={lastMove}
              arrows={arrows}
              badges={badges}
              wrongMove={wrongMove}
              highlightSquare={highlightSquare}
              interactive={status === 'playing' && !isOppThinking}
              showCoordinates={showCoordinates}
              boardTheme={boardTheme}
            />
          </div>

          <div className="tv-controls">
            <div className="tv-controls-group">
              <button
                className={`tv-btn tv-btn-sm ${hintLevel === 1 ? 'tv-btn-active' : ''}`}
                disabled={status !== 'playing' || isOppThinking}
                onClick={handleHint}
              >
                <Lightbulb size={15} />
                {isTh ? 'คำใบ้' : 'Hint'}
              </button>
              <button
                className={`tv-btn tv-btn-sm ${hintLevel >= 2 ? 'tv-btn-active' : ''}`}
                disabled={status !== 'playing' || isOppThinking}
                onClick={handleShowSolution}
              >
                <Eye size={15} />
                {hintLevel >= 2
                  ? isTh
                    ? 'เดินเฉลย'
                    : 'Play Solution'
                  : isTh
                    ? 'ดูเฉลย'
                    : 'Solution'}
              </button>
              <button className="tv-btn tv-btn-sm" onClick={() => loadPuzzle(puzzle)}>
                <RotateCcw size={15} />
                {isTh ? 'ลองใหม่' : 'Retry'}
              </button>
            </div>
            <button className="tv-btn tv-btn-primary tv-btn-sm" onClick={handleNextPuzzle}>
              {isTh ? 'ข้อถัดไป' : 'Next'}
              <ArrowRight size={15} />
            </button>
          </div>
        </div>

        {/* Side Column */}
        <div className="tv-side-col">
          {/* Prompt Banner */}
          <div className="tv-turn-banner">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className={`tv-turn-dot ${puzzle.side === 'w' ? 'is-white' : 'is-black'}`} />
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                  {puzzle.side === 'w'
                    ? isTh
                      ? 'ขาวเดินเพื่อชนะ'
                      : 'White to move'
                    : isTh
                      ? 'ดำเดินเพื่อชนะ'
                      : 'Black to move'}
                </div>
                <div className="tv-muted">{isTh ? puzzle.titleTh : puzzle.titleEn}</div>
              </div>
            </div>
            <span className="tv-badge tv-badge-eco">{puzzle.rating}</span>
          </div>

          {/* Themes tags */}
          <div className="tv-card tv-card-tight">
            <div className="tv-card-header">
              <span className="tv-card-title">
                <Puzzle size={15} /> {isTh ? 'แทคติก' : 'Themes'}
              </span>
              <span className="tv-muted">
                {puzzle.solution.length > 1
                  ? isTh
                    ? `${Math.ceil(puzzle.solution.length / 2)} ตาเดิน`
                    : `${Math.ceil(puzzle.solution.length / 2)} moves`
                  : isTh
                    ? '1 ตาเดิน'
                    : '1 move'}
              </span>
            </div>
            <div className="tv-pill-row">
              {(puzzle.themes || []).map((tag) => {
                const found = (PUZZLE_THEMES || []).find((x) => x.id === tag);
                return (
                  <span key={tag} className="tv-badge">
                    {found ? (isTh ? found.labelTh : found.labelEn) : tag}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Feedback / Result Card */}
          {feedback && (
            <div
              className={`tv-coach-box ${
                feedback.type === 'success'
                  ? 'is-success'
                  : feedback.type === 'error'
                    ? 'is-error'
                    : 'is-hint'
              }`}
            >
              <div className="tv-coach-label" style={{ justifyContent: 'space-between' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {feedback.type === 'success' && <CheckCircle2 size={14} />}
                  {feedback.type === 'error' && <XCircle size={14} />}
                  {feedback.type === 'hint' && <Lightbulb size={14} />}
                  {feedback.title}
                </span>
                {ratingDelta !== null && (status === 'solved' || status === 'failed') && (
                  <span className={`tv-rating-delta ${ratingDelta >= 0 ? 'is-pos' : 'is-neg'}`}>
                    {ratingDelta >= 0 ? `+${ratingDelta}` : ratingDelta}
                  </span>
                )}
              </div>
              <p className="tv-coach-text">{feedback.text}</p>
            </div>
          )}

          {/* Action CTA after solve/fail */}
          {(status === 'solved' || status === 'failed') && (
            <div className="tv-card tv-card-tight">
              <div className="tv-controls">
                <button className="tv-btn" onClick={() => loadPuzzle(puzzle)}>
                  <RotateCcw size={15} />
                  {isTh ? 'เล่นซ้ำ' : 'Retry'}
                </button>
                <button className="tv-btn tv-btn-primary" onClick={handleNextPuzzle} style={{ flex: 1 }}>
                  {isTh ? 'ปริศนาถัดไป' : 'Next Puzzle'}
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

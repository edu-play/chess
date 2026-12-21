import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  Flame,
  GraduationCap,
  HelpCircle,
  Lightbulb,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  XCircle,
} from 'lucide-react';
import ChessBoard from '../board/ChessBoard';
import MoveList from '../board/MoveList';
import { playMoveSound } from '../board/sound';
import { OPENINGS, flattenRepertoireLines } from '../../data/openings';
import { t } from '../../data/i18n';
import {
  createCardState,
  getDueCards,
  getMasteryPercent,
  getNextReviewLabel,
  getRepertoireStats,
  isDue,
  reviewCard,
} from '../../services/srs';
import './TrainerViews.css';

function getTodayStr() {
  return new Date().toISOString().slice(0, 10);
}

function normalizeCustomLines(customLines = []) {
  if (!Array.isArray(customLines)) return [];
  return customLines
    .filter((item) => item && Array.isArray(item.moves) && item.moves.length > 0)
    .map((item) => {
      const id = item.id || item.lineId || `custom_${Date.now()}`;
      return {
        lineId: id,
        id,
        openingId: 'custom',
        openingNameTh: item.openingNameTh || 'ไลน์ของคุณเอง',
        openingNameEn: item.openingNameEn || 'Custom Lines',
        eco: item.eco || 'CST',
        side: item.side === 'b' ? 'b' : 'w',
        lineNameTh: item.nameTh || item.lineNameTh || item.name || 'ไลน์ฝึก',
        lineNameEn: item.nameEn || item.lineNameEn || item.name || 'Custom Line',
        difficulty: item.difficulty || 'custom',
        descriptionTh: item.descriptionTh || '',
        descriptionEn: item.descriptionEn || '',
        isCustom: true,
        moves: item.moves.map((m) =>
          typeof m === 'string'
            ? { san: m, noteTh: '', noteEn: '' }
            : { san: m.san, noteTh: m.noteTh || '', noteEn: m.noteEn || '', arrows: m.arrows }
        ),
      };
    });
}

function resolveMoveSan(fen, san) {
  try {
    const chess = new Chess(fen);
    return chess.move(san);
  } catch {
    return null;
  }
}

export default function RepertoireView({
  state = {},
  onUpdateState,
  lang = 'th',
  initialPayload = null,
}) {
  const isTh = lang === 'th';
  const boardTheme = state?.settings?.boardTheme || 'green';
  const showCoordinates = state?.settings?.showCoordinates !== false;
  const srsMap = state?.srs || {};
  const customLinesRaw = state?.customLines || [];

  const [mode, setMode] = useState('hub'); // 'hub' | 'drill' | 'add'
  const [sideFilter, setSideFilter] = useState('all'); // 'all' | 'w' | 'b'
  const [dueOnly, setDueOnly] = useState(false);

  // Drill state
  const [activeLine, setActiveLine] = useState(null);
  const [drillMode, setDrillMode] = useState('test'); // 'learn' | 'test'
  const [plyIndex, setPlyIndex] = useState(0);
  const [playedMoves, setPlayedMoves] = useState([]);
  const [currentFen, setCurrentFen] = useState(() => new Chess().fen());
  const [lastMove, setLastMove] = useState(null);
  const [wrongMove, setWrongMove] = useState(null);
  const [badges, setBadges] = useState({});
  const [feedback, setFeedback] = useState(null); // { type: 'success'|'error'|'hint'|'info', title, text }
  const [showHint, setShowHint] = useState(false);
  const [showRevealArrow, setShowRevealArrow] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [usedReveal, setUsedReveal] = useState(false);
  const [lineComplete, setLineComplete] = useState(false);
  const [isOppThinking, setIsOppThinking] = useState(false);
  const [drillQueue, setDrillQueue] = useState([]);
  const [ratedDone, setRatedDone] = useState(false);

  // Add custom line form state
  const [customName, setCustomName] = useState('');
  const [customSide, setCustomSide] = useState('w');
  const [customEco, setCustomEco] = useState('CST');
  const [customPgn, setCustomPgn] = useState('');
  const [customError, setCustomError] = useState('');

  const oppTimerRef = useRef(null);
  const wrongTimerRef = useRef(null);

  // Build unified flat lines list
  const customLines = useMemo(() => normalizeCustomLines(customLinesRaw), [customLinesRaw]);
  const builtInLines = useMemo(() => {
    try {
      return flattenRepertoireLines(OPENINGS);
    } catch {
      return [];
    }
  }, []);
  const allLines = useMemo(() => [...builtInLines, ...customLines], [builtInLines, customLines]);

  const stats = useMemo(() => {
    try {
      return getRepertoireStats(allLines, srsMap);
    } catch {
      return { total: allLines.length, mastered: 0, learning: 0, due: allLines.length, newCount: allLines.length, avgMastery: 0 };
    }
  }, [allLines, srsMap]);

  const dueLines = useMemo(() => {
    try {
      return getDueCards(allLines, srsMap)
        .map((entry) => entry?.line || entry)
        .filter((line) => line && Array.isArray(line.moves) && line.moves.length > 0);
    } catch {
      return allLines.filter((l) => isDue(srsMap[l.lineId]));
    }
  }, [allLines, srsMap]);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (oppTimerRef.current) clearTimeout(oppTimerRef.current);
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
    };
  }, []);

  const clearTimers = () => {
    if (oppTimerRef.current) {
      clearTimeout(oppTimerRef.current);
      oppTimerRef.current = null;
    }
    if (wrongTimerRef.current) {
      clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = null;
    }
  };

  // Start drilling a specific line
  const startDrill = useCallback(
    (line, queue = [], preferredMode = null) => {
      if (!line || !Array.isArray(line.moves) || line.moves.length === 0) return;
      clearTimers();
      setActiveLine(line);
      setDrillQueue(queue);
      if (preferredMode) setDrillMode(preferredMode);
      setPlyIndex(0);
      setPlayedMoves([]);
      setCurrentFen(new Chess().fen());
      setLastMove(null);
      setWrongMove(null);
      setBadges({});
      setShowHint(false);
      setShowRevealArrow(false);
      setMistakes(0);
      setUsedReveal(false);
      setLineComplete(false);
      setRatedDone(false);
      setIsOppThinking(false);
      setFeedback({
        type: 'info',
        title: isTh ? 'เริ่มฝึกซ้อม' : 'Drill Started',
        text:
          line.side === 'w'
            ? isTh
              ? 'คุณเล่นฝั่งขาว — เดินตามทฤษฎีของไลน์นี้'
              : 'You play White — play the repertoire move.'
            : isTh
              ? 'คุณเล่นฝั่งดำ — รอขาวเดินแล้วตอบกลับตามไลน์'
              : 'You play Black — watch White’s move and respond.',
      });
      setMode('drill');
    },
    [isTh]
  );

  // Support initialPayload (e.g., from HomeView CTA)
  useEffect(() => {
    if (!initialPayload) return;
    if (initialPayload.action === 'drillDue' && dueLines.length > 0) {
      startDrill(dueLines[0], dueLines.slice(1));
    } else if (initialPayload.lineId) {
      const found = allLines.find((l) => l.lineId === initialPayload.lineId);
      if (found) startDrill(found);
    }
    // Run only when initialPayload changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPayload]);

  // Apply a move at the current ply index (used for auto opponent replies & reveal)
  const applyLineMove = useCallback(
    (fen, stepObj, idx, isUserMove, isReveal = false) => {
      const chess = new Chess(fen);
      const res = chess.move(stepObj.san);
      if (!res) return null;

      const nextFen = chess.fen();
      const nextPly = idx + 1;
      setCurrentFen(nextFen);
      setLastMove({ from: res.from, to: res.to });
      setPlyIndex(nextPly);
      setPlayedMoves((prev) => [
        ...prev,
        {
          ply: nextPly,
          moveNumber: Math.floor(idx / 2) + 1,
          color: res.color,
          san: res.san,
        },
      ]);

      if (res.san.includes('#')) {
        playMoveSound('gameOver');
      } else if (res.san.includes('+')) {
        playMoveSound('check');
      } else if (isUserMove && !isReveal) {
        playMoveSound('correct');
      } else if (res.flags.includes('c') || res.flags.includes('e')) {
        playMoveSound('capture');
      } else if (res.flags.includes('k') || res.flags.includes('q')) {
        playMoveSound('castle');
      } else {
        playMoveSound('move');
      }

      if (isUserMove && !isReveal) {
        setBadges({
          [res.to]: { symbol: '✓', color: '#40A87A', label: isTh ? 'ถูกต้อง' : 'Correct' },
        });
      } else if (isReveal) {
        setBadges({
          [res.to]: { symbol: '?', color: '#E9C46A', label: isTh ? 'เฉลย' : 'Revealed' },
        });
      } else {
        setBadges({});
      }

      const note = isTh ? stepObj.noteTh || stepObj.noteEn : stepObj.noteEn || stepObj.noteTh;
      if (note) {
        setFeedback({
          type: isReveal ? 'hint' : isUserMove ? 'success' : 'info',
          title: `${Math.floor(idx / 2) + 1}${res.color === 'b' ? '...' : '.'} ${res.san}`,
          text: note,
        });
      } else if (isUserMove && !isReveal) {
        setFeedback({
          type: 'success',
          title: `${isTh ? 'เยี่ยมมาก!' : 'Great move!'} ${res.san}`,
          text: isTh ? 'ถูกต้องตามทฤษฎี Opening' : 'Correct repertoire move.',
        });
      }

      return nextFen;
    },
    [isTh]
  );

  // Auto-play opponent's move whenever it is the opponent's turn
  useEffect(() => {
    if (mode !== 'drill' || !activeLine || lineComplete) return;
    if (plyIndex >= activeLine.moves.length) {
      setLineComplete(true);
      setIsOppThinking(false);
      playMoveSound('brilliant');
      return;
    }

    const expectedTurn = plyIndex % 2 === 0 ? 'w' : 'b';
    if (expectedTurn !== activeLine.side) {
      setIsOppThinking(true);
      const stepObj = activeLine.moves[plyIndex];
      oppTimerRef.current = setTimeout(() => {
        setIsOppThinking(false);
        setShowHint(false);
        setShowRevealArrow(false);
        applyLineMove(currentFen, stepObj, plyIndex, false, false);
      }, plyIndex === 0 ? 420 : 580);
      return () => {
        if (oppTimerRef.current) clearTimeout(oppTimerRef.current);
      };
    }
    setIsOppThinking(false);
  }, [mode, activeLine, plyIndex, lineComplete, currentFen, applyLineMove]);

  // Expected move for the current player turn
  const currentExpectedMove = useMemo(() => {
    if (!activeLine || lineComplete || plyIndex >= activeLine.moves.length) return null;
    const expectedTurn = plyIndex % 2 === 0 ? 'w' : 'b';
    if (expectedTurn !== activeLine.side) return null;
    const step = activeLine.moves[plyIndex];
    const resolved = resolveMoveSan(currentFen, step.san);
    return resolved ? { ...step, resolved } : null;
  }, [activeLine, lineComplete, plyIndex, currentFen]);

  // Compute arrows for Learn mode or Reveal (NEVER for Hint!)
  const boardArrows = useMemo(() => {
    const arr = [];
    if (currentExpectedMove && (drillMode === 'learn' || showRevealArrow)) {
      arr.push({
        from: currentExpectedMove.resolved.from,
        to: currentExpectedMove.resolved.to,
        color: drillMode === 'learn' ? '#40A87A' : '#26C2C9',
      });
    }
    if (currentExpectedMove && drillMode === 'learn' && Array.isArray(currentExpectedMove.arrows)) {
      for (const a of currentExpectedMove.arrows) {
        if (a?.from && a?.to) {
          arr.push({ from: a.from, to: a.to, color: a.color || '#D4A843' });
        }
      }
    }
    return arr;
  }, [currentExpectedMove, drillMode, showRevealArrow]);

  // Green pulsing square highlight for Hint (exact match with PuzzlesView screenshot!)
  const hintHighlightSquare =
    currentExpectedMove && showHint && !showRevealArrow && drillMode !== 'learn'
      ? currentExpectedMove.resolved.from
      : null;

  // Handle user move on board
  const handleUserMove = useCallback(
    ({ from, to, promotion }) => {
      if (!activeLine || lineComplete || isOppThinking || !currentExpectedMove) return false;
      const chess = new Chess(currentFen);
      let attempt;
      try {
        attempt = chess.move({ from, to, promotion: promotion || 'q' });
      } catch {
        return false;
      }
      if (!attempt) return false;

      if (attempt.san === currentExpectedMove.san) {
        setShowHint(false);
        setShowRevealArrow(false);
        setWrongMove(null);
        applyLineMove(currentFen, currentExpectedMove, plyIndex, true, false);
        return true;
      }

      // Wrong repertoire move!
      playMoveSound('wrong');
      setMistakes((m) => m + 1);
      setWrongMove({ from, to });
      if (wrongTimerRef.current) clearTimeout(wrongTimerRef.current);
      wrongTimerRef.current = setTimeout(() => setWrongMove(null), 650);
      setFeedback({
        type: 'error',
        title: isTh ? `ไม่ใช่ ${attempt.san}` : `Not ${attempt.san}`,
        text: isTh
          ? 'ตานี้ถูกต้องตามกติกา แต่ไม่ใช่ตาใน Repertoire ลองใหม่อีกครั้ง หรือกดดูคำใบ้'
          : 'That move is legal, but not your repertoire move. Try again or use Hint.',
      });
      return false;
    },
    [activeLine, lineComplete, isOppThinking, currentExpectedMove, currentFen, plyIndex, applyLineMove, isTh]
  );

  const handleToggleHint = () => {
    if (!currentExpectedMove || isOppThinking || lineComplete) return;
    const next = !showHint;
    setShowHint(next);
    if (next) {
      setShowRevealArrow(false);
      setFeedback({
        type: 'hint',
        title: isTh ? 'คำใบ้' : 'Hint',
        text: isTh
          ? `ลองพิจารณาเดินตัวหมากที่ช่อง ${currentExpectedMove.resolved.from}`
          : `Try moving the piece on ${currentExpectedMove.resolved.from}`,
      });
    }
  };

  const handleRevealMove = () => {
    if (!currentExpectedMove || isOppThinking || lineComplete) return;
    setUsedReveal(true);
    setShowHint(false);

    // 1st click: draw the cyan arrow on the board so the player sees the move
    if (!showRevealArrow) {
      setMistakes((m) => m + 1);
      setShowRevealArrow(true);
      setFeedback({
        type: 'hint',
        title: isTh ? `เฉลยตานี้: ${currentExpectedMove.san}` : `Answer: ${currentExpectedMove.san}`,
        text: isTh
          ? 'เดินตามลูกศร หรือกด "เดินให้" อีกครั้งเพื่อเล่นอัตโนมัติ'
          : 'Follow the arrow, or tap "Play Move" to advance automatically.',
      });
      return;
    }

    // 2nd click: auto-play the revealed move
    setShowRevealArrow(false);
    applyLineMove(currentFen, currentExpectedMove, plyIndex, true, true);
  };

  // Preview SM-2 intervals for quality buttons
  const qualityPreviews = useMemo(() => {
    if (!activeLine) return [];
    const existing = srsMap[activeLine.lineId] || createCardState(activeLine.lineId);
    const items = [
      { quality: 1, key: 'again', labelTh: 'อีกครั้ง', labelEn: 'Again' },
      { quality: 3, key: 'hard', labelTh: 'ยาก', labelEn: 'Hard' },
      { quality: 4, key: 'good', labelTh: 'ดี', labelEn: 'Good' },
      { quality: 5, key: 'easy', labelTh: 'ง่าย', labelEn: 'Easy' },
    ];
    return items.map((item) => {
      const next = reviewCard(existing, item.quality);
      const label = getNextReviewLabel(next, lang);
      return { ...item, nextCard: next, intervalLabel: label };
    });
  }, [activeLine, srsMap, lang]);

  const handleRateCard = (quality) => {
    if (!activeLine || ratedDone) return;
    const existing = srsMap[activeLine.lineId] || createCardState(activeLine.lineId);
    const updatedCard = reviewCard(existing, quality);
    setRatedDone(true);
    playMoveSound(quality >= 3 ? 'correct' : 'move');

    if (typeof onUpdateState === 'function') {
      const today = getTodayStr();
      onUpdateState((prev) => {
        const prevDaily = prev?.dailyActivity || { date: today, drills: 0, puzzles: 0, reviews: 0 };
        const isSameDay = prevDaily.date === today;
        const nextDaily = {
          date: today,
          drills: (isSameDay ? prevDaily.drills || 0 : 0) + 1,
          puzzles: isSameDay ? prevDaily.puzzles || 0 : 0,
          reviews: isSameDay ? prevDaily.reviews || 0 : 0,
        };
        return {
          ...prev,
          srs: {
            ...(prev?.srs || {}),
            [activeLine.lineId]: updatedCard,
          },
          dailyActivity: nextDaily,
          lastActiveDate: today,
        };
      });
    }
  };

  const handleNextLine = () => {
    if (drillQueue.length > 0) {
      startDrill(drillQueue[0], drillQueue.slice(1));
    } else {
      const remainingDue = dueLines.filter((l) => l.lineId !== activeLine?.lineId);
      if (remainingDue.length > 0) {
        startDrill(remainingDue[0], remainingDue.slice(1));
      } else {
        setMode('hub');
      }
    }
  };

  const handleAddCustomLine = (e) => {
    e.preventDefault();
    setCustomError('');
    const trimmed = customPgn.trim();
    if (!trimmed) {
      setCustomError(isTh ? 'กรุณาวาง PGN หรือลำดับตาเดิน' : 'Please paste a PGN or move sequence.');
      return;
    }

    const chess = new Chess();
    let parsed = false;
    try {
      chess.loadPgn(trimmed);
      parsed = chess.history().length > 0;
    } catch {
      parsed = false;
    }

    if (!parsed) {
      // Try token-by-token SAN parsing (stripping move numbers)
      chess.reset();
      const tokens = trimmed
        .replace(/\{[^}]*\}/g, ' ')
        .replace(/\[[^\]]*\]/g, ' ')
        .replace(/\d+\.+/g, ' ')
        .replace(/\b(1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
        .split(/\s+/)
        .filter(Boolean);
      for (const tok of tokens) {
        try {
          if (!chess.move(tok)) {
            setCustomError(isTh ? `ตาเดินไม่ถูกต้อง: "${tok}"` : `Invalid move: "${tok}"`);
            return;
          }
        } catch {
          setCustomError(isTh ? `ตาเดินไม่ถูกต้อง: "${tok}"` : `Invalid move: "${tok}"`);
          return;
        }
      }
    }

    const history = chess.history();
    if (history.length < 2) {
      setCustomError(isTh ? 'กรุณาใส่อย่างน้อย 2 ตาเดิน' : 'Please enter at least 2 plies.');
      return;
    }

    const newId = `custom_${Date.now()}`;
    const newLine = {
      id: newId,
      lineId: newId,
      nameTh: customName.trim() || (isTh ? `ไลน์ที่ ${customLines.length + 1}` : `Custom Line ${customLines.length + 1}`),
      nameEn: customName.trim() || `Custom Line ${customLines.length + 1}`,
      side: customSide,
      eco: (customEco || 'CST').trim().toUpperCase().slice(0, 4),
      moves: history.map((san) => ({ san, noteTh: '', noteEn: '' })),
      createdAt: Date.now(),
    };

    if (typeof onUpdateState === 'function') {
      onUpdateState((prev) => ({
        ...prev,
        customLines: [...(prev?.customLines || []), newLine],
      }));
    }

    setCustomName('');
    setCustomPgn('');
    setCustomError('');
    setMode('hub');
    playMoveSound('correct');
  };

  const handleDeleteCustomLine = (lineId, e) => {
    e.stopPropagation();
    if (typeof onUpdateState === 'function') {
      onUpdateState((prev) => ({
        ...prev,
        customLines: (prev?.customLines || []).filter((l) => (l.id || l.lineId) !== lineId),
      }));
    }
  };

  // Group openings for hub view
  const displayedOpenings = useMemo(() => {
    const groups = OPENINGS.map((op) => ({
      ...op,
      lines: (op.lines || []).map((ln) => ({
        ...ln,
        lineId: ln.id,
        openingId: op.id,
        openingNameTh: op.nameTh,
        openingNameEn: op.nameEn,
        eco: op.eco,
        side: op.side,
        lineNameTh: ln.nameTh,
        lineNameEn: ln.nameEn,
        difficulty: op.difficulty,
      })),
    }));

    if (customLines.length > 0) {
      groups.push({
        id: 'custom',
        nameTh: 'ไลน์ของคุณเอง',
        nameEn: 'Custom Lines',
        eco: 'CST',
        side: 'mixed',
        descriptionTh: 'ไลน์ Opening ที่คุณเพิ่มเข้ามาฝึกซ้อมด้วยระบบ SRS',
        descriptionEn: 'Your own imported opening lines with SM-2 spaced repetition.',
        lines: customLines,
        isCustom: true,
      });
    }

    return groups
      .map((g) => {
        const filteredLines = g.lines.filter((ln) => {
          if (sideFilter !== 'all' && ln.side !== sideFilter) return false;
          if (dueOnly && !isDue(srsMap[ln.lineId])) return false;
          return true;
        });
        return { ...g, filteredLines };
      })
      .filter((g) => g.filteredLines.length > 0);
  }, [customLines, sideFilter, dueOnly, srsMap]);

  // Suggested quality hint after completing line
  const suggestedQuality = usedReveal ? 1 : mistakes === 0 ? 4 : mistakes === 1 ? 3 : 1;

  // ==================== RENDER: ADD CUSTOM LINE ====================
  if (mode === 'add') {
    return (
      <div className="tv-page">
        <div className="tv-header">
          <div className="tv-header-left">
            <button className="tv-btn tv-btn-ghost tv-btn-icon" onClick={() => setMode('hub')}>
              <ArrowLeft size={18} />
            </button>
            <div>
              <h1 className="tv-title">{isTh ? 'เพิ่มไลน์ Repertoire ใหม่' : 'Add Custom Repertoire Line'}</h1>
              <p className="tv-subtitle">
                {isTh ? 'วาง PGN หรือตาเดิน SAN เพื่อฝึกจำด้วยระบบ SRS' : 'Paste PGN or SAN moves to train with spaced repetition.'}
              </p>
            </div>
          </div>
        </div>

        <form className="tv-card" onSubmit={handleAddCustomLine} style={{ maxWidth: 640 }}>
          <div className="tv-field">
            <label className="tv-label">{isTh ? 'ชื่อไลน์' : 'Line Name'}</label>
            <input
              className="tv-input"
              placeholder={isTh ? 'เช่น Sicilian Najdorf English Attack' : 'e.g. Sicilian Najdorf English Attack'}
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 12 }}>
            <div className="tv-field">
              <label className="tv-label">{isTh ? 'ฝั่งที่คุณฝึก' : 'Your Side'}</label>
              <div className="tv-segmented">
                <button
                  type="button"
                  className={`tv-segmented-btn ${customSide === 'w' ? 'is-active' : ''}`}
                  onClick={() => setCustomSide('w')}
                  style={{ flex: 1, justifyContent: 'center' }}
                >
                  {isTh ? 'ขาว (White)' : 'White'}
                </button>
                <button
                  type="button"
                  className={`tv-segmented-btn ${customSide === 'b' ? 'is-active' : ''}`}
                  onClick={() => setCustomSide('b')}
                  style={{ flex: 1, justifyContent: 'center' }}
                >
                  {isTh ? 'ดำ (Black)' : 'Black'}
                </button>
              </div>
            </div>
            <div className="tv-field">
              <label className="tv-label">ECO</label>
              <input
                className="tv-input"
                maxLength={4}
                value={customEco}
                onChange={(e) => setCustomEco(e.target.value)}
              />
            </div>
          </div>

          <div className="tv-field">
            <label className="tv-label">PGN / Moves (SAN)</label>
            <textarea
              className="tv-textarea"
              placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7"
              value={customPgn}
              onChange={(e) => setCustomPgn(e.target.value)}
              rows={5}
            />
            {customError && <p className="tv-error-text">{customError}</p>}
          </div>

          <div className="tv-controls" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="tv-btn" onClick={() => setMode('hub')}>
              {isTh ? 'ยกเลิก' : 'Cancel'}
            </button>
            <button type="submit" className="tv-btn tv-btn-primary">
              <Plus size={16} />
              {isTh ? 'บันทึกไลน์' : 'Save Line'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // ==================== RENDER: DRILL MODE ====================
  if (mode === 'drill' && activeLine) {
    const totalPlies = activeLine.moves.length;
    const progressPct = totalPlies > 0 ? Math.round((plyIndex / totalPlies) * 100) : 0;
    const nextNote = currentExpectedMove
      ? isTh
        ? currentExpectedMove.noteTh || currentExpectedMove.noteEn
        : currentExpectedMove.noteEn || currentExpectedMove.noteTh
      : '';

    return (
      <div className="tv-page">
        <div className="tv-header">
          <div className="tv-header-left">
            <button
              className="tv-btn tv-btn-ghost tv-btn-icon"
              onClick={() => {
                clearTimers();
                setMode('hub');
              }}
              aria-label={isTh ? 'กลับ' : 'Back'}
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="tv-badge tv-badge-eco">{activeLine.eco}</span>
                <span className={`tv-badge ${activeLine.side === 'w' ? 'tv-badge-white' : 'tv-badge-black'}`}>
                  {activeLine.side === 'w' ? (isTh ? 'ขาว' : 'White') : isTh ? 'ดำ' : 'Black'}
                </span>
                <h1 className="tv-title" style={{ fontSize: '1.12rem' }}>
                  {isTh ? activeLine.lineNameTh : activeLine.lineNameEn}
                </h1>
              </div>
              <p className="tv-subtitle">
                {isTh ? activeLine.openingNameTh : activeLine.openingNameEn}
              </p>
            </div>
          </div>

          <div className="tv-header-actions">
            <div className="tv-segmented">
              <button
                className={`tv-segmented-btn ${drillMode === 'learn' ? 'is-active' : ''}`}
                onClick={() => setDrillMode('learn')}
              >
                <GraduationCap size={15} />
                {isTh ? 'เรียนรู้' : 'Learn'}
              </button>
              <button
                className={`tv-segmented-btn ${drillMode === 'test' ? 'is-active' : ''}`}
                onClick={() => setDrillMode('test')}
              >
                <Flame size={15} />
                {isTh ? 'ทดสอบ' : 'Test'}
              </button>
            </div>
          </div>
        </div>

        <div className="tv-layout">
          {/* Board Column */}
          <div className="tv-board-col">
            <div className="tv-board-frame">
              <ChessBoard
                fen={currentFen}
                orientation={activeLine.side}
                onMove={handleUserMove}
                lastMove={lastMove}
                arrows={boardArrows}
                badges={badges}
                wrongMove={wrongMove}
                highlightSquare={hintHighlightSquare}
                interactive={!lineComplete && !isOppThinking && !!currentExpectedMove}
                showCoordinates={showCoordinates}
                boardTheme={boardTheme}
              />
            </div>

            <div className="tv-controls">
              <div className="tv-controls-group">
                <button
                  className={`tv-btn tv-btn-sm ${showHint ? 'tv-btn-active' : ''}`}
                  disabled={!currentExpectedMove || lineComplete || isOppThinking || drillMode === 'learn'}
                  onClick={handleToggleHint}
                >
                  <Lightbulb size={15} />
                  {isTh ? 'คำใบ้' : 'Hint'}
                </button>
                <button
                  className={`tv-btn tv-btn-sm ${showRevealArrow ? 'tv-btn-active' : ''}`}
                  disabled={!currentExpectedMove || lineComplete || isOppThinking}
                  onClick={handleRevealMove}
                >
                  <Eye size={15} />
                  {showRevealArrow
                    ? isTh
                      ? 'เดินให้'
                      : 'Play Move'
                    : isTh
                      ? 'เฉลย'
                      : 'Reveal'}
                </button>
              </div>
              <button
                className="tv-btn tv-btn-sm"
                onClick={() => startDrill(activeLine, drillQueue)}
              >
                <RotateCcw size={15} />
                {isTh ? 'เริ่มใหม่' : 'Replay'}
              </button>
            </div>
          </div>

          {/* Side Column */}
          <div className="tv-side-col">
            {/* Progress card */}
            <div className="tv-card tv-card-tight">
              <div className="tv-card-header">
                <span className="tv-stat-label">
                  {isTh ? `ความคืบหน้า ${plyIndex}/${totalPlies}` : `Progress ${plyIndex}/${totalPlies}`}
                </span>
                <span className="tv-badge">
                  {mistakes === 0 ? (isTh ? 'ไม่มีพลาด' : 'Clean') : `${isTh ? 'พลาด' : 'Mistakes'}: ${mistakes}`}
                </span>
              </div>
              <div className="tv-progress-track">
                <div className="tv-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </div>

            {/* Learn Mode preview note BEFORE moving */}
            {drillMode === 'learn' && currentExpectedMove && !lineComplete && (
              <div className="tv-coach-box is-hint">
                <div className="tv-coach-label">
                  <GraduationCap size={14} />
                  {isTh ? `โหมดเรียนรู้ — เดิน ${currentExpectedMove.san}` : `Learn Mode — Play ${currentExpectedMove.san}`}
                </div>
                <p className="tv-coach-text">
                  {nextNote ||
                    (isTh
                      ? 'เดินตามลูกศรสีเขียวบนกระดานเพื่อจดจำโครงสร้างของไลน์นี้'
                      : 'Follow the emerald arrow to memorize this repertoire move.')}
                </p>
              </div>
            )}

            {/* Dynamic Coach / Feedback box */}
            {!lineComplete && feedback && (
              <div
                className={`tv-coach-box ${
                  feedback.type === 'success'
                    ? 'is-success'
                    : feedback.type === 'error'
                      ? 'is-error'
                      : feedback.type === 'hint'
                        ? 'is-hint'
                        : ''
                }`}
              >
                <div className="tv-coach-label" style={{ justifyContent: 'space-between', width: '100%', flexWrap: 'wrap', gap: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {feedback.type === 'success' && <CheckCircle2 size={14} />}
                    {feedback.type === 'error' && <XCircle size={14} />}
                    {feedback.type === 'hint' && <HelpCircle size={14} />}
                    {feedback.title}
                  </span>
                  {(() => {
                    const lastPlayed = playedMoves[playedMoves.length - 1];
                    const isLastOpponent = lastPlayed && lastPlayed.color !== activeLine.side;
                    const sideLabel = activeLine.side === 'w'
                      ? (isTh ? 'ขาวเดิน' : 'White to move')
                      : (isTh ? 'ดำเดิน' : 'Black to move');
                    if (isOppThinking) {
                      return (
                        <span className="tv-badge">
                          {isTh ? 'ตาคู่ต่อสู้...' : 'Opponent...'}
                        </span>
                      );
                    }
                    if (feedback.type === 'hint') {
                      return (
                        <span className="tv-badge tv-badge-gold">
                          {showRevealArrow
                            ? (isTh ? 'เฉลย' : 'Answer')
                            : (isTh ? `ตาของคุณ · ${sideLabel}` : `Your turn · ${sideLabel}`)}
                        </span>
                      );
                    }
                    if (feedback.type === 'info' && isLastOpponent) {
                      return (
                        <span className="tv-badge tv-badge-accent">
                          {isTh ? `ตาคู่ต่อสู้ → ตาคุณ (${sideLabel})` : `Opponent → Your turn`}
                        </span>
                      );
                    }
                    if (currentExpectedMove) {
                      return (
                        <span className="tv-badge tv-badge-accent">
                          {isTh ? `ตาของคุณ (${sideLabel})` : sideLabel}
                        </span>
                      );
                    }
                    return null;
                  })()}
                </div>
                <p className="tv-coach-text">{feedback.text}</p>
              </div>
            )}

            {/* Line Complete SRS Rating Card */}
            {lineComplete && (
              <div className="tv-card" style={{ borderColor: 'rgba(64,168,122,0.5)' }}>
                <div className="tv-card-header">
                  <h3 className="tv-card-title" style={{ color: '#52B788' }}>
                    <Trophy size={18} />
                    {isTh ? 'ฝึกจบไลน์แล้ว!' : 'Line Completed!'}
                  </h3>
                  <span className={`tv-badge ${mistakes === 0 && !usedReveal ? 'tv-badge-accent' : 'tv-badge-danger'}`}>
                    {mistakes === 0 && !usedReveal
                      ? isTh
                        ? 'สมบูรณ์แบบ'
                        : 'Perfect'
                      : isTh
                        ? `พลาด ${mistakes} ครั้ง`
                        : `${mistakes} mistake(s)`}
                  </span>
                </div>

                {!ratedDone ? (
                  <>
                    <p className="tv-muted" style={{ margin: 0 }}>
                      {isTh
                        ? 'ให้คะแนนความจำของคุณเพื่อคำนวณวันทบทวนครั้งถัดไป (SM-2):'
                        : 'Rate how well you recalled this line to schedule the next review:'}
                    </p>
                    <div className="tv-srs-grid">
                      {qualityPreviews.map((item) => (
                        <button
                          key={item.key}
                          className={`tv-srs-btn is-${item.key}`}
                          onClick={() => handleRateCard(item.quality)}
                          style={
                            item.quality === suggestedQuality
                              ? { boxShadow: '0 0 0 2px var(--accent, #40A87A)' }
                              : undefined
                          }
                        >
                          <strong>{isTh ? item.labelTh : item.labelEn}</strong>
                          <span>{item.intervalLabel}</span>
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="tv-coach-box is-success">
                    <div className="tv-coach-label">
                      <Sparkles size={14} />
                      {isTh ? 'บันทึกผล SRS แล้ว' : 'SRS Review Saved'}
                    </div>
                    <p className="tv-coach-text">
                      {isTh
                        ? 'อัปเดตกำหนดทบทวนครั้งถัดไปเรียบร้อย พร้อมลุยไลน์ต่อไป!'
                        : 'Next review interval scheduled. Ready for your next line!'}
                    </p>
                  </div>
                )}

                <div className="tv-controls" style={{ marginTop: 4 }}>
                  <button className="tv-btn" onClick={() => startDrill(activeLine, drillQueue)}>
                    <RotateCcw size={15} />
                    {isTh ? 'ฝึกซ้ำ' : 'Replay'}
                  </button>
                  <button className="tv-btn tv-btn-primary" onClick={handleNextLine}>
                    {drillQueue.length > 0
                      ? isTh
                        ? `ไลน์ถัดไป (${drillQueue.length})`
                        : `Next Due (${drillQueue.length})`
                      : isTh
                        ? 'กลับคลังไลน์'
                        : 'Back to Library'}
                    <ArrowRight size={15} />
                  </button>
                </div>
              </div>
            )}

            {/* Move list */}
            <div className="tv-card tv-card-tight">
              <div className="tv-card-header">
                <h3 className="tv-card-title">{isTh ? 'ตาเดินที่เล่นแล้ว' : 'Played Moves'}</h3>
                <span className="tv-muted">{isOppThinking ? (isTh ? 'คู่ต่อสู้กำลังเดิน...' : 'Opponent moving...') : ''}</span>
              </div>
              <div className="tv-movelist-wrap">
                <MoveList moves={playedMoves} currentPly={playedMoves.length} lang={lang} compact />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== RENDER: LIBRARY / DECK HUB ====================
  return (
    <div className="tv-page">
      <div className="tv-header">
        <div className="tv-header-left">
          <div>
            <h1 className="tv-title">{t('repertoire.title', lang) !== 'repertoire.title' ? t('repertoire.title', lang) : isTh ? 'คลัง Opening Repertoire' : 'Opening Repertoire'}</h1>
            <p className="tv-subtitle">
              {isTh
                ? 'ฝึกจำ Opening ด้วยระบบทบทวนเว้นระยะ (SM-2) แบบ ChessReps'
                : 'Master openings with active recall & SM-2 spaced repetition.'}
            </p>
          </div>
        </div>
        <div className="tv-header-actions">
          <button className="tv-btn" onClick={() => setMode('add')}>
            <Plus size={16} />
            {isTh ? 'เพิ่มไลน์เอง' : 'Add Line'}
          </button>
          <button
            className="tv-btn tv-btn-primary"
            disabled={allLines.length === 0}
            onClick={() => {
              const target = dueLines.length > 0 ? dueLines : allLines;
              startDrill(target[0], target.slice(1));
            }}
          >
            <Play size={16} />
            {dueLines.length > 0
              ? isTh
                ? `ฝึกไลน์ที่ถึงเวลา (${dueLines.length})`
                : `Drill Due (${dueLines.length})`
              : isTh
                ? 'เริ่มฝึกทบทวน'
                : 'Practice Lines'}
          </button>
        </div>
      </div>

      {/* SRS Stats Bar */}
      <div className="tv-stats-grid">
        <div className="tv-stat-box">
          <span className="tv-stat-label">
            <Flame size={14} /> {isTh ? 'ถึงเวลาทบทวน' : 'Due Today'}
          </span>
          <span className={`tv-stat-value ${stats.due > 0 ? 'is-warn' : 'is-accent'}`}>{stats.due}</span>
        </div>
        <div className="tv-stat-box">
          <span className="tv-stat-label">
            <Trophy size={14} /> {isTh ? 'เชี่ยวชาญแล้ว' : 'Mastered'}
          </span>
          <span className="tv-stat-value is-accent">{stats.mastered}</span>
        </div>
        <div className="tv-stat-box">
          <span className="tv-stat-label">
            <Sparkles size={14} /> {isTh ? 'ความแม่นยำเฉลี่ย' : 'Avg Mastery'}
          </span>
          <span className="tv-stat-value is-gold">{Math.round(stats.avgMastery || 0)}%</span>
        </div>
        <div className="tv-stat-box">
          <span className="tv-stat-label">
            <BookOpen size={14} /> {isTh ? 'ไลน์ทั้งหมด' : 'Total Lines'}
          </span>
          <span className="tv-stat-value">{stats.total}</span>
        </div>
      </div>

      {/* Filters */}
      <div className="tv-controls">
        <div className="tv-segmented">
          {[
            { id: 'all', th: 'ทั้งหมด', en: 'All' },
            { id: 'w', th: 'ขาว (White)', en: 'White' },
            { id: 'b', th: 'ดำ (Black)', en: 'Black' },
          ].map((opt) => (
            <button
              key={opt.id}
              className={`tv-segmented-btn ${sideFilter === opt.id ? 'is-active' : ''}`}
              onClick={() => setSideFilter(opt.id)}
            >
              {isTh ? opt.th : opt.en}
            </button>
          ))}
        </div>

        <button
          className={`tv-pill ${dueOnly ? 'tv-pill-active' : ''}`}
          onClick={() => setDueOnly((v) => !v)}
        >
          <Flame size={14} />
          {isTh ? 'เฉพาะที่ถึงเวลาทบทวน' : 'Due Only'}
        </button>
      </div>

      {/* Opening Deck Grid */}
      {displayedOpenings.length === 0 ? (
        <div className="tv-card tv-empty">
          <CheckCircle2 size={32} color="#52B788" />
          <strong>{isTh ? 'ยอดเยี่ยม! ไม่มีไลน์ที่ถึงเวลาทบทวนตอนนี้' : 'All caught up! No due lines match this filter.'}</strong>
          <button
            className="tv-btn tv-btn-sm"
            onClick={() => {
              setDueOnly(false);
              setSideFilter('all');
            }}
          >
            {isTh ? 'แสดงทุกไลน์' : 'Show All Lines'}
          </button>
        </div>
      ) : (
        <div className="tv-opening-grid">
          {displayedOpenings.map((op) => {
            const masteryAvg =
              op.filteredLines.length > 0
                ? Math.round(
                    op.filteredLines.reduce((sum, ln) => sum + getMasteryPercent(srsMap[ln.lineId]), 0) /
                      op.filteredLines.length
                  )
                : 0;
            const dueInGroup = op.filteredLines.filter((ln) => isDue(srsMap[ln.lineId])).length;

            return (
              <div key={op.id} className="tv-opening-card">
                <div className="tv-opening-head">
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                      <span className="tv-badge tv-badge-eco">{op.eco}</span>
                      {op.side !== 'mixed' && (
                        <span className={`tv-badge ${op.side === 'w' ? 'tv-badge-white' : 'tv-badge-black'}`}>
                          {op.side === 'w' ? (isTh ? 'ขาว' : 'White') : isTh ? 'ดำ' : 'Black'}
                        </span>
                      )}
                      {dueInGroup > 0 && (
                        <span className="tv-badge tv-badge-accent">
                          {dueInGroup} {isTh ? 'ถึงเวลา' : 'due'}
                        </span>
                      )}
                    </div>
                    <h2 className="tv-opening-name">{isTh ? op.nameTh : op.nameEn}</h2>
                    <p className="tv-opening-sub">{isTh ? op.nameEn : op.nameTh}</p>
                  </div>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.88rem', fontWeight: 700, color: 'var(--gold, #D4A843)' }}>
                    {masteryAvg}%
                  </span>
                </div>

                <p className="tv-opening-desc">{isTh ? op.descriptionTh : op.descriptionEn}</p>

                <div className="tv-progress-track">
                  <div className="tv-progress-fill is-gold" style={{ width: `${masteryAvg}%` }} />
                </div>

                <div className="tv-line-list">
                  {op.filteredLines.map((ln) => {
                    const card = srsMap[ln.lineId];
                    const mastery = getMasteryPercent(card);
                    const reviewLabel = getNextReviewLabel(card, lang);
                    const lineDue = isDue(card);

                    return (
                      <button
                        key={ln.lineId}
                        className="tv-line-item"
                        onClick={() => startDrill(ln, op.filteredLines.filter((x) => x.lineId !== ln.lineId))}
                      >
                        <div className="tv-line-item-info">
                          <span className="tv-line-item-name">{isTh ? ln.lineNameTh : ln.lineNameEn}</span>
                          <span className="tv-line-item-meta">
                            <span>{Math.ceil(ln.moves.length / 2)} {isTh ? 'ตา' : 'moves'}</span>
                            <span>•</span>
                            <span style={{ color: lineDue ? '#E9C46A' : 'var(--accent-hover, #52B788)' }}>
                              {reviewLabel}
                            </span>
                            <span>•</span>
                            <span>{mastery}%</span>
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          {ln.isCustom && (
                            <span
                              role="button"
                              tabIndex={0}
                              className="tv-btn tv-btn-ghost tv-btn-icon"
                              style={{ minWidth: 28, minHeight: 28, padding: 4 }}
                              onClick={(e) => handleDeleteCustomLine(ln.lineId, e)}
                              aria-label={isTh ? 'ลบไลน์' : 'Delete line'}
                            >
                              <Trash2 size={14} />
                            </span>
                          )}
                          <Play size={15} color="#52B788" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

import React, { useMemo } from 'react';
import {
  Flame,
  BookOpen,
  Puzzle,
  FileSearch2,
  Bot,
  ArrowRight,
  Clock,
  Sparkles,
  Trophy,
  History,
  Play,
  ChevronRight,
  CheckCircle2,
} from 'lucide-react';
import { OPENINGS, flattenRepertoireLines } from '../../data/openings';
import { SAMPLE_GAMES } from '../../data/sampleGames';
import { getRepertoireStats } from '../../services/srs';
import './CoreViews.css';

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function HomeView({ state, lang = 'th', onNavigate }) {
  const safeState = state || {};
  const settings = safeState.settings || {};
  const srsMap = safeState.srs || {};
  const customLines = Array.isArray(safeState.customLines) ? safeState.customLines : [];
  const puzzleStats = safeState.puzzleStats || { rating: 1200, solvedIds: [], streak: 0, bestStreak: 0 };
  const reviewedGames = Array.isArray(safeState.reviewedGames) ? safeState.reviewedGames : [];
  const streakDays = safeState.streakDays || 0;
  const dailyGoal = Number(settings.dailyGoal) || 5;

  const todayDone = useMemo(() => {
    const act = safeState.dailyActivity || {};
    if (act.date !== getTodayStr()) return 0;
    return (act.drills || 0) + (act.puzzles || 0) + (act.reviews || 0);
  }, [safeState.dailyActivity]);

  const goalPct = Math.min(100, Math.round((todayDone / Math.max(1, dailyGoal)) * 100));
  const goalComplete = todayDone >= dailyGoal;

  const repStats = useMemo(() => {
    const baseLines = flattenRepertoireLines(OPENINGS);
    const allLines = [
      ...baseLines,
      ...customLines.map((cl) => ({
        lineId: cl.id || cl.lineId,
        moves: cl.moves || [],
      })),
    ];
    return getRepertoireStats(allLines, srsMap);
  }, [customLines, srsMap]);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (lang === 'th') {
      if (h < 12) return 'สวัสดีตอนเช้า พร้อมฝึกเดินหมากไหม?';
      if (h < 17) return 'สวัสดีตอนบ่าย มาลับคมกลยุทธ์กัน';
      return 'สวัสดีตอนเย็น ทบทวนเกมสักหน่อยก่อนนอน';
    }
    if (h < 12) return 'Good morning. Ready to sharpen your play?';
    if (h < 17) return 'Good afternoon. Time for focused practice.';
    return 'Good evening. Review a few lines before rest.';
  }, [lang]);

  const handleOpenRecentGame = (game) => {
    if (game?.pgn) {
      onNavigate('review', { pgn: game.pgn, gameTitle: game.title || game.white });
    } else {
      onNavigate('review');
    }
  };

  return (
    <div className="cv-page">
      {/* ── Warm, Motivating Hero Strip ─────────────────────────────────── */}
      <section className="cv-hero">
        <div className="cv-hero-top">
          <div className="cv-hero-greeting">
            <span className="cv-hero-eyebrow">
              <Sparkles size={14} />
              {lang === 'th' ? 'ห้องฝึกส่วนตัว' : "Master's Study"}
            </span>
            <h1 className="cv-hero-title">{greeting}</h1>
            <p className="cv-hero-sub">
              {repStats.due > 0
                ? lang === 'th'
                  ? `วันนี้คุณมี ${repStats.due} ไลน์ Opening ที่ถึงเวลาทบทวนเพื่อรักษาความจำระยะยาว`
                  : `You have ${repStats.due} opening line${repStats.due > 1 ? 's' : ''} due for spaced repetition today.`
                : lang === 'th'
                  ? 'ทบทวน Opening ครบหมดแล้ว! ลองแก้โจทย์กลยุทธ์หรือวิเคราะห์เกมล่าสุดต่อได้เลย'
                  : 'All caught up on openings! Dive into tactical puzzles or review a recent game.'}
            </p>
          </div>

          <div className="cv-hero-streak" aria-label={lang === 'th' ? 'สถิติฝึกต่อเนื่อง' : 'Training streak'}>
            <Flame size={26} color="var(--gold)" fill="rgba(212,168,67,0.3)" />
            <div>
              <div className="cv-hero-streak-val">{streakDays}</div>
              <div className="cv-hero-streak-label">
                {lang === 'th' ? 'วันต่อเนื่อง' : 'day streak'}
              </div>
            </div>
          </div>
        </div>

        <div className="cv-hero-bottom">
          <div className="cv-goal-box">
            <div className="cv-goal-row">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                {goalComplete && <CheckCircle2 size={15} color="var(--accent)" />}
                {lang === 'th' ? 'เป้าหมายการฝึกวันนี้' : 'Daily training goal'}
              </span>
              <span className="cv-goal-count">
                {todayDone} / {dailyGoal}
              </span>
            </div>
            <div
              className="cv-progress-track"
              role="progressbar"
              aria-valuenow={goalPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={`cv-progress-fill${goalComplete ? ' cv-progress-fill--gold' : ''}`}
                style={{ width: `${goalPct}%` }}
              />
            </div>
          </div>

          <div className="cv-hero-ctas">
            <button
              type="button"
              className="cv-btn cv-btn--primary cv-btn--lg"
              onClick={() => onNavigate('repertoire', { action: 'drillDue' })}
            >
              <BookOpen size={18} />
              <span>
                {lang === 'th' ? 'ทบทวน Opening ที่ถึงเวลา' : 'Drill Due Openings'}
              </span>
              {repStats.due > 0 && (
                <span
                  style={{
                    background: 'rgba(13,23,18,0.22)',
                    padding: '0.1rem 0.45rem',
                    borderRadius: '999px',
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.78rem',
                  }}
                >
                  {repStats.due}
                </span>
              )}
            </button>

            <button
              type="button"
              className="cv-btn cv-btn--lg"
              onClick={() => {
                if (reviewedGames[0]?.pgn) {
                  handleOpenRecentGame(reviewedGames[0]);
                } else {
                  onNavigate('review');
                }
              }}
            >
              <FileSearch2 size={18} />
              <span>
                {lang === 'th' ? 'วิเคราะห์เกมล่าสุด' : 'Review Latest Game'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* ── 4 Crisp Quick-Action Cards ──────────────────────────────────── */}
      <section className="cv-cards-grid" aria-label={lang === 'th' ? 'โหมดฝึกซ้อม' : 'Training Modes'}>
        <button
          type="button"
          className="cv-action-card"
          onClick={() => onNavigate('repertoire')}
        >
          <div className="cv-action-card-head">
            <span className="cv-card-icon cv-card-icon--emerald">
              <BookOpen size={21} />
            </span>
            <span className={`cv-stat-chip${repStats.due > 0 ? ' cv-stat-chip--due' : ''}`}>
              <Clock size={12} />
              {repStats.due} {lang === 'th' ? 'รอทบทวน' : 'due'}
            </span>
          </div>
          <div className="cv-action-card-body">
            <div className="cv-action-card-title">
              {lang === 'th' ? 'จำ Opening (SRS)' : 'Opening Repertoire'}
            </div>
            <div className="cv-action-card-desc">
              {lang === 'th'
                ? `ความเชี่ยวชาญเฉลี่ย ${repStats.avgMastery}% · ชำนาญ ${repStats.mastered}/${repStats.total} ไลน์`
                : `Avg mastery ${repStats.avgMastery}% · ${repStats.mastered}/${repStats.total} mastered`}
            </div>
          </div>
          <div className="cv-action-card-foot">
            <span>{lang === 'th' ? 'เริ่มฝึก' : 'Open decks'}</span>
            <ArrowRight size={15} />
          </div>
        </button>

        <button
          type="button"
          className="cv-action-card"
          onClick={() => onNavigate('puzzles')}
        >
          <div className="cv-action-card-head">
            <span className="cv-card-icon cv-card-icon--gold">
              <Puzzle size={21} />
            </span>
            <span className="cv-stat-chip cv-stat-chip--gold">
              <Trophy size={12} />
              {puzzleStats.rating || 1200}
            </span>
          </div>
          <div className="cv-action-card-body">
            <div className="cv-action-card-title">
              {lang === 'th' ? 'โจทย์กลยุทธ์' : 'Tactical Puzzles'}
            </div>
            <div className="cv-action-card-desc">
              {lang === 'th'
                ? `สตรีคปัจจุบัน ${puzzleStats.streak || 0} · แก้แล้ว ${(puzzleStats.solvedIds || []).length} ข้อ`
                : `Streak ${puzzleStats.streak || 0} · ${(puzzleStats.solvedIds || []).length} solved`}
            </div>
          </div>
          <div className="cv-action-card-foot">
            <span>{lang === 'th' ? 'แก้โจทย์' : 'Solve puzzles'}</span>
            <ArrowRight size={15} />
          </div>
        </button>

        <button
          type="button"
          className="cv-action-card"
          onClick={() => onNavigate('review')}
        >
          <div className="cv-action-card-head">
            <span className="cv-card-icon cv-card-icon--blue">
              <FileSearch2 size={21} />
            </span>
            <span className="cv-stat-chip">
              {reviewedGames.length} {lang === 'th' ? 'เกม' : 'games'}
            </span>
          </div>
          <div className="cv-action-card-body">
            <div className="cv-action-card-title">
              {lang === 'th' ? 'รีวิวเกมเต็มรูปแบบ' : 'Game Review'}
            </div>
            <div className="cv-action-card-desc">
              {lang === 'th'
                ? 'วาง PGN ดูความแม่นยำ จุดพลาด และฝึกแก้หมากที่ดีกว่า'
                : 'Paste PGN for accuracy rings, blunder checks & coaching.'}
            </div>
          </div>
          <div className="cv-action-card-foot">
            <span>{lang === 'th' ? 'วิเคราะห์เกม' : 'Review a game'}</span>
            <ArrowRight size={15} />
          </div>
        </button>

        <button
          type="button"
          className="cv-action-card"
          onClick={() => onNavigate('play')}
        >
          <div className="cv-action-card-head">
            <span className="cv-card-icon cv-card-icon--cyan">
              <Bot size={21} />
            </span>
            <span className="cv-stat-chip">
              800–2100
            </span>
          </div>
          <div className="cv-action-card-body">
            <div className="cv-action-card-title">
              {lang === 'th' ? 'เล่นกับโค้ชบอท' : 'Play vs Coach Bot'}
            </div>
            <div className="cv-action-card-desc">
              {lang === 'th'
                ? 'เลือก 5 ระดับความยาก พร้อมระบบเตือน Blunder สดระหว่างเล่น'
                : '5 bot levels with optional Coach Mode & instant review.'}
            </div>
          </div>
          <div className="cv-action-card-foot">
            <span>{lang === 'th' ? 'เริ่มแข่งขัน' : 'Start match'}</span>
            <ArrowRight size={15} />
          </div>
        </button>
      </section>

      {/* ── Recent Reviewed Games & Sample Launcher ─────────────────────── */}
      <section className="cv-home-split">
        <div className="cv-panel">
          <div className="cv-section-header">
            <h2 className="cv-section-title">
              <History size={17} color="var(--accent)" />
              {lang === 'th' ? 'เกมที่วิเคราะห์ล่าสุด' : 'Recent Reviewed Games'}
            </h2>
            <button
              type="button"
              className="cv-link-btn"
              onClick={() => onNavigate('review')}
            >
              {lang === 'th' ? 'ดูทั้งหมด' : 'View all'}
              <ChevronRight size={14} />
            </button>
          </div>

          {reviewedGames.length === 0 ? (
            <div className="cv-empty">
              <FileSearch2 size={28} color="var(--text-muted)" />
              <div>
                {lang === 'th'
                  ? 'ยังไม่มีประวัติการวิเคราะห์เกม ลองวาง PGN หรือเลือกเกมตัวอย่างด้านขวาเพื่อเริ่มต้น'
                  : 'No reviewed games yet. Paste a PGN or launch a sample game to see your accuracy!'}
              </div>
              <button
                type="button"
                className="cv-btn cv-btn--sm cv-btn--primary"
                onClick={() => onNavigate('review')}
              >
                {lang === 'th' ? 'เริ่มวิเคราะห์เกมแรก' : 'Analyze first game'}
              </button>
            </div>
          ) : (
            <div className="cv-list">
              {reviewedGames.slice(0, 5).map((g, idx) => {
                const title = g.title || `${g.white || 'White'} vs ${g.black || 'Black'}`;
                const wAcc = g.accuracy?.white ?? g.whiteAccuracy;
                const bAcc = g.accuracy?.black ?? g.blackAccuracy;
                const dateLabel = g.reviewedAt
                  ? new Date(g.reviewedAt).toLocaleDateString(lang === 'th' ? 'th-TH' : 'en-US', {
                      month: 'short',
                      day: 'numeric',
                    })
                  : g.date || '';

                return (
                  <button
                    key={g.id || `${title}-${idx}`}
                    type="button"
                    className="cv-game-row"
                    onClick={() => handleOpenRecentGame(g)}
                  >
                    <div className="cv-game-row-info">
                      <span className="cv-game-row-title">{title}</span>
                      <span className="cv-game-row-meta">
                        {g.result && <span>{g.result}</span>}
                        {g.moveCount ? (
                          <span>
                            {g.moveCount} {lang === 'th' ? 'ตา' : 'moves'}
                          </span>
                        ) : null}
                        {dateLabel && <span>{dateLabel}</span>}
                      </span>
                    </div>
                    {(wAcc !== undefined || bAcc !== undefined) && (
                      <div className="cv-acc-pair" title={lang === 'th' ? 'ความแม่นยำ ขาว / ดำ' : 'Accuracy White / Black'}>
                        {wAcc !== undefined && (
                          <span className="cv-acc-badge cv-acc-badge--white">
                            {Number(wAcc).toFixed(0)}%
                          </span>
                        )}
                        {bAcc !== undefined && (
                          <span className="cv-acc-badge cv-acc-badge--black">
                            {Number(bAcc).toFixed(0)}%
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="cv-panel">
          <div className="cv-section-header">
            <h2 className="cv-section-title">
              <Play size={17} color="var(--gold)" />
              {lang === 'th' ? 'เกมตัวอย่างน่าศึกษา' : 'Quick Sample Games'}
            </h2>
            <button
              type="button"
              className="cv-link-btn"
              onClick={() => onNavigate('analysis')}
            >
              {lang === 'th' ? 'กระดานวิเคราะห์' : 'Analysis board'}
              <ChevronRight size={14} />
            </button>
          </div>

          <div className="cv-list">
            {SAMPLE_GAMES.map((sg) => (
              <button
                key={sg.id}
                type="button"
                className="cv-game-row"
                onClick={() =>
                  onNavigate('review', {
                    pgn: sg.pgn,
                    gameTitle: lang === 'th' ? sg.titleTh : sg.titleEn,
                    autoAnalyze: true,
                  })
                }
              >
                <div className="cv-game-row-info">
                  <span className="cv-game-row-title">
                    {lang === 'th' ? sg.titleTh : sg.titleEn}
                  </span>
                  <span className="cv-game-row-meta">
                    <span>
                      {sg.white} vs {sg.black}
                    </span>
                    {sg.eco && <span>· {sg.eco}</span>}
                    {sg.year && <span>· {sg.year}</span>}
                  </span>
                </div>
                <span className="cv-stat-chip">{sg.result}</span>
              </button>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

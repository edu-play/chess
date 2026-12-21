import { formatScore, scoreToWinProb } from './chessEngine.js';

export const CLASSIFICATIONS = {
  brilliant: {
    id: 'brilliant',
    symbol: '!!',
    labelTh: 'ยอดเยี่ยมมาก',
    labelEn: 'Brilliant',
    color: '#26C2C9',
    weight: 100,
  },
  great: {
    id: 'great',
    symbol: '!',
    labelTh: 'เดินดีเยี่ยม',
    labelEn: 'Great',
    color: '#5B8DEF',
    weight: 98,
  },
  best: {
    id: 'best',
    symbol: '★',
    labelTh: 'ดีที่สุด',
    labelEn: 'Best',
    color: '#52B788',
    weight: 100,
  },
  excellent: {
    id: 'excellent',
    symbol: '✓',
    labelTh: 'ดีมาก',
    labelEn: 'Excellent',
    color: '#74C69D',
    weight: 90,
  },
  good: {
    id: 'good',
    symbol: '○',
    labelTh: 'ดี',
    labelEn: 'Good',
    color: '#8FA89B',
    weight: 75,
  },
  book: {
    id: 'book',
    symbol: '📖',
    labelTh: 'ทฤษฎีเปิดหมาก',
    labelEn: 'Book',
    color: '#C29B61',
    weight: 100,
  },
  inaccuracy: {
    id: 'inaccuracy',
    symbol: '?!',
    labelTh: 'ไม่แม่นยำ',
    labelEn: 'Inaccuracy',
    color: '#E9C46A',
    weight: 45,
  },
  mistake: {
    id: 'mistake',
    symbol: '?',
    labelTh: 'ผิดพลาด',
    labelEn: 'Mistake',
    color: '#E76F51',
    weight: 20,
  },
  blunder: {
    id: 'blunder',
    symbol: '??',
    labelTh: 'พลาดร้ายแรง',
    labelEn: 'Blunder',
    color: '#D64545',
    weight: 0,
  },
  miss: {
    id: 'miss',
    symbol: '×',
    labelTh: 'พลาดโอกาส',
    labelEn: 'Miss',
    color: '#E05A6D',
    weight: 15,
  },
};

// Normalize either a numeric cp score (White perspective) or an eval object { score, mate, winProb }
function toWhiteWinProb(evalInput) {
  if (evalInput === null || evalInput === undefined) return 50;
  if (typeof evalInput === 'number') return scoreToWinProb(evalInput);
  if (typeof evalInput === 'object') {
    if (Number.isFinite(evalInput.winProb)) return Math.max(0, Math.min(100, evalInput.winProb));
    return scoreToWinProb(evalInput.score ?? 0, evalInput.mate ?? null);
  }
  return 50;
}

function toMoverWinProb(evalInput, isWhite) {
  const whiteWp = toWhiteWinProb(evalInput);
  return isWhite ? whiteWp : 100 - whiteWp;
}

function normalizeSan(san) {
  if (!san || typeof san !== 'string') return '';
  return san.trim().replace(/[!?]+$/, '');
}

/**
 * Classify a chess move based on win-probability loss and tactical flags.
 * Returns one of the keys of CLASSIFICATIONS.
 */
export function classifyMove({
  beforeEval,
  afterEval,
  bestEval,
  bestMoveSan,
  playedMoveSan,
  isWhite = true,
  isBook = false,
  isOnlyGoodMove = false,
  isSacrifice = false,
  wasMateMissed = false,
  secondBestEval = null,
  opponentBlundered = false,
} = {}) {
  if (isBook) return 'book';

  const beforeMoverWp = toMoverWinProb(beforeEval, isWhite);
  const afterMoverWp = toMoverWinProb(afterEval, isWhite);
  const bestMoverWp =
    bestEval !== undefined && bestEval !== null
      ? toMoverWinProb(bestEval, isWhite)
      : Math.max(beforeMoverWp, afterMoverWp);

  const loss = Math.max(0, bestMoverWp - afterMoverWp);

  const normBest = normalizeSan(bestMoveSan);
  const normPlayed = normalizeSan(playedMoveSan);
  const isEngineBest = Boolean(normBest && normPlayed && normBest === normPlayed);

  // Gap between best move and second-best move (from mover's perspective)
  const secondBestGap =
    secondBestEval !== undefined && secondBestEval !== null
      ? bestMoverWp - toMoverWinProb(secondBestEval, isWhite)
      : 0;

  const isForcedMateForMover =
    afterEval &&
    typeof afterEval === 'object' &&
    afterEval.mate !== null &&
    afterEval.mate !== undefined &&
    ((isWhite && afterEval.mate > 0) || (!isWhite && afterEval.mate < 0));

  // Brilliant: genuine sacrifice that keeps or improves advantage in a non-trivial position
  if (
    isSacrifice &&
    loss <= 2.5 &&
    afterMoverWp >= 45 &&
    bestMoverWp >= beforeMoverWp - 2.0 &&
    (beforeMoverWp < 96 || (isForcedMateForMover && isEngineBest))
  ) {
    return 'brilliant';
  }

  // Great: only good move or finds a sharp saving/winning move
  if (
    (isEngineBest || loss <= 1.2) &&
    ((isOnlyGoodMove && (secondBestEval === null || secondBestEval === undefined || secondBestGap >= 10)) ||
      secondBestGap >= 14 ||
      (beforeMoverWp < 38 && afterMoverWp >= 50 && loss <= 1.0))
  ) {
    return 'great';
  }

  // Miss: missed forced mate or blew a huge opportunity after opponent blunder
  if (
    !isEngineBest &&
    (wasMateMissed || (opponentBlundered && loss >= 15 && bestMoverWp >= 65))
  ) {
    return 'miss';
  }

  if (isEngineBest || loss <= 0.5) return 'best';
  if (loss <= 2.5) return 'excellent';
  if (loss <= 5.5) return 'good';
  if (loss <= 10.0) return 'inaccuracy';
  if (loss <= 20.0) return 'mistake';
  return 'blunder';
}

/**
 * Compute Chess.com-style CAPS accuracy (0..100, rounded to 1 decimal).
 */
export function computeAccuracy(winProbLosses) {
  if (!Array.isArray(winProbLosses) || winProbLosses.length === 0) return 0;
  let sum = 0;
  let count = 0;
  for (const raw of winProbLosses) {
    if (!Number.isFinite(raw)) continue;
    sum += Math.max(0, raw);
    count++;
  }
  if (count === 0) return 0;
  const avgLoss = sum / count;
  const accuracy = 103.1668 * Math.exp(-0.04354 * avgLoss) - 3.1669;
  const clamped = Math.max(0, Math.min(100, accuracy));
  return Math.round(clamped * 10) / 10;
}

/**
 * Generate a clear, instructive coaching sentence in Thai or English.
 */
export function getMoveExplanation(classification, ctx = {}, lang = 'th') {
  const isTh = lang === 'th';
  const played = ctx.playedMoveSan || ctx.san || (isTh ? 'ตานี้' : 'this move');
  const best = ctx.bestMoveSan || '';
  const hasScore =
    ctx.afterScore !== undefined ||
    ctx.afterMate !== undefined;
  const afterFmt = hasScore ? formatScore(ctx.afterScore ?? 0, ctx.afterMate ?? null) : '';
  const beforeFmt =
    ctx.beforeScore !== undefined || ctx.beforeMate !== undefined
      ? formatScore(ctx.beforeScore ?? 0, ctx.beforeMate ?? null)
      : '';
  const swingStr =
    beforeFmt && afterFmt && beforeFmt !== afterFmt
      ? ` (${beforeFmt} → ${afterFmt})`
      : afterFmt
      ? ` (${afterFmt})`
      : '';
  const lossStr =
    Number.isFinite(ctx.winProbLoss) && ctx.winProbLoss >= 1
      ? `${ctx.winProbLoss.toFixed(1)}%`
      : '';

  if (isTh) {
    switch (classification) {
      case 'brilliant':
        return `${played} เป็นการเสียสละตัวหมากที่ยอดเยี่ยมมาก! คุณยังคงรักษาหรือเพิ่มความได้เปรียบได้${swingStr}`;
      case 'great':
        return `${played} เดินได้เฉียบขาดมาก! เป็นตาสำคัญแทบจะตาเดียวที่รักษาตำแหน่งหรือพลิกสถานการณ์ได้${swingStr}`;
      case 'best':
        return `${played} คือตาเดินที่ดีที่สุดตามการวิเคราะห์ของเครื่องยนต์${afterFmt ? ` (${afterFmt})` : ''}`;
      case 'excellent':
        return `${played} เป็นตาเดินที่ดีมาก ใกล้เคียงตาเดินที่ดีที่สุด${best && best !== played ? ` (${best})` : ''}${afterFmt ? ` ${afterFmt}` : ''}`;
      case 'good':
        return `${played} เป็นตาเดินที่มั่นคงใช้ได้${best && best !== played ? ` แต่ ${best} จะแม่นยำกว่าเล็กน้อย` : ''}`;
      case 'book':
        return `${played} เป็นตาเดินตามทฤษฎีการเปิดหมากมาตรฐาน`;
      case 'inaccuracy':
        return `${played} ยังไม่แม่นยำนัก${swingStr}${best ? ` ลองพิจารณา ${best} เพื่อรักษาความได้เปรียบ` : ''}`;
      case 'mistake':
        return `${played} เป็นความผิดพลาด${swingStr}${lossStr ? ` เสียโอกาสชนะราว ${lossStr}` : ''}${best ? ` ควรเดิน ${best} แทน` : ''}`;
      case 'miss':
        return `${played} พลาดโอกาสทอง!${swingStr}${best ? ` ตาเดิน ${best} จะสร้างความได้เปรียบเด็ดขาดหรือปิดเกมได้` : ' คุณมีตาเดินที่ชนะขาดกว่านี้'}`;
      case 'blunder':
        return `${played} เป็นความพลาดร้ายแรง!${swingStr}${lossStr ? ` เสียโอกาสชนะมากถึง ${lossStr}` : ''}${best ? ` ตาเดินที่ดีกว่าคือ ${best}` : ''}`;
      default:
        return `${played}${afterFmt ? ` (${afterFmt})` : ''}`;
    }
  }

  switch (classification) {
    case 'brilliant':
      return `${played} is a brilliant sacrifice! It keeps or expands your advantage in a sharp position${swingStr}.`;
    case 'great':
      return `${played} is a great find — practically the only strong move to save or win the position${swingStr}.`;
    case 'best':
      return `${played} is the engine's top choice${afterFmt ? ` (${afterFmt})` : ''}.`;
    case 'excellent':
      return `${played} is an excellent move, nearly matching ${best && best !== played ? best : 'the best line'}${afterFmt ? ` (${afterFmt})` : ''}.`;
    case 'good':
      return `${played} is a solid move${best && best !== played ? `, though ${best} was slightly more precise` : ''}.`;
    case 'book':
      return `${played} follows established opening theory.`;
    case 'inaccuracy':
      return `${played} is an inaccuracy${swingStr}.${best ? ` ${best} kept a stronger edge.` : ''}`;
    case 'mistake':
      return `${played} is a mistake${swingStr}${lossStr ? ` (−${lossStr} win chance)` : ''}.${best ? ` ${best} was much better.` : ''}`;
    case 'miss':
      return `${played} missed a winning opportunity!${swingStr}${best ? ` ${best} would have been decisive.` : ''}`;
    case 'blunder':
      return `${played} is a blunder!${swingStr}${lossStr ? ` (−${lossStr} win chance)` : ''}.${best ? ` ${best} was the saving move.` : ''}`;
    default:
      return `${played}${afterFmt ? ` (${afterFmt})` : ''}.`;
  }
}

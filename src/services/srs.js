const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/**
 * Create a fresh SM-2 card state for a repertoire line.
 */
export function createCardState(lineId) {
  return {
    lineId,
    reps: 0,
    interval: 0,
    ease: 2.5,
    lapses: 0,
    streak: 0,
    dueAt: 0,
    lastReviewedAt: 0,
    totalAttempts: 0,
    cleanAttempts: 0,
  };
}

/**
 * Apply an SM-2 spaced repetition review update to a card.
 * @param {object} card - Existing card state (will not be mutated).
 * @param {number} quality - Recall quality 0..5 (0-2 fail, 3 hard, 4 good, 5 easy).
 * @param {number} [now=Date.now()] - Current timestamp in ms.
 * @returns {object} Updated card state with new `dueAt` timestamp.
 */
export function reviewCard(card, quality, now = Date.now()) {
  const base = card && typeof card === 'object'
    ? { ...createCardState(card.lineId), ...card }
    : createCardState('');

  const q = Math.max(0, Math.min(5, Math.round(Number(quality) || 0)));
  let { reps, interval, ease, lapses, streak, totalAttempts, cleanAttempts } = base;

  totalAttempts += 1;

  if (q < 3) {
    // Failed / Again
    reps = 0;
    streak = 0;
    lapses += 1;
    interval = 0;
    // Slight ease penalty on lapse, clamped to SM-2 minimum
    ease = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
    // Short re-learn delay (10 minutes) so it comes back soon in session
    const dueAt = now + 10 * MINUTE_MS;
    return {
      ...base,
      reps,
      interval,
      ease,
      lapses,
      streak,
      dueAt,
      lastReviewedAt: now,
      totalAttempts,
      cleanAttempts,
    };
  }

  // Successful recall (q >= 3)
  if (q >= 4) {
    cleanAttempts += 1;
  }
  streak += 1;

  if (reps === 0) {
    interval = q === 3 ? 1 : q === 4 ? 1 : 3;
  } else if (reps === 1) {
    interval = q === 3 ? 3 : q === 4 ? 6 : 10;
  } else {
    const modifier = q === 3 ? 0.8 : q === 5 ? 1.3 : 1.0;
    interval = Math.max(interval + 1, Math.round(interval * ease * modifier));
  }

  reps += 1;

  // Classic SM-2 ease factor update
  const nextEase = ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
  ease = Math.max(1.3, Number(nextEase.toFixed(2)));

  // Cap max interval at 180 days so lines stay fresh
  interval = Math.min(180, interval);

  const dueAt = now + interval * DAY_MS;

  return {
    ...base,
    reps,
    interval,
    ease,
    lapses,
    streak,
    dueAt,
    lastReviewedAt: now,
    totalAttempts,
    cleanAttempts,
  };
}

/**
 * Determine whether a card is due for review.
 * Unseen/new cards (totalAttempts === 0 or dueAt === 0) are treated as due.
 */
export function isDue(card, now = Date.now()) {
  if (!card) return true;
  if (!card.dueAt || card.dueAt <= 0) return true;
  return card.dueAt <= now;
}

/**
 * Return all due lines sorted by urgency (overdue first, then new, then most lapsed).
 */
export function getDueCards(lines = [], progressMap = {}, now = Date.now()) {
  const due = [];

  for (const line of lines) {
    const lineId = line.lineId || line.id;
    const card = progressMap[lineId] || null;
    if (!card || isDue(card, now)) {
      due.push({
        line,
        lineId,
        card: card || createCardState(lineId),
        isNew: !card || card.totalAttempts === 0,
      });
    }
  }

  due.sort((a, b) => {
    // Previously reviewed overdue cards first (earliest dueAt)
    if (!a.isNew && !b.isNew) {
      return a.card.dueAt - b.card.dueAt;
    }
    if (!a.isNew && b.isNew) return -1;
    if (a.isNew && !b.isNew) return 1;
    return 0;
  });

  return due;
}

/**
 * Compute a 0..100 mastery percentage for a single line card.
 */
export function getMasteryPercent(card) {
  if (!card || !card.totalAttempts) return 0;

  const accuracy = card.cleanAttempts / Math.max(1, card.totalAttempts);
  // Interval score saturates around 21 days for full spaced-repetition mastery
  const intervalScore = Math.min(1, (card.interval || 0) / 21);
  // Reps score saturates around 4 consecutive clean reviews
  const repsScore = Math.min(1, (card.reps || 0) / 4);
  const streakBonus = Math.min(1, (card.streak || 0) / 5);

  const weighted =
    repsScore * 0.35 +
    intervalScore * 0.35 +
    accuracy * 0.2 +
    streakBonus * 0.1;

  return Math.max(0, Math.min(100, Math.round(weighted * 100)));
}

/**
 * Format a localized next-review label for a card.
 */
export function getNextReviewLabel(card, lang = 'th', now = Date.now()) {
  const isTh = lang !== 'en';

  if (!card || !card.totalAttempts) {
    return isTh ? 'ใหม่' : 'New';
  }

  if (isDue(card, now)) {
    return isTh ? 'ถึงเวลาทบทวน' : 'Due now';
  }

  const diffMs = card.dueAt - now;
  const diffMins = Math.ceil(diffMs / MINUTE_MS);
  if (diffMins < 60) {
    return isTh ? `อีก ${diffMins} นาที` : `In ${diffMins} min`;
  }

  const diffHours = Math.ceil(diffMs / (60 * MINUTE_MS));
  if (diffHours < 24) {
    return isTh ? `อีก ${diffHours} ชม.` : `In ${diffHours}h`;
  }

  const diffDays = Math.ceil(diffMs / DAY_MS);
  if (diffDays === 1) {
    return isTh ? 'พรุ่งนี้' : 'Tomorrow';
  }
  if (diffDays < 30) {
    return isTh ? `อีก ${diffDays} วัน` : `In ${diffDays} days`;
  }

  const diffMonths = Math.round(diffDays / 30);
  if (diffMonths === 1) {
    return isTh ? 'อีก 1 เดือน' : 'In 1 month';
  }
  return isTh ? `อีก ${diffMonths} เดือน` : `In ${diffMonths} months`;
}

/**
 * Aggregate spaced-repetition stats across a list of repertoire lines.
 */
export function getRepertoireStats(lines = [], progressMap = {}, now = Date.now()) {
  const total = lines.length;
  let mastered = 0;
  let learning = 0;
  let due = 0;
  let newCount = 0;
  let masterySum = 0;

  for (const line of lines) {
    const lineId = line.lineId || line.id;
    const card = progressMap[lineId];
    if (!card || !card.totalAttempts) {
      newCount += 1;
      due += 1;
      continue;
    }

    const mastery = getMasteryPercent(card);
    masterySum += mastery;

    if (mastery >= 80 && card.reps >= 3) {
      mastered += 1;
    } else {
      learning += 1;
    }

    if (isDue(card, now)) {
      due += 1;
    }
  }

  const avgMastery = total > 0 ? Math.round(masterySum / total) : 0;

  return {
    total,
    mastered,
    learning,
    due,
    newCount,
    avgMastery,
  };
}

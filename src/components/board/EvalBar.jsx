import React, { useMemo } from 'react';
import './EvalBar.css';

function computeWinProb(cp = 0, mate = null) {
  if (mate !== null && mate !== undefined) {
    if (mate > 0) return 100;
    if (mate < 0) return 0;
    return 50;
  }
  const safeCp = Number.isFinite(cp) ? cp : 0;
  const prob = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * safeCp)) - 1);
  return Math.max(0, Math.min(100, prob));
}

/**
 * Smooth vertical or horizontal evaluation bar.
 */
export function EvalBar({
  score = 0,
  mate = null,
  winProb = null,
  orientation = 'w',
  horizontal = false,
  showLabel = true,
}) {
  const whitePct = useMemo(() => {
    const raw =
      winProb !== null && winProb !== undefined && Number.isFinite(winProb)
        ? winProb
        : computeWinProb(score, mate);
    // Keep a sliver visible on near-lost positions unless forced mate
    if (mate !== null && mate !== undefined) {
      return mate > 0 ? 100 : mate < 0 ? 0 : 50;
    }
    return Math.max(2, Math.min(98, raw));
  }, [score, mate, winProb]);

  const whiteIsWinning = useMemo(() => {
    if (mate !== null && mate !== undefined) return mate >= 0;
    return (Number.isFinite(score) ? score : 0) >= 0;
  }, [score, mate]);

  const label = useMemo(() => {
    if (mate !== null && mate !== undefined) {
      if (mate === 0) return '0-0';
      return `M${Math.abs(mate)}`;
    }
    const safeCp = Number.isFinite(score) ? score : 0;
    const pawns = Math.abs(safeCp) / 100;
    if (pawns < 0.05) return '0.0';
    return pawns >= 10 ? Math.round(pawns).toString() : pawns.toFixed(1);
  }, [score, mate]);

  const signedTitle = useMemo(() => {
    if (mate !== null && mate !== undefined) {
      return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
    }
    const safeCp = Number.isFinite(score) ? score : 0;
    const pawns = safeCp / 100;
    if (Math.abs(pawns) < 0.05) return '0.0';
    return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
  }, [score, mate]);

  const isFlipped = orientation === 'b';

  const whiteStyle = horizontal
    ? { width: `${whitePct}%` }
    : { height: `${whitePct}%` };

  // Determine label anchor edge (winning side edge)
  const labelSideClass = whiteIsWinning ? 'eb-label-white' : 'eb-label-black';

  return (
    <div
      className={[
        'eb-bar',
        horizontal ? 'eb-horizontal' : 'eb-vertical',
        isFlipped ? 'eb-flipped' : 'eb-normal',
      ].join(' ')}
      role="meter"
      aria-label="Position evaluation"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePct)}
      aria-valuetext={signedTitle}
      title={signedTitle}
    >
      <div className="eb-black-bg" />
      <div className="eb-white-fill" style={whiteStyle} />
      <div className="eb-center-tick" aria-hidden="true" />

      {showLabel && (
        <span className={`eb-label ${labelSideClass}`}>
          {label}
        </span>
      )}
    </div>
  );
}

export default EvalBar;

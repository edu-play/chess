import React, { useMemo, useRef, useState } from 'react';
import './EvalGraph.css';

const DOT_COLORS = {
  brilliant: '#26C2C9',
  great: '#5B8DEF',
  inaccuracy: '#E9C46A',
  mistake: '#E76F51',
  blunder: '#D64545',
  miss: '#E05A6D',
};

function pointToWinProb(item) {
  if (!item) return 50;
  if (typeof item.winProb === 'number' && Number.isFinite(item.winProb)) {
    return Math.max(0, Math.min(100, item.winProb));
  }
  if (item.mate !== null && item.mate !== undefined) {
    return item.mate > 0 ? 100 : item.mate < 0 ? 0 : 50;
  }
  const cp = Number.isFinite(item.score) ? item.score : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

function formatScoreText(item) {
  if (!item) return '0.0';
  if (item.mate !== null && item.mate !== undefined) {
    return item.mate > 0 ? `+M${item.mate}` : `-M${Math.abs(item.mate)}`;
  }
  const cp = Number.isFinite(item.score) ? item.score : 0;
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Interactive SVG evaluation advantage area chart.
 * Click or drag horizontally to jump directly to any ply.
 */
function EvalGraphImpl({
  evalHistory = [],
  currentPly = 0,
  onSelectPly,
  classifications = {},
  height = 100,
}) {
  const svgRef = useRef(null);
  const [hoverIdx, setHoverIdx] = useState(null);
  const draggingRef = useRef(false);

  const width = 420;
  const padX = 6;
  const padY = 6;
  const innerW = width - padX * 2;
  const innerH = Math.max(40, height) - padY * 2;
  const midY = padY + innerH / 2;

  const points = useMemo(() => {
    if (!evalHistory || evalHistory.length === 0) return [];
    const maxIdx = Math.max(1, evalHistory.length - 1);
    return evalHistory.map((item, idx) => {
      const ply = Number.isFinite(item.ply) ? item.ply : idx;
      const wp = pointToWinProb(item);
      const x = evalHistory.length === 1 ? width / 2 : padX + (idx / maxIdx) * innerW;
      const y = padY + ((100 - wp) / 100) * innerH;
      const rawCls = classifications?.[ply] ?? item.classification ?? null;
      const clsKey = typeof rawCls === 'object' ? rawCls?.id || rawCls?.type : rawCls;
      return {
        idx,
        ply,
        x,
        y,
        wp,
        san: item.san || '',
        color: item.color || (ply % 2 === 1 ? 'w' : 'b'),
        scoreText: formatScoreText(item),
        dotColor: clsKey ? DOT_COLORS[clsKey] || null : null,
        clsKey,
      };
    });
  }, [evalHistory, classifications, innerW, innerH, width]);

  const { linePath, whiteAreaPath, blackAreaPath } = useMemo(() => {
    if (points.length === 0) {
      return { linePath: '', whiteAreaPath: '', blackAreaPath: '' };
    }
    const line = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(' ');
    const first = points[0];
    const last = points[points.length - 1];
    const closed = `${line} L${last.x.toFixed(2)},${midY.toFixed(2)} L${first.x.toFixed(2)},${midY.toFixed(2)} Z`;
    return {
      linePath: line,
      whiteAreaPath: closed,
      blackAreaPath: closed,
    };
  }, [points, midY]);

  const activePoint = useMemo(() => {
    if (points.length === 0) return null;
    const found = points.find((p) => p.ply === currentPly);
    return found || points[0];
  }, [points, currentPly]);

  const getIndexFromClientX = (clientX) => {
    if (!svgRef.current || points.length === 0) return null;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width === 0) return null;
    const relX = (clientX - rect.left) / rect.width;
    const ratio = Math.max(0, Math.min(1, relX));
    return Math.round(ratio * (points.length - 1));
  };

  const handlePointerDown = (e) => {
    if (points.length === 0) return;
    draggingRef.current = true;
    const idx = getIndexFromClientX(e.clientX);
    if (idx !== null && points[idx]) {
      setHoverIdx(idx);
      onSelectPly?.(points[idx].ply);
    }
  };

  const handlePointerMove = (e) => {
    const idx = getIndexFromClientX(e.clientX);
    setHoverIdx(idx);
    if (draggingRef.current && idx !== null && points[idx]) {
      onSelectPly?.(points[idx].ply);
    }
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const handlePointerLeave = () => {
    draggingRef.current = false;
    setHoverIdx(null);
  };

  const hoverPoint = hoverIdx !== null ? points[hoverIdx] : null;
  const clipId = useMemo(() => `eg-${Math.random().toString(36).slice(2, 9)}`, []);

  if (points.length < 2) {
    return (
      <div className="eg-container eg-empty" style={{ height: `${height}px` }}>
        <div className="eg-empty-line" />
      </div>
    );
  }

  return (
    <div
      className="eg-container"
      style={{ height: `${height}px` }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      role="slider"
      aria-label="Evaluation graph"
      aria-valuemin={points[0].ply}
      aria-valuemax={points[points.length - 1].ply}
      aria-valuenow={activePoint?.ply ?? 0}
      tabIndex={0}
      onKeyDown={(e) => {
        if (!onSelectPly || !activePoint) return;
        const pos = points.indexOf(activePoint);
        if (e.key === 'ArrowRight' && pos < points.length - 1) {
          e.preventDefault();
          onSelectPly(points[pos + 1].ply);
        } else if (e.key === 'ArrowLeft' && pos > 0) {
          e.preventDefault();
          onSelectPly(points[pos - 1].ply);
        }
      }}
    >
      <svg
        ref={svgRef}
        className="eg-svg"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
      >
        <defs>
          <clipPath id={`${clipId}-top`}>
            <rect x="0" y="0" width={width} height={midY} />
          </clipPath>
          <clipPath id={`${clipId}-bottom`}>
            <rect x="0" y={midY} width={width} height={height - midY} />
          </clipPath>
        </defs>

        {/* Center equality axis */}
        <line
          x1={padX}
          y1={midY}
          x2={width - padX}
          y2={midY}
          className="eg-midline"
        />

        {/* White advantage fill (above center line) */}
        <path
          d={whiteAreaPath}
          clipPath={`url(#${clipId}-top)`}
          className="eg-fill-white"
        />

        {/* Black advantage fill (below center line) */}
        <path
          d={blackAreaPath}
          clipPath={`url(#${clipId}-bottom)`}
          className="eg-fill-black"
        />

        {/* Advantage stroke */}
        <path d={linePath} className="eg-line" />

        {/* Hover scrub line */}
        {hoverPoint && (
          <line
            x1={hoverPoint.x}
            y1={padY}
            x2={hoverPoint.x}
            y2={height - padY}
            className="eg-hover-line"
          />
        )}

        {/* Active playhead line */}
        {activePoint && (
          <line
            x1={activePoint.x}
            y1={0}
            x2={activePoint.x}
            y2={height}
            className="eg-playhead"
          />
        )}

        {/* Colored dots for notable moves (blunder, mistake, inaccuracy, miss, great, brilliant) */}
        {points.map((p) => {
          if (!p.dotColor) return null;
          return (
            <circle
              key={`dot-${p.ply}`}
              cx={p.x}
              cy={p.y}
              r={p.ply === currentPly ? 4.5 : 3.2}
              fill={p.dotColor}
              stroke="#14171B"
              strokeWidth="1"
            />
          );
        })}

        {/* Active point marker */}
        {activePoint && (
          <circle
            cx={activePoint.x}
            cy={activePoint.y}
            r="4.2"
            fill={activePoint.dotColor || 'var(--accent, #40A87A)'}
            stroke="#FFFFFF"
            strokeWidth="1.5"
          />
        )}
      </svg>

      {hoverPoint && (
        <div
          className="eg-tooltip"
          style={{
            left: `${Math.max(10, Math.min(90, (hoverPoint.x / width) * 100))}%`,
          }}
        >
          {hoverPoint.san ? (
            <span className="eg-tip-move">
              {Math.ceil(hoverPoint.ply / 2)}
              {hoverPoint.color === 'w' ? '.' : '...'} {hoverPoint.san}
            </span>
          ) : (
            <span className="eg-tip-move">Start</span>
          )}
          <span className="eg-tip-score">{hoverPoint.scoreText}</span>
        </div>
      )}
    </div>
  );
}

export const EvalGraph = React.memo(EvalGraphImpl);

export default EvalGraph;

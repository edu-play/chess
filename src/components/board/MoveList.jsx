import React, { useEffect, useMemo, useRef } from 'react';
import './MoveList.css';

const CLS_META = {
  brilliant: { symbol: '!!', color: 'var(--cls-brilliant, #26C2C9)' },
  great: { symbol: '!', color: 'var(--cls-great, #5B8DEF)' },
  best: { symbol: '★', color: 'var(--cls-best, #52B788)' },
  excellent: { symbol: '✓', color: 'var(--cls-excellent, #74C69D)' },
  good: { symbol: '○', color: 'var(--cls-good, #8FA89B)' },
  book: { symbol: 'B', color: 'var(--cls-book, #C29B61)' },
  inaccuracy: { symbol: '?!', color: 'var(--cls-inaccuracy, #E9C46A)' },
  mistake: { symbol: '?', color: 'var(--cls-mistake, #E76F51)' },
  blunder: { symbol: '??', color: 'var(--cls-blunder, #D64545)' },
  miss: { symbol: '×', color: 'var(--cls-miss, #E05A6D)' },
};

function resolveBadge(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const meta = CLS_META[raw];
    return meta ? { id: raw, symbol: meta.symbol, color: meta.color, label: raw } : null;
  }
  if (typeof raw === 'object') {
    const fallback = CLS_META[raw.id || raw.type] || null;
    const symbol = raw.symbol || fallback?.symbol;
    if (!symbol) return null;
    return {
      id: raw.id || raw.type || '',
      symbol: symbol === '📖' ? 'B' : symbol,
      color: raw.color || fallback?.color || 'var(--accent, #40A87A)',
      label: raw.label || raw.labelEn || raw.labelTh || raw.id || symbol,
    };
  }
  return null;
}

/**
 * Classic two-column chess.com-style move list with classification pills & auto-scroll.
 */
function MoveListImpl({
  moves = [],
  currentPly = 0,
  onSelectPly,
  classifications = {},
  compact = false,
  lang = 'th',
}) {
  const containerRef = useRef(null);
  const activeBtnRef = useRef(null);

  const normalizedMoves = useMemo(() => {
    return (moves || []).map((item, idx) => {
      if (typeof item === 'string') {
        const ply = idx + 1;
        return {
          ply,
          san: item,
          color: idx % 2 === 0 ? 'w' : 'b',
          moveNumber: Math.floor(idx / 2) + 1,
          badge: resolveBadge(classifications?.[ply]),
        };
      }
      const ply = Number.isFinite(item.ply) ? item.ply : idx + 1;
      const color = item.color || (ply % 2 === 1 ? 'w' : 'b');
      const moveNumber = item.moveNumber || Math.ceil(ply / 2);
      const rawCls = classifications?.[ply] ?? item.classification ?? null;
      return {
        ply,
        san: item.san || '',
        color,
        moveNumber,
        badge: resolveBadge(rawCls),
      };
    });
  }, [moves, classifications]);

  const rows = useMemo(() => {
    const result = [];
    for (const move of normalizedMoves) {
      let row = result.find((r) => r.moveNumber === move.moveNumber);
      if (!row) {
        row = { moveNumber: move.moveNumber, white: null, black: null };
        result.push(row);
      }
      if (move.color === 'w') {
        row.white = move;
      } else {
        row.black = move;
      }
    }
    return result;
  }, [normalizedMoves]);

  useEffect(() => {
    if (!activeBtnRef.current || !containerRef.current) return;
    const container = containerRef.current;
    const el = activeBtnRef.current;
    const top = el.offsetTop;
    const bottom = top + el.offsetHeight;
    if (top < container.scrollTop) {
      container.scrollTo({ top: Math.max(0, top - 8), behavior: 'smooth' });
    } else if (bottom > container.scrollTop + container.clientHeight) {
      container.scrollTo({
        top: bottom - container.clientHeight + 8,
        behavior: 'smooth',
      });
    }
  }, [currentPly]);

  if (rows.length === 0) {
    return (
      <div className={`ml-container ml-empty ${compact ? 'ml-compact' : ''}`}>
        <span>{lang === 'th' ? 'ยังไม่มีตาเดิน' : 'No moves yet'}</span>
      </div>
    );
  }

  const renderMoveCell = (move) => {
    if (!move) {
      return <span className="ml-cell ml-cell-empty" aria-hidden="true" />;
    }
    const isActive = move.ply === currentPly;
    return (
      <button
        type="button"
        ref={isActive ? activeBtnRef : null}
        className={`ml-cell ml-move-btn ${isActive ? 'ml-active' : ''}`}
        onClick={() => onSelectPly?.(move.ply)}
        aria-current={isActive ? 'step' : undefined}
        aria-label={`${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`}
      >
        <span className="ml-san">{move.san}</span>
        {move.badge && (
          <span
            className="ml-badge"
            style={{ backgroundColor: move.badge.color }}
            title={move.badge.label}
          >
            {move.badge.symbol}
          </span>
        )}
      </button>
    );
  };

  return (
    <div
      ref={containerRef}
      className={`ml-container ${compact ? 'ml-compact' : ''}`}
      role="list"
      aria-label={lang === 'th' ? 'รายการตาเดิน' : 'Move list'}
    >
      <div className="ml-rows">
        {rows.map((row) => {
          const isRowActive =
            row.white?.ply === currentPly || row.black?.ply === currentPly;
          return (
            <div
              key={row.moveNumber}
              className={`ml-row ${isRowActive ? 'ml-row-active' : ''}`}
              role="listitem"
            >
              <span className="ml-num">{row.moveNumber}.</span>
              {renderMoveCell(row.white)}
              {renderMoveCell(row.black)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export const MoveList = React.memo(MoveListImpl);

export default MoveList;

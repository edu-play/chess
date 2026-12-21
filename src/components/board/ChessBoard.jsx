import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { Chess } from 'chess.js';
import { ChessPiece } from './PieceSvgs';
import './ChessBoard.css';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
const PROMOTION_PIECES = ['q', 'r', 'b', 'n'];
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const NAMED_COLORS = {
  emerald: '#40A87A',
  green: '#52B788',
  cyan: '#26C2C9',
  blue: '#5B8DEF',
  orange: '#E76F51',
  gold: '#E9C46A',
  amber: '#E9A03B',
  red: '#D64545',
  rose: '#E05A6D',
};

function resolveColor(color, fallback = '#40A87A') {
  if (!color) return fallback;
  return NAMED_COLORS[color] || color;
}

function getAnnotationColor(event) {
  if (event.shiftKey) return '#D64545';
  if (event.ctrlKey || event.metaKey) return '#40A87A';
  if (event.altKey) return '#26C2C9';
  return '#E9A03B';
}

function squareToIndices(square) {
  if (!square || square.length < 2) return null;
  const fileIdx = FILES.indexOf(square[0]);
  const rankIdx = RANKS.indexOf(square[1]);
  if (fileIdx === -1 || rankIdx === -1) return null;
  return { fileIdx, rankIdx };
}

function squareToBoardCoord(square, orientation) {
  const idx = squareToIndices(square);
  if (!idx) return null;
  const col = orientation === 'w' ? idx.fileIdx : 7 - idx.fileIdx;
  const row = orientation === 'w' ? idx.rankIdx : 7 - idx.rankIdx;
  return { col, row, cx: col + 0.5, cy: row + 0.5 };
}

function clientToSquare(clientX, clientY, rect, orientation) {
  if (!rect || rect.width === 0 || rect.height === 0) return null;
  const x = (clientX - rect.left) / rect.width;
  const y = (clientY - rect.top) / rect.height;
  if (x < 0 || x >= 1 || y < 0 || y >= 1) return null;
  const col = Math.floor(x * 8);
  const row = Math.floor(y * 8);
  const fileIdx = orientation === 'w' ? col : 7 - col;
  const rankIdx = orientation === 'w' ? row : 7 - row;
  return `${FILES[fileIdx]}${RANKS[rankIdx]}`;
}

function parseChess(fen) {
  try {
    return new Chess(fen || START_FEN);
  } catch {
    return new Chess(START_FEN);
  }
}

function findKingSquare(chess, color) {
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const piece = board[r][c];
      if (piece && piece.type === 'k' && piece.color === color) {
        return piece.square;
      }
    }
  }
  return null;
}

/**
 * Computes polygon points for a crisp, tapered chess arrow in 0..8 SVG coordinates.
 */
function buildArrowGeometry(fromCoord, toCoord) {
  const dx = toCoord.cx - fromCoord.cx;
  const dy = toCoord.cy - fromCoord.cy;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.2) return null;

  const ux = dx / dist;
  const uy = dy / dist;
  const px = -uy;
  const py = ux;

  // Slightly offset start & end so pieces remain crisp
  const startOffset = 0.24;
  const headLength = Math.min(0.42, dist * 0.45);
  const shaftWidth = 0.115;
  const headWidth = 0.255;

  const sx = fromCoord.cx + ux * startOffset;
  const sy = fromCoord.cy + uy * startOffset;
  const ex = toCoord.cx - ux * 0.14;
  const ey = toCoord.cy - uy * 0.14;
  const bx = ex - ux * headLength;
  const by = ey - uy * headLength;

  const shaftPoints = [
    `${sx + px * shaftWidth},${sy + py * shaftWidth}`,
    `${bx + px * shaftWidth},${by + py * shaftWidth}`,
    `${bx + px * headWidth},${by + py * headWidth}`,
    `${ex},${ey}`,
    `${bx - px * headWidth},${by - py * headWidth}`,
    `${bx - px * shaftWidth},${by - py * shaftWidth}`,
    `${sx - px * shaftWidth},${sy - py * shaftWidth}`,
  ].join(' ');

  return { points: shaftPoints };
}

function ChessBoardImpl({
  fen = START_FEN,
  orientation = 'w',
  onMove,
  lastMove = null,
  arrows = [],
  circles = [],
  onArrowsChange,
  badges = {},
  interactive = true,
  disabled = false,
  showCoordinates = true,
  boardTheme = 'green',
  highlightSquare = null,
  wrongMove = null,
  checkSquare = null,
  maxWidth,
}) {
  const boardRef = useRef(null);
  const [selectedSquare, setSelectedSquare] = useState(null);
  const [pendingPromotion, setPendingPromotion] = useState(null); // { from, to, color }
  const [dragState, setDragState] = useState(null); // { from, piece, x, y, pointerType, overSquare, moved }
  const [drawnArrows, setDrawnArrows] = useState([]);
  const [drawnCircles, setDrawnCircles] = useState([]);
  const [annotDrag, setAnnotDrag] = useState(null); // { from, to, color }
  const [wrongPulseKey, setWrongPulseKey] = useState(0);

  // Refs to avoid stale closures & eliminate layout thrash / React re-renders during drag
  const dragRef = useRef(null);
  const annotRef = useRef(null);
  const preSelectedRef = useRef(null);
  const drawnArrowsRef = useRef([]);
  const drawnCirclesRef = useRef([]);
  const boardRectRef = useRef(null);
  const ghostRef = useRef(null);
  const ghostSizeRef = useRef(64);

  useEffect(() => {
    drawnArrowsRef.current = drawnArrows;
  }, [drawnArrows]);

  useEffect(() => {
    drawnCirclesRef.current = drawnCircles;
  }, [drawnCircles]);

  const canInteract = interactive && !disabled;

  const chess = useMemo(() => parseChess(fen), [fen]);
  const turn = chess.turn();

  const pieceMap = useMemo(() => {
    const map = {};
    const board = chess.board();
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const piece = board[r][c];
        if (piece) {
          map[piece.square] = piece;
        }
      }
    }
    return map;
  }, [chess]);

  // Auto-compute check square via chess.js if prop is null/undefined
  const activeCheckSquare = useMemo(() => {
    if (checkSquare) return checkSquare;
    try {
      if (chess.isCheck()) {
        return findKingSquare(chess, turn);
      }
    } catch {
      return null;
    }
    return null;
  }, [checkSquare, chess, turn]);

  // Legal moves map for currently selected/dragged square
  const legalMovesForSquare = useCallback(
    (sq) => {
      if (!sq || !canInteract) return [];
      try {
        return chess.moves({ square: sq, verbose: true });
      } catch {
        return [];
      }
    },
    [chess, canInteract]
  );

  const legalTargets = useMemo(() => {
    const map = {};
    const activeSq = selectedSquare || dragState?.from;
    if (!activeSq) return map;
    const moves = legalMovesForSquare(activeSq);
    for (const move of moves) {
      const existing = map[move.to];
      if (!existing) {
        map[move.to] = {
          capture: Boolean(move.captured),
          promotion: Boolean(move.promotion),
        };
      } else {
        existing.capture = existing.capture || Boolean(move.captured);
        existing.promotion = existing.promotion || Boolean(move.promotion);
      }
    }
    return map;
  }, [selectedSquare, dragState?.from, legalMovesForSquare]);

  // Reset transient state when position changes
  useEffect(() => {
    setSelectedSquare(null);
    setPendingPromotion(null);
    setDragState(null);
    dragRef.current = null;
    setDrawnArrows([]);
    setDrawnCircles([]);
    drawnArrowsRef.current = [];
    drawnCirclesRef.current = [];
    setAnnotDrag(null);
    annotRef.current = null;
  }, [fen]);

  // Re-trigger shake animation whenever wrongMove updates
  useEffect(() => {
    if (wrongMove && (wrongMove.from || wrongMove.to)) {
      setWrongPulseKey((k) => k + 1);
    }
  }, [wrongMove]);

  const attemptMove = useCallback(
    (from, to, promotion) => {
      if (!canInteract || !onMove) return false;
      const moves = legalMovesForSquare(from);
      const matching = moves.filter((m) => m.to === to);
      if (matching.length === 0) return false;

      const needsPromo = matching.some((m) => Boolean(m.promotion));
      if (needsPromo && !promotion) {
        const piece = pieceMap[from];
        setPendingPromotion({ from, to, color: piece?.color || turn });
        setSelectedSquare(null);
        return false;
      }

      const payload = { from, to };
      if (needsPromo && promotion) {
        payload.promotion = promotion;
      }

      const result = onMove(payload);
      setSelectedSquare(null);
      setPendingPromotion(null);
      return result !== false;
    },
    [canInteract, onMove, legalMovesForSquare, pieceMap, turn]
  );

  // Clear user-drawn analysis annotations
  const clearUserAnnotations = useCallback(() => {
    const hadAny = drawnArrowsRef.current.length > 0 || drawnCirclesRef.current.length > 0;
    if (!hadAny) return;
    drawnArrowsRef.current = [];
    drawnCirclesRef.current = [];
    setDrawnArrows([]);
    setDrawnCircles([]);
    if (onArrowsChange) {
      onArrowsChange([], []);
    }
  }, [onArrowsChange]);

  // Window pointer move/up handlers for silky 60fps drag & right-click arrows (zero per-pixel React re-renders)
  useEffect(() => {
    const handlePointerMove = (e) => {
      if (dragRef.current && e.pointerId === dragRef.current.pointerId) {
        const cur = dragRef.current;
        const rect = boardRectRef.current;
        const overSquare = clientToSquare(e.clientX, e.clientY, rect, orientation);
        const dx = e.clientX - cur.startX;
        const dy = e.clientY - cur.startY;
        const moved = cur.moved || dx * dx + dy * dy > 25;

        const prevMoved = cur.moved;
        const prevOver = cur.overSquare;
        cur.x = e.clientX;
        cur.y = e.clientY;
        cur.overSquare = overSquare;
        cur.moved = moved;

        // Direct GPU transform update — zero React re-render per pointer pixel!
        if (moved && ghostRef.current) {
          const gs = ghostSizeRef.current;
          const offsetY = cur.pointerType === 'touch' ? -20 : 0;
          ghostRef.current.style.transform = `translate3d(${e.clientX - gs / 2}px, ${
            e.clientY - gs / 2 + offsetY
          }px, 0) scale(1.14)`;
        }

        // Only update React state when drag starts or crosses into a different square
        if (moved !== prevMoved || (moved && overSquare !== prevOver)) {
          setDragState({ ...cur });
        }
      }

      if (annotRef.current && e.pointerId === annotRef.current.pointerId) {
        const rect = boardRectRef.current;
        const toSquare = clientToSquare(e.clientX, e.clientY, rect, orientation) || annotRef.current.from;
        if (toSquare !== annotRef.current.to) {
          const next = {
            ...annotRef.current,
            to: toSquare,
          };
          annotRef.current = next;
          setAnnotDrag(next);
        }
      }
    };

    const handlePointerUp = (e) => {
      // Piece drag release
      if (dragRef.current && e.pointerId === dragRef.current.pointerId) {
        const current = dragRef.current;
        const rect = boardRectRef.current;
        dragRef.current = null;
        boardRectRef.current = null;
        setDragState(null);

        const dropSquare = clientToSquare(e.clientX, e.clientY, rect, orientation);

        if (current.moved) {
          if (dropSquare && dropSquare !== current.from) {
            attemptMove(current.from, dropSquare);
          } else if (dropSquare === current.from) {
            setSelectedSquare(current.from);
          } else {
            setSelectedSquare(null);
          }
        } else {
          // Simple click/tap on the piece
          if (preSelectedRef.current === current.from) {
            setSelectedSquare(null);
          } else {
            setSelectedSquare(current.from);
          }
        }
        preSelectedRef.current = null;
      }

      // Right-click annotation release
      if (annotRef.current && e.pointerId === annotRef.current.pointerId) {
        const current = annotRef.current;
        const rect = boardRectRef.current;
        annotRef.current = null;
        boardRectRef.current = null;
        setAnnotDrag(null);

        const endSquare = clientToSquare(e.clientX, e.clientY, rect, orientation) || current.from;

        if (!endSquare) return;

        if (endSquare === current.from) {
          const prevCircles = drawnCirclesRef.current;
          const exists = prevCircles.some((c) => c.square === endSquare);
          const nextCircles = exists
            ? prevCircles.filter((c) => c.square !== endSquare)
            : [...prevCircles, { square: endSquare, color: current.color }];
          drawnCirclesRef.current = nextCircles;
          setDrawnCircles(nextCircles);
          if (onArrowsChange) {
            onArrowsChange(drawnArrowsRef.current, nextCircles);
          }
        } else {
          const prevArrows = drawnArrowsRef.current;
          const exists = prevArrows.some((a) => a.from === current.from && a.to === endSquare);
          const nextArrows = exists
            ? prevArrows.filter((a) => !(a.from === current.from && a.to === endSquare))
            : [...prevArrows, { from: current.from, to: endSquare, color: current.color }];
          drawnArrowsRef.current = nextArrows;
          setDrawnArrows(nextArrows);
          if (onArrowsChange) {
            onArrowsChange(nextArrows, drawnCirclesRef.current);
          }
        }
      }
    };

    const handlePointerCancel = () => {
      if (dragRef.current) {
        dragRef.current = null;
        boardRectRef.current = null;
        setDragState(null);
      }
      if (annotRef.current) {
        annotRef.current = null;
        boardRectRef.current = null;
        setAnnotDrag(null);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [orientation, attemptMove, onArrowsChange]);

  const handleBoardPointerDown = (e) => {
    const rect = boardRef.current?.getBoundingClientRect();
    const sq = clientToSquare(e.clientX, e.clientY, rect, orientation);
    if (!sq) return;

    // Right-click analysis annotation
    if (e.button === 2 && onArrowsChange) {
      e.preventDefault();
      boardRectRef.current = rect;
      const annot = {
        from: sq,
        to: sq,
        color: getAnnotationColor(e),
        pointerId: e.pointerId,
      };
      annotRef.current = annot;
      setAnnotDrag(annot);
      return;
    }

    // Only left click / touch for moves
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (pendingPromotion) return;

    if (!canInteract) {
      if (drawnArrows.length || drawnCircles.length) clearUserAnnotations();
      return;
    }

    const piece = pieceMap[sq];

    // If a piece is already selected and user taps a legal target square (including capture!)
    if (selectedSquare && legalTargets[sq]) {
      e.preventDefault();
      clearUserAnnotations();
      attemptMove(selectedSquare, sq);
      return;
    }

    // If pressing on own side-to-move piece -> select & begin drag tracking
    if (piece && piece.color === turn) {
      e.preventDefault();
      boardRectRef.current = rect;
      ghostSizeRef.current = rect.width / 8;
      preSelectedRef.current = selectedSquare;
      setSelectedSquare(sq);
      const nextDrag = {
        from: sq,
        piece,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        pointerId: e.pointerId,
        pointerType: e.pointerType || 'mouse',
        overSquare: sq,
        moved: false,
      };
      dragRef.current = nextDrag;
      setDragState(nextDrag);
      return;
    }

    // Otherwise tapped empty/opponent non-legal square -> clear selection & annotations
    setSelectedSquare(null);
    if (drawnArrows.length || drawnCircles.length) {
      clearUserAnnotations();
    }
  };

  const handlePromotionPick = (promoType) => {
    if (!pendingPromotion) return;
    const { from, to } = pendingPromotion;
    attemptMove(from, to, promoType);
  };

  const handleContextMenu = (e) => {
    if (onArrowsChange) {
      e.preventDefault();
    }
  };

  // Ordered squares for visual display
  const squares = useMemo(() => {
    const orderedRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
    const orderedFiles = orientation === 'w' ? FILES : [...FILES].reverse();
    const result = [];
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const file = orderedFiles[c];
        const rank = orderedRanks[r];
        const id = `${file}${rank}`;
        const fileIdx = FILES.indexOf(file);
        const rankNum = Number(rank);
        const isLight = (fileIdx + rankNum) % 2 === 0;
        result.push({
          id,
          file,
          rank,
          row: r,
          col: c,
          isLight,
        });
      }
    }
    return result;
  }, [orientation]);

  // Combine external props + user-drawn annotations
  const allArrows = useMemo(() => {
    const combined = [...(arrows || []), ...drawnArrows];
    if (annotDrag && annotDrag.to && annotDrag.to !== annotDrag.from) {
      combined.push({ from: annotDrag.from, to: annotDrag.to, color: annotDrag.color, preview: true });
    }
    return combined;
  }, [arrows, drawnArrows, annotDrag]);

  const allCircles = useMemo(() => {
    const combined = [...(circles || []), ...drawnCircles];
    if (annotDrag && annotDrag.to === annotDrag.from) {
      combined.push({ square: annotDrag.from, color: annotDrag.color, preview: true });
    }
    return combined;
  }, [circles, drawnCircles, annotDrag]);

  // Compute promotion picker grid offset
  const promotionOverlayStyle = useMemo(() => {
    if (!pendingPromotion) return null;
    const coord = squareToBoardCoord(pendingPromotion.to, orientation);
    if (!coord) return null;
    const isTopSide = coord.row === 0;
    return {
      left: `${coord.col * 12.5}%`,
      top: isTopSide ? '0%' : undefined,
      bottom: isTopSide ? undefined : '0%',
      flexDirection: isTopSide ? 'column' : 'column-reverse',
    };
  }, [pendingPromotion, orientation]);

  const wrapperStyle = maxWidth
    ? { maxWidth: typeof maxWidth === 'number' ? `${maxWidth}px` : maxWidth }
    : undefined;

  // Ghost piece size cached once on pointerdown (zero layout reflow during render)
  const ghostSize = ghostSizeRef.current || 64;
  const ghostOffsetY = dragState?.pointerType === 'touch' ? -20 : 0;

  return (
    <div
      className="cb-wrapper"
      data-board-theme={boardTheme}
      style={wrapperStyle}
    >
      <div
        ref={boardRef}
        className={[
          'cb-board',
          canInteract ? 'cb-interactive' : 'cb-readonly',
          wrongMove ? (wrongPulseKey % 2 === 0 ? 'cb-shake-a' : 'cb-shake-b') : '',
        ]
          .filter(Boolean)
          .join(' ')}
        role="grid"
        aria-label={`Chessboard (${orientation === 'w' ? 'White' : 'Black'} perspective)`}
        onPointerDown={handleBoardPointerDown}
        onContextMenu={handleContextMenu}
      >
        {squares.map((sq) => {
          const piece = pieceMap[sq.id];
          const isSelected = selectedSquare === sq.id;
          const isLastMove =
            lastMove && (lastMove.from === sq.id || lastMove.to === sq.id);
          const isCheck = activeCheckSquare === sq.id;
          const isHighlight = highlightSquare === sq.id;
          const isWrong =
            wrongMove && (wrongMove.from === sq.id || wrongMove.to === sq.id);
          const legalInfo = legalTargets[sq.id];
          const isDragOver = dragState?.moved && dragState.overSquare === sq.id;
          const isDraggingSource = dragState?.moved && dragState.from === sq.id;
          const isPieceDraggable = piece && piece.color === turn && canInteract;
          const badge = badges?.[sq.id];

          const showRankCoord = showCoordinates && sq.col === 0;
          const showFileCoord = showCoordinates && sq.row === 7;

          const squareClasses = [
            'cb-square',
            sq.isLight ? 'cb-light' : 'cb-dark',
            isLastMove ? 'cb-last-move' : '',
            isSelected ? 'cb-selected' : '',
            isHighlight ? 'cb-highlight' : '',
            isWrong ? 'cb-wrong' : '',
            isDragOver ? 'cb-drag-over' : '',
            isPieceDraggable ? 'cb-square-draggable' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <div
              key={sq.id}
              className={squareClasses}
              data-square={sq.id}
              role="gridcell"
              aria-label={sq.id}
            >
              {isCheck && <div className="cb-check-glow" aria-hidden="true" />}

              {showRankCoord && (
                <span className="cb-coord cb-coord-rank" aria-hidden="true">
                  {sq.rank}
                </span>
              )}
              {showFileCoord && (
                <span className="cb-coord cb-coord-file" aria-hidden="true">
                  {sq.file}
                </span>
              )}

              {piece && (
                <div
                  className={`cb-piece ${isDraggingSource ? 'cb-piece-ghosted' : ''} ${
                    piece.color === turn && canInteract ? 'cb-piece-draggable' : ''
                  }`}
                >
                  <ChessPiece type={piece.type} color={piece.color} />
                </div>
              )}

              {legalInfo && !legalInfo.capture && (
                <span className="cb-legal-dot" aria-hidden="true" />
              )}
              {legalInfo && legalInfo.capture && (
                <span className="cb-legal-ring" aria-hidden="true" />
              )}

              {badge && (
                <span
                  className="cb-badge"
                  style={{ backgroundColor: badge.color || '#52B788' }}
                  title={badge.label || badge.symbol}
                  aria-label={badge.label || badge.symbol}
                >
                  {badge.symbol}
                </span>
              )}
            </div>
          );
        })}

        {/* SVG Arrows & Circles Overlay */}
        {(allArrows.length > 0 || allCircles.length > 0) && (
          <svg
            className="cb-overlay-svg"
            viewBox="0 0 8 8"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {allCircles.map((circle, idx) => {
              const coord = squareToBoardCoord(circle.square, orientation);
              if (!coord) return null;
              const stroke = resolveColor(circle.color, '#E9A03B');
              return (
                <circle
                  key={`c-${circle.square}-${idx}`}
                  cx={coord.cx}
                  cy={coord.cy}
                  r="0.43"
                  fill="none"
                  stroke={stroke}
                  strokeWidth="0.075"
                  opacity={circle.preview ? 0.65 : 0.88}
                />
              );
            })}

            {allArrows.map((arrow, idx) => {
              const fromCoord = squareToBoardCoord(arrow.from, orientation);
              const toCoord = squareToBoardCoord(arrow.to, orientation);
              if (!fromCoord || !toCoord) return null;
              const geom = buildArrowGeometry(fromCoord, toCoord);
              if (!geom) return null;
              const fill = resolveColor(arrow.color, '#40A87A');
              return (
                <polygon
                  key={`a-${arrow.from}-${arrow.to}-${idx}`}
                  points={geom.points}
                  fill={fill}
                  opacity={arrow.preview ? 0.62 : 0.86}
                />
              );
            })}
          </svg>
        )}

        {/* Promotion Picker Overlay */}
        {pendingPromotion && promotionOverlayStyle && (
          <div
            className="cb-promo-backdrop"
            onPointerDown={(e) => {
              e.stopPropagation();
              setPendingPromotion(null);
            }}
          >
            <div
              className="cb-promo-menu"
              style={promotionOverlayStyle}
              role="dialog"
              aria-label="Choose promotion piece"
              onPointerDown={(e) => e.stopPropagation()}
            >
              {PROMOTION_PIECES.map((promoType) => (
                <button
                  key={promoType}
                  type="button"
                  className="cb-promo-option"
                  onClick={() => handlePromotionPick(promoType)}
                  aria-label={`Promote to ${promoType}`}
                >
                  <ChessPiece type={promoType} color={pendingPromotion.color} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Floating Dragged Piece */}
      {dragState?.moved && dragState.piece && (
        <div
          ref={ghostRef}
          className="cb-drag-ghost"
          style={{
            width: `${ghostSize}px`,
            height: `${ghostSize}px`,
            transform: `translate3d(${dragState.x - ghostSize / 2}px, ${
              dragState.y - ghostSize / 2 + ghostOffsetY
            }px, 0) scale(1.14)`,
          }}
          aria-hidden="true"
        >
          <ChessPiece type={dragState.piece.type} color={dragState.piece.color} />
        </div>
      )}
    </div>
  );
}

export const ChessBoard = React.memo(ChessBoardImpl);

export default ChessBoard;

import { Chess } from 'chess.js';

export const MATE_SCORE = 100000;
const INF = 1000000;
const MAX_PLY = 64;

// Piece encoding for internal board (positive = White, negative = Black)
const EMPTY = 0;
const WP = 1, WN = 2, WB = 3, WR = 4, WQ = 5, WK = 6;
const BP = -1, BN = -2, BB = -3, BR = -4, BQ = -5, BK = -6;

const TYPE_CHAR = ['', 'p', 'n', 'b', 'r', 'q', 'k'];
const CHAR_TO_TYPE = { p: 1, n: 2, b: 3, r: 4, q: 5, k: 6 };

// Castling bit flags
const WK_CASTLE = 1;
const WQ_CASTLE = 2;
const BK_CASTLE = 4;
const BQ_CASTLE = 8;

// Base material values (centipawns)
const PIECE_VALUE = [0, 100, 320, 330, 500, 900, 20000];
const MG_VALUE = [0, 82, 337, 365, 477, 1025, 0];
const EG_VALUE = [0, 94, 281, 297, 512, 936, 0];
const PHASE_INC = [0, 0, 1, 1, 2, 4, 0]; // Max phase = 24

// PeSTO-style Piece-Square Tables (from White's perspective, a8=0 .. h1=63)
const MG_PAWN_PST = [
    0,   0,   0,   0,   0,   0,  0,   0,
   98, 134,  61,  95,  68, 126, 34, -11,
   -6,   7,  26,  31,  65,  56, 25, -20,
  -14,  13,   6,  21,  23,  12, 17, -23,
  -27,  -2,  -5,  12,  17,   6, 10, -25,
  -26,  -4,  -4, -10,   3,   3, 33, -12,
  -35,  -1, -20, -23, -15,  24, 38, -22,
    0,   0,   0,   0,   0,   0,  0,   0,
];

const EG_PAWN_PST = [
    0,   0,   0,   0,   0,   0,   0,   0,
  178, 173, 158, 134, 147, 132, 165, 187,
   94, 100,  85,  67,  56,  53,  82,  84,
   32,  24,  13,   5,  -2,   4,  17,  17,
   13,   9,  -3,  -7,  -7,  -8,   3,  -1,
    4,   7,  -6,   1,   0,  -5,  -1,  -8,
   13,   8,   8,  10,  13,   0,   2,  -7,
    0,   0,   0,   0,   0,   0,   0,   0,
];

const MG_KNIGHT_PST = [
  -167, -89, -34, -49,  61, -97, -15, -107,
   -73, -41,  72,  36,  23,  62,   7,  -17,
   -47,  60,  37,  65,  84, 129,  73,   44,
    -9,  17,  19,  53,  37,  69,  18,   22,
   -13,   4,  16,  13,  28,  19,  21,   -8,
   -23,  -9,  12,  10,  19,  17,  25,  -16,
   -29, -53, -12,  -3,  -1,  18, -14,  -19,
  -105, -21, -58, -33, -17, -28, -19,  -23,
];

const EG_KNIGHT_PST = [
  -58, -38, -13, -28, -31, -27, -63, -99,
  -25,  -8, -25,  -2,  -9, -25, -24, -52,
  -24, -20,  10,   9,  -1,  -9, -19, -41,
  -17,   3,  22,  22,  22,  11,   8, -18,
  -18,  -6,  16,  25,  16,  17,   4, -18,
  -23,  -3,  -1,  15,  10,  -3, -20, -22,
  -42, -20, -10,  -5,  -2, -20, -23, -44,
  -29, -51, -23, -15, -22, -18, -50, -64,
];

const MG_BISHOP_PST = [
  -29,   4, -82, -37, -25, -42,   7,  -8,
  -26,  16, -18, -13,  30,  59,  18, -47,
  -16,  37,  43,  40,  35,  50,  37,  -2,
   -4,   5,  19,  50,  37,  37,   7,  -2,
   -6,  13,  13,  26,  34,  12,  10,   4,
    0,  15,  15,  15,  14,  27,  18,  10,
    4,  15,  16,   0,   7,  21,  33,   1,
  -33,  -3, -14, -21, -13, -12, -39, -21,
];

const EG_BISHOP_PST = [
  -14, -21, -11,  -8, -7,  -9, -17, -24,
   -8,  -4,   7, -12, -3, -13,  -4, -14,
    2,  -8,   0,  -1, -2,   6,   0,   4,
   -3,   9,  12,   9, 14,  10,   3,   2,
   -6,   3,  13,  19,  7,  10,  -3,  -9,
  -12,  -3,   8,  10, 13,   3,  -7, -15,
  -14, -18,  -7,  -1,  4,  -9, -15, -27,
  -23,  -9, -23,  -5, -9, -16,  -5, -17,
];

const MG_ROOK_PST = [
   32,  42,  32,  51, 63,  9,  31,  43,
   27,  32,  58,  62, 80, 67,  26,  44,
   -5,  19,  26,  36, 17, 45,  61,  16,
  -24, -11,   7,  26, 24, 35,  -8, -20,
  -36, -26, -12,  -1,  9, -7,   6, -23,
  -45, -25, -16, -17,  3,  0,  -5, -33,
  -44, -16, -20,  -9, -1, 11,  -6, -71,
  -19, -13,   1,  17, 16,  7, -37, -26,
];

const EG_ROOK_PST = [
  13, 10, 18, 15, 12,  12,   8,   5,
  11, 13, 13, 11, -3,   3,   8,   3,
   7,  7,  7,  5,  4,  -3,  -5,  -3,
   4,  3, 13,  1,  2,   1,  -1,   2,
   3,  5,  8,  4, -5,  -6,  -8, -11,
  -4,  0, -5, -1, -7, -12,  -8, -16,
  -6, -6,  0,  2, -9,  -9, -11,  -3,
  -9,  2,  3, -1, -5, -13,   4, -20,
];

const MG_QUEEN_PST = [
  -28,   0,  29,  12,  59,  44,  43,  45,
  -24, -39,  -5,   1, -16,  57,  28,  54,
  -13, -17,   7,   8,  29,  56,  47,  57,
  -27, -27, -16, -16,  -1,  17,  -2,   1,
   -9, -26,  -9, -10,  -2,  -4,   3,  -3,
  -14,   2, -11,  -2,  -5,   2,  14,   5,
  -35,  -8,  11,   2,   8,  15,  -3,   1,
   -1, -18,  -9,  10, -15, -25, -31, -50,
];

const EG_QUEEN_PST = [
   -9,  22,  22,  27,  27,  19,  10,  20,
  -17,  20,  32,  41,  58,  25,  30,   0,
  -20,   6,   9,  49,  47,  35,  19,   9,
    3,  22,  24,  45,  57,  40,  57,  36,
  -18,  28,  19,  47,  31,  34,  39,  23,
  -16, -27,  15,   6,   9,  17,  10,   5,
  -22, -23, -30, -16, -16, -23, -36, -32,
  -33, -28, -22, -43,  -5, -32, -20, -41,
];

const MG_KING_PST = [
  -65,  23,  16, -15, -56, -34,   2,  13,
   29,  -1, -20,  -7,  -8,  -4, -38, -29,
   -9,  24,   2, -16, -20,   6,  22, -22,
  -17, -20, -12, -27, -30, -25, -14, -36,
  -49,  -1, -27, -39, -46, -44, -33, -51,
  -14, -14, -22, -46, -44, -30, -15, -27,
    1,   7,  -8, -64, -43, -16,   9,   8,
  -15,  36,  12, -54,   8, -28,  24,  14,
];

const EG_KING_PST = [
  -74, -35, -18, -18, -11,  15,   4, -17,
  -12,  17,  14,  17,  17,  38,  23,  11,
   10,  17,  23,  15,  20,  45,  44,  13,
   -8,  22,  24,  27,  26,  33,  26,   3,
  -18,  -4,  21,  24,  27,  23,   9, -11,
  -19,  -3,  11,  21,  23,  16,   7,  -9,
  -27, -11,   4,  13,  14,   4,  -5, -17,
  -53, -34, -21, -11, -28, -14, -24, -43,
];

const MG_PST = [null, MG_PAWN_PST, MG_KNIGHT_PST, MG_BISHOP_PST, MG_ROOK_PST, MG_QUEEN_PST, MG_KING_PST];
const EG_PST = [null, EG_PAWN_PST, EG_KNIGHT_PST, EG_BISHOP_PST, EG_ROOK_PST, EG_QUEEN_PST, EG_KING_PST];

// Passed pawn bonus by rank (0..7 from mover's perspective: rank 6 is one step from promotion)
const PASSED_PAWN_BONUS = [0, 5, 12, 22, 42, 75, 130, 0];

// Knight and King delta tables
const KNIGHT_DIRS = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];
const KING_DIRS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];
const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const QUEEN_DIRS = BISHOP_DIRS.concat(ROOK_DIRS);

// Deterministic PRNG for Zobrist hashing
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

const rng = mulberry32(0xc0ffee42);
// Piece index 0..11 (WP..WK, BP..BK) x 64 squares, split into hi/lo 32-bit
const Z_PIECE_HI = new Uint32Array(12 * 64);
const Z_PIECE_LO = new Uint32Array(12 * 64);
for (let i = 0; i < 12 * 64; i++) {
  Z_PIECE_HI[i] = rng();
  Z_PIECE_LO[i] = rng();
}
const Z_SIDE_HI = rng();
const Z_SIDE_LO = rng();
const Z_CASTLE_HI = new Uint32Array(16);
const Z_CASTLE_LO = new Uint32Array(16);
for (let i = 0; i < 16; i++) {
  Z_CASTLE_HI[i] = rng();
  Z_CASTLE_LO[i] = rng();
}
const Z_EP_HI = new Uint32Array(9); // 0..7 file, 8 = none
const Z_EP_LO = new Uint32Array(9);
for (let i = 0; i < 9; i++) {
  Z_EP_HI[i] = rng();
  Z_EP_LO[i] = rng();
}

function pieceZIndex(p) {
  return p > 0 ? p - 1 : 6 + (-p - 1);
}

// Square helpers (sq = r * 8 + c, r=0 is rank 8, r=7 is rank 1, c=0 is file a)
function sqToAlg(sq) {
  const r = sq >> 3;
  const c = sq & 7;
  return String.fromCharCode(97 + c) + (8 - r);
}

function algToSq(alg) {
  if (!alg || alg.length < 2) return -1;
  const c = alg.charCodeAt(0) - 97;
  const r = 8 - (alg.charCodeAt(1) - 48);
  if (r < 0 || r > 7 || c < 0 || c > 7) return -1;
  return (r << 3) | c;
}

// Move integer encoding:
// bits 0..5: from (0..63)
// bits 6..11: to (0..63)
// bits 12..14: promo (0=none, 2=N, 3=B, 4=R, 5=Q)
// bits 15..17: captured type (0..6)
// bit 18: isEP
// bit 19: isCastle
// bits 20..22: moved type (1..6)
function encodeMove(from, to, promo, capturedType, isEP, isCastle, movedType) {
  return (
    from |
    (to << 6) |
    (promo << 12) |
    (capturedType << 15) |
    (isEP ? 1 << 18 : 0) |
    (isCastle ? 1 << 19 : 0) |
    (movedType << 20)
  );
}

const mFrom = (m) => m & 63;
const mTo = (m) => (m >> 6) & 63;
const mPromo = (m) => (m >> 12) & 7;
const mCap = (m) => (m >> 15) & 7;
const mIsEP = (m) => (m >> 18) & 1;
const mIsCastle = (m) => (m >> 19) & 1;
const mPiece = (m) => (m >> 20) & 7;

function moveToUci(m) {
  const promo = mPromo(m);
  return sqToAlg(mFrom(m)) + sqToAlg(mTo(m)) + (promo ? TYPE_CHAR[promo] : '');
}

// Fast internal board state parsed from FEN
class FastBoard {
  constructor(fen) {
    this.b = new Int8Array(64);
    this.turn = 1; // 1 = White, -1 = Black
    this.castling = 0;
    this.ep = -1;
    this.halfmove = 0;
    this.fullmove = 1;
    this.wkSq = -1;
    this.bkSq = -1;
    this.hashHi = 0;
    this.hashLo = 0;
    this.undoStack = [];
    this.hashHistory = [];
    if (fen) this.loadFen(fen);
  }

  loadFen(fen) {
    this.b.fill(0);
    this.undoStack.length = 0;
    this.hashHistory.length = 0;
    const parts = fen.trim().split(/\s+/);
    const rows = parts[0].split('/');
    for (let r = 0; r < 8; r++) {
      let c = 0;
      const row = rows[r];
      for (let i = 0; i < row.length; i++) {
        const ch = row[i];
        if (ch >= '1' && ch <= '8') {
          c += ch.charCodeAt(0) - 48;
        } else {
          const isW = ch >= 'A' && ch <= 'Z';
          const t = CHAR_TO_TYPE[ch.toLowerCase()];
          const sq = (r << 3) | c;
          const p = isW ? t : -t;
          this.b[sq] = p;
          if (p === WK) this.wkSq = sq;
          else if (p === BK) this.bkSq = sq;
          c++;
        }
      }
    }
    this.turn = parts[1] === 'b' ? -1 : 1;
    this.castling = 0;
    const castleStr = parts[2] || '-';
    if (castleStr.includes('K')) this.castling |= WK_CASTLE;
    if (castleStr.includes('Q')) this.castling |= WQ_CASTLE;
    if (castleStr.includes('k')) this.castling |= BK_CASTLE;
    if (castleStr.includes('q')) this.castling |= BQ_CASTLE;
    this.ep = parts[3] && parts[3] !== '-' ? algToSq(parts[3]) : -1;
    this.halfmove = parseInt(parts[4] || '0', 10) || 0;
    this.fullmove = parseInt(parts[5] || '1', 10) || 1;
    this.recomputeHash();
    this.hashHistory.push(this.hashKey());
  }

  recomputeHash() {
    let hi = 0;
    let lo = 0;
    for (let sq = 0; sq < 64; sq++) {
      const p = this.b[sq];
      if (p !== 0) {
        const idx = pieceZIndex(p) * 64 + sq;
        hi ^= Z_PIECE_HI[idx];
        lo ^= Z_PIECE_LO[idx];
      }
    }
    if (this.turn === -1) {
      hi ^= Z_SIDE_HI;
      lo ^= Z_SIDE_LO;
    }
    hi ^= Z_CASTLE_HI[this.castling];
    lo ^= Z_CASTLE_LO[this.castling];
    const epIdx = this.ep >= 0 ? this.ep & 7 : 8;
    hi ^= Z_EP_HI[epIdx];
    lo ^= Z_EP_LO[epIdx];
    this.hashHi = hi >>> 0;
    this.hashLo = lo >>> 0;
  }

  hashKey() {
    // Combine two 32-bit ints into a fast unique number/string for JS Map or array TT
    return (this.hashHi * 0x100000) + (this.hashLo & 0xfffff);
  }

  isSquareAttacked(sq, bySide) {
    const r = sq >> 3;
    const c = sq & 7;
    const b = this.b;

    // Pawns
    if (bySide === 1) {
      if (r < 7) {
        if (c > 0 && b[sq + 7] === WP) return true;
        if (c < 7 && b[sq + 9] === WP) return true;
      }
    } else {
      if (r > 0) {
        if (c > 0 && b[sq - 9] === BP) return true;
        if (c < 7 && b[sq - 7] === BP) return true;
      }
    }

    // Knights
    const knight = bySide * WN;
    for (let i = 0; i < 8; i++) {
      const nr = r + KNIGHT_DIRS[i][0];
      const nc = c + KNIGHT_DIRS[i][1];
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && b[(nr << 3) | nc] === knight) {
        return true;
      }
    }

    // Kings
    const king = bySide * WK;
    for (let i = 0; i < 8; i++) {
      const nr = r + KING_DIRS[i][0];
      const nc = c + KING_DIRS[i][1];
      if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && b[(nr << 3) | nc] === king) {
        return true;
      }
    }

    // Bishops / Queens (diagonals)
    const bishop = bySide * WB;
    const queen = bySide * WQ;
    for (let i = 0; i < 4; i++) {
      const dr = BISHOP_DIRS[i][0];
      const dc = BISHOP_DIRS[i][1];
      let nr = r + dr;
      let nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = b[(nr << 3) | nc];
        if (p !== 0) {
          if (p === bishop || p === queen) return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    // Rooks / Queens (orthogonals)
    const rook = bySide * WR;
    for (let i = 0; i < 4; i++) {
      const dr = ROOK_DIRS[i][0];
      const dc = ROOK_DIRS[i][1];
      let nr = r + dr;
      let nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const p = b[(nr << 3) | nc];
        if (p !== 0) {
          if (p === rook || p === queen) return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    return false;
  }

  inCheck(side = this.turn) {
    const kSq = side === 1 ? this.wkSq : this.bkSq;
    if (kSq < 0) return false;
    return this.isSquareAttacked(kSq, -side);
  }

  generatePseudoMoves(capturesOnly = false) {
    const moves = [];
    const b = this.b;
    const side = this.turn;

    for (let sq = 0; sq < 64; sq++) {
      const p = b[sq];
      if (p === 0 || (side === 1 ? p < 0 : p > 0)) continue;
      const type = p > 0 ? p : -p;
      const r = sq >> 3;
      const c = sq & 7;

      if (type === 1) {
        // Pawn
        const dir = side === 1 ? -1 : 1;
        const startRank = side === 1 ? 6 : 1;
        const promoRank = side === 1 ? 0 : 7;
        const nr = r + dir;
        if (nr >= 0 && nr < 8) {
          // Captures
          for (let dc = -1; dc <= 1; dc += 2) {
            const nc = c + dc;
            if (nc < 0 || nc > 7) continue;
            const to = (nr << 3) | nc;
            const target = b[to];
            if (target !== 0 && (side === 1 ? target < 0 : target > 0)) {
              const capType = target > 0 ? target : -target;
              if (nr === promoRank) {
                moves.push(encodeMove(sq, to, 5, capType, 0, 0, 1));
                moves.push(encodeMove(sq, to, 4, capType, 0, 0, 1));
                moves.push(encodeMove(sq, to, 3, capType, 0, 0, 1));
                moves.push(encodeMove(sq, to, 2, capType, 0, 0, 1));
              } else {
                moves.push(encodeMove(sq, to, 0, capType, 0, 0, 1));
              }
            } else if (to === this.ep) {
              moves.push(encodeMove(sq, to, 0, 1, 1, 0, 1));
            }
          }
          // Pushes
          const fwd = (nr << 3) | c;
          if (b[fwd] === 0) {
            if (nr === promoRank) {
              // Always include queen promotions in quiescence search
              moves.push(encodeMove(sq, fwd, 5, 0, 0, 0, 1));
              if (!capturesOnly) {
                moves.push(encodeMove(sq, fwd, 4, 0, 0, 0, 1));
                moves.push(encodeMove(sq, fwd, 3, 0, 0, 0, 1));
                moves.push(encodeMove(sq, fwd, 2, 0, 0, 0, 1));
              }
            } else if (!capturesOnly) {
              moves.push(encodeMove(sq, fwd, 0, 0, 0, 0, 1));
              if (r === startRank) {
                const fwd2 = ((r + dir * 2) << 3) | c;
                if (b[fwd2] === 0) {
                  moves.push(encodeMove(sq, fwd2, 0, 0, 0, 0, 1));
                }
              }
            }
          }
        }
      } else if (type === 2) {
        // Knight
        for (let i = 0; i < 8; i++) {
          const nr = r + KNIGHT_DIRS[i][0];
          const nc = c + KNIGHT_DIRS[i][1];
          if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
          const to = (nr << 3) | nc;
          const target = b[to];
          if (target === 0) {
            if (!capturesOnly) moves.push(encodeMove(sq, to, 0, 0, 0, 0, 2));
          } else if (side === 1 ? target < 0 : target > 0) {
            moves.push(encodeMove(sq, to, 0, target > 0 ? target : -target, 0, 0, 2));
          }
        }
      } else if (type === 3 || type === 4 || type === 5) {
        // Sliding pieces
        const dirs = type === 3 ? BISHOP_DIRS : type === 4 ? ROOK_DIRS : QUEEN_DIRS;
        for (let i = 0; i < dirs.length; i++) {
          const dr = dirs[i][0];
          const dc = dirs[i][1];
          let nr = r + dr;
          let nc = c + dc;
          while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            const to = (nr << 3) | nc;
            const target = b[to];
            if (target === 0) {
              if (!capturesOnly) moves.push(encodeMove(sq, to, 0, 0, 0, 0, type));
            } else {
              if (side === 1 ? target < 0 : target > 0) {
                moves.push(encodeMove(sq, to, 0, target > 0 ? target : -target, 0, 0, type));
              }
              break;
            }
            nr += dr;
            nc += dc;
          }
        }
      } else if (type === 6) {
        // King
        for (let i = 0; i < 8; i++) {
          const nr = r + KING_DIRS[i][0];
          const nc = c + KING_DIRS[i][1];
          if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
          const to = (nr << 3) | nc;
          const target = b[to];
          if (target === 0) {
            if (!capturesOnly) moves.push(encodeMove(sq, to, 0, 0, 0, 0, 6));
          } else if (side === 1 ? target < 0 : target > 0) {
            moves.push(encodeMove(sq, to, 0, target > 0 ? target : -target, 0, 0, 6));
          }
        }
        // Castling
        if (!capturesOnly) {
          if (side === 1 && sq === 60) {
            if (
              (this.castling & WK_CASTLE) &&
              b[61] === 0 && b[62] === 0 && b[63] === WR &&
              !this.isSquareAttacked(60, -1) &&
              !this.isSquareAttacked(61, -1) &&
              !this.isSquareAttacked(62, -1)
            ) {
              moves.push(encodeMove(60, 62, 0, 0, 0, 1, 6));
            }
            if (
              (this.castling & WQ_CASTLE) &&
              b[59] === 0 && b[58] === 0 && b[57] === 0 && b[56] === WR &&
              !this.isSquareAttacked(60, -1) &&
              !this.isSquareAttacked(59, -1) &&
              !this.isSquareAttacked(58, -1)
            ) {
              moves.push(encodeMove(60, 58, 0, 0, 0, 1, 6));
            }
          } else if (side === -1 && sq === 4) {
            if (
              (this.castling & BK_CASTLE) &&
              b[5] === 0 && b[6] === 0 && b[7] === BR &&
              !this.isSquareAttacked(4, 1) &&
              !this.isSquareAttacked(5, 1) &&
              !this.isSquareAttacked(6, 1)
            ) {
              moves.push(encodeMove(4, 6, 0, 0, 0, 1, 6));
            }
            if (
              (this.castling & BQ_CASTLE) &&
              b[3] === 0 && b[2] === 0 && b[1] === 0 && b[0] === BR &&
              !this.isSquareAttacked(4, 1) &&
              !this.isSquareAttacked(3, 1) &&
              !this.isSquareAttacked(2, 1)
            ) {
              moves.push(encodeMove(4, 2, 0, 0, 0, 1, 6));
            }
          }
        }
      }
    }
    return moves;
  }

  makeMove(move) {
    const from = mFrom(move);
    const to = mTo(move);
    const promo = mPromo(move);
    const isEP = mIsEP(move);
    const isCastle = mIsCastle(move);
    const side = this.turn;
    const b = this.b;

    const movedPiece = b[from];
    const capturedPiece = b[to];

    this.undoStack.push({
      move,
      movedPiece,
      capturedPiece,
      castling: this.castling,
      ep: this.ep,
      halfmove: this.halfmove,
      fullmove: this.fullmove,
      wkSq: this.wkSq,
      bkSq: this.bkSq,
      hashHi: this.hashHi,
      hashLo: this.hashLo,
    });

    let hi = this.hashHi;
    let lo = this.hashLo;

    // Remove old ep and castling hash
    const oldEpIdx = this.ep >= 0 ? this.ep & 7 : 8;
    hi ^= Z_EP_HI[oldEpIdx];
    lo ^= Z_EP_LO[oldEpIdx];
    hi ^= Z_CASTLE_HI[this.castling];
    lo ^= Z_CASTLE_LO[this.castling];

    // Remove moved piece from `from`
    const fromIdx = pieceZIndex(movedPiece) * 64 + from;
    hi ^= Z_PIECE_HI[fromIdx];
    lo ^= Z_PIECE_LO[fromIdx];
    b[from] = 0;

    // Handle capture
    if (isEP) {
      const capSq = side === 1 ? to + 8 : to - 8;
      const capPawn = b[capSq];
      const capIdx = pieceZIndex(capPawn) * 64 + capSq;
      hi ^= Z_PIECE_HI[capIdx];
      lo ^= Z_PIECE_LO[capIdx];
      b[capSq] = 0;
    } else if (capturedPiece !== 0) {
      const capIdx = pieceZIndex(capturedPiece) * 64 + to;
      hi ^= Z_PIECE_HI[capIdx];
      lo ^= Z_PIECE_LO[capIdx];
    }

    // Place moved / promoted piece on `to`
    const placedPiece = promo ? side * promo : movedPiece;
    const toIdx = pieceZIndex(placedPiece) * 64 + to;
    hi ^= Z_PIECE_HI[toIdx];
    lo ^= Z_PIECE_LO[toIdx];
    b[to] = placedPiece;

    // Handle castling rook move
    if (isCastle) {
      let rFrom, rTo;
      if (to === 62) { rFrom = 63; rTo = 61; }
      else if (to === 58) { rFrom = 56; rTo = 59; }
      else if (to === 6) { rFrom = 7; rTo = 5; }
      else { rFrom = 0; rTo = 3; }
      const rook = b[rFrom];
      const rfIdx = pieceZIndex(rook) * 64 + rFrom;
      const rtIdx = pieceZIndex(rook) * 64 + rTo;
      hi ^= Z_PIECE_HI[rfIdx] ^ Z_PIECE_HI[rtIdx];
      lo ^= Z_PIECE_LO[rfIdx] ^ Z_PIECE_LO[rtIdx];
      b[rFrom] = 0;
      b[rTo] = rook;
    }

    // Update king square
    if (movedPiece === WK) this.wkSq = to;
    else if (movedPiece === BK) this.bkSq = to;

    // Update castling rights
    if (from === 60 || to === 60) this.castling &= ~(WK_CASTLE | WQ_CASTLE);
    if (from === 4 || to === 4) this.castling &= ~(BK_CASTLE | BQ_CASTLE);
    if (from === 63 || to === 63) this.castling &= ~WK_CASTLE;
    if (from === 56 || to === 56) this.castling &= ~WQ_CASTLE;
    if (from === 7 || to === 7) this.castling &= ~BK_CASTLE;
    if (from === 0 || to === 0) this.castling &= ~BQ_CASTLE;

    // Update en passant square
    const movedType = movedPiece > 0 ? movedPiece : -movedPiece;
    if (movedType === 1 && Math.abs(to - from) === 16) {
      this.ep = (from + to) >> 1;
    } else {
      this.ep = -1;
    }

    // Update clocks
    if (movedType === 1 || capturedPiece !== 0 || isEP) {
      this.halfmove = 0;
    } else {
      this.halfmove++;
    }
    if (side === -1) this.fullmove++;

    // Switch side
    this.turn = -side;
    hi ^= Z_SIDE_HI;
    lo ^= Z_SIDE_LO;

    // Add new castling & ep hash
    hi ^= Z_CASTLE_HI[this.castling];
    lo ^= Z_CASTLE_LO[this.castling];
    const newEpIdx = this.ep >= 0 ? this.ep & 7 : 8;
    hi ^= Z_EP_HI[newEpIdx];
    lo ^= Z_EP_LO[newEpIdx];

    this.hashHi = hi >>> 0;
    this.hashLo = lo >>> 0;

    // Check legality (own king cannot be in check)
    if (this.inCheck(side)) {
      this.unmakeMove(false);
      return false;
    }
    this.hashHistory.push(this.hashKey());
    return true;
  }

  unmakeMove(popHistory = true) {
    const u = this.undoStack.pop();
    const { move, movedPiece, capturedPiece } = u;
    const from = mFrom(move);
    const to = mTo(move);
    const isEP = mIsEP(move);
    const isCastle = mIsCastle(move);
    const side = -this.turn;
    const b = this.b;

    if (popHistory) this.hashHistory.pop();

    b[from] = movedPiece;
    b[to] = capturedPiece;

    if (isEP) {
      const capSq = side === 1 ? to + 8 : to - 8;
      b[capSq] = side === 1 ? BP : WP;
    }
    if (isCastle) {
      let rFrom, rTo;
      if (to === 62) { rFrom = 63; rTo = 61; }
      else if (to === 58) { rFrom = 56; rTo = 59; }
      else if (to === 6) { rFrom = 7; rTo = 5; }
      else { rFrom = 0; rTo = 3; }
      b[rFrom] = b[rTo];
      b[rTo] = 0;
    }

    this.turn = side;
    this.castling = u.castling;
    this.ep = u.ep;
    this.halfmove = u.halfmove;
    this.fullmove = u.fullmove;
    this.wkSq = u.wkSq;
    this.bkSq = u.bkSq;
    this.hashHi = u.hashHi;
    this.hashLo = u.hashLo;
  }

  generateLegalMoves(capturesOnly = false) {
    const pseudo = this.generatePseudoMoves(capturesOnly);
    const legal = [];
    for (let i = 0; i < pseudo.length; i++) {
      if (this.makeMove(pseudo[i])) {
        legal.push(pseudo[i]);
        this.unmakeMove();
      }
    }
    return legal;
  }

  isInsufficientMaterial() {
    let wMinors = 0, bMinors = 0;
    let wBColor = -1, bBColor = -1;
    let wBCount = 0, bBCount = 0;
    for (let sq = 0; sq < 64; sq++) {
      const p = this.b[sq];
      if (p === 0 || p === WK || p === BK) continue;
      const t = p > 0 ? p : -p;
      if (t === 1 || t === 4 || t === 5) return false;
      const color = ((sq >> 3) + (sq & 7)) & 1;
      if (p > 0) {
        wMinors++;
        if (t === 3) { wBCount++; wBColor = color; }
      } else {
        bMinors++;
        if (t === 3) { bBCount++; bBColor = color; }
      }
    }
    if (wMinors === 0 && bMinors === 0) return true;
    if ((wMinors === 1 && bMinors === 0) || (wMinors === 0 && bMinors === 1)) return true;
    if (wMinors === 1 && bMinors === 1 && wBCount === 1 && bBCount === 1 && wBColor === bBColor) {
      return true;
    }
    return false;
  }

  isRepetition() {
    const key = this.hashKey();
    const len = this.hashHistory.length;
    const stop = Math.max(0, len - 1 - this.halfmove);
    let count = 0;
    for (let i = len - 3; i >= stop; i -= 2) {
      if (this.hashHistory[i] === key) {
        count++;
        if (count >= 1) return true; // Twofold in search prevents loops
      }
    }
    return false;
  }
}

// Tapered positional + tactical evaluation (returns White-perspective centipawns)
function evaluateFastBoard(fb) {
  const b = fb.b;
  let mgScore = 0;
  let egScore = 0;
  let phase = 0;

  let wBishops = 0;
  let bBishops = 0;
  let wPawnsFile = new Int8Array(8);
  let bPawnsFile = new Int8Array(8);
  let wPawnMaxRow = new Int8Array(8).fill(8); // closest to promotion (smaller r)
  let bPawnMinRow = new Int8Array(8).fill(-1); // closest to promotion (larger r)
  let wPawnMinRow = new Int8Array(8).fill(-1); // furthest back
  let bPawnMaxRow = new Int8Array(8).fill(8);  // furthest back

  let wMob = 0;
  let bMob = 0;
  let wCenter = 0;
  let bCenter = 0;
  const wRooks = [];
  const bRooks = [];

  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (p === 0) continue;
    const isW = p > 0;
    const t = isW ? p : -p;
    const pstSq = isW ? sq : sq ^ 56;
    const r = sq >> 3;
    const c = sq & 7;

    if (isW) {
      mgScore += MG_VALUE[t] + MG_PST[t][pstSq];
      egScore += EG_VALUE[t] + EG_PST[t][pstSq];
    } else {
      mgScore -= MG_VALUE[t] + MG_PST[t][pstSq];
      egScore -= EG_VALUE[t] + EG_PST[t][pstSq];
    }
    phase += PHASE_INC[t];

    if (t === 1) {
      if (isW) {
        wPawnsFile[c]++;
        if (r < wPawnMaxRow[c]) wPawnMaxRow[c] = r;
        if (r > wPawnMinRow[c]) wPawnMinRow[c] = r;
        // Center control by pawns
        if (r > 0) {
          if (r === 4 && (c === 3 || c === 4)) wCenter += 14;
          if (r === 5 && (c === 2 || c === 5)) wCenter += 4;
          // Pawn attacks center squares d5/e5/d4/e4
          const ar = r - 1;
          if (ar === 3 || ar === 4) {
            if (c - 1 === 3 || c - 1 === 4) wCenter += 8;
            if (c + 1 === 3 || c + 1 === 4) wCenter += 8;
          }
        }
      } else {
        bPawnsFile[c]++;
        if (r > bPawnMinRow[c]) bPawnMinRow[c] = r;
        if (r < bPawnMaxRow[c]) bPawnMaxRow[c] = r;
        if (r < 7) {
          if (r === 3 && (c === 3 || c === 4)) bCenter += 14;
          if (r === 2 && (c === 2 || c === 5)) bCenter += 4;
          const ar = r + 1;
          if (ar === 3 || ar === 4) {
            if (c - 1 === 3 || c - 1 === 4) bCenter += 8;
            if (c + 1 === 3 || c + 1 === 4) bCenter += 8;
          }
        }
      }
    } else if (t === 2) {
      let mob = 0;
      for (let i = 0; i < 8; i++) {
        const nr = r + KNIGHT_DIRS[i][0];
        const nc = c + KNIGHT_DIRS[i][1];
        if (nr < 0 || nr > 7 || nc < 0 || nc > 7) continue;
        const target = b[(nr << 3) | nc];
        if (target === 0 || (isW ? target < 0 : target > 0)) {
          mob++;
          if ((nr === 3 || nr === 4) && (nc === 3 || nc === 4)) {
            if (isW) wCenter += 6; else bCenter += 6;
          }
        }
      }
      if (isW) wMob += mob * 3; else bMob += mob * 3;
    } else if (t === 3) {
      if (isW) wBishops++; else bBishops++;
      let mob = 0;
      for (let i = 0; i < 4; i++) {
        const dr = BISHOP_DIRS[i][0];
        const dc = BISHOP_DIRS[i][1];
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const target = b[(nr << 3) | nc];
          if (target === 0) {
            mob++;
            if ((nr === 3 || nr === 4) && (nc === 3 || nc === 4)) {
              if (isW) wCenter += 4; else bCenter += 4;
            }
          } else {
            if (isW ? target < 0 : target > 0) mob++;
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      if (isW) wMob += mob * 3; else bMob += mob * 3;
    } else if (t === 4) {
      if (isW) wRooks.push(sq); else bRooks.push(sq);
      let mob = 0;
      for (let i = 0; i < 4; i++) {
        const dr = ROOK_DIRS[i][0];
        const dc = ROOK_DIRS[i][1];
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const target = b[(nr << 3) | nc];
          if (target === 0) {
            mob++;
          } else {
            if (isW ? target < 0 : target > 0) mob++;
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      if (isW) wMob += mob * 2; else bMob += mob * 2;
    } else if (t === 5) {
      let mob = 0;
      for (let i = 0; i < 8; i++) {
        const dr = QUEEN_DIRS[i][0];
        const dc = QUEEN_DIRS[i][1];
        let nr = r + dr;
        let nc = c + dc;
        while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
          const target = b[(nr << 3) | nc];
          if (target === 0) {
            mob++;
          } else {
            if (isW ? target < 0 : target > 0) mob++;
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
      if (isW) wMob += mob; else bMob += mob;
    }
  }

  // Bishop pair
  if (wBishops >= 2) { mgScore += 28; egScore += 42; }
  if (bBishops >= 2) { mgScore -= 28; egScore -= 42; }

  // Pawn structure (doubled, isolated, passed)
  let pawnMg = 0;
  let pawnEg = 0;
  for (let c = 0; c < 8; c++) {
    const wc = wPawnsFile[c];
    const bc = bPawnsFile[c];
    if (wc > 1) {
      pawnMg -= 12 * (wc - 1);
      pawnEg -= 18 * (wc - 1);
    }
    if (bc > 1) {
      pawnMg += 12 * (bc - 1);
      pawnEg += 18 * (bc - 1);
    }
    if (wc > 0) {
      const left = c > 0 ? wPawnsFile[c - 1] : 0;
      const right = c < 7 ? wPawnsFile[c + 1] : 0;
      if (left === 0 && right === 0) {
        pawnMg -= 14;
        pawnEg -= 16;
      }
      // Passed pawn check
      const wr = wPawnMaxRow[c];
      const oppBlock =
        (bPawnMinRow[c] !== -1 && bPawnMinRow[c] < wr) ||
        (c > 0 && bPawnMinRow[c - 1] !== -1 && bPawnMinRow[c - 1] < wr) ||
        (c < 7 && bPawnMinRow[c + 1] !== -1 && bPawnMinRow[c + 1] < wr);
      if (!oppBlock) {
        const adv = 7 - wr;
        pawnMg += (PASSED_PAWN_BONUS[adv] * 0.6) | 0;
        pawnEg += PASSED_PAWN_BONUS[adv];
      }
    }
    if (bc > 0) {
      const left = c > 0 ? bPawnsFile[c - 1] : 0;
      const right = c < 7 ? bPawnsFile[c + 1] : 0;
      if (left === 0 && right === 0) {
        pawnMg += 14;
        pawnEg += 16;
      }
      const br = bPawnMinRow[c];
      const oppBlock =
        (wPawnMaxRow[c] !== 8 && wPawnMaxRow[c] > br) ||
        (c > 0 && wPawnMaxRow[c - 1] !== 8 && wPawnMaxRow[c - 1] > br) ||
        (c < 7 && wPawnMaxRow[c + 1] !== 8 && wPawnMaxRow[c + 1] > br);
      if (!oppBlock) {
        const adv = br;
        pawnMg -= (PASSED_PAWN_BONUS[adv] * 0.6) | 0;
        pawnEg -= PASSED_PAWN_BONUS[adv];
      }
    }
  }
  mgScore += pawnMg;
  egScore += pawnEg;

  // Rook open/semi-open file & 7th rank
  for (let i = 0; i < wRooks.length; i++) {
    const sq = wRooks[i];
    const r = sq >> 3;
    const c = sq & 7;
    if (wPawnsFile[c] === 0) {
      if (bPawnsFile[c] === 0) { mgScore += 22; egScore += 14; }
      else { mgScore += 11; egScore += 7; }
    }
    if (r === 1) { mgScore += 18; egScore += 22; }
  }
  for (let i = 0; i < bRooks.length; i++) {
    const sq = bRooks[i];
    const r = sq >> 3;
    const c = sq & 7;
    if (bPawnsFile[c] === 0) {
      if (wPawnsFile[c] === 0) { mgScore -= 22; egScore -= 14; }
      else { mgScore -= 11; egScore -= 7; }
    }
    if (r === 6) { mgScore -= 18; egScore -= 22; }
  }

  // King safety (midgame pawn shield & open files near king)
  let kingSafetyMg = 0;
  if (fb.wkSq >= 0) {
    const wr = fb.wkSq >> 3;
    const wc = fb.wkSq & 7;
    if (wr === 7 && (wc >= 6 || wc <= 2)) {
      kingSafetyMg += 16; // Castled bonus
      const shieldStart = wc >= 6 ? 5 : 0;
      const shieldEnd = wc >= 6 ? 7 : 2;
      for (let fc = shieldStart; fc <= shieldEnd; fc++) {
        if (b[6 * 8 + fc] === WP) kingSafetyMg += 12;
        else if (b[5 * 8 + fc] === WP) kingSafetyMg += 7;
        else if (wPawnsFile[fc] === 0) kingSafetyMg -= 16;
      }
    } else if (wr === 7 && wc === 4 && (fb.castling & (WK_CASTLE | WQ_CASTLE)) === 0) {
      kingSafetyMg -= 18; // Lost castling rights in center
    }
  }
  if (fb.bkSq >= 0) {
    const br = fb.bkSq >> 3;
    const bc = fb.bkSq & 7;
    if (br === 0 && (bc >= 6 || bc <= 2)) {
      kingSafetyMg -= 16;
      const shieldStart = bc >= 6 ? 5 : 0;
      const shieldEnd = bc >= 6 ? 7 : 2;
      for (let fc = shieldStart; fc <= shieldEnd; fc++) {
        if (b[1 * 8 + fc] === BP) kingSafetyMg -= 12;
        else if (b[2 * 8 + fc] === BP) kingSafetyMg -= 7;
        else if (bPawnsFile[fc] === 0) kingSafetyMg += 16;
      }
    } else if (br === 0 && bc === 4 && (fb.castling & (BK_CASTLE | BQ_CASTLE)) === 0) {
      kingSafetyMg += 18;
    }
  }

  mgScore += kingSafetyMg + (wMob - bMob) + (wCenter - bCenter);
  egScore += ((wMob - bMob) * 0.7) | 0;

  const clampedPhase = phase > 24 ? 24 : phase;
  const egWeight = 24 - clampedPhase;
  return Math.round((mgScore * clampedPhase + egScore * egWeight) / 24);
}

// ---------------------------------------------------------------------------
// Helpers to accept either a Chess instance or a FEN string without mutating
// ---------------------------------------------------------------------------
function toFen(chessOrFen) {
  if (typeof chessOrFen === 'string') return chessOrFen;
  if (chessOrFen && typeof chessOrFen.fen === 'function') return chessOrFen.fen();
  throw new Error('Expected FEN string or Chess instance');
}

function toChessReadonly(chessOrFen) {
  return new Chess(toFen(chessOrFen));
}

// ---------------------------------------------------------------------------
// Public utility exports
// ---------------------------------------------------------------------------

/**
 * Evaluate a position in centipawns from White's perspective.
 * Positive = White better, negative = Black better.
 */
export function evaluatePosition(chessOrFen) {
  const fen = toFen(chessOrFen);
  const fb = new FastBoard(fen);
  const legal = fb.generateLegalMoves(false);
  if (legal.length === 0) {
    if (fb.inCheck()) {
      return fb.turn === 1 ? -MATE_SCORE : MATE_SCORE;
    }
    return 0; // Stalemate
  }
  if (fb.isInsufficientMaterial() || fb.halfmove >= 100) {
    return 0;
  }
  return evaluateFastBoard(fb);
}

/**
 * Convert centipawn score (White perspective) to White win probability 0..100
 * using Lichess-like sigmoid.
 */
export function scoreToWinProb(cp, mate = null) {
  if (mate !== null && mate !== undefined) {
    if (mate > 0) return 100;
    if (mate < 0) return 0;
    return 50;
  }
  const safeCp = Number.isFinite(cp) ? cp : 0;
  if (safeCp >= MATE_SCORE - 500) return 100;
  if (safeCp <= -(MATE_SCORE - 500)) return 0;
  const prob = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * safeCp)) - 1);
  return Math.max(0, Math.min(100, prob));
}

/**
 * Format centipawn or mate score into concise display string.
 */
export function formatScore(cp, mate = null) {
  if (mate !== null && mate !== undefined) {
    if (mate > 0) return `M${mate}`;
    if (mate < 0) return `-M${Math.abs(mate)}`;
    return 'M0';
  }
  const safeCp = Number.isFinite(cp) ? cp : 0;
  if (Math.abs(safeCp) >= MATE_SCORE - 500) {
    const plies = Math.max(0, MATE_SCORE - Math.abs(safeCp));
    const moves = Math.ceil(plies / 2);
    return safeCp > 0 ? `M${moves}` : `-M${moves}`;
  }
  const pawns = safeCp / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

/**
 * Compute material balance (P=1, N=3, B=3, R=5, Q=9).
 */
export function getMaterialBalance(fen) {
  const f = toFen(fen);
  const boardPart = f.trim().split(/\s+/)[0];
  const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  let white = 0;
  let black = 0;
  for (let i = 0; i < boardPart.length; i++) {
    const ch = boardPart[i];
    const lower = ch.toLowerCase();
    const v = values[lower];
    if (!v) continue;
    if (ch >= 'A' && ch <= 'Z') white += v;
    else black += v;
  }
  return { white, black, diff: white - black };
}

/**
 * Get captured piece types from a FEN string (ordered high-to-low value).
 */
export function getCapturedPieces(fen) {
  const f = toFen(fen);
  const boardPart = f.trim().split(/\s+/)[0];
  const start = { q: 1, r: 2, b: 2, n: 2, p: 8 };
  const whiteCount = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const blackCount = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  for (let i = 0; i < boardPart.length; i++) {
    const ch = boardPart[i];
    const lower = ch.toLowerCase();
    if (!(lower in start)) continue;
    if (ch >= 'A' && ch <= 'Z') whiteCount[lower]++;
    else blackCount[lower]++;
  }
  const order = ['q', 'r', 'b', 'n', 'p'];
  const byWhite = [];
  const byBlack = [];
  for (const t of order) {
    const blackMissing = Math.max(0, start[t] - blackCount[t]);
    const whiteMissing = Math.max(0, start[t] - whiteCount[t]);
    for (let i = 0; i < blackMissing; i++) byWhite.push(t);
    for (let i = 0; i < whiteMissing; i++) byBlack.push(t);
  }
  return { byWhite, byBlack };
}

// ---------------------------------------------------------------------------
// Search internals (Iterative Deepening Alpha-Beta + Quiescence + TT + PV)
// ---------------------------------------------------------------------------
const TT_EXACT = 0;
const TT_LOWER = 1;
const TT_UPPER = 2;

const TT_MAX_SIZE = 65536;

class SearchContext {
  constructor(deadline, shouldCancel) {
    this.deadline = deadline;
    this.shouldCancel = shouldCancel;
    this.nodes = 0;
    this.aborted = false;
    this.tt = new Map();
    this.killers = Array.from({ length: MAX_PLY + 4 }, () => [0, 0]);
    this.history = new Int32Array(2 * 64 * 64);
    this.pvTable = Array.from({ length: MAX_PLY + 4 }, () => new Int32Array(MAX_PLY + 4));
    this.pvLen = new Int32Array(MAX_PLY + 4);
  }

  checkTime() {
    if ((this.nodes & 1023) === 0) {
      if (this.shouldCancel && this.shouldCancel()) {
        this.aborted = true;
      } else if (this.deadline && performance.now() >= this.deadline) {
        this.aborted = true;
      }
    }
    return this.aborted;
  }

  storeTT(key, depth, score, flag, bestMove, ply) {
    if (this.tt.size > TT_MAX_SIZE) {
      // Simple eviction to keep memory bounded
      let count = 0;
      for (const k of this.tt.keys()) {
        this.tt.delete(k);
        if (++count >= 16384) break;
      }
    }
    let storedScore = score;
    if (storedScore > MATE_SCORE - 500) storedScore += ply;
    else if (storedScore < -(MATE_SCORE - 500)) storedScore -= ply;
    this.tt.set(key, { depth, score: storedScore, flag, bestMove });
  }

  probeTT(key, ply) {
    const entry = this.tt.get(key);
    if (!entry) return null;
    let score = entry.score;
    if (score > MATE_SCORE - 500) score -= ply;
    else if (score < -(MATE_SCORE - 500)) score += ply;
    return { depth: entry.depth, score, flag: entry.flag, bestMove: entry.bestMove };
  }
}

function scoreMove(m, ttMove, killers, history, sideIdx) {
  if (m === ttMove) return 1000000;
  const cap = mCap(m);
  const promo = mPromo(m);
  if (cap) {
    // MVV-LVA
    return 100000 + PIECE_VALUE[cap] * 10 - PIECE_VALUE[mPiece(m)];
  }
  if (promo) {
    return 90000 + PIECE_VALUE[promo];
  }
  if (killers) {
    if (m === killers[0]) return 80000;
    if (m === killers[1]) return 75000;
  }
  return history[sideIdx * 4096 + mFrom(m) * 64 + mTo(m)];
}

function orderMoves(moves, ttMove, killers, history, sideIdx) {
  const len = moves.length;
  if (len <= 1) return moves;
  const scores = new Int32Array(len);
  for (let i = 0; i < len; i++) {
    scores[i] = scoreMove(moves[i], ttMove, killers, history, sideIdx);
  }
  // Insertion sort (fast for typical branching factor 25-40)
  for (let i = 1; i < len; i++) {
    const m = moves[i];
    const s = scores[i];
    let j = i - 1;
    while (j >= 0 && scores[j] < s) {
      moves[j + 1] = moves[j];
      scores[j + 1] = scores[j];
      j--;
    }
    moves[j + 1] = m;
    scores[j + 1] = s;
  }
  return moves;
}

function quiescence(fb, ctx, alpha, beta, ply, qDepth = 6) {
  ctx.nodes++;
  if (ctx.checkTime()) return 0;

  if (ply >= MAX_PLY) {
    return fb.turn * evaluateFastBoard(fb);
  }

  const inCheck = fb.inCheck();
  if (!inCheck) {
    const standPat = fb.turn * evaluateFastBoard(fb);
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;
    if (qDepth <= 0) return alpha;
  }

  const moves = fb.generatePseudoMoves(!inCheck);
  orderMoves(moves, 0, null, ctx.history, fb.turn === 1 ? 0 : 1);

  let legalCount = 0;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (!fb.makeMove(m)) continue;
    legalCount++;
    const score = -quiescence(fb, ctx, -beta, -alpha, ply + 1, qDepth - 1);
    fb.unmakeMove();
    if (ctx.aborted) return 0;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }

  if (inCheck && legalCount === 0) {
    return -MATE_SCORE + ply;
  }
  return alpha;
}

function negamax(fb, ctx, depth, alpha, beta, ply) {
  ctx.pvLen[ply] = ply;
  ctx.nodes++;
  if (ctx.checkTime()) return 0;

  if (ply >= MAX_PLY) {
    return fb.turn * evaluateFastBoard(fb);
  }

  if (ply > 0) {
    if (fb.halfmove >= 100 || fb.isInsufficientMaterial() || fb.isRepetition()) {
      return 0;
    }
  }

  const inCheck = fb.inCheck();
  // Check extension (1 ply max to keep depth bounded)
  const ext = inCheck && ply < depth + 4 ? 1 : 0;
  const effDepth = depth + ext;

  const key = fb.hashKey();
  const origAlpha = alpha;
  const ttEntry = ctx.probeTT(key, ply);
  let ttMove = 0;
  if (ttEntry) {
    ttMove = ttEntry.bestMove;
    if (ply > 1 && ttEntry.depth >= effDepth) {
      if (ttEntry.flag === TT_EXACT) return ttEntry.score;
      if (ttEntry.flag === TT_LOWER && ttEntry.score > alpha) alpha = ttEntry.score;
      else if (ttEntry.flag === TT_UPPER && ttEntry.score < beta) beta = ttEntry.score;
      if (alpha >= beta) return ttEntry.score;
    }
  }

  if (effDepth <= 0) {
    return quiescence(fb, ctx, alpha, beta, ply);
  }

  const moves = fb.generatePseudoMoves(false);
  const sideIdx = fb.turn === 1 ? 0 : 1;
  orderMoves(moves, ttMove, ctx.killers[ply], ctx.history, sideIdx);

  let bestScore = -INF;
  let bestMove = 0;
  let legalCount = 0;

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (!fb.makeMove(m)) continue;
    legalCount++;

    let score;
    if (legalCount === 1) {
      score = -negamax(fb, ctx, effDepth - 1, -beta, -alpha, ply + 1);
    } else {
      // PVS (Principal Variation Search)
      score = -negamax(fb, ctx, effDepth - 1, -alpha - 1, -alpha, ply + 1);
      if (score > alpha && score < beta && !ctx.aborted) {
        score = -negamax(fb, ctx, effDepth - 1, -beta, -alpha, ply + 1);
      }
    }

    fb.unmakeMove();
    if (ctx.aborted) return 0;

    if (score > bestScore) {
      bestScore = score;
      bestMove = m;
      if (score > alpha) {
        alpha = score;
        // Update triangular PV table
        ctx.pvTable[ply][ply] = m;
        for (let next = ply + 1; next < ctx.pvLen[ply + 1]; next++) {
          ctx.pvTable[ply][next] = ctx.pvTable[ply + 1][next];
        }
        ctx.pvLen[ply] = ctx.pvLen[ply + 1];
      }
    }

    if (alpha >= beta) {
      if (!mCap(m) && !mPromo(m)) {
        if (ctx.killers[ply][0] !== m) {
          ctx.killers[ply][1] = ctx.killers[ply][0];
          ctx.killers[ply][0] = m;
        }
        const hIdx = sideIdx * 4096 + mFrom(m) * 64 + mTo(m);
        ctx.history[hIdx] = Math.min(50000, ctx.history[hIdx] + effDepth * effDepth);
      }
      break;
    }
  }

  if (legalCount === 0) {
    if (inCheck) return -MATE_SCORE + ply;
    return 0; // Stalemate
  }

  let flag = TT_EXACT;
  if (bestScore <= origAlpha) flag = TT_UPPER;
  else if (bestScore >= beta) flag = TT_LOWER;
  ctx.storeTT(key, effDepth, bestScore, flag, bestMove, ply);

  return bestScore;
}

function mateFromWhiteScore(whiteScore) {
  if (Math.abs(whiteScore) > MATE_SCORE - 500) {
    const plies = Math.max(0, MATE_SCORE - Math.abs(whiteScore));
    const moves = Math.ceil(plies / 2);
    return whiteScore > 0 ? moves : -moves;
  }
  return null;
}

function buildExcludedSet(chess, excludedMoves) {
  const set = new Set();
  if (!excludedMoves || excludedMoves.length === 0) return set;
  const legal = chess.moves({ verbose: true });
  for (const ex of excludedMoves) {
    if (!ex) continue;
    const raw = typeof ex === 'string' ? ex.trim() : ex.uci || ex.san || `${ex.from}${ex.to}${ex.promotion || ''}`;
    const lower = raw.toLowerCase();
    for (const lm of legal) {
      const uci = `${lm.from}${lm.to}${lm.promotion || ''}`;
      if (lm.san === raw || uci === lower || `${lm.from}${lm.to}` === lower) {
        set.add(uci);
      }
    }
  }
  return set;
}

function convertPvMovesToSan(fen, pvMoves) {
  const chess = new Chess(fen);
  const sanArr = [];
  for (let i = 0; i < pvMoves.length; i++) {
    const m = pvMoves[i];
    if (!m) break;
    const from = sqToAlg(mFrom(m));
    const to = sqToAlg(mTo(m));
    const promo = mPromo(m);
    try {
      const res = chess.move({ from, to, promotion: promo ? TYPE_CHAR[promo] : undefined });
      if (!res) break;
      sanArr.push(res.san);
    } catch {
      break;
    }
  }
  return sanArr;
}

function verboseMoveToResult(m) {
  if (!m) return null;
  const uci = `${m.from}${m.to}${m.promotion || ''}`;
  return {
    from: m.from,
    to: m.to,
    san: m.san,
    promotion: m.promotion || undefined,
    uci,
  };
}

/**
 * Search for the best move from a given FEN.
 * Returns { bestMove, score (White cp), mate (White int|null), depth, nodes, pv (SAN[]) }.
 */
export function searchBestMove(fen, options = {}) {
  const {
    depth = 3,
    timeLimitMs = 1500,
    skillLevel = 10,
    excludedMoves = [],
    shouldCancel = null,
  } = options;

  const targetDepth = Math.max(1, Math.min(8, depth));
  const clampedSkill = Math.max(1, Math.min(10, skillLevel));
  const chess = toChessReadonly(fen);
  const rootFen = chess.fen();
  const isWhite = chess.turn() === 'w';

  if (chess.isGameOver()) {
    const score = chess.isCheckmate() ? (isWhite ? -MATE_SCORE : MATE_SCORE) : 0;
    const mate = chess.isCheckmate() ? 0 : null;
    return { bestMove: null, score, mate, depth: 0, nodes: 0, pv: [] };
  }

  const legalVerbose = chess.moves({ verbose: true });
  const uciToVerbose = new Map();
  for (const lm of legalVerbose) {
    uciToVerbose.set(`${lm.from}${lm.to}${lm.promotion || ''}`, lm);
  }
  const excludedSet = buildExcludedSet(chess, excludedMoves);

  const fb = new FastBoard(rootFen);
  let rootMoves = fb.generateLegalMoves(false).filter((m) => !excludedSet.has(moveToUci(m)));

  if (rootMoves.length === 0) {
    return { bestMove: null, score: 0, mate: null, depth: 0, nodes: 0, pv: [] };
  }

  // Only one legal move: still evaluate its score/PV quickly
  const deadline = timeLimitMs > 0 ? performance.now() + timeLimitMs : 0;
  const ctx = new SearchContext(deadline, shouldCancel);

  let bestMoveInt = rootMoves[0];
  let bestScoreSide = 0; // side-to-move perspective
  let bestPvInts = [rootMoves[0]];
  let completedDepth = 0;
  let lastRootResults = [];

  for (let d = 1; d <= targetDepth; d++) {
    // Search root moves explicitly so we can rank them for skillLevel & preserve ordering
    const iterResults = [];
    let alpha = -INF;
    const beta = INF;
    const sideIdx = fb.turn === 1 ? 0 : 1;

    if (d === 1) {
      orderMoves(rootMoves, 0, null, ctx.history, sideIdx);
    }

    let aborted = false;
    for (let i = 0; i < rootMoves.length; i++) {
      const m = rootMoves[i];
      fb.makeMove(m);
      let score;
      if (clampedSkill < 10 && rootMoves.length > 1) {
        // For weakened play, get full-window score for every root move so selection is accurate
        score = -negamax(fb, ctx, d - 1, -INF, INF, 1);
      } else if (i === 0) {
        score = -negamax(fb, ctx, d - 1, -beta, -alpha, 1);
      } else {
        score = -negamax(fb, ctx, d - 1, -alpha - 1, -alpha, 1);
        if (score > alpha && !ctx.aborted) {
          score = -negamax(fb, ctx, d - 1, -beta, -alpha, 1);
        }
      }
      fb.unmakeMove();

      if (ctx.aborted) {
        aborted = true;
        break;
      }

      const pv = [m];
      for (let p = 1; p < ctx.pvLen[1]; p++) {
        pv.push(ctx.pvTable[1][p]);
      }
      iterResults.push({ move: m, score, pv });
      if (score > alpha) {
        alpha = score;
      }
    }

    if (aborted) {
      // On depth 1 timeout fallback, keep whatever we found so far
      if (completedDepth === 0 && iterResults.length > 0) {
        iterResults.sort((a, b) => b.score - a.score);
        bestMoveInt = iterResults[0].move;
        bestScoreSide = iterResults[0].score;
        bestPvInts = iterResults[0].pv;
        lastRootResults = iterResults;
        completedDepth = 1;
      }
      break;
    }

    iterResults.sort((a, b) => b.score - a.score);
    rootMoves = iterResults.map((r) => r.move);
    lastRootResults = iterResults;
    bestMoveInt = iterResults[0].move;
    bestScoreSide = iterResults[0].score;
    bestPvInts = iterResults[0].pv;
    completedDepth = d;

    // Early exit on forced mate found quickly (unless weakened bot)
    if (clampedSkill >= 10 && Math.abs(bestScoreSide) > MATE_SCORE - 100 && d >= 2) {
      break;
    }
    if (deadline && performance.now() >= deadline) break;
  }

  // Apply skill-level humanization when skillLevel < 10
  if (clampedSkill < 10 && lastRootResults.length > 1) {
    // Temperature & blunder window scale down as skill rises toward 10
    const skillGap = 10 - clampedSkill; // 1..9
    const maxDrop = skillGap * 48; // skill 1 -> up to 432cp drop, skill 9 -> 48cp drop
    const topScore = lastRootResults[0].score;
    const candidates = lastRootResults.filter((r) => topScore - r.score <= maxDrop);
    const pool = candidates.length > 0 ? candidates : lastRootResults.slice(0, Math.min(3, lastRootResults.length));
    const temperature = Math.max(15, skillGap * 32);
    const weights = pool.map((r) => Math.exp((r.score - topScore) / temperature));
    const totalW = weights.reduce((a, b) => a + b, 0);
    let pick = Math.random() * totalW;
    let chosen = pool[0];
    for (let i = 0; i < pool.length; i++) {
      pick -= weights[i];
      if (pick <= 0) {
        chosen = pool[i];
        break;
      }
    }
    bestMoveInt = chosen.move;
    bestScoreSide = chosen.score;
    bestPvInts = chosen.pv;
  }

  const bestUci = moveToUci(bestMoveInt);
  const bestVerbose = uciToVerbose.get(bestUci);
  const whiteScore = isWhite ? bestScoreSide : -bestScoreSide;
  const mate = mateFromWhiteScore(whiteScore);
  const pvSan = convertPvMovesToSan(rootFen, bestPvInts);

  return {
    bestMove: verboseMoveToResult(bestVerbose),
    score: whiteScore,
    mate,
    depth: completedDepth,
    nodes: ctx.nodes,
    pv: pvSan,
  };
}

/**
 * Get the top Multi-PV candidate lines sorted best-for-side-to-move first.
 * Returns [{ rank, move, uci, san, from, to, promotion, score, mate, winProb, pv, depth }].
 */
export function getTopLines(fen, options = {}) {
  const {
    multiPv = 3,
    depth = 3,
    timeLimitMs = 1500,
    shouldCancel = null,
  } = options;

  const targetDepth = Math.max(1, Math.min(7, depth));
  const chess = toChessReadonly(fen);
  const rootFen = chess.fen();
  const isWhite = chess.turn() === 'w';

  if (chess.isGameOver()) return [];

  const legalVerbose = chess.moves({ verbose: true });
  const uciToVerbose = new Map();
  for (const lm of legalVerbose) {
    uciToVerbose.set(`${lm.from}${lm.to}${lm.promotion || ''}`, lm);
  }

  const fb = new FastBoard(rootFen);
  let rootMoves = fb.generateLegalMoves(false);
  if (rootMoves.length === 0) return [];

  const wanted = Math.max(1, Math.min(multiPv, rootMoves.length));
  const deadline = timeLimitMs > 0 ? performance.now() + timeLimitMs : 0;
  const ctx = new SearchContext(deadline, shouldCancel);

  let bestLines = [];
  let completedDepth = 0;

  for (let d = 1; d <= targetDepth; d++) {
    const iterLines = [];
    let aborted = false;

    for (let i = 0; i < rootMoves.length; i++) {
      const m = rootMoves[i];
      fb.makeMove(m);
      const score = -negamax(fb, ctx, d - 1, -INF, INF, 1);
      fb.unmakeMove();

      if (ctx.aborted) {
        aborted = true;
        break;
      }

      const pv = [m];
      for (let p = 1; p < ctx.pvLen[1]; p++) {
        pv.push(ctx.pvTable[1][p]);
      }
      iterLines.push({ move: m, score, pv });
    }

    if (aborted) {
      if (completedDepth === 0 && iterLines.length > 0) {
        iterLines.sort((a, b) => b.score - a.score);
        bestLines = iterLines.slice(0, wanted);
        completedDepth = 1;
      }
      break;
    }

    iterLines.sort((a, b) => b.score - a.score);
    rootMoves = iterLines.map((l) => l.move);
    bestLines = iterLines.slice(0, wanted);
    completedDepth = d;

    if (deadline && performance.now() >= deadline) break;
  }

  return bestLines.map((line, idx) => {
    const uci = moveToUci(line.move);
    const v = uciToVerbose.get(uci);
    const moveObj = verboseMoveToResult(v);
    const whiteScore = isWhite ? line.score : -line.score;
    const mate = mateFromWhiteScore(whiteScore);
    const winProb = scoreToWinProb(whiteScore, mate);
    const pv = convertPvMovesToSan(rootFen, line.pv);

    return {
      rank: idx + 1,
      move: moveObj,
      uci: moveObj.uci,
      san: moveObj.san,
      from: moveObj.from,
      to: moveObj.to,
      promotion: moveObj.promotion,
      score: whiteScore,
      mate,
      winProb,
      pv,
      depth: completedDepth,
    };
  });
}

/**
 * Evaluate a specific legal move quickly from `fen`.
 */
export function getMoveEval(fen, moveInput, depth = 2) {
  const chess = toChessReadonly(fen);
  let played = null;
  try {
    if (typeof moveInput === 'string') {
      const trimmed = moveInput.trim();
      if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(trimmed)) {
        played = chess.move({
          from: trimmed.slice(0, 2).toLowerCase(),
          to: trimmed.slice(2, 4).toLowerCase(),
          promotion: trimmed[4] ? trimmed[4].toLowerCase() : undefined,
        });
      } else {
        played = chess.move(trimmed);
      }
    } else if (moveInput && typeof moveInput === 'object') {
      played = chess.move({
        from: moveInput.from,
        to: moveInput.to,
        promotion: moveInput.promotion || undefined,
      });
    }
  } catch {
    return null;
  }
  if (!played) return null;

  const fenAfter = chess.fen();
  const moveObj = verboseMoveToResult(played);

  if (chess.isCheckmate()) {
    // Side that just moved delivered checkmate
    const whiteWon = played.color === 'w';
    const score = whiteWon ? MATE_SCORE - 1 : -(MATE_SCORE - 1);
    const mate = whiteWon ? 1 : -1;
    return {
      move: moveObj,
      score,
      mate,
      winProb: whiteWon ? 100 : 0,
      pv: [moveObj.san],
      depth: 0,
      fenAfter,
    };
  }
  if (chess.isDraw()) {
    return {
      move: moveObj,
      score: 0,
      mate: null,
      winProb: 50,
      pv: [moveObj.san],
      depth: 0,
      fenAfter,
    };
  }

  const replyDepth = Math.max(1, depth);
  const reply = searchBestMove(fenAfter, { depth: replyDepth, timeLimitMs: 800, skillLevel: 10 });
  const winProb = scoreToWinProb(reply.score, reply.mate);

  return {
    move: moveObj,
    score: reply.score,
    mate: reply.mate,
    winProb,
    pv: [moveObj.san, ...(reply.pv || [])],
    depth: reply.depth,
    fenAfter,
  };
}

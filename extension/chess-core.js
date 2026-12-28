import { Chess, DEFAULT_POSITION } from './vendor/chess.js';

export function position(fen = DEFAULT_POSITION) {
  if (typeof fen !== 'string' || fen.length > 120 || !/^[prnbqkPRNBQK1-8/]+ [wb] (?:-|K?Q?k?q?) (?:-|[a-h][36])(?: \d{1,4} [1-9]\d{0,4})?$/.test(fen)) {
    throw Error('Некорректная запись позиции.');
  }
  const game = new Chess(fen);
  const pieces = game.board().flat().filter(Boolean);
  for (const color of ['w', 'b']) {
    const side = pieces.filter(p => p.color === color);
    const king = side.find(p => p.type === 'k');
    if (side.length > 16 || side.filter(p => p.type === 'p').length > 8 ||
        (color !== game.turn() && game.isAttacked(king.square, game.turn()))) {
      throw Error('Проверьте расположение фигур и очередь хода.');
    }
    const rank = color === 'w' ? '1' : '8';
    const rights = game.getCastlingRights(color);
    for (const [right, file] of [['k','h'], ['q','a']]) {
      const rook = game.get(file + rank);
      if (rights[right] && (king.square !== 'e' + rank || rook?.type !== 'r' || rook.color !== color)) {
        throw Error('Проверьте права на рокировку.');
      }
    }
  }
  return game;
}

export function replay(moves, start = 'startpos') {
  const game = position(start === 'startpos' ? DEFAULT_POSITION : start);
  for (const m of moves) game.move(m);
  return game;
}

function atPly(game) {
  return (game.moveNumber() - 1) * 2 + Number(game.turn() === 'b');
}

// The board is authoritative. History is useful for special rights, but isn't
// required to open a position. Never attach a FEN from a different ply.
export function matchBoard(state, previous, played) {
  if (!['game','analysis'].includes(state.kind) || !state.pieces) return null;
  const ply = Number.isSafeInteger(state.ply) && state.ply >= 0 ? state.ply : undefined;
  const matches = g => g.fen().split(' ')[0] === state.pieces && (ply == null || atPly(g) === ply);
  for (const fen of [state.fen, state.initialFen]) {
    if (typeof fen !== 'string' || fen.split(' ')[0] !== state.pieces) continue;
    try {
      const game = position(fen);
      if (matches(game)) return game;
    } catch { /* Ignore incomplete snapshots. */ }
  }
  if (previous && !previous.approximate) {
    const next = game => {
      if (ply != null && ply !== atPly(game)+1) return;
      const move = game.moves({verbose:true}).find(m=>m.after.split(' ')[0] === state.pieces);
      if (move) return position(move.after);
    };
    const direct = next(previous);
    if (direct) return direct;
    // Both clicks and the opponent's reply can occur between two polls.
    // Accept the predicted continuation only if a legal reply matches exactly.
    if (played && (ply == null || ply === atPly(previous)+2)) {
      try {
        const reply = next(replay([played],previous.fen()));
        if (reply) return reply;
      } catch { /* The site may have rejected or changed the move. */ }
    }
  }
  const {moves, initialMoves, startFen, offset = 0} = state;
  let startPly = 0;
  if (startFen) {
    try { startPly = atPly(position(startFen)); } catch { /* Try the ordinary score sheet. */ }
  }
  const lines = [];
  if (moves?.length) {
    if (startFen && (!offset || offset === startPly)) lines.push([moves,startFen,startPly]);
    else if (!offset) lines.push([moves,undefined,0]);
    // A partial score sheet can continue a known opening or a puzzle PGN.
    const prefix = offset ? offset-startPly : state.puzzle ? initialMoves?.length : 0;
    if (prefix > 0 && initialMoves?.length >= prefix) {
      lines.push([initialMoves.slice(0,prefix).concat(moves),startFen,startPly]);
    }
  }
  if (initialMoves?.length) lines.push([initialMoves,startFen,startPly]);
  for (const [line,fen,base] of lines) {
    const count = ply == null ? line.length : ply-base;
    if (count < 0 || count > line.length) continue;
    try {
      const game = replay(line.slice(0,count),fen);
      if (matches(game)) return position(game.fen());
    } catch { /* Ignore notation that doesn't describe this position. */ }
  }
  if (startFen && !moves?.length && !initialMoves?.length) {
    try {
      const start = position(startFen);
      if (matches(start)) return start;
    } catch { /* Ignore an invalid starting position. */ }
  }
  if (ply == null || ply === 0 || ply === 1) {
    const start = position();
    if (matches(start)) return start;
    if (ply !== 0) for (const move of start.moves({verbose:true})) {
      if (move.after.split(' ')[0] === state.pieces) return position(move.after);
    }
  }
  const turn = ply != null ? (ply % 2 ? 'b' : 'w') :
    ['w','b'].includes(state.turn) ? state.turn :
    state.yourTurn === true ? state.color : state.yourTurn === false ? (state.color === 'w' ? 'b' : 'w') : undefined;
  if (!turn || ply === 0) return null;
  // Without a score sheet or exact FEN, castling and en passant cannot be
  // deduced from piece placement alone. Exclude both rather than invent rights.
  try {
    const game = position(state.pieces+' '+turn+' - - 0 '+(Math.floor((ply ?? 0)/2)+1));
    game.approximate = true;
    return game;
  } catch { return null; }
}

// Stockfish already provides coordinates. Let chess.js validate the move
// directly without first parsing it as algebraic notation.
function playUci(game, move) {
  return game.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});
}

export function moveInfo(game, uci, pv = []) {
  const copy = new Chess(game.fen());
  const best = playUci(copy,uci);
  const line = [best.san];
  if (pv[0] === uci) for (const move of pv.slice(1,6)) {
    try { line.push(playUci(copy,move).san); } catch { break; }
  }
  return {uci, san:best.san, from:best.from, to:best.to, line:line.join('  ')};
}

export function scoreText(score, turn) {
  if (!score) return '—';
  const n = score.value * (turn === 'w' ? 1 : -1);
  if (score.unit === 'mate') return (n < 0 ? '−' : '') + 'M' + Math.abs(n);
  return (n > 0 ? '+' : '') + (n / 100).toFixed(2).replace('.', ',');
}

import { Chess, DEFAULT_POSITION } from './vendor/chess.js';

export function verifyGame(game, id) {
  if (game?.id !== id || !/^[a-zA-Z0-9]{8}$/.test(id)) throw Error('Не удалось подтвердить номер партии.');
  if (game.variant !== 'standard') throw Error('Поддерживаются только классические правила шахмат.');
  if (game.status !== 'started') throw Error('Для разбора позиции откройте доску анализа.');
  const ai = ['white', 'black'].filter(color => {
    const p = game.players?.[color];
    return !p?.user && Number.isInteger(p?.aiLevel) && p.aiLevel >= 1 && p.aiLevel <= 8;
  });
  if (ai.length !== 1) throw Error('Подсказки отключены. Соперник должен быть встроенным компьютером Lichess.');
  return { id, color: ai[0] === 'white' ? 'b' : 'w', moves: game.moves?.split(/\s+/).filter(Boolean) || [], fen:game.fen };
}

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

// The public export may omit recent moves. Never suggest a move for a stale position.
export function matchBoard(state, verified, previous) {
  if (state.kind !== 'ai' || state.id !== verified?.id || !state.pieces) return null;
  const matches = g => g.fen().split(' ')[0] === state.pieces;
  for (const moves of [state.moves, verified.moves].filter(m => m?.length)) {
    try {
      const game = replay(moves);
      if (matches(game)) return game;
    } catch { /* The website may still be updating its notation. */ }
  }
  let initial = position();
  if (verified.fen) {
    try { initial = position(verified.fen); } catch { /* use the standard starting position */ }
  }
  for (const source of previous ? [previous, initial] : [initial]) {
    const game = new Chess(source.fen());
    if (matches(game)) return game;
    for (const move of game.moves({verbose:true})) {
      if (move.after.split(' ')[0] === state.pieces) {
        game.move(move);
        return game;
      }
    }
  }
  return null;
}

export function moveInfo(game, uci, pv = []) {
  const copy = new Chess(game.fen());
  const best = copy.move(uci);
  const line = [best.san];
  if (pv[0] === uci) for (const move of pv.slice(1,6)) {
    try { line.push(copy.move(move).san); } catch { break; }
  }
  return {uci, san:best.san, from:best.from, to:best.to, line:line.join('  ')};
}

export function scoreText(score, turn) {
  if (!score) return '—';
  const n = score.value * (turn === 'w' ? 1 : -1);
  if (score.unit === 'mate') return (n < 0 ? '−' : '') + 'M' + Math.abs(n);
  return (n > 0 ? '+' : '') + (n / 100).toFixed(2).replace('.', ',');
}

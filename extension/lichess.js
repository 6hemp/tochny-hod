// Board-specific state and selectors for Lichess (Chessground).
globalThis.tochnyAdapter = (() => {
  let id, board, cachedInit, cachedGame;
  const roles = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
  // The page can contain private player IDs. Only read the board, side and moves.
  function localGame() {
    try {
      const el = document.getElementById('page-init-data');
      if (cachedInit === el && cachedGame?.id === id) return cachedGame;
      const init = JSON.parse(el?.textContent || 'null');
      const data = [init?.data, init?.round?.data, init?.round, init?.opts?.data, init].find(x => x?.game?.id === id);
      if (!data) return;
      const steps = Array.isArray(data.steps) ? data.steps : [];
      cachedInit = el;
      return cachedGame = {
        id, color:data.player?.color, spectator:!!data.player?.spectator,
        variant:data.game.variant?.key || data.game.variant,
        initialMoves:steps.map(s => s.uci).filter(Boolean), initialFen:data.game.fen,
        positions:Object.fromEntries(steps.filter(s => Number.isInteger(s.ply) && s.fen).map(s => [s.ply,s.fen]))
      };
    } catch { return; }
  }

  const figurines = '♔♕♖♗♘♙♚♛♜♝♞♟';
  function notation(node) {
    let san = node.textContent.replace(/[♔-♟]/g, c => 'KQRBNPKQRBNP'[figurines.indexOf(c)])
      .replace(/[\s\u200b\u200e\u200f\ufe0f]/g,'').replace(/½\??$/,'')
      .replace(/0/g,'O').replace(/^[P]/,'').replace(/[!?]+$/,'');
    const symbol = node.querySelector('[data-symbol]')?.dataset.symbol;
    if (symbol && /^[KQRBN]$/.test(symbol) && !san.startsWith(symbol)) san = symbol + san;
    return /^(?:[KQRBN]?[a-h1-8]{0,2}x?[a-h][1-8](?:=?[QRBN])?|O-O(?:-O)?)[+#]?$/.test(san) ? san : '';
  }

  function historyState(root) {
    // The analysis link identifies the displayed ply, even if notation is hidden.
    const link = root.querySelector('a[href*="/'+id+'/"][href*="/analysis#"]');
    const hashPly = /^#\d+$/.test(link?.hash) ? Number(link.hash.slice(1)) : undefined;
    const buttons = Array.from(root.querySelectorAll('button.repeatable[data-ply]'));
    const next = buttons[2];
    const nextPly = Number(next?.dataset.ply);
    const prevPly = Number(buttons[1]?.dataset.ply);
    const navPly = Number.isInteger(nextPly) ? nextPly - 1 : Number.isInteger(prevPly) ? prevPly + 1 : undefined;
    // Lichess changes the custom element names. Detect the repeated move-number,
    // white SAN, black SAN structure as well as known versions of its score sheet.
    let list = root.querySelector('dv2x, l4x, .moves, .move-list');
    if (!list) {
      for (const el of root.querySelectorAll('*')) {
        if (el.childElementCount < 2 || !/^\d+\.?$/.test(el.firstElementChild.textContent.trim())) continue;
        if (notation(el.children[1])) { list = el; break; }
      }
    }
    const nodes = list ? Array.from(list.children) : Array.from(root.querySelectorAll('aux8, kwdb, move, .move'));
    const moves = [];
    let marked, offset = 0;
    for (const node of nodes) {
      if (node.matches('.result-wrap, .result')) continue;
      const text = node.textContent.trim();
      if (!moves.length && /^\d+\.?$/.test(text)) offset = 2 * (parseInt(text,10)-1);
      if (!moves.length && text === '…') offset++;
      const san = notation(node);
      if (!san) continue;
      moves.push(san);
      if (node.matches('.active, .bfCf, [aria-current="true"]')) marked = offset + moves.length;
    }
    const total = moves.length ? offset + moves.length : undefined;
    const ply = hashPly ?? navPly ?? marked ?? total;
    const reviewing = (next && !next.disabled && Number.isInteger(nextPly)) || (total != null && ply < total);
    return {ply, reviewing:!!reviewing, moves:offset ? [] : moves.slice(0,ply)};
  }

  function placement(board, flipped) {
    const rect = board.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const squares = Array(64).fill('1');
    for (const piece of board.querySelectorAll('piece:not(.ghost):not(.fading)')) {
      const role = Object.keys(roles).find(key => piece.classList.contains(key));
      const box = piece.getBoundingClientRect();
      if (!role || !box.width || piece.matches('.dragging,.anim')) return null;
      const x = (box.left - rect.left) * 8 / rect.width;
      const y = (box.top - rect.top) * 8 / rect.height;
      if ([x,y].some(n => n < -.1 || n > 7.1 || Math.abs(n - Math.round(n)) > .1)) return null;
      const index = Math.round(x) + 8 * Math.round(y);
      const i = flipped ? 63 - index : index;
      if (squares[i] !== '1') return null;
      squares[i] = piece.classList.contains('white') ? roles[role].toUpperCase() : roles[role];
    }
    if (!squares.includes('k') || !squares.includes('K')) return null;
    return squares.join('').match(/.{8}/g).join('/').replace(/1+/g, run => run.length);
  }

  function snapshot() {
    if (document.hidden) return { kind: 'hidden' };
    const page = chessPage(location.href);
    if (page?.site !== 'lichess') return {kind:'missing'};
    const analysis = page.mode === 'analysis';
    id = page.id;
    const root = document.querySelector(analysis ? '.analyse, .analyse__board' : '.round__app, main.round, main[class*="round--"]') || document.querySelector('main');
    board = root?.querySelector('.main-board cg-board, .analyse__board cg-board') || root?.querySelector('cg-board');
    if (!board) return { kind: 'missing' };
    const flipped = !!board.closest('.orientation-black');
    if (analysis) {
      const fen = Array.from(document.querySelectorAll('.analyse__underboard input, .analyse__fen input, input.copyable, input[aria-label="FEN"]'))
        .map(el => el.value.trim()).find(v => /^[prnbqkPRNBQK1-8/]+ [wb] /.test(v));
      return { kind: 'analysis', fen, flipped };
    }
    const local = localGame();
    if (local?.variant && !['standard','fromPosition'].includes(local.variant)) return {kind:'variant'};
    if (root.querySelector('.result-wrap, .rcontrols .result, .rstatus .result')) return { kind: 'over' };
    const history = historyState(root);
    const pov = document.querySelector('a[href*="/'+id+'/black/analysis"], a[href*="/'+id+'/white/analysis"]');
    const color = local?.color === 'black' ? 'b' : local?.color === 'white' ? 'w' :
      (pov ? pov.pathname.endsWith('/black/analysis') : flipped) ? 'b' : 'w';
    const turnText = document.title;
    const yourTurn = history.ply != null ? undefined : /ваш ход|your turn/i.test(turnText) ? true :
      /ход соперника|waiting for opponent|opponent.s turn/i.test(turnText) ? false : undefined;
    return {kind:'game', id, color, flipped, pieces:placement(board,flipped), ...history,
      reviewing:history.reviewing || !!local?.spectator, initialFen:local?.initialFen, initialMoves:local?.initialMoves,
      fen:local?.positions?.[history.ply], yourTurn};
  }


  return {
    snapshot, get board() { return board; },
    busy: () => Array.from(board.querySelectorAll('square.selected, piece.dragging'))
      .some(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible'),
    menu: () => document.querySelector('#promotion-choice'),
    choice(menu, job) {
      const role = Object.keys(roles).find(role => roles[role] === job.uci[4]);
      return role && menu.querySelector('piece.'+role)?.closest('square');
    }
  };
})();

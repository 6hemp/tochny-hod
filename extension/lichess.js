// Board-specific state and selectors for Lichess (Chessground).
globalThis.tochnyAdapter = (() => {
  let id, board, cachedInit, cachedGame, boardNumber = 0;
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
        initialMoves:steps.map(s => s.san || s.uci).filter(Boolean), initialFen:data.game.fen,
        startFen:(!steps[0]?.uci && !steps[0]?.san ? steps[0]?.fen : undefined) || data.game.initialFen,
        positions:Object.fromEntries(steps.filter(s => Number.isInteger(s.ply) && s.fen).map(s => [s.ply,s.fen]))
      };
    } catch { return; }
  }

  const figurines = '♔♕♖♗♘♙♚♛♜♝♞♟';
  function notation(node) {
    let san = node.textContent.replace(/[♔-♟]/g, c => 'KQRBNPKQRBNP'[figurines.indexOf(c)])
      .replace(/[\s\u200b\u200e\u200f\ufe0f]/g,'').replace(/½\??$/,'')
      .replace(/^\d+(?:\.+|…)/,'').replace(/0/g,'O').replace(/^[P]/,'').replace(/[!?⁇⁈⁉‼]+$/,'');
    const symbol = node.dataset?.symbol || node.querySelector('[data-symbol]')?.dataset.symbol;
    if (symbol && /^[KQRBN]$/.test(symbol) && !san.startsWith(symbol)) san = symbol + san;
    return /^(?:[KQRBN]?[a-h1-8]{0,2}x?[a-h][1-8](?:=?[QRBN])?|O-O(?:-O)?)[+#]?$/.test(san) ? san : '';
  }

  function historyState(root,analysis=false) {
    // The analysis link identifies the displayed ply, even if notation is hidden.
    const link = !analysis && root.querySelector('a[href*="/'+id+'/"][href*="/analysis#"]');
    const hashPly = /^#\d+$/.test(link?.hash) ? Number(link.hash.slice(1)) : undefined;
    const buttons = analysis ? [] : Array.from(root.querySelectorAll('button.repeatable[data-ply]'));
    const next = buttons[2];
    const nextPly = Number(next?.dataset.ply);
    const prevPly = Number(buttons[1]?.dataset.ply);
    const navPly = Number.isInteger(nextPly) ? nextPly - 1 : Number.isInteger(prevPly) ? prevPly + 1 : undefined;
    // Lichess changes the custom element names. Detect the repeated move-number,
    // white SAN, black SAN structure as well as known versions of its score sheet.
    let list = analysis ? root.querySelector('.areplay, .analyse__moves, .puzzle__moves, .tview2') :
      root.querySelector('dv2x, l4x, .moves, .move-list');
    if (!list && !analysis) {
      for (const el of root.querySelectorAll('*')) {
        if (el.childElementCount < 2 || !/^\d+\.?$/.test(el.firstElementChild.textContent.trim())) continue;
        if (notation(el.children[1])) { list = el; break; }
      }
    }
    const candidates = (list || root).querySelectorAll('aux8, kwdb, move, .move, [data-san]');
    const nodes = candidates.length && (analysis || !list?.children?.length) ? candidates : list?.children ?? [];
    const moves = [];
    let marked, offset = 0;
    for (const node of nodes) {
      if (node.matches('.result-wrap, .result') || node.closest?.('comment, .comment, .variation, variation')) continue;
      const text = node.textContent.trim();
      if (!moves.length && /^\d+\.?$/.test(text)) offset = 2 * (parseInt(text,10)-1);
      if (!moves.length && text === '…') offset++;
      const san = node.dataset?.san || notation(node);
      if (!san) continue;
      moves.push(san);
      if (node.matches('.active, .bfCf, [aria-current="true"]') || node.querySelector('[aria-current="true"]')) marked = offset + moves.length;
    }
    const total = moves.length ? offset + moves.length : undefined;
    const ply = hashPly ?? navPly ?? marked ?? total;
    const reviewing = (next && !next.disabled && Number.isInteger(nextPly)) || (total != null && ply < total);
    return {ply, reviewing:!!reviewing, moves:moves.slice(0,ply == null ? moves.length : Math.max(0,ply-offset)),offset};
  }

  function cellIndex(box, rect, flipped) {
    const x = (box.left - rect.left) * 8 / rect.width;
    const y = (box.top - rect.top) * 8 / rect.height;
    if ([x,y].some(n => n < -.1 || n > 7.1 || Math.abs(n - Math.round(n)) > .1)) return -1;
    const index = Math.round(x) + 8 * Math.round(y);
    return flipped ? 63 - index : index;
  }

  function placement(board, flipped) {
    const rect = board.getBoundingClientRect();
    const nodes = board.querySelectorAll('piece:not(.ghost):not(.fading)');
    if (!nodes.length) return undefined;
    if (!rect.width || !rect.height) return null;
    const squares = Array(64).fill('1');
    for (const piece of nodes) {
      const role = Object.keys(roles).find(key => piece.classList.contains(key));
      const box = piece.getBoundingClientRect();
      if (!role || !box.width || piece.matches('.dragging,.anim')) return null;
      const i = cellIndex(box,rect,flipped);
      if (i < 0 || squares[i] !== '1') return null;
      squares[i] = piece.classList.contains('white') ? roles[role].toUpperCase() : roles[role];
    }
    if (!squares.includes('k') || !squares.includes('K')) return null;
    return squares.join('').match(/.{8}/g).join('/').replace(/1+/g, run => run.length);
  }

  function findBoard() {
    let best, area = 0;
    for (const el of document.querySelectorAll('cg-board')) {
      if (el.closest('.mini-game, .mini-board, .mini-board--init, .cg-wrap.mini')) continue;
      const rect = el.getBoundingClientRect();
      const size = rect.width * rect.height;
      if (size > area && getComputedStyle(el).visibility !== 'hidden') {
        best = el;
        area = size;
      }
    }
    return best;
  }

  function lastMoveTurn(pieces, flipped) {
    const layout = cells(pieces);
    const rect = board.getBoundingClientRect();
    for (const square of board.querySelectorAll('square.last-move')) {
      const piece = layout[cellIndex(square.getBoundingClientRect(),rect,flipped)];
      if (piece && piece !== '1') return piece === piece.toUpperCase() ? 'b' : 'w';
    }
  }

  // Only the moves leading to the task are needed. Never use the puzzle solution.
  let puzzleInit, puzzleMoves;
  function puzzleHistory() {
    const el = document.getElementById('page-init-data');
    if (el === puzzleInit) return puzzleMoves;
    puzzleInit = el;
    puzzleMoves = undefined;
    try {
      const init = JSON.parse(el?.textContent || 'null');
      const pgn = (init?.data ?? init)?.game?.pgn;
      if (typeof pgn === 'string' && pgn.length < 8192) {
        puzzleMoves = pgn.replace(/\d+\.+/g,' ').trim().split(/\s+/).filter(Boolean);
      }
    } catch { /* The piece layout and turn marker are sufficient for a fallback. */ }
    return puzzleMoves;
  }

  function analysisState(page,root,flipped,metadata) {
    const puzzle = page.mode === 'puzzle' || !!board.closest('.puzzle__board, main.puzzle');
    const editor = !!board.closest('main.editor, .board-editor') || /^lichess\/editor(?:\/|$)/.test(page.id);
    const variant = metadata?.variant;
    if (variant && !['standard','fromPosition'].includes(variant)) return {kind:'variant'};
    const pieces = placement(board,flipped);
    const freeMoves = !editor;
    const base = {id:page.id+'#'+boardNumber, kind:'analysis',flipped,freeMoves,puzzle};
    if (pieces === null) return {...base,pieces:null};
    const valid = value => typeof value === 'string' && value.length <= 120 &&
      /^[prnbqkPRNBQK1-8/]+ [wb] (?:-|K?Q?k?q?) (?:-|[a-h][36])(?: \d{1,4} [1-9]\d{0,4})?$/.test(value);
    const fields = document.querySelectorAll('.analyse__underboard input, .analyse__fen input, .editor__underboard input, input.copyable, input[aria-label="FEN"], input[name="fen"], textarea[name="fen"]');
    let urlFen;
    try {
      const path = page.id.match(/^lichess\/(?:analysis|editor)\/(?:standard\/)?(.+)$/)?.[1];
      if (path) urlFen = decodeURIComponent(path).replaceAll('_',' ');
    } catch { /* Ignore malformed custom-position URLs. */ }
    const fen = [metadata?.fen,board.closest('[data-fen]')?.dataset.fen,...Array.from(fields,el=>el.value.trim()),urlFen]
      .find(value=>valid(value) && (!pieces || value.startsWith(pieces+' ')));
    if (!pieces) return {...base,fen,freeMoves:false};
    if (valid(metadata?.fen) && !fen) return {...base,pieces:null};
    if (fen) return {...base,pieces,fen};

    const marker = root.querySelector('.puzzle__feedback .king, .puzzle__feedback .no-square piece');
    const pov = marker?.classList.contains('black') ? 'b' : marker?.classList.contains('white') ? 'w' : undefined;
    const active = root.querySelector('.areplay .active, .analyse__moves .active, .puzzle__moves .active');
    const turn = lastMoveTurn(pieces,flipped) ||
      (active?.matches('.white') ? 'b' : active?.matches('.black') ? 'w' : undefined) ||
      pov || (puzzle ? (flipped ? 'b' : 'w') : undefined);
    const history = historyState(root,true);
    return {...base,pieces,turn,moves:history.moves,offset:history.offset,
      initialMoves:puzzle ? puzzleHistory() : metadata?.moves,startFen:metadata?.startFen};
  }

  function snapshot(metadata) {
    if (document.hidden) return { kind: 'hidden' };
    const page = chessPage(location.href);
    if (page?.site !== 'lichess') return {kind:'missing'};
    id = page.id;
    const current = findBoard();
    if (current !== board) boardNumber++;
    board = current;
    if (!board) return { kind: 'missing' };
    const root = board.closest('main, .round__app') || document.querySelector('main') || document;
    const flipped = !!board.closest('.orientation-black');
    // An analysis node can coexist with a round. A FEN alone must never
    // enable playing both colours on the live board.
    if (page.mode !== 'game' || board.closest('.analyse, .analyse__board, .puzzle__board')) {
      return analysisState(page,root,flipped,metadata);
    }
    const local = localGame();
    if (local?.variant && !['standard','fromPosition'].includes(local.variant)) return {kind:'variant'};
    if (root.querySelector('.result-wrap, .rcontrols .result, .rstatus .result')) return { kind: 'over' };
    const history = historyState(root);
    const pov = document.querySelector('a[href*="/'+id+'/black/analysis"], a[href*="/'+id+'/white/analysis"]');
    const color = local?.color === 'black' ? 'b' : local?.color === 'white' ? 'w' :
      (pov ? pov.pathname.endsWith('/black/analysis') : flipped) ? 'b' : 'w';
    const turnText = document.title;
    const yourTurn = /ход соперника|waiting for opponent|opponent.s turn|tour de l.adversaire/i.test(turnText) ? false :
      /ваш ход|your turn|à vous de jouer|votre tour/i.test(turnText) ? true : undefined;
    const pieces = placement(board,flipped);
    const turn = pieces ? lastMoveTurn(pieces,flipped) : undefined;
    return {kind:'game', id, color, flipped, pieces, turn, ...history,
      reviewing:history.reviewing || !!local?.spectator, initialFen:local?.initialFen, initialMoves:local?.initialMoves,
      startFen:local?.startFen,
      fen:local?.positions?.[history.ply], yourTurn};
  }

  function squares(selector) {
    return Array.from(board.querySelectorAll(selector)).filter(el => {
      const box = el.getBoundingClientRect();
      return box.width && box.height;
    });
  }
  let submitted;
  const cells = pieces => pieces.replaceAll('/','').replace(/[1-8]/g,n=>'1'.repeat(Number(n)));
  const index = square => (8-Number(square[1]))*8 + square.charCodeAt(0)-97;
  function waitingForReply(state) {
    if (!submitted || submitted.id !== state.id || submitted.pieces === state.pieces) return false;
    // A capture can remove an opposing piece, but only a real reply can put
    // one on a new square. This also covers a reply between two snapshots.
    const before = submitted.layout;
    const now = cells(state.pieces);
    const enemy = submitted.color === 'w' ? /[a-z]/ : /[A-Z]/;
    for (let i=0;i<64;i++) if (enemy.test(now[i]) && now[i] !== before[i]) return false;
    // dxc6 bxc6 can leave a black pawn on c6 in both snapshots. The original
    // pawn was captured, and a different enemy piece left its source square.
    const {from,to} = submitted;
    if (now[from] === '1' && enemy.test(now[to]) && now[to] === before[to]) {
      for (let i=0;i<64;i++) if (enemy.test(before[i]) && now[i] === '1') return false;
    }
    return true;
  }
  function canPlay(state) {
    if (squares('square.current-premove, square.premove-dest').length) return false;
    if (state.kind !== 'game') return true;
    if (!state.pieces || state.reviewing || state.yourTurn === false || waitingForReply(state)) return false;
    const side = state.color;
    const byPly = state.ply == null ? undefined : state.ply % 2 ? 'b' : 'w';
    const fenTurn = state.fen?.startsWith(state.pieces+' ') ? state.fen.split(' ')[1] : undefined;
    const signals = [byPly,state.turn,fenTurn].filter(Boolean);
    if (signals.some(turn=>turn !== side)) return false;
    // In a transition the title, clock and notation can change separately.
    const root = board.closest('main, .round__app') || document;
    if (root.querySelector('.rclock-top.running, .rclock-top .time.running')) return false;
    return !!(signals.length || state.yourTurn || root.querySelector('.rclock-bottom.running'));
  }
  function legalDestination(state,uci) {
    if (!canPlay(state)) return false;
    if (state.kind !== 'game') return uci.slice(2,4);
    // Only the normal movable destinations come from the current legal
    // move list. A premove marker or an unrendered list cannot authorize input.
    const rect = board.getBoundingClientRect();
    const contains = (selector,square) => squares(selector).some(el=>
      cellIndex(el.getBoundingClientRect(),rect,state.flipped) === index(square));
    if (!contains('square.selected',uci)) return false;
    const to = uci.slice(2,4);
    if (contains('square.move-dest',to)) return to;
    // Some Chessground configurations mark the rook for standard castling.
    if (/^e([18])[cg]\1$/.test(uci) && /[Kk]/.test(cells(state.pieces)[index(uci)])) {
      const rook = (to[0] === 'g' ? 'h' : 'a') + to[1];
      if (contains('square.move-dest',rook)) return rook;
    }
    return false;
  }

  return {
    snapshot, canPlay, legalDestination, get board() { return board; },
    submitted(state,uci) {
      if (state.kind === 'game') {
        submitted = {id:state.id,color:state.color,pieces:state.pieces,layout:cells(state.pieces),
          from:index(uci),to:index(uci.slice(2))};
      }
    },
    busy: () => Array.from(board.querySelectorAll('square.selected, piece.dragging'))
      .some(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible'),
    menu: () => document.querySelector('#promotion-choice'),
    choice(menu, job) {
      const role = Object.keys(roles).find(role => roles[role] === job.uci[4]);
      return role && menu.querySelector('piece.'+role)?.closest('square');
    }
  };
})();

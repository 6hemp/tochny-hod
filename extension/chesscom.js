// Chess.com keeps file/rank in square-11 .. square-88 even on a flipped board.
globalThis.tochnyAdapter = (() => {
  let board, boardNumber = 0;
  function visible(el) {
    if (!el.getClientRects().length) return false;
    const style = getComputedStyle(el);
    return style.visibility === 'visible' && style.opacity !== '0';
  }
  const menu = () => [...document.querySelectorAll('.promotion-window')].find(visible);
  function placement() {
    const cells = Array(64).fill('1');
    const selector = '.piece:not(.ghost):not(.captured)';
    let pieces = board.querySelectorAll(selector);
    if (!pieces.length && board.shadowRoot) pieces = board.shadowRoot.querySelectorAll(selector);
    if (!pieces.length) return undefined;
    for (const piece of pieces) {
      if (piece.closest('.promotion-window')) continue;
      if (piece.matches('.dragging, .animating')) return null;
      const square = [...piece.classList].find(name => /^square-[1-8][1-8]$/.test(name));
      const code = [...piece.classList].find(name => /^[wb][prnbqk]$/.test(name));
      if (!square || !code) return null;
      const index = (8 - Number(square[8])) * 8 + Number(square[7]) - 1;
      if (cells[index] !== '1') return null;
      cells[index] = code[0] === 'w' ? code[1].toUpperCase() : code[1];
    }
    if (!cells.includes('K') || !cells.includes('k')) return null;
    return cells.join('').match(/.{8}/g).join('/').replace(/1+/g, run => run.length);
  }

  function notation(el) {
    if (el.nodeType === 3) return el.nodeValue;
    if (el.nodeType !== 1) return '';
    if (el.dataset?.figurine) return el.dataset.figurine;
    return [...el.childNodes].map(notation).join('');
  }

  function history() {
    const sheet = document.querySelector('wc-vertical-move-list, wc-simple-move-list, wc-move-list, vertical-move-list, .move-list-component, [data-test-element="move-list"]')
      || document.querySelector('#board-layout-sidebar');
    if (!sheet) return {reviewing:false,moves:[]};
    const list = sheet.shadowRoot || sheet;
    let nodes = [...list.querySelectorAll('.node')].filter(n => !n.querySelector('.node'));
    if (!nodes.length) nodes = [...list.querySelectorAll('[data-node], [data-san], .move-text-component')];
    const moves = [];
    let marked;
    for (const el of nodes) {
      const san = (el.dataset?.san || notation(el)).replace(/[\s\u200b\u200e\u200f]/g,'').replace(/^\d+(?:\.+|…)/,'')
        .replace(/[♔-♟]/g,c=>'KQRBNPKQRBNP'['♔♕♖♗♘♙♚♛♜♝♞♟'.indexOf(c)])
        .replace(/[?!⁇⁈⁉‼]+$/,'').replace(/0/g,'O').replace(/^P/,'');
      if (!/^(?:[KQRBN]?[a-h1-8]{0,2}x?[a-h][1-8](?:=?[QRBN])?|O-O(?:-O)?)[+#]?$/.test(san)) continue;
      moves.push(san);
      if (el.matches('.selected,.active,.current,[aria-current="true"]') || el.querySelector('.selected')) marked = moves.length;
    }
    const ply = marked ?? (moves.length || undefined);
    return {ply,reviewing:marked != null && marked < moves.length,moves:moves.slice(0,ply)};
  }

  function snapshot(metadata) {
    if (document.hidden) return {kind:'hidden'};
    const page = chessPage(location.href);
    if (page?.site !== 'chesscom') return {kind:'missing'};
    const current = [...document.querySelectorAll('wc-chess-board, chess-board, #board-primary, .board:has(> .piece[class*="square-"])')]
      .filter(b => !b.classList.contains('theme-selector-preview-board') && b.clientWidth > 0)
      .sort((a,b) => b.clientWidth-a.clientWidth)[0];
    if (board !== current) boardNumber++;
    board = current;
    if (!board) return {kind:'missing'};
    const flipped = board.classList.contains('flipped') || !!board.closest('.board-flipped');
    const id = page.id+'#'+boardNumber;
    let pieces = placement();
    const waiting = {kind:page.mode,id,flipped,pieces:null,freeMoves:page.mode === 'analysis'};
    if (pieces === null) return waiting;
    const validFen = value => typeof value === 'string' && value.length <= 120 &&
      /^[prnbqkPRNBQK1-8/]+ [wb] (?:-|K?Q?k?q?) (?:-|[a-h][36])(?: \d{1,4} [1-9]\d{0,4})?$/.test(value);
    const modelFen = metadata?.fen?.trim();
    const boardFen = [modelFen,board.getAttribute('fen'),board.dataset.fen].find(validFen);
    // Board-level FEN is re-read before both clicks, even on canvas boards.
    if (!pieces && boardFen) pieces = boardFen.split(' ')[0];
    if (!pieces || (validFen(modelFen) && !modelFen.startsWith(pieces+' '))) return waiting;
    const fen = [boardFen,
      document.querySelector('input[aria-label="FEN"],input[name="fen"],textarea[name="fen"]')?.value]
      .find(value => validFen(value) && value.startsWith(pieces+' '));
    const historyState = history();
    const reviewing = !!metadata?.reviewing || historyState.reviewing;
    const ended = metadata?.ended || [...document.querySelectorAll('.game-over-modal, .game-over-modal-content')].some(visible);
    const kind = ended ? 'analysis' : page.mode;
    const color = ['w','b'].includes(metadata?.color) ? metadata.color : flipped ? 'b' : 'w';
    const fields = fen?.split(' ');
    const ply = fields ? (fields[5] ? 2*(Number(fields[5])-1) + Number(fields[1] === 'b') : undefined) : historyState.ply;
    return {kind,id,flipped,pieces,fen,ply,color,reviewing,analyseBothSides:true,
      freeMoves:kind === 'analysis' || reviewing,
      moves:fen ? [] : historyState.moves};
  }

  return {
    snapshot, get board() { return board; }, fixedOverlay:true,
    busy() {
      const selector = '.piece.dragging,.piece.selected,.hint,.capture-hint';
      return [...board.querySelectorAll(selector),...(board.shadowRoot?.querySelectorAll(selector) || [])].some(visible);
    },
    menu,
    choice: (container,job) => container.querySelector('.promotion-piece.'+(job.uci[3]==='8'?'w':'b')+job.uci[4])
  };
})();

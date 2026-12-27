// Isolated content script. The page never receives API credentials.
(() => {
  const match = location.pathname.match(/^\/([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4}|\/(?:white|black))?\/?$/);
  const analysis = /^\/analysis(?:\/|$)/.test(location.pathname);
  if (!analysis && !match) return;
  const id = match?.[1];
  const roles = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
  let overlay, expiry;

  // Only expose the AI level, side, and public moves. The bootstrap data can
  // also contain private player IDs, which must stay in the page.
  function localGame() {
    try {
      const init = JSON.parse(document.getElementById('page-init-data')?.textContent || 'null');
      const data = [init?.data, init?.round?.data, init?.round, init].find(x => x?.game?.id === id && x?.opponent);
      if (!data || data.player?.spectator) return;
      const {game, opponent} = data;
      const color = opponent.color;
      const level = opponent.ai ?? opponent.aiLevel;
      if (!['white','black'].includes(color) || opponent.user || !Number.isInteger(level)) return;
      const moves = Array.isArray(data.steps) ? data.steps.map(s => s.uci).filter(Boolean).join(' ') : '';
      return {
        id, variant:game.variant?.key || game.variant, status:game.status?.name || game.status,
        players:{[color]:{aiLevel:level}}, moves
      };
    } catch { return; }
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

  function snapshot(approved) {
    if (document.hidden) return { kind: 'hidden' };
    const root = document.querySelector(analysis ? '.analyse, .analyse__board' : '.round__app');
    const board = root?.querySelector('.main-board cg-board, .analyse__board cg-board, cg-board');
    if (!board) return { kind: 'missing' };
    const flipped = !!board.closest('.orientation-black');
    if (analysis) {
      const fen = Array.from(document.querySelectorAll('.analyse__underboard input, .analyse__fen input, input.copyable, input[aria-label="FEN"]'))
        .map(el => el.value.trim()).find(v => /^[prnbqkPRNBQK1-8/]+ [wb] /.test(v));
      return { kind: 'analysis', fen, flipped };
    }
    if (approved !== id) return { kind: 'verify', id, local:localGame() };
    if (root.querySelector('.result-wrap, .rcontrols .result, .rstatus .result')) return { kind: 'over' };
    const list = root.querySelector('l4x, .moves, .move-list');
    const items = Array.from(list?.querySelectorAll('kwdb, move, .move') || []);
    const active = items.findIndex(el => el.classList.contains('active'));
    if (active >= 0 && active < items.length - 1) return { kind: 'past' };
    const moves = items.map(el => {
      const san = el.textContent.trim().split(/\s/)[0];
      const symbol = el.querySelector('piece[data-symbol]')?.dataset.symbol;
      return symbol && /^[KQRBN]$/.test(symbol) && !san.startsWith(symbol) ? symbol + san : san;
    }).filter(Boolean);
    return { kind: 'ai', id, flipped, pieces: placement(board, flipped), moves };
  }

  function clear() {
    clearTimeout(expiry);
    overlay?.remove();
    overlay = null;
  }

  // A short lease removes the drawing if the panel closes or the tab loses focus.
  function draw(move, flipped) {
    const board = document.querySelector(analysis
      ? '.analyse__board cg-board, .analyse .main-board cg-board'
      : '.round__app cg-board');
    if (!board || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)) return clear();
    const key = move + flipped;
    if (!overlay?.isConnected || overlay.dataset.key !== key) {
      clear();
      const svg = tag => document.createElementNS('http://www.w3.org/2000/svg', tag);
      overlay = svg('svg');
      overlay.dataset.key = key;
      overlay.setAttribute('viewBox', '0 0 800 800');
      overlay.setAttribute('aria-hidden', 'true');
      overlay.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:15;opacity:.89;filter:drop-shadow(0 1px 2px #1237)';
      const point = s => {
        const x = 50 + (s.charCodeAt(0) - 97) * 100, y = 850 - Number(s[1]) * 100;
        return flipped ? [800-x, 800-y] : [x,y];
      };
      const [x,y] = point(move), [u,v] = point(move.slice(2));
      const length = Math.hypot(u-x,v-y);
      const path = svg('path');
      path.setAttribute('transform', 'translate('+x+' '+y+') rotate('+Math.atan2(v-y,u-x)*180/Math.PI+')');
      path.setAttribute('d', 'M0 -10 H'+(length-42)+' v-18 L'+length+' 0 l-42 28 v-18 H0 A10 10 0 0 1 0 -10 Z');
      path.setAttribute('fill', '#00d49b');
      path.setAttribute('stroke', '#114539');
      path.setAttribute('stroke-width', '3');
      overlay.append(path);
      board.parentElement.append(overlay);
    }
    clearTimeout(expiry);
    expiry = setTimeout(clear, 1400);
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message.type !== 'position') return;
    const state = snapshot(message.approved);
    const key = JSON.stringify(state);
    if (message.arrow && key === message.key && (state.kind === 'ai' || state.kind === 'analysis')) {
      draw(message.arrow, state.flipped);
    } else clear();
    reply({state, key});
  });
  document.addEventListener('visibilitychange', clear);
})();

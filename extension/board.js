// Only injected into the active Lichess tab while the panel is open.
(() => {
  if (globalThis.tochnyHod === chrome.runtime.id) return;
  globalThis.tochnyHod = chrome.runtime.id;
  const gamePath = /^\/(?:game\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4}|\/(?:white|black))?\/?$/;
  let id, analysis, board;
  const roles = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
  let overlay, expiry, candidate, lease, cachedInit, cachedGame;
  let pressed, armedKey, consumedKey, displayedKey, notice = '';
  const moveField = () => document.querySelector('.keyboard-move input.ready:not([disabled]):not([readonly])');
  const cancelTap = () => { pressed = undefined; };
  const plainControl = e => e.isTrusted && e.key === 'Control' && !e.shiftKey && !e.metaKey && !e.altKey && !e.isComposing;
  for (const name of ['pointerdown','wheel','contextmenu','pagehide']) {
    window.addEventListener(name, cancelTap, {capture:true, passive:true});
  }
  window.addEventListener('blur',cancelTap);
  document.addEventListener('visibilitychange',cancelTap);
  window.addEventListener('keydown', e => {
    if (e.repeat && plainControl(e) && pressed?.code === e.code) return;
    if (!armedKey || !plainControl(e) || pressed || consumedKey === armedKey) return cancelTap();
    const field = moveField();
    if (!field || field.value || !field.getClientRects().length || !window.getSelection().isCollapsed) return;
    if (e.target !== field && e.target !== document.body && !board?.contains(e.target)) return;
    if (JSON.stringify(snapshot()) !== armedKey || board.querySelector('square.selected')) return;
    field.focus({preventScroll:true});
    if (document.activeElement === field) pressed = {key:armedKey,field,code:e.code};
  },true);
  // A press may start before Stockfish finishes. Only the matching release can
  // supply a move, and only if the visible position has not changed.
  window.addEventListener('keyup', e => {
    const tap = pressed;
    cancelTap();
    if (!tap || !chrome.runtime?.id || !plainControl(e) || e.code !== tap.code ||
        tap.field !== e.target || tap.field.value || !candidate || tap.key !== candidate.key ||
        armedKey !== tap.key || JSON.stringify(snapshot()) !== candidate.key ||
        board.querySelector('square.selected')) return;
    const field = tap.field;
    const text = candidate.san.replace(/[+#]$/,'');
    const key = consumedKey = candidate.key;
    field.value = text;
    notice = 'Жду обновления позиции…';
    setTimeout(() => {
      if (field.value === text) field.value = '';
      if (consumedKey === key) notice = 'Доска не изменилась. Проверьте подтверждение хода на сайте или сделайте ход вручную.';
    },1200);
  },true);

  // Only expose the AI level, side, and public moves. The bootstrap data can
  // also contain private player IDs, which must stay in the page.
  function localGame() {
    try {
      const el = document.getElementById('page-init-data');
      if (cachedInit === el && cachedGame?.id === id) return cachedGame;
      const init = JSON.parse(el?.textContent || 'null');
      const data = [init?.data, init?.round?.data, init?.round, init?.opts?.data, init].find(x => x?.game?.id === id && x?.opponent);
      if (!data) return;
      if (data.player?.spectator || data.opponent.user || data.game.rated) return false;
      const {game, opponent} = data;
      const color = opponent.color || ({white:'black', black:'white'})[data.player?.color];
      const level = opponent.ai ?? opponent.aiLevel;
      if (!['white','black'].includes(color) || opponent.user || !Number.isInteger(level)) return;
      const steps = Array.isArray(data.steps) ? data.steps : [];
      const moves = steps.map(s => s.uci).filter(Boolean).join(' ');
      cachedInit = el;
      return cachedGame = {
        id, variant:game.variant?.key || game.variant, status:game.status?.name || (game.status?.id === 20 ? 'started' : game.status),
        players:{[color]:{aiLevel:level}}, moves, fen:game.fen,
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

  // Some pages no longer retain their initial JSON after loading. Require the
  // native AI name in both the game header and title, plus the player's route.
  function readAI(root, flipped) {
    const data = localGame();
    if (data !== undefined) return data;
    if (!/^\/(?:game\/)?[A-Za-z0-9]{12}\/?$/.test(location.pathname)) return;
    const pattern = /\bStockfish\s+(?:level|уровня?|уровень)\s+([1-8])\b/i;
    const level = document.title.match(pattern)?.[1];
    if (!level || root.innerText.match(pattern)?.[1] !== level) return;
    const pov = document.querySelector('a[href*="/'+id+'/black/analysis"], a[href*="/'+id+'/white/analysis"]');
    const black = pov ? pov.pathname.endsWith('/black/analysis') : flipped;
    return {id, variant:'standard', status:'started', players:{[black?'white':'black']:{aiLevel:Number(level)}}};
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
    analysis = /^\/analysis(?:\/|$)/.test(location.pathname);
    id = analysis ? null : location.pathname.match(gamePath)?.[1];
    if (!id && !analysis) return {kind:'missing'};
    const root = document.querySelector(analysis ? '.analyse, .analyse__board' : '.round__app, main.round, main[class*="round--"]') || document.querySelector('main');
    board = root?.querySelector('.main-board cg-board, .analyse__board cg-board') || root?.querySelector('cg-board');
    if (!board) return { kind: 'missing' };
    const flipped = !!board.closest('.orientation-black');
    if (analysis) {
      const fen = Array.from(document.querySelectorAll('.analyse__underboard input, .analyse__fen input, input.copyable, input[aria-label="FEN"]'))
        .map(el => el.value.trim()).find(v => /^[prnbqkPRNBQK1-8/]+ [wb] /.test(v));
      return { kind: 'analysis', fen, flipped };
    }
    const local = readAI(root,flipped);
    if (!local) return {kind:'blocked'};
    if (root.querySelector('.result-wrap, .rcontrols .result, .rstatus .result')) return { kind: 'over' };
    const history = historyState(root);
    const {positions,...info} = local;
    const turnText = document.title;
    const yourTurn = history.ply != null ? undefined : /ваш ход|your turn/i.test(turnText) ? true :
      /ход соперника|waiting for opponent|opponent.s turn/i.test(turnText) ? false : undefined;
    return {kind:'ai', id, local:info, flipped, pieces:placement(board,flipped), ...history,
      fen:positions?.[history.ply], yourTurn};
  }

  function clear() {
    clearTimeout(expiry);
    overlay?.remove();
    overlay = null;
  }

  // A short lease removes the drawing if the panel closes or the tab loses focus.
  function draw(move, flipped) {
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
    if (sender.id !== chrome.runtime.id) return;
    if (message.type === 'stop' && message.key === displayedKey) {
      armedKey = candidate = undefined;
      cancelTap();
      clear();
      reply(true);
      return;
    }
    if (message.type !== 'position') return;
    const state = snapshot();
    const key = JSON.stringify(state);
    displayedKey = key;
    if (consumedKey !== key) { consumedKey = undefined; notice = ''; }
    if (state.kind === 'ai' && !state.reviewing && state.pieces && message.enabled && key === message.key) {
      if (armedKey !== key) cancelTap();
      armedKey = key;
      clearTimeout(lease);
      lease = setTimeout(() => {candidate = armedKey = undefined; cancelTap();},1400);
    } else {
      armedKey = undefined;
      cancelTap();
    }
    if (armedKey && message.play &&
        /^(?:[KQRBN]?[a-h1-8]{0,2}x?[a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)[+#]?$/.test(message.play)) {
      if (candidate?.key !== key || candidate.san !== message.play) candidate = {key, san:message.play};
    } else candidate = undefined;
    if (message.arrow && key === message.key && (state.kind === 'ai' || state.kind === 'analysis')) {
      draw(message.arrow, state.flipped);
    } else clear();
    reply({state, key, keyboard:!!moveField()?.getClientRects().length, notice, holding:!!pressed});
  });
  document.addEventListener('visibilitychange', clear);
})();

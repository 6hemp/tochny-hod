// Only injected into the active Lichess tab while the panel is open.
(() => {
  if (globalThis.tochnyHod === chrome.runtime.id) return;
  globalThis.tochnyHod = chrome.runtime.id;
  const gamePath = /^\/(?:game\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4}|\/(?:white|black))?\/?$/;
  let id, analysis, board;
  const roles = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
  let overlay, expiry, lease, cachedInit, cachedGame;
  let activeGame, heldSince, pressedPosition, queuedPosition, pending, consumed, displayedKey;
  let notice = '';
  const holdDelay = 300;
  const stamp = state => [state.id,state.ply,state.pieces].join(':');
  const release = () => { heldSince = pressedPosition = undefined; };
  const cancel = () => { release(); queuedPosition = pending = undefined; };
  const stop = () => { activeGame = undefined; clearTimeout(lease); cancel(); };
  const plain = e => !e.shiftKey && !e.metaKey && !e.altKey && !e.isComposing;
  const promotionMenu = () => document.querySelector('#promotion-choice');
  function usable() {
    const focused = document.activeElement;
    return document.hasFocus() && !document.hidden &&
      !focused?.isContentEditable && !focused?.closest('input, textarea, select, [role="textbox"], [role="combobox"]') &&
      !window.getSelection()?.toString().trim();
  }
  function available(state) {
    return chrome.runtime?.id && activeGame && state.kind === 'game' && state.id === activeGame &&
      !state.reviewing && state.pieces && usable() && !promotionMenu() &&
      !Array.from(board.querySelectorAll('square.selected, piece.dragging'))
        .some(el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
  }
  function requested(state) {
    return queuedPosition === stamp(state) || (heldSince != null && performance.now()-heldSince >= holdDelay);
  }
  function ready(key,state) {
    return !pending && displayedKey === key && available(state) && requested(state) && consumed !== stamp(state);
  }
  function point(square, flipped) {
    const rect = board.getBoundingClientRect();
    const file = square.charCodeAt(0)-97, rank = Number(square[1])-1;
    return {x:rect.left+((flipped?7-file:file)+0.5)*rect.width/8,
      y:rect.top+((flipped?rank:7-rank)+0.5)*rect.height/8};
  }
  function aim(job, point, container) {
    if (!container.contains(document.elementFromPoint(point.x,point.y))) return false;
    job.target = {point,container};
    return point;
  }
  window.addEventListener('pointerdown', e => {
    const job = pending;
    const target = job?.target;
    if (!e.isTrusted || !target || e.button !== 0 || !target.container.contains(e.target) ||
        Math.hypot(e.clientX-target.point.x,e.clientY-target.point.y)>=2) {
      cancel();
      return;
    }
    job.target = undefined;
    job.clicks++;
    if (job.clicks !== 2) return;
    const played = consumed = stamp(job.state);
    queuedPosition = pressedPosition = undefined;
    notice = 'Жду обновления позиции…';
    setTimeout(() => {
      if (consumed === played) notice = 'Доска не изменилась. Проверьте подтверждение хода на сайте.';
    },1500);
  },true);
  for (const name of ['wheel','contextmenu','pagehide','pointercancel','blur']) {
    window.addEventListener(name,cancel,{capture:name !== 'blur',passive:true});
  }
  document.addEventListener('visibilitychange',cancel);
  window.addEventListener('keydown', e => {
    if (!e.isTrusted) return;
    if (e.key !== 'Control' || !plain(e)) return cancel();
    if (e.repeat || !activeGame || !usable()) return;
    const state = snapshot();
    if (!available(state)) return;
    heldSince = performance.now();
    pressedPosition = stamp(state);
  },true);
  window.addEventListener('keyup', e => {
    if (!e.isTrusted) return;
    if (e.key !== 'Control') return cancel();
    const position = pressedPosition;
    const short = heldSince != null && performance.now()-heldSince < holdDelay;
    release();
    if (!position || !short || !plain(e)) return;
    const state = snapshot();
    if (available(state) && stamp(state) === position && consumed !== position) queuedPosition = position;
  },true);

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
      stop();
      clear();
      reply(true);
      return;
    }
    if (message.type === 'prepare') {
      const state = snapshot();
      if (!ready(message.key,state) || JSON.stringify(state) !== message.key ||
          !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(message.uci)) return reply(false);
      const job = pending = {key:message.key, state, uci:message.uci, clicks:0};
      setTimeout(() => { if (pending === job) pending = undefined; },2200);
      return reply(aim(job,point(job.uci,state.flipped),board));
    }
    if (message.type === 'destination') {
      const job = pending;
      const state = snapshot();
      if (!job || job.key !== message.key || job.clicks !== 1 || !usable() ||
          !requested(state) || JSON.stringify(state) !== job.key) return reply(false);
      return reply(aim(job,point(job.uci.slice(2),state.flipped),board));
    }
    if (message.type === 'promotion') {
      const job = pending;
      const menu = promotionMenu();
      if (!job || job.key !== message.key || job.clicks !== 2 || !usable() || !menu) return reply(false);
      const role = Object.keys(roles).find(role => roles[role] === job.uci[4]);
      if (!role) return reply(false);
      const square = menu.querySelector('piece.'+role)?.closest('square');
      if (!square) return reply(false);
      const box = square.getBoundingClientRect();
      return reply(aim(job,{x:box.left+box.width/2,y:box.top+box.height/2},square));
    }
    if (message.type === 'finish') {
      if (pending?.key === message.key) pending = undefined;
      return reply(true);
    }
    if (message.type !== 'position') return;
    const state = snapshot();
    const key = JSON.stringify(state);
    if (state.pieces && stamp(state) !== queuedPosition) queuedPosition = undefined;
    displayedKey = key;
    if (state.kind === 'game' && state.pieces && !state.reviewing && stamp(state) !== consumed) {
      consumed = undefined;
      notice = '';
    }
    if (message.enabled && state.kind === 'game' && !state.reviewing) {
      if (activeGame !== state.id) release();
      activeGame = state.id;
      clearTimeout(lease);
      lease = setTimeout(stop,1800);
    } else stop();
    if (message.arrow && key === message.key && (state.kind === 'game' || state.kind === 'analysis')) {
      draw(message.arrow, state.flipped);
    } else clear();
    reply({state, key, notice, holding:heldSince != null,
      queued:queuedPosition != null, ready:!!(ready(key,state) && stamp(state) !== consumed)});
  });
  document.addEventListener('visibilitychange', clear);
})();

// Shared arrow, shortcut and move transaction for the active board.
(() => {
  if (globalThis.tochnyHod === chrome.runtime.id) return;
  globalThis.tochnyHod = chrome.runtime.id;
  const adapter = globalThis.tochnyAdapter;
  const chessCom = chessPage(location.href)?.site === 'chesscom';
  let flexibleInput = chessCom;
  let board, overlay, expiry, lease, metadata;
  function snapshot() {
    const state = adapter.snapshot(metadata);
    board = adapter.board;
    return state;
  }
  let activeGame, activeSeries, heldSince, pressedPosition, queuedPosition, pending, consumed, displayedKey;
  let press = 0, settlingUntil = 0, selectedByUs;
  let retryAfter = 0;
  let notice = '';
  const holdDelay = 300;
  const stamp = state => [state.id,state.ply,state.pieces,chessCom || state.freeMoves ? state.fen || state.turn : ''].join(':');
  const acceptsInput = state => state.freeMoves || (state.kind === 'game' && !state.reviewing);
  const release = () => { heldSince = pressedPosition = undefined; };
  const clearRequest = () => {
    pressedPosition = queuedPosition = pending = selectedByUs = undefined;
    settlingUntil = 0;
  };
  const cancel = () => { heldSince = undefined; clearRequest(); };
  const stop = () => { activeGame = activeSeries = undefined; clearTimeout(lease); cancel(); };
  const holding = () => heldSince != null && performance.now()-heldSince >= holdDelay;
  const plain = e => !e.shiftKey && !e.metaKey && !e.altKey && !e.isComposing;
  const promotionMenu = adapter.menu;
  function usable() {
    const focused = document.activeElement;
    return document.hasFocus() && !document.hidden &&
      !focused?.isContentEditable && !focused?.closest('input, textarea, select, [role="textbox"], [role="combobox"]') &&
      !window.getSelection()?.toString().trim();
  }
  function onGame(state) {
    return chrome.runtime?.id && activeGame && acceptsInput(state) && state.id === activeGame &&
      state.pieces && usable() && !promotionMenu();
  }
  function resumeSelection(state) {
    if (!selectedByUs || selectedByUs.key !== JSON.stringify(state)) return false;
    const {x,y} = point(selectedByUs.uci,state.flipped);
    return Array.from(board.querySelectorAll(chessCom ? '.piece.selected, .highlight' : 'square.selected')).some(el=>{
      const rect = el.getBoundingClientRect();
      return rect.width && rect.height && Math.abs(rect.left+rect.width/2-x)<2 && Math.abs(rect.top+rect.height/2-y)<2;
    });
  }
  function available(state) {
    return onGame(state) && (!adapter.busy() || resumeSelection(state));
  }
  function requested(state) {
    return queuedPosition === stamp(state) || holding();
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
    selectedByUs = job.clicks === 1 ? {key:job.key,uci:job.uci} : undefined;
    if (job.clicks !== 2) return;
    const played = consumed = stamp(job.state);
    const deadline = retryAfter = performance.now() + 1500;
    queuedPosition = pressedPosition = undefined;
    notice = 'waitUpdate';
    setTimeout(() => {
      if (consumed === played && retryAfter === deadline) {
        notice = flexibleInput ? 'retryMove' :
          'confirmMove';
      }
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
    if (!acceptsInput(state) || state.id !== activeGame || promotionMenu() ||
        (adapter.busy() && !resumeSelection(state))) return;
    press++;
    // The main-world FEN can still belong to the previous animation frame.
    // Bind this press once the same board settles, before allowing any click.
    settlingUntil = state.pieces ? 0 : performance.now()+1000;
    // A missed click may be retried only by a fresh key press, never by a hold.
    if (consumed === stamp(state) && !pending && performance.now() >= retryAfter) {
      consumed = undefined;
      notice = '';
    }
    heldSince = performance.now();
    pressedPosition = state.pieces ? stamp(state) : undefined;
  },true);
  window.addEventListener('keyup', e => {
    if (!e.isTrusted) return;
    if (e.key !== 'Control') return cancel();
    const position = pressedPosition;
    release();
    // The first poll or debugger attachment can take longer than holdDelay.
    // Preserve the first request on release until a click pair has been sent.
    if (!plain(e)) return cancel();
    if (!position) return;
    const state = snapshot();
    if (state.id === activeGame && consumed !== position && usable() &&
        (!state.pieces || (stamp(state) === position && available(state)))) queuedPosition = position;
  },true);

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
      (adapter.fixedOverlay ? document.documentElement : board.parentElement).append(overlay);
    }
    if (adapter.fixedOverlay) {
      const {left,top,width,height} = board.getBoundingClientRect();
      Object.assign(overlay.style,{position:'fixed',inset:'auto',left:left+'px',top:top+'px',
        width:width+'px',height:height+'px',zIndex:'100'});
    }
    clearTimeout(expiry);
    expiry = setTimeout(clear, 1400);
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message.pageUrl && message.pageUrl !== location.href) return reply(false);
    if (['position','prepare','destination'].includes(message.type)) metadata = message.metadata;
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
      if (adapter.busy()) {
        if (selectedByUs?.uci !== job.uci || !resumeSelection(state)) return reply(false);
        job.clicks = 1;
        return reply({resume:true});
      }
      return reply(aim(job,point(job.uci,state.flipped),board));
    }
    if (message.type === 'destination') {
      const job = pending;
      const state = snapshot();
      // Releasing Ctrl between clicks stops the series after this move.
      // A manual click, Esc, loss of focus or navigation still cancels the job.
      if (!job || job.key !== message.key || job.clicks !== 1 || !usable() ||
          JSON.stringify(state) !== job.key) return reply(false);
      return reply(aim(job,point(job.uci.slice(2),state.flipped),board));
    }
    if (message.type === 'promotion') {
      const job = pending;
      const menu = promotionMenu();
      if (!job || job.key !== message.key || job.clicks !== 2 || !usable() || !menu) return reply(false);
      const square = adapter.choice(menu,job);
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
    if (selectedByUs?.key !== key) selectedByUs = undefined;
    flexibleInput = chessCom || !!state.freeMoves;
    if (state.pieces && stamp(state) !== queuedPosition) queuedPosition = undefined;
    displayedKey = key;
    if (acceptsInput(state) && state.pieces && stamp(state) !== consumed) {
      consumed = undefined;
      notice = '';
    }
    const series = state.kind === 'analysis' || state.kind === 'missing' ? chessPage(location.href)?.series : undefined;
    const continuing = series && series === activeSeries && holding() && usable();
    const waiting = continuing && !acceptsInput(state) &&
      (state.kind === 'missing' || (state.kind === 'analysis' && !state.pieces));
    if (message.enabled && (acceptsInput(state) || waiting)) {
      if (activeGame !== state.id || activeSeries !== series || waiting) {
        // Only the physical hold can span a board replacement. Never carry a
        // queued tap, a partially completed click pair or the old coordinates.
        if (continuing) clearRequest();
        else cancel();
      }
      activeGame = waiting ? undefined : state.id;
      activeSeries = series;
      if (settlingUntil && (state.pieces || performance.now() > settlingUntil)) {
        if (performance.now() <= settlingUntil && available(state) && consumed !== stamp(state)) {
          if (heldSince != null) pressedPosition = stamp(state);
          else queuedPosition = stamp(state);
        }
        settlingUntil = 0;
      }
      clearTimeout(lease);
      lease = setTimeout(stop,1800);
    } else stop();
    if (message.arrow && key === message.key && (state.kind === 'game' || state.kind === 'analysis')) {
      draw(message.arrow, state.flipped);
    } else clear();
    const selection = onGame(state) && adapter.busy() && !resumeSelection(state);
    reply({state, key, press, notice:selection ? 'deselect' : notice, holding:heldSince != null,
      queued:queuedPosition != null, ready:!!(ready(key,state) && stamp(state) !== consumed)});
  });
  document.addEventListener('visibilitychange', clear);
})();

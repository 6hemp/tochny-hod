// Shared arrow, shortcut and move transaction for the active board.
(() => {
  if (globalThis.tochnyHod === chrome.runtime.id) return;
  globalThis.tochnyHod = chrome.runtime.id;
  const adapter = globalThis.tochnyAdapter;
  const chessCom = chessPage(location.href)?.site === 'chesscom';
  let flexibleInput = chessCom;
  let board, overlay, expiry, lease, suspended = false, metadata;
  function snapshot() {
    const state = adapter.snapshot(metadata);
    board = adapter.board;
    return state;
  }
  let activeGame, activeSeries, heldSince, pressedPosition, queuedPosition, pending, consumed, displayedKey;
  let press = 0, settlingUntil = 0, selectedByUs;
  let retryAfter = 0, unconfirmed;
  let notice = '';
  const holdDelay = 300;
  // Notify only the active runner. The regular poll renews this lease and
  // handles board replacements and changes outside the observed subtree.
  let observed, observer, watchLease, wakeTimer, lastWake = -Infinity, settleBy = 0;
  function wake() {
    if (!chrome.runtime?.id || document.hidden) return;
    chrome.runtime.sendMessage?.({target:'runner-wake'}).catch(() => {});
  }
  function boardChanged() {
    if (wakeTimer != null) return;
    const remaining = 16 - (performance.now() - lastWake);
    if (remaining > 0) {
      wakeTimer = setTimeout(() => {
        wakeTimer = undefined;
        boardChanged();
      }, remaining);
      return;
    }
    lastWake = performance.now();
    wake();
  }
  function unwatch() {
    observer?.disconnect();
    clearTimeout(watchLease);
    clearTimeout(wakeTimer);
    observed = wakeTimer = undefined;
    settleBy = 0;
    lastWake = -Infinity;
  }
  function watch(state) {
    if (!board || document.hidden || typeof MutationObserver === 'undefined') return unwatch();
    if (observed !== board) {
      unwatch();
      observed = board;
      observer ??= new MutationObserver(boardChanged);
      const options = {subtree:true,childList:true,attributes:true,attributeFilter:['class','style','fen','data-fen']};
      observer.observe(board,options);
      if (board.shadowRoot) observer.observe(board.shadowRoot,options);
    }
    clearTimeout(watchLease);
    watchLease = setTimeout(unwatch,1800);
    // Board metadata and the last animation frame need not update together.
    if (state.pieces) settleBy = 0;
    else if (state.pieces === null) {
      settleBy ||= performance.now() + 350;
      if (performance.now() < settleBy) boardChanged();
    }
  }
  document.addEventListener('visibilitychange',unwatch);
  window.addEventListener('pagehide',unwatch);
  const stamp = state => [state.id,state.ply,state.pieces,chessCom || state.freeMoves ? state.fen || state.turn : ''].join(':');
  const round = state => !chessCom && state.kind === 'game';
  // The score sheet can catch up while the selected piece has not moved.
  const selectionKey = state => round(state) ? [state.id,state.color,state.pieces].join(':') : stamp(state);
  const acceptsInput = state => state.freeMoves || (state.kind === 'game' && !state.reviewing);
  const release = () => { heldSince = pressedPosition = undefined; };
  const clearRequest = () => {
    pressedPosition = queuedPosition = pending = selectedByUs = unconfirmed = undefined;
    settlingUntil = 0;
  };
  const cancel = () => { heldSince = undefined; clearRequest(); };
  const stop = () => { activeGame = activeSeries = undefined; clearTimeout(lease); cancel(); };
  const holding = () => heldSince != null && performance.now()-heldSince >= holdDelay;
  function expireLease(live) {
    if (!live || !holding() || !usable()) return stop();
    // A delayed runner heartbeat isn't a key release. Invalidate the old
    // click request and wait for a fresh enabled snapshot on this page.
    suspended = true;
    pending = pressedPosition = queuedPosition = undefined;
    settlingUntil = 0;
    wake();
  }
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
    if (!selectedByUs || selectedByUs.position !== selectionKey(state) || selectedByUs.board !== board) return false;
    const {x,y} = point(selectedByUs.uci,state.flipped);
    const selector = chessCom ? '.piece.selected, .highlight' : 'square.selected';
    const squares = [...board.querySelectorAll(selector),...(board.shadowRoot?.querySelectorAll(selector) || [])];
    return squares.some(el=>{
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
  // A pointerdown confirms delivery to the board, not acceptance by the site.
  // Only a continuous hold in a live round may restart the whole pair.
  function recoverHold(state) {
    return round(state) && holding() && unconfirmed?.press === press &&
      performance.now() >= unconfirmed.recoverAt;
  }
  const releasedRetry = job => job.holdPress != null && (job.holdPress !== press || !holding());
  function ready(key,state) {
    if (suspended || pending || displayedKey !== key || !available(state)) return false;
    if (adapter.canPlay && !adapter.canPlay(state)) return false;
    if (consumed !== stamp(state)) return requested(state);
    if (recoverHold(state)) return true;
    return !!unconfirmed && unconfirmed.retries < 2 && performance.now() >= unconfirmed.checkAt &&
      (unconfirmed.tap || holding()) && adapter.busy() && resumeSelection(state);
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
  function destination(job, message, reply) {
    let frames = 0;
    function check() {
      if (!job || job !== pending || job.key !== message.key || job.clicks !== 1 || releasedRetry(job) || !usable() ||
          (message.pageUrl && location.href !== message.pageUrl)) return reply(false);
      const state = snapshot();
      if (state.id !== job.state.id || promotionMenu()) return reply(false);
      const legal = adapter.legalDestination ? adapter.legalDestination(state,job.uci) : job.uci.slice(2,4);
      // Some boards render selection on the next animation frame. Don't click
      // through an in-progress drag or animation. A visible source is ready now.
      if (typeof requestAnimationFrame === 'function' &&
          ((!frames && !resumeSelection(state)) || (frames < 3 && state.pieces === null) ||
            (round(state) && !legal && frames < 2))) {
        frames++;
        // A hidden tab may stop delivering frames. Always resolve the
        // outstanding message so the runner can follow a tab switch.
        let done = false;
        const timer = setTimeout(() => { done = true; reply(false); },100);
        requestAnimationFrame(() => {
          if (done) return;
          clearTimeout(timer);
          try { check(); } catch { reply(false); }
        });
        return true;
      }
      if (JSON.stringify(state) !== job.key) return reply(false);
      if (!legal) {
        if (round(state)) notice = adapter.canPlay(state) ? 'needLegalMoves' : 'waitCtrl';
        return reply(false);
      }
      if (round(state)) notice = '';
      job.destination = legal;
      return reply(aim(job,point(legal,state.flipped),board));
    }
    return check();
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
    // The site can change turn between sending coordinates and dispatching
    // the debugger event. Block only this transaction's own stale input.
    if (round(job.state) && job.clicks < 2) {
      const state = snapshot();
      if (JSON.stringify(state) !== job.key || releasedRetry(job) || !usable() || !adapter.canPlay(state) ||
          (job.clicks === 1 && adapter.legalDestination(state,job.uci) !== job.destination)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        pending = undefined;
        boardChanged();
        return;
      }
    }
    if (job.deselect) {
      // Recalculation switched to a different piece. Deselect only the source
      // we selected ourselves and let the next snapshot start the new pair.
      selectedByUs = pending = undefined;
      boardChanged();
      return;
    }
    job.clicks++;
    if (job.clicks === 1) selectedByUs = {board,position:selectionKey(job.state),uci:job.uci};
    if (job.clicks !== 2) return;
    adapter.submitted?.(job.state,job.uci);
    const played = consumed = stamp(job.state);
    const retries = job.retries;
    const now = performance.now();
    const backoff = 500 * 2 ** Math.min(retries,3);
    const attempt = unconfirmed = {retries,press,tap:job.tap || queuedPosition === played,
      checkAt:now+100*(retries+1),recoverAt:now+backoff};
    retryAfter = now + 100;
    queuedPosition = pressedPosition = undefined;
    notice = 'waitUpdate';
    if (retries < 2) setTimeout(() => {
      if (unconfirmed === attempt && consumed === played) wake();
    },100*(retries+1));
    if (round(job.state) && holding()) setTimeout(() => {
      // Requests still go through position, prepare, legal destination and
      // pointerdown. Never replay coordinates from an earlier attempt.
      if (unconfirmed === attempt && holding() && attempt.press === press) wake();
    },backoff);
    setTimeout(() => {
      if (consumed === played && unconfirmed === attempt) {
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
    if (e.repeat || suspended || !activeGame || !usable()) return;
    const state = snapshot();
    if (!acceptsInput(state) || state.id !== activeGame || promotionMenu() ||
        (adapter.busy() && !resumeSelection(state))) return;
    press++;
    // The main-world FEN can still belong to the previous animation frame.
    // Bind this press once the same board settles, before allowing any click.
    settlingUntil = state.pieces ? 0 : performance.now()+1000;
    // A fresh press can explicitly retry an unchanged board.
    if (consumed === stamp(state) && !pending && performance.now() >= retryAfter) {
      consumed = unconfirmed = undefined;
      notice = '';
    }
    heldSince = performance.now();
    pressedPosition = state.pieces ? stamp(state) : undefined;
    const id = press;
    setTimeout(() => { if (id === press && holding()) wake(); },holdDelay+1);
  },true);
  window.addEventListener('keyup', e => {
    if (!e.isTrusted) return;
    if (e.key !== 'Control') return cancel();
    const position = pressedPosition;
    release();
    // The first poll or debugger attachment can take longer than holdDelay.
    // Preserve the first request on release until a click pair has been sent.
    if (!plain(e)) return cancel();
    if (!position) {
      if (settlingUntil) wake();
      return;
    }
    const state = snapshot();
    if (state.id === activeGame && consumed !== position && usable() &&
        (!state.pieces || (stamp(state) === position && available(state)))) {
      queuedPosition = position;
      wake();
    }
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
      unwatch();
      clear();
      reply(true);
      return;
    }
    if (message.type === 'prepare') {
      const state = snapshot();
      if (!ready(message.key,state) || JSON.stringify(state) !== message.key ||
          !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(message.uci)) return reply(false);
      const again = consumed === stamp(state);
      const restart = again && recoverHold(state);
      const retries = again ? unconfirmed.retries+1 : 0;
      const job = pending = {key:message.key, state, uci:message.uci, clicks:0,retries,tap:again && unconfirmed.tap};
      if (again && round(state) && !job.tap) job.holdPress = press;
      setTimeout(() => { if (pending === job) pending = undefined; },2200);
      if ((again && !restart) || adapter.busy()) {
        if (!resumeSelection(state)) return reply(false);
        if (round(state)) {
          if (selectedByUs.uci.slice(0,2) !== job.uci.slice(0,2)) {
            if (again && !restart) return reply(false);
            job.deselect = true;
            return reply(aim(job,point(selectedByUs.uci,state.flipped),board));
          }
        } else if (selectedByUs.uci !== job.uci) return reply(false);
        job.clicks = 1;
        return reply({resume:true});
      }
      return reply(aim(job,point(job.uci,state.flipped),board));
    }
    if (message.type === 'destination') {
      // Releasing Ctrl between clicks stops the series after this move.
      // A manual click, Esc, loss of focus or navigation still cancels the job.
      return destination(pending,message,reply);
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
      if (pending?.key === message.key) {
        const missed = round(pending.state) && pending.clicks < 2 && !!pending.target;
        pending = undefined;
        if (missed) return reply({missed:true});
      }
      return reply(true);
    }
    if (message.type !== 'position') return;
    const state = snapshot();
    // The page model can already describe the next position while the pieces
    // are still sliding. This hint never makes an unsettled board clickable.
    if (state.pieces === null && metadata?.fen) state.pendingFen = metadata.fen;
    watch(state);
    const key = JSON.stringify(state);
    if (state.pieces && selectedByUs?.position !== selectionKey(state)) selectedByUs = undefined;
    flexibleInput = chessCom || !!state.freeMoves;
    if (state.pieces && stamp(state) !== queuedPosition) queuedPosition = undefined;
    displayedKey = key;
    if (acceptsInput(state) && state.pieces && stamp(state) !== consumed) {
      consumed = unconfirmed = undefined;
      if (notice !== 'needLegalMoves' || !resumeSelection(state)) notice = '';
    }
    const series = chessPage(location.href)?.series || location.href;
    const continuing = series && series === activeSeries && holding() && usable();
    const waiting = continuing && !acceptsInput(state) &&
      (state.kind === 'missing' || (state.kind === 'analysis' && !state.pieces) ||
       (state.kind === 'game' && state.reviewing && (!state.pieces || !chessCom)));
    if (message.enabled && (acceptsInput(state) || waiting)) {
      if (activeGame !== state.id || activeSeries !== series || waiting) {
        // Only the physical hold can span a board replacement. Never carry a
        // queued tap, a partially completed click pair or the old coordinates.
        if (continuing && waiting && round(state) && state.id === activeGame) {
          // A move-list redraw can briefly mark the current ply as historical.
          // Keep the hold and ownership of our selection, never an old click.
          queuedPosition = pressedPosition = pending = undefined;
        } else if (continuing) clearRequest();
        else cancel();
      }
      activeGame = waiting && !round(state) ? undefined : state.id;
      activeSeries = series;
      if (settlingUntil && (state.pieces || performance.now() > settlingUntil)) {
        if (performance.now() <= settlingUntil && available(state) && consumed !== stamp(state)) {
          if (heldSince != null) pressedPosition = stamp(state);
          else queuedPosition = stamp(state);
        }
        settlingUntil = 0;
      }
      clearTimeout(lease);
      suspended = false;
      lease = setTimeout(() => expireLease(round(state)),1800);
    } else stop();
    if (message.arrow && key === message.key && (state.kind === 'game' || state.kind === 'analysis')) {
      draw(message.arrow, state.flipped);
    } else clear();
    const selection = onGame(state) && adapter.busy() && !resumeSelection(state);
    const waitingTurn = round(state) && state.pieces && !state.reviewing && !adapter.canPlay(state);
    reply({state, key, press, notice:waitingTurn ? 'waitCtrl' : selection ? 'deselect' : notice, holding:heldSince != null,
      queued:queuedPosition != null, ready:!!ready(key,state)});
  });
  document.addEventListener('visibilitychange', clear);
})();

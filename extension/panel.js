import './sites.js';
import { position, matchBoard } from './chess-core.js';
import { search, parseLimit, warmEngine } from './engine.js';
import { languageOf, translate, decimal } from './i18n.js';
import { fitPanel } from './layout.js';

const $ = id => document.getElementById(id);
const prefs = localStorage;
let language = languageOf(prefs.language);
const t = value => translate(language,value);
const values = Object.create(null);
function set(id, value) {
  values[id] = value;
  const text = id === 'score' ? decimal(value,language) : t(value);
  if ($(id).textContent !== text) $(id).textContent = text;
}
const params = new URLSearchParams(location.search);
const runner = params.has('runner');
const popup = params.has('popup');
document.body.classList.toggle('popup',popup);
const backgroundToggle = $('background');
backgroundToggle.checked = prefs.background === 'true';
$('openPanel').hidden = !popup;
$('openPanel').onclick = async () => {
  try {
    const window = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({windowId:window.id});
    globalThis.close();
  } catch {
    set('runStatus','panelError');
  }
};

async function bridge(op,args = {}) {
  const result = await chrome.runtime.sendMessage({target:'background-chess',op,...args});
  if (!result?.ok) throw Error(result?.error || 'bridgeError');
  return result.value;
}
const activeTab = () => bridge('active');
const boardMessage = (tabId,data,url) => bridge('board',{tabId,data,url});
const duration = $('duration'), input = $('limit');
const presets = {
  time: [[100,200,400], [750,1000,1500], [2000,4000,10000]],
  depth: [[6,10,15,16,17], [19,20,21], [22,23,28]]
};
const groupNames = ['fast','normal','deep'];
const modes = document.querySelectorAll('input[name=mode]');
let mode = prefs.mode === 'depth' || (!prefs.mode && prefs.duration === 'depth') ? 'depth' : 'time';
let limit;

function renderPresets() {
  const depth = mode === 'depth';
  for (const radio of modes) radio.checked = radio.value === mode;
  set('presetLabel',depth ? 'searchDepth' : 'moveTime');
  duration.replaceChildren();
  presets[mode].forEach((values, i) => {
    const group = document.createElement('optgroup');
    group.label = t(groupNames[i]);
    for (const value of values) {
      const label = depth ? String(value) : decimal(value/1000,language) + (language === 'ru' ? ' с' : ' s');
      group.append(new Option(label,value));
    }
    duration.append(group);
  });
  duration.add(new Option(t(depth ? 'customDepth' : 'customTime'),'custom'));
  const saved = depth ? prefs.depthPreset : prefs.duration;
  duration.value = saved || (depth && prefs.duration === 'depth' ? 'custom' : '');
  if (!duration.value) duration.value = depth ? '21' : '1500';
  showLimit();
}

function showLimit() {
  const depth = mode === 'depth';
  const custom = duration.value === 'custom';
  $('limitSettings').hidden = !custom;
  set('limitLabel',depth ? 'plies' : 'seconds');
  input.inputMode = depth ? 'numeric' : 'decimal';
  if (custom) {
    limit = parseLimit(mode,depth ? prefs.depth : prefs.seconds) || parseLimit(mode,depth ? 16 : 1.5);
  } else {
    limit = parseLimit(mode,depth ? duration.value : Number(duration.value)/1000);
  }
  input.value = decimal(depth ? limit.depth : limit.milliseconds / 1000,language);
  input.removeAttribute('aria-invalid');
  set('limitHelp', depth ? 'depthHelp' : 'timeHelp');
}
const languageMenu = $('languages');
const languageButtons = document.querySelectorAll('[data-language]');
let renderUpdates;
function localize() {
  language = languageOf(prefs.language);
  document.documentElement.lang = language;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  renderUpdates?.();
  for (const button of languageButtons) {
    const selected = button.dataset.language === language;
    button.setAttribute('aria-pressed',String(selected));
    if (selected) {
      const name = button.textContent.trim();
      $('currentLanguage').textContent = name;
      $('currentFlag').setAttribute('href','#flag-'+language);
      $('languageToggle').setAttribute('aria-label',t('language')+', '+name);
    }
  }
  for (const [id,value] of Object.entries(values)) set(id,value);
  const invalid = input.getAttribute('aria-invalid') === 'true';
  const draft = input.value;
  renderPresets();
  if (invalid) {
    input.value = draft;
    input.setAttribute('aria-invalid','true');
    set('limitHelp',mode === 'depth' ? 'depthInvalid' : 'timeInvalid');
  }
}
function closeLanguages() {
  languageMenu.open = false;
  $('languageToggle').focus();
}
for (const button of languageButtons) button.onclick = () => {
  prefs.language = button.dataset.language;
  localize();
  closeLanguages();
};
window.addEventListener('keydown',e => {
  if (languageMenu.open && e.key === 'Escape') closeLanguages();
});
window.addEventListener('pointerdown',e => {
  if (languageMenu.open && !languageMenu.contains(e.target)) languageMenu.open = false;
});
window.addEventListener('focusin',e => {
  if (languageMenu.open && !languageMenu.contains(e.target)) languageMenu.open = false;
});
set('context','looking');
set('message','connecting');
localize();
$('arrows').checked = prefs.arrows !== 'false';

let paused = prefs.paused === 'true', currentTab, currentUrl, currentKey, lastState, arrow, analysis, previous, previousId;
let attached, detaching, inputError = '';
let retry;
let candidate, lastClick, boardNotice = '', playable = false;
$('shortcut').checked = prefs.holdCtrl === 'true';
function controls() {
  const enabled = $('shortcut').checked;
  let text = inputError;
  const analysisOnly = !lastState?.freeMoves && (lastState?.kind === 'analysis' || lastState?.reviewing);
  const otherSide = lastState?.analyseBothSides && lastState.pieces && !playable && !$('move').hidden;
  if (enabled) text = inputError || (analysisOnly ? 'hintsOnly' :
    otherSide ? 'waitCtrl' :
    boardNotice || 'ctrlHelp');
  set('playStatus',text);
}
$('shortcut').onchange = () => {
  prefs.holdCtrl = $('shortcut').checked;
  retry = undefined;
  inputError = '';
  if (!$('shortcut').checked) disconnect();
  controls();
  sync();
};

function disconnect() {
  const target = attached;
  attached = undefined;
  if (target) detaching = bridge('detach',target).catch(() => {});
}
function disableInput(text) {
  inputError = text;
  $('shortcut').checked = false;
  prefs.holdCtrl = 'false';
  disconnect();
  controls();
}
function onDetach(source) {
  if (attached && source.tabId === attached.tabId) {
    attached = undefined;
    retry = undefined;
    if (source.reason === 'canceled_by_user') {
      disableInput('debuggerOff');
    } else {
      inputError = 'reconnect';
      controls();
    }
    sync();
  }
}

const delay = ms => new Promise(resolve => setTimeout(resolve,ms));

// Emit browser mouse events so the board receives ordinary board clicks.
async function clickSquare(target, point, modifiers = 0) {
  const {x,y} = point;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  await bridge('click',{...target,point:{x,y,modifiers}});
}
async function playRequested(tab, key, round, request) {
  const uci = candidate?.uci;
  const valid = () => runner && round === generation && !paused && currentTab === tab.id && currentKey === key &&
    $('shortcut').checked && playable && uci;
  if (!valid()) return;
  if (retry && retry.key === key && retry.press === request.press) {
    if (Date.now() < retry.after || (!request.holding && retry.failures >= 3)) return;
  } else retry = undefined;
  const stillActive = async () => {
    const active = await activeTab();
    return valid() && active?.id === tab.id && active.active && active.url === tab.url && chessPage(active.url)?.input;
  };
  try {
    if (attached && attached.tabId !== tab.id) disconnect();
    if (!attached) {
      await detaching;
      if (!await stillActive()) return;
      const target = {tabId:tab.id,url:tab.url};
      await bridge('attach',target);
      attached = target;
      if (!valid()) return disconnect();
      // Allow the debugger banner a layout frame before measuring the board.
      await delay(16);
    }
    // The background validates the active tab and URL on every board and mouse operation.
    if (!valid() || attached?.tabId !== tab.id) return;
    const target = {...attached,url:tab.url};
    const session = attached;
    const ask = type => boardMessage(tab.id,{type,key,uci},tab.url);
    try {
      const from = await ask('prepare');
      if (!from || !valid() || candidate?.uci !== uci || attached !== session) return;
      if (!from.resume) await clickSquare(target,from);
      if (!valid() || attached !== session) return;
      // Destination requires a confirmed source pointerdown and a fresh snapshot.
      const to = await ask('destination');
      if (!to || !valid() || attached !== session) return;
      const promotes = uci.length === 5;
      // Ctrl on the destination click asks Lichess to show the promotion menu
      // even when auto-queen is enabled.
      await clickSquare(target,to,promotes && chessPage(tab.url)?.site === 'lichess' ? 2 : 0);
      if (valid()) lastClick = {game:previous,uci};
      retry = undefined;
      inputError = '';
      controls();
      if (promotes) {
        for (let attempt=0; attempt<12 && await stillActive(); attempt++) {
          const choice = await ask('promotion');
          if (choice && valid() && attached === session) {
            await clickSquare(target,choice);
            break;
          }
          await delay(attempt < 3 ? 8 : 40);
        }
      }
    } finally {
      const delivery = await ask('finish').catch(() => {});
      // Chrome can acknowledge the command without the board receiving
      // pointerdown. Reconnect using the same bounded retry path as a detach.
      if (delivery?.missed && valid() && attached === session) throw Error('inputFailed');
    }
  } catch {
    if (await stillActive().catch(() => false)) {
      // Discard a stale session even if Chrome missed the detach notification.
      // Only a still-held key or the same unconsumed tap can request a retry.
      disconnect();
      const failures = (retry?.failures ?? 0)+1;
      retry = {key,press:request.press,failures,after:Date.now()+Math.min(3000,400*2**(failures-1))};
      inputError = 'inputFailed';
      controls();
    }
  }
}

let preview;
function discardPreview() {
  preview?.controller.abort();
  preview = undefined;
}

function cancel(stopBoard = true) {
  analysis?.abort();
  if (stopBoard) discardPreview();
  if (stopBoard && currentTab && currentKey) {
    boardMessage(currentTab,{type:'stop',key:currentKey}).catch(() => {});
  }
  currentKey = arrow = candidate = undefined;
  playable = false;
  boardNotice = '';
  controls();
}
function reset() {
  disconnect();
  cancel();
  previousId = previous = currentTab = currentUrl = undefined;
}
function message(title, details = '', context = 'waiting', turn = '') {
  $('context').classList.toggle('live', !!turn);
  set('context',context);
  set('turn',turn);
  set('message',title);
  set('detail',details);
  $('move').hidden = $('variation').hidden = true;
  $('message').hidden = false;
}

function analyse(state, refreshing = false) {
  if (state.pendingFen && state.pieces === null) {
    discardPreview();
    try {
      const game = position(state.pendingFen);
      if (game.fen() !== previous?.fen() && !game.isCheckmate() && !game.isStalemate()) {
        const controller = new AbortController();
        const result = search(game,limit,controller.signal);
        preview = {fen:game.fen(),controller,result};
        result.catch(() => {
          if (preview?.controller === controller) preview = undefined;
        });
      }
    } catch { /* Wait for the settled board when the model is incomplete. */ }
    return message('updating');
  }
  // Only an exact match, including side to move and special rights, can
  // consume the speculative result. Drop it on all other paths.
  try { analyseBoard(state,refreshing); }
  finally { discardPreview(); }
}

function analyseBoard(state, refreshing) {
  if (state.kind === 'variant') return message('variant','standardOnly');
  if (state.kind === 'over') return message('gameOver', 'analyseGame');
  if (state.kind === 'hidden') return message('inactive');
  if (state.kind === 'missing') return message('noBoard', 'waitBoard');
  const live = state.kind === 'game';
  const context = state.puzzle ? 'puzzle' : state.reviewing ? 'review' : live ? 'game' : 'analysis';
  let game;
  if (live || (state.kind === 'analysis' && 'pieces' in state)) {
    if (previousId !== state.id) previous = undefined;
    previousId = state.id;
    game = matchBoard(state, previous,previous && previous === lastClick?.game ? lastClick.uci : undefined);
    // On Lichess a redraw can briefly drop the move list for the very same
    // board. Keep the known rights instead of losing castling or en passant.
    if (live && !state.analyseBothSides && game?.approximate && previous && !previous.approximate &&
        previous.turn() === game.turn() && previous.fen().split(' ')[0] === state.pieces &&
        (state.ply == null || previous.moveNumber() === game.moveNumber())) game = previous;
    if (!game) return message(state.pieces ? 'unknownTurn' : 'updating',state.pieces ? 'showMoves' : '',context);
    previous = game;
    lastClick = undefined;
  } else {
    if (!state.fen) return message('noPosition','openFen',context);
    try { game = position(state.fen); }
    catch { return message('invalidPosition','checkPosition',context); }
  }
  const turn = game.turn() === 'w' ? 'whiteTurn' : 'blackTurn';
  if (game.isCheckmate()) return message('mate', '', context, turn);
  if (game.isStalemate()) return message('stalemate', '', context, turn);
  if (game.isInsufficientMaterial()) return message('material', '', context, turn);
  playable = state.freeMoves === true || (live && !state.reviewing && game.turn() === state.color);
  if (live && !state.analyseBothSides && !state.reviewing && !playable) return message('opponent', 'afterReply',context,turn);
  if (refreshing && arrow && !$('move').hidden) set('detail','recalculating');
  else message('searching','',context,turn);
  let calculation;
  if (preview && preview.fen === game.fen() && !game.approximate) {
    analysis = preview.controller;
    calculation = preview.result;
    preview = undefined;
  } else {
    discardPreview();
    analysis = new AbortController();
    calculation = search(game, limit, analysis.signal, ({depth, score}) => {
      set('detail',{depth,target:limit.depth,score});
    });
  }
  const {signal} = analysis;
  calculation.then(result => {
    if (signal.aborted) return;
    arrow = result.uci;
    if (playable) {
      candidate = {uci:result.uci};
      controls();
    }
    for (const field of ['from','to','san','depth','score','line']) set(field,result[field] ?? '—');
    set('detail',[
      limit.depth && result.depth < limit.depth ? 'earlyStop' : '',
      game.approximate ? 'approximate' : ''
    ].filter(Boolean));
    $('move').hidden = $('variation').hidden = false;
    $('message').hidden = true;
    controls();
    sync();
  }).catch(error => {
    if (!signal.aborted) message('analysisError',error.message,context);
  });
}

let busy = false, resync = false, generation = 0;
async function sync() {
  if (paused || !runner) return;
  if (busy) {
    // A reply or board mutation can arrive before the last click finishes.
    resync = true;
    return;
  }
  busy = true;
  const round = generation;
  let liveLichess = false;
  try {
    const tab = await activeTab();
    if (round !== generation) return;
    const page = chessPage(tab?.url);
    liveLichess = page?.site === 'lichess' && page.mode === 'game';
    // A changed FEN, move number or puzzle id invalidates the search, not Ctrl.
    const boardUrl = page?.series ?? tab?.url;
    if (currentTab !== tab?.id || currentUrl !== boardUrl) {
      cancel();
      lastState = previous = previousId = undefined;
      currentTab = tab?.id;
      currentUrl = boardUrl;
    }
    if (!page) {
      if (currentKey !== 'outside') {
        cancel();
        currentKey = 'outside';
        if (tab && !tab.url) message('denied','checkAccess');
        else message('sites','openGame');
      }
      return;
    }
    const request = {
      type:'position', key:currentKey, enabled:$('shortcut').checked,
      arrow:$('arrows').checked ? arrow : null
    };
    let response;
    try { response = await boardMessage(tab.id,request,tab.url); }
    catch {
      if (round !== generation) return;
      await bridge('inject',{tabId:tab.id,url:tab.url});
      response = await boardMessage(tab.id,request,tab.url);
    }
    if (!response?.state) return;
    const {state,key} = response;
    if (round !== generation) return;
    boardNotice = response.notice || (response.queued && playable ? 'queued' : '');
    controls();
    // Keep the session across moves and Ctrl releases to avoid banner flicker.
    if (!$('shortcut').checked) disconnect();
    if (currentKey === key) {
      if (response.ready && request.enabled && candidate && (!$('arrows').checked || request.arrow === candidate.uci)) {
        await playRequested(tab,key,round,response);
      }
      return;
    }
    // The board already accepted the new snapshot. Never send a delayed stop
    // for the previous position (it might reappear after an animation).
    cancel(false);
    currentKey = key;
    lastState = state;
    controls();
    analyse(state);
  } catch {
    if (round !== generation) return;
    if (currentKey !== 'other') {
      // A transient read failure must not send a stop that loses the
      // physical Ctrl hold. Invalidate the analysis and reread the board.
      cancel(!liveLichess);
      if (liveLichess) discardPreview();
      currentKey = 'other';
      message('connectionFailed','retryAccess');
    }
  } finally {
    busy = false;
    if (runner) publish();
    if (resync) {
      resync = false;
      void sync();
    }
  }
}

function refreshLimit() {
  if (!runner || paused || !lastState || !currentKey?.startsWith('{')) return;
  generation++;
  analysis?.abort();
  discardPreview();
  analyse(lastState,true);
  publish();
}
function restart() {
  generation++;
  reset();
  lastState = undefined;
  if (!paused) sync();
}
function showPause() {
  paused = prefs.paused === 'true';
  set('pause',paused ? 'resume' : 'pause');
}
$('pause').onclick = () => {
  prefs.paused = String(!paused);
  showPause();
};
for (const radio of modes) radio.onchange = () => {
  mode = radio.value;
  prefs.mode = mode;
  renderPresets();
  refreshLimit();
};
duration.onchange = () => {
  prefs[mode === 'depth' ? 'depthPreset' : 'duration'] = duration.value;
  showLimit();
  refreshLimit();
  if (!$('limitSettings').hidden) { input.focus(); input.select(); }
};
function applyLimit() {
  const next = parseLimit(mode,input.value);
  const depth = mode === 'depth';
  if (!next) {
    input.setAttribute('aria-invalid','true');
    set('limitHelp',depth ? 'depthInvalid' : 'timeInvalid');
    return;
  }
  const changed = limit.depth !== next.depth || limit.milliseconds !== next.milliseconds;
  prefs[depth ? 'depth' : 'seconds'] = input.value.trim();
  showLimit();
  if (changed) refreshLimit();
}
input.onchange = applyLimit;
input.onkeydown = e => {
  if (e.key === 'Enter') { e.preventDefault(); applyLimit(); }
  if (e.key === 'Escape') { e.preventDefault(); showLimit(); input.select(); }
};
$('arrows').onchange = () => { prefs.arrows = $('arrows').checked; sync(); };
const resultFields = ['context','turn','message','detail','from','to','san','depth','score','line','playStatus'];
function publish() {
  const view = JSON.stringify({
    version:2,
    fields:resultFields.map(id => values[id] ?? ''),
    hidden:['move','message','variation'].map(id => $(id).hidden)
  });
  if (prefs.backgroundView !== view) prefs.backgroundView = view;
}

function showBackgroundView() {
  if (runner || !prefs.backgroundView) return;
  const view = JSON.parse(prefs.backgroundView);
  if (view.version !== 2) return;
  resultFields.forEach((id,index) => set(id,view.fields[index]));
  ['move','message','variation'].forEach((id,index) => { $(id).hidden = view.hidden[index]; });
  $('context').classList.toggle('live',!!$('turn').textContent);
}

function showRunMode() {
  const enabled = prefs.background === 'true';
  backgroundToggle.checked = enabled;
  set('runStatus',enabled ? 'backgroundOn' : '');
  showBackgroundView();
}

let port;
function connectView() {
  port = chrome.runtime.connect({name:'chess-view'});
  port.onMessage.addListener(result => {
    if (!result?.ok) set('runStatus','startError');
  });
  port.onDisconnect.addListener(() => setTimeout(connectView,400));
  port.postMessage({enabled:prefs.background === 'true'});
}
backgroundToggle.onchange = () => {
  prefs.background = String(backgroundToggle.checked);
  showRunMode();
  port?.postMessage({enabled:backgroundToggle.checked});
};

window.addEventListener('storage',e => {
  if (e.key === 'language') return localize();
  if (e.key === 'backgroundView') return showBackgroundView();
  if (e.key === 'background') return showRunMode();
  if (e.key === 'paused') {
    showPause();
    if (runner) {
      if (paused) {
        generation++;
        cancel();
        message('paused','resumeHelp','pause');
        publish();
      } else {
        sync();
      }
    }
    return;
  }
  if (!['mode','duration','depthPreset','seconds','depth','arrows','holdCtrl'].includes(e.key)) return;
  mode = prefs.mode === 'depth' || (!prefs.mode && prefs.duration === 'depth') ? 'depth' : 'time';
  renderPresets();
  $('arrows').checked = prefs.arrows !== 'false';
  $('shortcut').checked = prefs.holdCtrl === 'true';
  if (e.key === 'holdCtrl') {
    retry = undefined;
    inputError = '';
    sync();
  }
  if (!$('shortcut').checked) disconnect();
  controls();
  if (runner && !['arrows','holdCtrl'].includes(e.key)) refreshLimit();
});

if (runner) {
  chrome.runtime.onMessage.addListener((msg,sender) => {
    if (sender.id !== chrome.runtime.id) return;
    if (msg?.target === 'runner-wake') {
      if (sender.tab?.id === currentTab && sender.frameId === 0) void sync();
      return;
    }
    if (msg?.target === 'runner-invalidated') {
      if (msg.tabId === currentTab) restart();
      else if (msg.tabId === attached?.tabId) attached = undefined;
    }
    if (msg.target === 'runner-detached') onDetach(msg);
  });
}

function setupUpdates() {
  const installed = chrome.runtime.getManifest().version;
  const releases = 'https://github.com/6hemp/tochny-hod/releases/';
  const button = $('version');
  let state, checking = false;
  renderUpdates = () => {
    // Construct links locally. Never use a URL supplied by the release body.
    const tag = typeof state?.tag === 'string' && /^v?\d{1,5}(?:\.\d{1,5}){0,3}$/.test(state.tag) ? state.tag : '';
    const version = tag.replace(/^v/,'');
    const offer = t('newerVersion')+' '+version;
    $('engineLabel').hidden = !!tag;
    button.classList.toggle('available',!!tag);
    button.textContent = tag ? '↑ '+t('updateButton')+' '+version : 'v'+installed+' ↻';
    button.title = tag ? offer : t('updatesTitle');
    button.setAttribute('aria-label',tag ? offer : t('updatesTitle')+', '+installed);
    $('closeUpdates').setAttribute('aria-label',t('closeUpdates'));
    $('installedVersion').textContent = t('installedVersion')+' '+installed;
    $('checkUpdate').disabled = checking;
    $('updateStatus').textContent = checking ? t('checkingUpdate') :
      [tag ? offer : '',state?.failed ? t('updateFailed') : !tag ? t('noUpdate') : ''].filter(Boolean).join(' · ');
    $('releasePage').hidden = $('updateHelp').hidden = !tag;
    $('downloadUpdate').hidden = !tag || !state.zip;
    if (tag) {
      $('releasePage').href = releases+'tag/'+tag;
      // The tagged tree includes the complete unpacked extension, including Stockfish.
      // Go straight to GitHub's archive host to avoid the release asset redirect.
      $('downloadUpdate').href = 'https://codeload.github.com/6hemp/tochny-hod/zip/refs/tags/'+tag;
    } else {
      $('releasePage').removeAttribute('href');
      $('downloadUpdate').removeAttribute('href');
    }
  };
  async function check(manual) {
    if (checking) return;
    checking = true;
    renderUpdates();
    try {
      const result = await chrome.runtime.sendMessage({target:'check-release',manual});
      if (result?.installed !== installed) throw Error();
      state = result;
    } catch { state = {...state,failed:true}; }
    finally { checking = false; renderUpdates(); }
  }
  button.onclick = () => $('updates').showModal();
  $('checkUpdate').onclick = () => check(true);
  chrome.storage.onChanged.addListener((changes,area)=>{
    const next = changes.releaseCheck?.newValue;
    if (area === 'local' && next?.installed === installed) {
      state = next;
      renderUpdates();
    }
  });
  void check(false);
}

window.addEventListener('pagehide',reset);
controls();
showRunMode();
showPause();
$('single').hidden = false;
if (runner) {
  if (paused) {
    message('paused','resumeHelp','pause');
    publish();
  } else warmEngine();
  sync();
  setInterval(sync,250);
} else {
  setupUpdates();
  fitPanel(popup);
  connectView();
}

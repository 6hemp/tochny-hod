import './sites.js';
import { position, matchBoard } from './chess-core.js';
import { search, parseLimit } from './engine.js';

const $ = id => document.getElementById(id);
const set = (id, value) => { $(id).textContent = value; };
const prefs = localStorage;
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
    set('runStatus','Не удалось открыть боковую панель.');
  }
};

async function bridge(op,args = {}) {
  const result = await chrome.runtime.sendMessage({target:'background-chess',op,...args});
  if (!result?.ok) throw Error(result?.error || 'Фоновое подключение недоступно.');
  return result.value;
}
const activeTab = () => bridge('active');
const boardMessage = (tabId,data,url) => bridge('board',{tabId,data,url});
const duration = $('duration'), input = $('limit');
const presets = {
  time: [[100,200,400], [750,1000,1500], [2000,4000,10000]],
  depth: [[6,10,15,16,17], [19,20,21], [22,23,28]]
};
const groupNames = ['Быстро','Обычный расчёт','Подробный анализ'];
const modes = document.querySelectorAll('input[name=mode]');
let mode = prefs.mode === 'depth' || (!prefs.mode && prefs.duration === 'depth') ? 'depth' : 'time';
let limit;

function renderPresets() {
  const depth = mode === 'depth';
  for (const radio of modes) radio.checked = radio.value === mode;
  set('presetLabel',depth ? 'Глубина поиска' : 'Время на ход');
  duration.replaceChildren();
  presets[mode].forEach((values, i) => {
    const group = document.createElement('optgroup');
    group.label = groupNames[i];
    for (const value of values) {
      const label = depth ? String(value) : String(value/1000).replace('.',',') + ' с';
      group.append(new Option(label,value));
    }
    duration.append(group);
  });
  duration.add(new Option(depth ? 'Своя глубина' : 'Своё время','custom'));
  const saved = depth ? prefs.depthPreset : prefs.duration;
  duration.value = saved || (depth && prefs.duration === 'depth' ? 'custom' : '');
  if (!duration.value) duration.value = depth ? '21' : '1500';
  showLimit();
}

function showLimit() {
  const depth = mode === 'depth';
  const custom = duration.value === 'custom';
  $('limitSettings').hidden = !custom;
  set('limitLabel',depth ? 'Полуходы' : 'Время, с');
  input.inputMode = depth ? 'numeric' : 'decimal';
  if (custom) {
    limit = parseLimit(mode,depth ? prefs.depth : prefs.seconds) || parseLimit(mode,depth ? 16 : 1.5);
  } else {
    limit = parseLimit(mode,depth ? duration.value : Number(duration.value)/1000);
  }
  input.value = String(depth ? limit.depth : limit.milliseconds / 1000).replace('.',',');
  input.removeAttribute('aria-invalid');
  set('limitHelp', depth ? 'От 1 до 30 полуходов. До 60 с на позицию.' : 'От 0,01 до 120 с. Например, 0,35.');
}
renderPresets();
$('arrows').checked = prefs.arrows !== 'false';

let paused = prefs.paused === 'true', currentTab, currentUrl, currentKey, lastState, arrow, analysis, previous, previousId;
let attached, detaching, inputError = '';
let candidate, boardNotice = '', playable = false;
$('shortcut').checked = prefs.holdCtrl === 'true';
function controls() {
  const enabled = $('shortcut').checked;
  let text = inputError;
  const analysisOnly = !lastState?.freeMoves && (lastState?.kind === 'analysis' || lastState?.reviewing);
  const otherSide = lastState?.analyseBothSides && lastState.pieces && !playable && !$('move').hidden;
  if (enabled) text = inputError || (analysisOnly ? 'Для этой позиции доступны только подсказки.' :
    otherSide ? 'Сейчас ход соперника. Ctrl сработает в ваш ход.' :
    boardNotice || 'Нажмите Ctrl для одного хода. Удерживайте для серии.');
  if ($('playStatus').textContent !== text) set('playStatus',text);
}
$('shortcut').onchange = () => {
  prefs.holdCtrl = $('shortcut').checked;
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
    disableInput('Chrome отключил отладчик. Ввод остановлен.');
  }
}

const delay = ms => new Promise(resolve => setTimeout(resolve,ms));

// Emit browser mouse events so the board receives ordinary board clicks.
async function clickSquare(target, point, modifiers = 0) {
  const {x,y} = point;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  for (const type of ['mousePressed','mouseReleased']) {
    await bridge('mouse',{...target,type,point:{x,y,modifiers}});
  }
}
async function playRequested(tab, key, round) {
  const uci = candidate?.uci;
  const valid = () => runner && round === generation && !paused && currentTab === tab.id && currentKey === key &&
    $('shortcut').checked && playable && uci;
  if (!valid()) return;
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
      await delay(180);
    }
    if (!await stillActive()) return;
    if (attached?.tabId !== tab.id) return;
    const target = {...attached,url:tab.url};
    const session = attached;
    const ask = type => boardMessage(tab.id,{type,key,uci},tab.url);
    try {
      const from = await ask('prepare');
      if (!from || !valid() || candidate?.uci !== uci || attached !== session) return;
      await clickSquare(target,from);
      await delay(45);
      if (!await stillActive()) return;
      const to = await ask('destination');
      if (!to || !valid() || attached !== session) return;
      const promotes = uci.length === 5;
      // Ctrl on the destination click asks Lichess to show the promotion menu
      // even when auto-queen is enabled.
      await clickSquare(target,to,promotes && chessPage(tab.url)?.site === 'lichess' ? 2 : 0);
      if (promotes) {
        for (let attempt=0; attempt<12 && await stillActive(); attempt++) {
          const choice = await ask('promotion');
          if (choice && valid() && attached === session) {
            await clickSquare(target,choice);
            break;
          }
          await delay(40);
        }
      }
    } finally {
      await ask('finish').catch(() => {});
    }
  } catch {
    if (await stillActive().catch(() => false)) {
      disableInput('Не удалось подключить ввод. Закройте DevTools и включите Ctrl снова.');
    }
  }
}

function cancel() {
  analysis?.abort();
  if (currentTab && currentKey) {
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
function message(title, details = '', context = 'Ожидание', turn = '') {
  $('context').classList.toggle('live', !!turn);
  set('context',context);
  set('turn',turn);
  set('message',title);
  set('detail',details);
  $('move').hidden = $('variation').hidden = true;
  $('message').hidden = false;
}

function analyse(state, refreshing = false) {
  if (state.kind === 'variant') return message('Другой вариант шахмат','Движок рассчитан на стандартные правила.');
  if (state.kind === 'over') return message('Партия завершена', 'Перейдите на доску анализа, чтобы разобрать варианты.');
  if (state.kind === 'hidden') return message('Вкладка неактивна');
  if (state.kind === 'missing') return message('Доска не найдена', 'Жду появления доски на странице.');
  const live = state.kind === 'game';
  const context = state.reviewing ? 'Просмотр партии' : live ? 'Партия' : 'Доска анализа';
  let game;
  if (live || (state.kind === 'analysis' && 'pieces' in state)) {
    if (previousId !== state.id) previous = undefined;
    previousId = state.id;
    game = matchBoard(state, previous);
    if (!game) return message(state.pieces ? 'Не определена очередь хода' : 'Обновляю доску…',state.pieces ? 'Проверьте видимость списка ходов.' : '',context);
    previous = game;
  } else {
    if (!state.fen) return message('Не вижу позицию','Под доской откройте вкладку FEN / PGN.',context);
    try { game = position(state.fen); }
    catch { return message('Недопустимая позиция','Проверьте фигуры, очередь хода и права на рокировку.',context); }
  }
  const turn = game.turn() === 'w' ? 'Ход белых' : 'Ход чёрных';
  if (game.isCheckmate()) return message('Мат', '', context, turn);
  if (game.isStalemate()) return message('Пат', '', context, turn);
  if (game.isInsufficientMaterial()) return message('Недостаточно материала для мата', '', context, turn);
  playable = state.freeMoves === true || (live && !state.reviewing && game.turn() === state.color);
  if (live && !state.analyseBothSides && !state.reviewing && !playable) return message('Ход соперника', 'Расчёт начнётся после ответа.',context,turn);
  if (refreshing && arrow && !$('move').hidden) set('detail','Пересчитываю…');
  else message('Ищу лучший ход…','',context,turn);
  const { signal } = analysis = new AbortController();
  search(game, limit, signal, ({depth, score}) => {
    set('detail','Глубина ' + depth + (limit.depth ? ' из ' + limit.depth : '') + '  ·  За белых ' + score);
  }).then(result => {
    if (signal.aborted) return;
    arrow = result.uci;
    if (playable) {
      candidate = {uci:result.uci};
      controls();
    }
    for (const field of ['from','to','san','depth','score','line']) set(field,result[field] ?? '—');
    set('detail',[
      limit.depth && result.depth < limit.depth ? 'Расчёт завершён до заданной глубины.' : '',
      game.approximate ? 'Без истории ходов. Рокировка и взятие на проходе не учтены.' : ''
    ].filter(Boolean).join(' '));
    $('move').hidden = $('variation').hidden = false;
    $('message').hidden = true;
    controls();
    sync();
  }).catch(error => {
    if (!signal.aborted) message('Ошибка анализа',error.message,context);
  });
}

let busy = false, generation = 0;
async function sync() {
  if (busy || paused || !runner) return;
  busy = true;
  const round = generation;
  try {
    const tab = await activeTab();
    if (round !== generation) return;
    if (currentTab !== tab?.id || currentUrl !== tab?.url) {
      cancel();
      lastState = previous = previousId = undefined;
      currentTab = tab?.id;
      currentUrl = tab?.url;
    }
    if (!chessPage(tab?.url)) {
      if (currentKey !== 'outside') {
        cancel();
        currentKey = 'outside';
        if (tab && !tab.url) message('Нет доступа к вкладке','Проверьте доступ расширения к сайту в Chrome.');
        else message('Lichess или Chess.com','Откройте партию или доску анализа.');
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
    boardNotice = response.notice || (response.queued && playable ? 'Сыграю один ход после расчёта. Нажмите Esc для отмены.' : '');
    controls();
    // Keep the session across moves and Ctrl releases to avoid banner flicker.
    if (!$('shortcut').checked) disconnect();
    if (currentKey === key) {
      if (response.ready && request.enabled && candidate && (!$('arrows').checked || request.arrow === candidate.uci)) {
        await playRequested(tab,key,round);
      }
      return;
    }
    cancel();
    currentKey = key;
    lastState = state;
    controls();
    analyse(state);
  } catch {
    if (round !== generation) return;
    if (currentKey !== 'other') {
      cancel();
      currentKey = 'other';
      message('Не удалось подключиться','Проверьте доступ расширения к сайту и обновите вкладку с партией.');
    }
  } finally {
    busy = false;
    if (runner) publish();
  }
}

function refreshLimit() {
  if (!runner || paused || !lastState || !currentKey?.startsWith('{')) return;
  generation++;
  analysis?.abort();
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
  set('pause',paused ? 'Продолжить' : 'Пауза');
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
    set('limitHelp',depth ? 'Введите целое число от 1 до 30.' : 'Введите от 0,01 до 120 с, до трёх знаков после запятой.');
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
    fields:resultFields.map(id => $(id).textContent),
    hidden:['move','message','variation'].map(id => $(id).hidden)
  });
  if (prefs.backgroundView !== view) prefs.backgroundView = view;
}

function showBackgroundView() {
  if (runner || !prefs.backgroundView) return;
  const view = JSON.parse(prefs.backgroundView);
  resultFields.forEach((id,index) => set(id,view.fields[index]));
  ['move','message','variation'].forEach((id,index) => { $(id).hidden = view.hidden[index]; });
  $('context').classList.toggle('live',!!$('turn').textContent);
}

function showRunMode() {
  const enabled = prefs.background === 'true';
  backgroundToggle.checked = enabled;
  set('runStatus',enabled ? 'Фоновый режим включён.' : '');
  showBackgroundView();
}

let port;
function connectView() {
  port = chrome.runtime.connect({name:'chess-view'});
  port.onMessage.addListener(result => {
    if (!result?.ok) set('runStatus','Не удалось запустить анализ.');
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
  if (e.key === 'backgroundView') return showBackgroundView();
  if (e.key === 'background') return showRunMode();
  if (e.key === 'paused') {
    showPause();
    if (runner) {
      if (paused) {
        generation++;
        cancel();
        message('Анализ приостановлен','Нажмите «Продолжить», чтобы снова видеть подсказки.','Пауза');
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
  if (!$('shortcut').checked) disconnect();
  controls();
  if (runner && !['arrows','holdCtrl'].includes(e.key)) refreshLimit();
});

if (runner) {
  chrome.runtime.onMessage.addListener((msg,sender) => {
    if (sender.id !== chrome.runtime.id) return;
    if (msg?.target === 'runner-invalidated') {
      if (msg.tabId === currentTab) restart();
      else if (msg.tabId === attached?.tabId) attached = undefined;
    }
    if (msg.target === 'runner-detached') onDetach(msg);
  });
}

window.addEventListener('pagehide',reset);
controls();
showRunMode();
showPause();
$('single').hidden = false;
if (runner) {
  if (paused) {
    message('Анализ приостановлен','Нажмите «Продолжить», чтобы снова видеть подсказки.','Пауза');
    publish();
  }
  sync();
  setInterval(sync,250);
} else {
  connectView();
}

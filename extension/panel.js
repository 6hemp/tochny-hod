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
const activeTab = async () => runner ? bridge('active') :
  (await chrome.tabs.query({active:true,currentWindow:true}))[0];
const boardMessage = (tabId,data) => runner ? bridge('board',{tabId,data}) : chrome.tabs.sendMessage(tabId,data);
const runsHere = () => runner ? prefs.background === 'true' : !popup && prefs.background !== 'true';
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

let paused = false, currentTab, currentKey, arrow, analysis, previous, previousId;
let attached, detaching, inputError = '';
let candidate, boardNotice = '', playable = false;
$('shortcut').checked = prefs.holdCtrl === 'true';
function controls() {
  const enabled = $('shortcut').checked;
  let text = inputError;
  if (enabled) text = inputError || boardNotice || 'Нажмите Ctrl для одного хода. Удерживайте для серии.';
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
  if (target) detaching = (runner ? bridge('detach',target) : chrome.debugger.detach(target)).catch(() => {});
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
if (!runner) chrome.debugger.onDetach.addListener(onDetach);

const delay = ms => new Promise(resolve => setTimeout(resolve,ms));

// Emit browser mouse events so Chessground receives ordinary board clicks.
async function clickSquare(target, point, modifiers = 0) {
  const {x,y} = point;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  for (const type of ['mousePressed','mouseReleased']) {
    if (runner) await bridge('mouse',{...target,type,point:{x,y,modifiers}});
    else await chrome.debugger.sendCommand(target,'Input.dispatchMouseEvent',{
      type,x,y,button:'left',clickCount:1,modifiers
    });
  }
}
async function playRequested(tab, key, round) {
  const valid = () => runsHere() && round === generation && !paused && currentTab === tab.id && currentKey === key &&
    $('shortcut').checked && playable && candidate;
  if (!valid()) return;
  const stillActive = async () => {
    const active = runner ? await activeTab() : await chrome.tabs.get(tab.id);
    return valid() && active?.id === tab.id && active.active && active.url === tab.url && active.url.startsWith('https://lichess.org/');
  };
  try {
    if (!attached) {
      await detaching;
      if (!await stillActive()) return;
      const target = {tabId:tab.id};
      if (runner) await bridge('attach',target);
      else await chrome.debugger.attach(target,'1.3');
      attached = target;
      await delay(180);
    }
    if (attached?.tabId !== tab.id || !await stillActive()) return disconnect();
    const target = attached;
    const uci = candidate.uci;
    const ask = type => boardMessage(tab.id,{type,key,uci});
    try {
      const from = await ask('prepare');
      if (!from || !valid() || attached !== target) return;
      await clickSquare(target,from);
      await delay(45);
      if (!await stillActive()) return;
      const to = await ask('destination');
      if (!to || !valid() || attached !== target) return;
      const promotes = uci.length === 5;
      // Ctrl on the destination click asks Lichess to show the promotion menu
      // even when auto-queen is enabled.
      await clickSquare(target,to,promotes ? 2 : 0);
      if (promotes) {
        for (let attempt=0; attempt<12 && await stillActive(); attempt++) {
          const choice = await ask('promotion');
          if (choice && valid() && attached === target) {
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
    if (valid()) disableInput('Не удалось подключить ввод. Закройте DevTools и включите Ctrl снова.');
    else disconnect();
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
  $('single').hidden = true;
  controls();
}
function reset() {
  disconnect();
  cancel();
  previousId = previous = currentTab = undefined;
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

function analyse(state) {
  if (state.kind === 'variant') return message('Другой вариант шахмат','Движок рассчитан на стандартные правила.');
  if (state.kind === 'over') return message('Партия завершена', 'Перейдите на доску анализа, чтобы разобрать варианты.');
  if (state.kind === 'hidden') return message('Вкладка неактивна');
  if (state.kind === 'missing') return message('Доска не найдена', 'Откройте партию или доску анализа.');
  const live = state.kind === 'game';
  const context = state.reviewing ? 'Просмотр партии' : live ? 'Партия' : 'Доска анализа';
  let game;
  if (live) {
    if (previousId !== state.id) previous = undefined;
    previousId = state.id;
    game = matchBoard(state, previous);
    if (!game) return message(state.pieces ? 'Не определена очередь хода' : 'Обновляю доску…',state.pieces ? 'Проверьте видимость списка ходов.' : '',context);
    previous = game;
    $('single').hidden = !!state.reviewing;
  } else {
    if (!state.fen) return message('Не вижу позицию','Под доской откройте вкладку FEN / PGN.',context);
    try { game = position(state.fen); }
    catch { return message('Недопустимая позиция','Проверьте фигуры, очередь хода и права на рокировку.',context); }
  }
  const turn = game.turn() === 'w' ? 'Ход белых' : 'Ход чёрных';
  if (game.isCheckmate()) return message('Мат', '', context, turn);
  if (game.isStalemate()) return message('Пат', '', context, turn);
  if (game.isInsufficientMaterial()) return message('Недостаточно материала для мата', '', context, turn);
  playable = live && !state.reviewing && game.turn() === state.color;
  if (live && !state.reviewing && !playable) return message('Ход соперника', 'Расчёт начнётся после ответа.',context,turn);
  message('Ищу лучший ход…','',context,turn);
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
    sync();
  }).catch(error => {
    if (!signal.aborted) message('Ошибка анализа',error.message,context);
  });
}

let busy = false, generation = 0;
async function sync() {
  if (busy || paused || !runsHere()) return;
  busy = true;
  const round = generation;
  try {
    const tab = await activeTab();
    if (round !== generation) return;
    if (currentTab !== tab?.id) { reset(); currentTab = tab?.id; }
    if (!tab?.url?.startsWith('https://lichess.org/')) {
      if (currentKey !== 'outside') {
        disconnect();
        cancel();
        currentKey = 'outside';
        message('Откройте Lichess','Откройте партию или доску анализа.');
      }
      return;
    }
    const request = {
      type:'position', key:currentKey, enabled:$('shortcut').checked,
      arrow:$('arrows').checked ? arrow : null
    };
    let response;
    try { response = await boardMessage(tab.id,request); }
    catch {
      if (round !== generation) return;
      if (runner) await bridge('inject',{tabId:tab.id});
      else await chrome.scripting.executeScript({target:{tabId:tab.id},files:['board.js']});
      response = await boardMessage(tab.id,request);
    }
    const {state,key} = response;
    if (round !== generation) return;
    boardNotice = response.notice || (response.queued && playable ? 'Сыграю один ход после расчёта. Нажмите Esc для отмены.' : '');
    controls();
    // Keep the session across moves and Ctrl releases to avoid banner flicker.
    if (!$('shortcut').checked || !['game','hidden'].includes(state.kind)) disconnect();
    if (currentKey === key) {
      if (response.ready && request.enabled && candidate) await playRequested(tab,key,round);
      return;
    }
    cancel();
    currentKey = key;
    analyse(state);
  } catch {
    if (round !== generation) return;
    if (currentKey !== 'other') {
      disconnect();
      cancel();
      currentKey = 'other';
      message('Не удалось подключиться','Проверьте доступ расширения к lichess.org и обновите вкладку с партией.');
    }
  } finally {
    busy = false;
    if (runner) publish();
  }
}

function restart(keepDebugger = false) {
  generation++;
  if (keepDebugger) cancel();
  else reset();
  if (paused) message('Анализ приостановлен','Нажмите «Продолжить», чтобы снова видеть подсказки.', 'Пауза');
  else sync();
}
$('pause').onclick = () => {
  paused = !paused;
  set('pause',paused ? 'Продолжить' : 'Пауза');
  restart(!paused);
};
for (const radio of modes) radio.onchange = () => {
  mode = radio.value;
  prefs.mode = mode;
  renderPresets();
  restart(true);
};
duration.onchange = () => {
  prefs[mode === 'depth' ? 'depthPreset' : 'duration'] = duration.value;
  showLimit();
  restart(true);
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
  if (changed) restart(true);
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
    hidden:['move','message','variation','single'].map(id => $(id).hidden)
  });
  if (prefs.backgroundView !== view) prefs.backgroundView = view;
}

function showBackgroundView() {
  if (runner || popup || prefs.background !== 'true' || !prefs.backgroundView) return;
  const view = JSON.parse(prefs.backgroundView);
  resultFields.forEach((id,index) => set(id,view.fields[index]));
  ['move','message','variation','single'].forEach((id,index) => { $(id).hidden = view.hidden[index]; });
  $('context').classList.toggle('live',!!$('turn').textContent);
}

function showRunMode() {
  const enabled = prefs.background === 'true';
  backgroundToggle.checked = enabled;
  $('pause').hidden = enabled && !runner;
  if (popup) $('single').hidden = false;
  set('runStatus',enabled ? 'Анализ продолжится после закрытия окна.' : '');
  showBackgroundView();
}

async function setBackground(enabled) {
  backgroundToggle.disabled = true;
  if (enabled && prefs.background !== 'true') delete prefs.backgroundView;
  prefs.background = String(enabled);
  if (enabled && !runner) { generation++; reset(); }
  showRunMode();
  try {
    await detaching;
    const result = await chrome.runtime.sendMessage({target:'background-settings',enabled});
    if (!result?.ok) throw Error(result?.error);
  } catch {
    prefs.background = 'false';
    showRunMode();
    set('runStatus','Не удалось переключить фоновый режим.');
  } finally {
    backgroundToggle.disabled = false;
    if (runsHere()) restart();
  }
}
backgroundToggle.onchange = () => setBackground(backgroundToggle.checked);

window.addEventListener('storage',e => {
  if (e.key === 'backgroundView') return showBackgroundView();
  if (e.key === 'background') {
    generation++;
    reset();
    showRunMode();
    if (runsHere()) restart();
    return;
  }
  if (!['mode','duration','depthPreset','seconds','depth','arrows','holdCtrl'].includes(e.key)) return;
  mode = prefs.mode === 'depth' || (!prefs.mode && prefs.duration === 'depth') ? 'depth' : 'time';
  renderPresets();
  $('arrows').checked = prefs.arrows !== 'false';
  $('shortcut').checked = prefs.holdCtrl === 'true';
  if (!$('shortcut').checked) disconnect();
  controls();
  if (runsHere() && !['arrows','holdCtrl'].includes(e.key)) restart(true);
});

if (runner) {
  chrome.runtime.onMessage.addListener((msg,sender) => {
    if (sender.id !== chrome.runtime.id || msg?.tabId !== currentTab) return;
    if (msg.target === 'runner-invalidated') restart();
    if (msg.target === 'runner-detached') onDetach(msg);
  });
} else if (!popup) {
  chrome.tabs.onActivated.addListener(() => { if (runsHere()) restart(); });
  chrome.tabs.onUpdated.addListener((id, change) => {
    if (runsHere() && id === currentTab &&
        (change.status === 'loading' || (change.url && !change.url.startsWith('https://lichess.org/')))) restart();
  });
}

window.addEventListener('pagehide',reset);
showRunMode();
controls();
if (!runner && backgroundToggle.checked) void setBackground(true);
sync();
if (!popup) setInterval(sync,250);

import { position, matchBoard } from './chess-core.js';
import { search, parseLimit } from './engine.js';

const $ = id => document.getElementById(id);
const set = (id, value) => { $(id).textContent = value; };
const prefs = localStorage;
const duration = $('duration'), input = $('limit');
duration.value = prefs.duration || '1500';
if (!duration.value) duration.value = '1500';
let limit;
function showLimit() {
  const depth = duration.value === 'depth';
  const custom = duration.value === 'custom';
  $('limitSettings').hidden = !(depth || custom);
  set('limitLabel',depth ? 'Глубина' : 'Время, с');
  input.inputMode = depth ? 'numeric' : 'decimal';
  const saved = depth ? prefs.depth : prefs.seconds;
  const raw = depth || custom ? (parseLimit(duration.value,saved) ? saved : depth ? '16' : '1,5') : Number(duration.value)/1000;
  limit = parseLimit(duration.value,raw);
  input.value = String(depth ? limit.depth : limit.milliseconds / 1000).replace('.',',');
  input.removeAttribute('aria-invalid');
  set('limitHelp', depth ? 'От 1 до 30 полуходов. До 60 с на позицию.' : 'От 0,01 до 120 с. Например, 0,35.');
}
showLimit();
$('arrows').checked = prefs.arrows !== 'false';

let paused = false, currentTab, currentKey, arrow, analysis, previous, previousId;
let attached, inputError = '';
let candidate, keyboard = false, boardNotice = '', holding = false, playable = false;
$('shortcut').checked = prefs.holdCtrl === 'true';
function controls() {
  const enabled = $('shortcut').checked;
  $('keyboardSettings').hidden = !enabled || keyboard;
  $('warning').hidden = !enabled;
  let text = inputError;
  if (enabled && !keyboard) text = 'Включите в Lichess ввод ходов с клавиатуры и обновите вкладку с партией.';
  else if (enabled) text = inputError || boardNotice || (holding
    ? (playable ? 'Ctrl зажат. Сыграю, когда ход будет готов.' : 'Ctrl зажат. Жду своей очереди.')
    : 'Нажмите Ctrl для одного хода. Удерживайте для серии.');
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
  if (target) chrome.debugger.detach(target).catch(() => {});
}
function disableInput(text) {
  inputError = text;
  $('shortcut').checked = false;
  prefs.holdCtrl = 'false';
  disconnect();
  controls();
}
chrome.debugger.onDetach.addListener(source => {
  if (attached && source.tabId === attached.tabId) {
    attached = undefined;
    disableInput('Chrome отключил отладчик. Ввод остановлен.');
  }
});

// Only the side panel can issue this fixed keyboard command. The page never
// chooses a debugger target, method or parameters.
async function playRequested(tab, key, round) {
  const valid = () => round === generation && !paused && currentTab === tab.id && currentKey === key &&
    $('shortcut').checked && playable && candidate;
  if (!valid()) return;
  const stillActive = async () => {
    const active = await chrome.tabs.get(tab.id);
    return valid() && active.active && active.url === tab.url && active.url.startsWith('https://lichess.org/');
  };
  try {
    if (!attached) {
      if (!await stillActive()) return;
      const target = {tabId:tab.id};
      await chrome.debugger.attach(target,'1.3');
      attached = target;
    }
    if (attached?.tabId !== tab.id || !await stillActive()) return disconnect();
    const prepared = await chrome.tabs.sendMessage(tab.id,{type:'prepare',key,san:candidate.san});
    if (prepared && valid() && attached?.tabId === tab.id) {
      await chrome.debugger.sendCommand(attached,'Input.dispatchKeyEvent',{
        type:'keyUp', key:'F24', code:'F24', windowsVirtualKeyCode:135, modifiers:holding ? 2 : 0
      });
    }
  } catch {
    if (valid()) disableInput('Не удалось подключить ввод. Закройте DevTools и включите Ctrl снова.');
    else disconnect();
  }
}

function cancel() {
  analysis?.abort();
  if (currentTab && currentKey) {
    chrome.tabs.sendMessage(currentTab,{type:'stop',key:currentKey}).catch(() => {});
  }
  currentKey = arrow = candidate = undefined;
  playable = holding = false;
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
      candidate = {san:result.san};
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
  if (busy || paused) return;
  busy = true;
  const round = generation;
  try {
    const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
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
      san:$('shortcut').checked ? candidate?.san : undefined,
      arrow:$('arrows').checked ? arrow : null
    };
    let response;
    try { response = await chrome.tabs.sendMessage(tab.id,request); }
    catch {
      if (round !== generation) return;
      await chrome.scripting.executeScript({target:{tabId:tab.id},files:['board.js']});
      response = await chrome.tabs.sendMessage(tab.id,request);
    }
    const {state,key} = response;
    if (round !== generation) return;
    keyboard = response.keyboard;
    boardNotice = response.notice || (response.queued && playable ? 'Сыграю один ход после расчёта. Нажмите Esc для отмены.' : '');
    holding = response.holding;
    controls();
    if (!holding || !$('shortcut').checked) disconnect();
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
  } finally { busy = false; }
}

function restart() {
  generation++;
  reset();
  if (paused) message('Анализ приостановлен','Нажмите «Продолжить», чтобы снова видеть подсказки.', 'Пауза');
  else sync();
}
$('pause').onclick = () => {
  paused = !paused;
  set('pause',paused ? 'Продолжить' : 'Пауза');
  restart();
};
duration.onchange = () => {
  prefs.duration = duration.value;
  showLimit();
  restart();
  if (!$('limitSettings').hidden) { input.focus(); input.select(); }
};
function applyLimit() {
  const next = parseLimit(duration.value,input.value);
  const depth = duration.value === 'depth';
  if (!next) {
    input.setAttribute('aria-invalid','true');
    set('limitHelp',depth ? 'Введите целое число от 1 до 30.' : 'Введите от 0,01 до 120 с, до трёх знаков после запятой.');
    return;
  }
  const changed = limit.depth !== next.depth || limit.milliseconds !== next.milliseconds;
  prefs[depth ? 'depth' : 'seconds'] = input.value.trim();
  showLimit();
  if (changed) restart();
}
input.onchange = applyLimit;
input.onkeydown = e => {
  if (e.key === 'Enter') { e.preventDefault(); applyLimit(); }
  if (e.key === 'Escape') { e.preventDefault(); showLimit(); input.select(); }
};
$('arrows').onchange = () => { prefs.arrows = $('arrows').checked; sync(); };
chrome.tabs.onActivated.addListener(restart);
chrome.tabs.onUpdated.addListener((id, change) => {
  if (id === currentTab && (change.status === 'loading' || (change.url && !change.url.startsWith('https://lichess.org/')))) restart();
});

window.addEventListener('pagehide',reset);
sync();
setInterval(sync,250);

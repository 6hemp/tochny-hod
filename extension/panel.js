import { verifyGame, position, matchBoard } from './chess-core.js';
import { search } from './engine.js';

const $ = id => document.getElementById(id);
const set = (id, value) => { $(id).textContent = value; };
const prefs = localStorage;
$('duration').value = prefs.duration || '1500';
$('arrows').checked = prefs.arrows !== 'false';

let paused = false, currentTab, currentKey, arrow, analysis, previous, previousId;
let candidate, keyboard = false, boardNotice = '', holding = false, playable = false;
$('shortcut').checked = prefs.shortcut === 'true';
function controls() {
  const enabled = $('shortcut').checked;
  $('keyboardSettings').hidden = !enabled || keyboard;
  $('warning').hidden = !enabled;
  let text = '';
  if (enabled && !keyboard) text = 'Включите в Lichess ввод ходов с клавиатуры и обновите вкладку с партией.';
  else if (enabled) text = boardNotice || (holding
    ? (candidate ? 'Отпустите Ctrl для хода ' + candidate.san + '.' : 'Ctrl зажат. Идёт расчёт…')
    : candidate ? 'Нажмите и отпустите Ctrl для хода ' + candidate.san + '.' : '');
  if ($('playStatus').textContent !== text) set('playStatus',text);
}
$('shortcut').onchange = () => {
  prefs.shortcut = $('shortcut').checked;
  controls();
  sync();
};

function cancel() {
  analysis?.abort();
  if (currentTab && (playable || arrow)) {
    chrome.tabs.sendMessage(currentTab,{type:'stop',key:currentKey}).catch(() => {});
  }
  currentKey = arrow = candidate = undefined;
  playable = holding = false;
  boardNotice = '';
  $('single').hidden = true;
  controls();
}
function reset() {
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
  if (state.kind === 'blocked') return message('Подсказки отключены', 'Не удалось подтвердить игру со встроенным компьютером Lichess.');
  if (state.kind === 'over') return message('Партия завершена', 'Перейдите на доску анализа, чтобы разобрать варианты.');
  if (state.kind === 'hidden') return message('Вкладка неактивна');
  if (state.kind === 'missing') return message('Доска не найдена', 'Откройте доску анализа или начните партию с компьютером.');
  const training = state.kind === 'ai';
  const context = state.reviewing ? 'Просмотр партии' : training ? 'Против компьютера' : 'Доска анализа';
  let game, verified;
  if (training) {
    try { verified = verifyGame(state.local,state.id); }
    catch (error) { return message('Подсказки отключены',error.message); }
    if (previousId !== state.id) previous = undefined;
    previousId = state.id;
    game = matchBoard(state, verified, previous);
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
  if (training && !state.reviewing && game.turn() !== verified.color) return message('Ход компьютера', 'Подсказка появится после ответа соперника.',context,turn);
  playable = training && !state.reviewing;
  if (playable && $('shortcut').checked) queueMicrotask(sync);
  message('Ищу лучший ход…','',context,turn);
  const { signal } = analysis = new AbortController();
  search(game, Number($('duration').value), signal, ({depth, score}) => {
    set('detail','Глубина ' + depth + '  ·  За белых ' + score);
  }).then(result => {
    if (signal.aborted) return;
    arrow = result.uci;
    if (training && !state.reviewing) {
      candidate = {san:result.san};
      controls();
    }
    for (const field of ['from','to','san','depth','score','line']) set(field,result[field] ?? '—');
    set('detail',game.approximate ? 'Без истории ходов. Рокировка и взятие на проходе не учтены.' : '');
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
        cancel();
        currentKey = 'outside';
        message('Откройте Lichess','Начните игру с компьютером или выберите доску анализа по ссылке ниже.');
      }
      return;
    }
    const request = {
      type:'position', key:currentKey, enabled:playable && $('shortcut').checked,
      arrow:$('arrows').checked ? arrow : null, play:$('shortcut').checked ? candidate?.san : null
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
    boardNotice = response.notice;
    holding = response.holding;
    controls();
    if (currentKey === key) return;
    cancel();
    currentKey = key;
    analyse(state);
  } catch {
    if (round !== generation) return;
    if (currentKey !== 'other') {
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
$('duration').onchange = () => { prefs.duration = $('duration').value; cancel(); sync(); };
$('arrows').onchange = () => { prefs.arrows = $('arrows').checked; sync(); };
chrome.tabs.onActivated.addListener(restart);
chrome.tabs.onUpdated.addListener((id, change) => {
  if (id === currentTab && change.status === 'loading') restart();
});

window.addEventListener('pagehide',reset);
sync();
setInterval(sync,350);

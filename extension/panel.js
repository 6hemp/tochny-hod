import { verifyGame, position, matchBoard } from './chess-core.js';
import { search } from './engine.js';
import { runBot, gameId } from './bot.js';

const $ = id => document.getElementById(id);
const set = (id, value) => { $(id).textContent = value; };
const prefs = localStorage;
$('duration').value = prefs.duration || '1500';
$('arrows').checked = prefs.arrows !== 'false';

let paused = false, auto, currentTab, currentKey, arrow, analysis, verification, previous;
function cancel() {
  analysis?.abort();
  currentKey = arrow = undefined;
}
function reset() {
  cancel();
  verification?.controller.abort();
  verification = previous = currentTab = undefined;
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

function verify(id, local) {
  const controller = new AbortController();
  const entry = verification = { id, controller };
  message('Проверяю соперника…');
  if (local) {
    try { entry.game = verifyGame(local,id); return; }
    catch { /* Older versions of the site use a different game schema. */ }
  }
  fetch('https://lichess.org/game/export/' + id + '?moves=true&clocks=false&evals=false', {
    credentials:'omit', cache:'no-store', redirect:'error', headers:{ Accept:'application/json' },
    signal:controller.signal
  }).then(async response => {
    if (!response.ok) throw Error(response.status === 429
      ? 'Лимит запросов Lichess. Повторите через минуту.' : 'Не удалось проверить тип партии на Lichess.');
    entry.game = verifyGame(await response.json(), id);
  }).catch(error => {
    if (controller.signal.aborted) return;
    entry.error = error instanceof TypeError ? 'Проверьте соединение и откройте партию заново.' : error.message;
  });
}

function analyse(state) {
  if (state.kind === 'verify') {
    if (verification?.id !== state.id) {
      verification?.controller.abort();
      previous = undefined;
      verify(state.id, state.local);
    } else if (verification.error) message('Анализ недоступен', verification.error);
    return;
  }
  if (state.kind === 'over') return message('Партия завершена', 'Перейдите на доску анализа, чтобы разобрать варианты.');
  if (state.kind === 'past') return message('Вернитесь к последнему ходу');
  if (state.kind === 'hidden') return message('Вкладка неактивна');
  if (state.kind === 'missing') return message('Доска не найдена', 'Откройте доску анализа или начните партию с компьютером.');
  const training = state.kind === 'ai';
  const context = training ? 'Против компьютера' : 'Доска анализа';
  let game;
  if (training) {
    game = matchBoard(state, verification?.game, previous);
    if (!game) return message('Сверяю позицию…','Если позиция не обновляется, включите список ходов и обычную 2D-доску.',context);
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
  if (training && game.turn() !== verification.game.color) return message('Ход компьютера', 'Подсказка появится после ответа соперника.',context,turn);
  message('Ищу лучший ход…','',context,turn);
  const { signal } = analysis = new AbortController();
  search(game, Number($('duration').value), signal, ({depth, score}) => {
    set('detail','Глубина ' + depth + '  ·  За белых ' + score);
  }).then(result => {
    if (signal.aborted) return;
    arrow = result.uci;
    for (const field of ['from','to','san','depth','score','line']) set(field,result[field] ?? '—');
    set('detail','');
    $('move').hidden = $('variation').hidden = false;
    $('message').hidden = true;
  }).catch(error => {
    if (!signal.aborted) message('Ошибка анализа',error.message,context);
  });
}

let busy = false, generation = 0;
async function sync() {
  if (busy || paused || !$('bot').hidden) return;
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
    const {state,key} = await chrome.tabs.sendMessage(tab.id, {
      type:'position', approved:verification?.game?.id, key:currentKey,
      arrow:$('arrows').checked ? arrow : null
    });
    if (round !== generation) return;
    if (currentKey === key && state.kind !== 'verify') return;
    cancel();
    currentKey = key;
    analyse(state);
  } catch {
    if (round !== generation) return;
    if (currentKey !== 'other') {
      cancel();
      currentKey = 'other';
      message('Выберите доску','Откройте анализ или партию с компьютером. Если вы только установили расширение, обновите страницу Lichess.');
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

function mode(bot) {
  if (auto) return;
  $('hintsTab').setAttribute('aria-pressed',String(!bot));
  $('botTab').setAttribute('aria-pressed',String(bot));
  $('bot').hidden = !bot;
  $('hints').hidden = bot;
  $('token').value = '';
  restart();
}
$('hintsTab').onclick = () => mode(false);
$('botTab').onclick = async () => {
  mode(true);
  const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
  if (!$('game').value) $('game').value = gameId(tab?.url || '') || '';
};

function botStatus(status, detail = '') {
  set('botStatus',status);
  set('botDetail',detail);
}
$('connect').onsubmit = async event => {
  event.preventDefault();
  if (auto) return;
  const id = gameId($('game').value), token = $('token').value.trim();
  if (!id || !token) return botStatus('Проверьте данные','Нужны ссылка на партию Lichess и токен аккаунта BOT.');
  $('token').value = '';
  $('connect').hidden = $('hintsTab').disabled = true;
  $('stop').hidden = false;
  botStatus('Подключаюсь…',id);
  const {signal} = auto = new AbortController();
  let last = '';
  try {
    await runBot({id,token,signal,search, update:({status,move}) => {
      if (move) last = ' · ' + move.from + ' → ' + move.to + ' (' + move.san + ')';
      botStatus(status,id + last);
    }});
  } catch (error) {
    if (signal.aborted) botStatus('Автоигра остановлена','Партия остаётся открытой на Lichess.');
    else botStatus('Автоигра недоступна',error instanceof TypeError ? 'Проверьте соединение с Lichess.' : error.message);
  } finally {
    auto = undefined;
    $('connect').hidden = $('hintsTab').disabled = false;
    $('stop').hidden = true;
  }
};
$('stop').onclick = () => auto?.abort();
window.addEventListener('pagehide', () => { auto?.abort(); reset(); });
sync();
setInterval(sync, 450);

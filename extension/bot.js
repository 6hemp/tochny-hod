import { replay, moveInfo } from './chess-core.js';

export function gameId(value) {
  return value.trim().match(/^(?:https:\/\/lichess\.org\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4}|\/(?:white|black))?\/?(?:[?#].*)?$/)?.[1];
}

export async function* events(body) {
  let buffer = '';
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      buffer += value;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) if (line.trim()) yield JSON.parse(line);
      if (buffer.length > 200000) throw Error('Слишком длинное сообщение Lichess.');
    }
    if (buffer.trim()) yield JSON.parse(buffer);
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function runBot({id, token, signal, search, update, request = fetch}) {
  if (!/^[a-zA-Z0-9]{8}$/.test(id) || !token) throw Error('Укажите партию и токен.');
  const session = new AbortController();
  const stop = () => session.abort(signal.reason);
  signal.throwIfAborted();
  signal.addEventListener('abort', stop, {once:true});

  async function api(path, method = 'GET', abort = session.signal) {
    abort.throwIfAborted();
    const res = await request('https://lichess.org/api/' + path, {
      method, signal:abort, credentials:'omit', cache:'no-store', redirect:'error',
      headers:{ Authorization:'Bearer ' + token, Accept:path.includes('/stream/') ? 'application/x-ndjson' : 'application/json' }
    });
    if (res.status === 429) throw Error('Лимит запросов Lichess. Подождите минуту.');
    if (res.status === 401 || res.status === 403) throw Error('Проверьте токен BOT и разрешение bot:play.');
    if (!res.ok) throw Error('Ошибка Lichess (' + res.status + '). Проверьте ссылку и состояние партии.');
    return res;
  }

  let task, failure, full, color, lastMoves;
  const cancelTask = () => task?.abort();
  session.signal.addEventListener('abort', cancelTask);
  try {
    const me = await (await api('account')).json();
    if (!me.id || me.title !== 'BOT') throw Error('Токен должен принадлежать аккаунту BOT.');
    const res = await api('bot/game/stream/' + id);
    for await (const event of events(res.body)) {
      session.signal.throwIfAborted();
      if (event.type === 'gameFull') {
        full = event;
        color = ['white','black'].find(side => full[side]?.id === me.id);
        if (!color || full.id !== id) throw Error('Этот бот не участвует в указанной партии.');
        if (full.variant?.key !== 'standard') throw Error('Выберите партию по классическим правилам.');
      } else if (event.type !== 'gameState') continue;
      const state = event.type === 'gameFull' ? event.state : event;
      if (!full || typeof state?.moves !== 'string') throw Error('Не получены данные партии.');
      if (state.status !== 'started') {
        cancelTask();
        update({status:'Партия завершена', done:true});
        return;
      }
      if (lastMoves === state.moves) continue;
      lastMoves = state.moves;
      cancelTask();
      const game = replay(state.moves.trim().split(/\s+/).filter(Boolean), full.initialFen || 'startpos');
      if (game.turn() !== color[0] || game.isCheckmate() || game.isStalemate()) {
        update({status:'Ожидаю ход соперника'});
        continue;
      }
      const remaining = state[color[0]+'time'];
      const budget = remaining > 0 ? Math.max(50, Math.min(1200, Math.floor(remaining / 35))) : 1000;
      const job = task = new AbortController();
      update({status:'Бот выбирает ход…'});
      // Keep reading the stream while thinking, so a takeback or game end cancels the job.
      search(game, budget, job.signal).then(async result => {
        job.signal.throwIfAborted();
        const move = moveInfo(game, result.uci);
        await api('bot/game/' + id + '/move/' + move.uci, 'POST', job.signal);
        if (!job.signal.aborted) update({status:'Ход отправлен', move});
      }).catch(error => {
        if (job.signal.aborted) return;
        failure = error;
        session.abort(error);
      });
    }
    throw Error('Связь с Lichess прервалась. Подключитесь к партии заново.');
  } catch (error) {
    throw failure || error;
  } finally {
    session.abort();
    signal.removeEventListener('abort', stop);
  }
}

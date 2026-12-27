import { moveInfo, scoreText } from './chess-core.js';

export function parseLimit(mode, input) {
  const raw = String(input).trim().replace(',', '.');
  if (mode === 'depth') {
    const depth = Number(raw);
    if (!/^\d+$/.test(raw) || depth < 1 || depth > 30) return null;
    return {depth, milliseconds:60000};
  }
  if (!/^(?:\d+|\d*\.\d{1,3})$/.test(raw)) return null;
  const milliseconds = Math.round(Number(raw)*1000);
  return milliseconds >= 10 && milliseconds <= 120000 ? {milliseconds} : null;
}

export function search(game, limit, signal, progress = () => {}) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const {milliseconds, depth:target} = limit;
    const engine = new Worker('vendor/stockfish-19-lite-single.js');
    const timer = setTimeout(() => fail(Error('Движок не ответил вовремя. Повторите анализ.')), milliseconds + 12000);
    function close() {
      signal.removeEventListener('abort', cancel);
      clearTimeout(timer);
      engine.terminate();
    }
    function fail(error) { close(); reject(error); }
    function cancel() { fail(signal.reason); }
    signal.addEventListener('abort', cancel, {once:true});
    engine.onerror = () => fail(Error('Не удалось запустить Stockfish. Проверьте файлы расширения.'));
    let depth = 0, score, pv = [];
    engine.onmessage = ({data}) => {
      if (signal.aborted) return;
      if (data === 'uciok') {
        engine.postMessage('isready');
      } else if (data === 'readyok') {
        engine.postMessage('position fen ' + game.fen());
        engine.postMessage('go movetime ' + milliseconds + (target ? ' depth ' + target : ''));
      } else if (data.startsWith('info depth ')) {
        const info = data.match(/^info depth (\d+).* score (cp|mate) (-?\d+).* pv (.+)$/);
        if (!info) return;
        depth = Number(info[1]);
        score = scoreText({unit:info[2], value:Number(info[3])}, game.turn());
        pv = info[4].trim().split(/\s+/);
        progress({ depth, score });
      } else if (data.startsWith('bestmove ')) {
        close();
        try {
          const uci = data.split(' ')[1];
          if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) throw Error();
          resolve({...moveInfo(game, uci, pv), depth, score});
        } catch { reject(Error('Движок не вернул допустимый ход.')); }
      }
    };
    engine.postMessage('uci');
  });
}

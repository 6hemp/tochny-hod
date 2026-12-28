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

// One UCI session per offscreen document. Only one search can emit a
// bestmove at a time, so wait for the stopped search before starting another.
let worker, initialized = false, running, waiting, watchdog;

function resetEngine(error) {
  clearTimeout(watchdog);
  worker?.terminate();
  worker = undefined;
  initialized = false;
  running?.fail(error);
  waiting?.fail(error);
  running = waiting = undefined;
}

function startWaiting() {
  if (!initialized || running || !waiting) return;
  running = waiting;
  waiting = undefined;
  const {game, limit:{milliseconds,depth}} = running;
  watchdog = setTimeout(() => resetEngine(Error('timeout')),milliseconds+12000);
  worker.postMessage('position fen '+game.fen());
  worker.postMessage('go movetime '+milliseconds+(depth ? ' depth '+depth : ''));
}

function receive(data) {
  if (data === 'uciok') return worker.postMessage('isready');
  if (data === 'readyok') {
    clearTimeout(watchdog);
    initialized = true;
    return startWaiting();
  }
  const job = running;
  if (!job || typeof data !== 'string') return;
  if (data.startsWith('bestmove ')) {
    clearTimeout(watchdog);
    running = undefined;
    if (!job.signal.aborted) job.complete(data.split(' ')[1]);
    startWaiting();
  } else if (!job.signal.aborted && data.startsWith('info depth ')) {
    job.update(data);
  }
}

export function warmEngine() {
  if (worker) return;
  const instance = worker = new Worker('vendor/stockfish-19-lite-single.js');
  watchdog = setTimeout(() => resetEngine(Error('timeout')),12000);
  instance.onerror = () => {
    if (worker === instance) resetEngine(Error('engineFailed'));
  };
  instance.onmessage = ({data}) => {
    if (worker === instance) receive(data);
  };
  instance.postMessage('uci');
}

export function search(game, limit, signal, progress = () => {}) {
  return new Promise((resolve,reject) => {
    signal.throwIfAborted();
    warmEngine();
    let depth = 0, score, pv = [];
    function fail(error) {
      signal.removeEventListener('abort',cancel);
      reject(error);
    }
    function cancel() {
      if (waiting === job) waiting = undefined;
      if (running === job) {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => {
          // A stuck engine should not block the next position.
          const next = waiting;
          waiting = undefined;
          resetEngine(Error('timeout'));
          if (next) {
            waiting = next;
            warmEngine();
          }
        },500);
        worker.postMessage('stop');
      }
      fail(signal.reason);
    }
    function update(data) {
      const info = data.match(/^info depth (\d+).* score (cp|mate) (-?\d+).* pv (.+)$/);
      if (!info) return;
      depth = Number(info[1]);
      score = scoreText({unit:info[2], value:Number(info[3])},game.turn());
      pv = info[4].trim().split(/\s+/);
      progress({depth,score});
    }
    function complete(uci) {
      signal.removeEventListener('abort',cancel);
      try {
        if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) throw Error();
        resolve({...moveInfo(game,uci,pv),depth,score});
      } catch { reject(Error('illegalMove')); }
    }
    const job = {game,limit,signal,update,complete,fail};
    signal.addEventListener('abort',cancel,{once:true});
    waiting?.fail(Error('superseded'));
    waiting = job;
    startWaiting();
  });
}

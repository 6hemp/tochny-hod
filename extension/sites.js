// Shared by the service worker, the runner and isolated board scripts.
globalThis.chessPage = function chessPage(url) {
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  const {origin, pathname} = parsed;
  if (origin === 'https://lichess.org') {
    // Several page names (including "training") look exactly like an 8-character game ID.
    const puzzle = /^\/(?:training|storm|streak|racer)(?:\/|$)/.test(pathname);
    const named = puzzle || /^\/(?:analysis|study|practice|editor|openings|broadcast|learn)(?:\/|$)/.test(pathname);
    const game = !named && pathname.match(/^\/(?:game\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4}|\/(?:white|black))?\/?$/)?.[1];
    return {site:'lichess', mode:game ? 'game' : puzzle ? 'puzzle' : 'analysis',
      id:game || 'lichess'+pathname, input:true};
  }
  if (!['https://www.chess.com','https://chess.com'].includes(origin)) return null;
  const path = pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i,'');
  // The route indicates whether a player has a fixed side. It never gates Ctrl.
  const game = /^\/(?:play|game|live|daily)(?:\/|$)/.test(path);
  return {site:'chesscom', mode:game ? 'game' : 'analysis', id:'chesscom'+path, input:true};
};

// Shared by the service worker, the runner and isolated board scripts.
globalThis.chessPage = function chessPage(url) {
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  const {origin, pathname} = parsed;
  if (origin === 'https://lichess.org') {
    if (/^\/analysis(?:\/|$)/.test(pathname)) return {site:'lichess', mode:'analysis'};
    const id = pathname.match(/^\/(?:game\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4}|\/(?:white|black))?\/?$/)?.[1];
    return id ? {site:'lichess', mode:'game', id, input:true} : null;
  }
  if (!['https://www.chess.com','https://chess.com'].includes(origin)) return null;
  const path = pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i,'');
  // The route indicates whether a player has a fixed side. It never gates Ctrl.
  const game = /^\/(?:play|game|live|daily)(?:\/|$)/.test(path);
  return {site:'chesscom', mode:game ? 'game' : 'analysis', id:'chesscom'+path, input:true};
};

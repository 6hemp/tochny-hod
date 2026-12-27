// Shared by the service worker, the runner and isolated board scripts.
globalThis.chessPage = function chessPage(url) {
  let parsed;
  try { parsed = new URL(url); } catch { return null; }
  const {origin, pathname} = parsed;
  if (origin === 'https://lichess.org') {
    if (/^\/analysis(?:\/|$)/.test(pathname)) return {site:'lichess', mode:'analysis'};
    const id = pathname.match(/^\/(?:game\/)?([A-Za-z0-9]{8})(?:[A-Za-z0-9]{4}|\/(?:white|black))?\/?$/)?.[1];
    return id ? {site:'lichess', mode:'game', id} : null;
  }
  if (!['https://www.chess.com','https://chess.com'].includes(origin)) return null;
  const path = pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i,'');
  if (/^\/analysis(?:\/|$)/.test(path)) return {site:'chesscom', mode:'analysis'};
  if (/^\/(?:play\/(?:computer|bots)|game\/computer)(?:\/|$)/.test(path)) {
    return {site:'chesscom', mode:'game', id:'chesscom'+path};
  }
  return null;
};

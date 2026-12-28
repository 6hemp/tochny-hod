importScripts('sites.js','updates.js');

chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:false}).catch(console.error);

const panelURL = chrome.runtime.getURL('panel.html');
const runnerURL = panelURL + '?runner=1';
let lifecycle = Promise.resolve();
let ownedTab;
let pressedMouse;
const seriesDocuments = new Map();
let sessionGeneration = 0;
const views = new Set();
let keepRunning = false;

async function detach() {
  sessionGeneration++;
  const tabId = ownedTab;
  ownedTab = undefined;
  pressedMouse = undefined;
  if (tabId != null) await chrome.debugger.detach({tabId}).catch(() => {});
}

async function configure(enabled) {
  const existing = await chrome.runtime.getContexts({
    contextTypes:['OFFSCREEN_DOCUMENT'], documentUrls:[runnerURL]
  });
  if (enabled && !existing.length) {
    await chrome.offscreen.createDocument({
      url:'panel.html?runner=1',
      reasons:['WORKERS','LOCAL_STORAGE'],
      justification:'Run the local Stockfish worker and read its settings while the chess panel is closed.'
    });
  } else if (!enabled) {
    if (existing.length) await chrome.offscreen.closeDocument();
    await detach();
  }
}
function reconcile() {
  lifecycle = lifecycle.catch(() => {}).then(() => configure(keepRunning || views.size > 0));
  return lifecycle;
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== 'chess-view' || ![panelURL,panelURL+'?popup=1'].includes(port.sender?.url)) return;
  views.add(port);
  port.onMessage.addListener(({enabled}) => {
    keepRunning = enabled === true;
    reconcile().then(() => port.postMessage({ok:true}),error => port.postMessage({ok:false,error:error.message})).catch(() => {});
  });
  port.onDisconnect.addListener(() => {
    views.delete(port);
    // Let Chrome open the side panel before tearing down the shared engine.
    setTimeout(() => { void reconcile().catch(console.error); },600);
  });
});

// Read the displayed position in the page world, with no extension privileges.
// The isolated adapter checks these values against the visible pieces.
function readChessBoard(url) {
  if (location.href !== url) return null;
  const board = [...document.querySelectorAll('wc-chess-board, chess-board, #board-primary, .board:has(> .piece[class*="square-"])')]
    .filter(b => !b.classList.contains('theme-selector-preview-board') && b.clientWidth > 0)
    .sort((a,b) => b.clientWidth-a.clientWidth)[0];
  const game = board?.game;
  if (!game) return null;
  const read = name => {
    try { return game[name]?.(); } catch { return undefined; }
  };
  const fen = read('getFEN');
  const side = read('getPlayingAs');
  const color = side === 'white' || side === 'w' ? 'w' : side === 'black' || side === 'b' ? 'b' : null;
  const node = read('getSelectedNode');
  return {
    fen:typeof fen === 'string' && fen.length <= 120 ? fen : null,
    color, reviewing:read('isAtEnd') === false || !!node?.next?.san,
    ended:read('isGameOver') === true
  };
}

// Read the current analysis node even when the FEN/PGN panel is closed.
function readLichessBoard(url) {
  if (location.href !== url) return null;
  const analysis = globalThis.site?.analysis ?? globalThis.lichess?.analysis;
  const nodes = analysis?.nodeList;
  const fen = analysis?.node?.fen ?? (Array.isArray(nodes) ? nodes.at(-1)?.fen : null);
  const variant = analysis?.data?.game?.variant?.key;
  const line = !fen && Array.isArray(nodes) && nodes.length <= 1024 ? nodes : null;
  return {
    fen:typeof fen === 'string' && fen.length <= 120 ? fen : null,
    startFen:typeof line?.[0]?.fen === 'string' ? line[0].fen.slice(0,120) : undefined,
    moves:line?.slice(1).map(node=>String(node?.san || node?.uci || '').slice(0,12)),
    variant:typeof variant === 'string' && variant.length < 32 ? variant : null
  };
}

async function sendBoard(tab, page, data) {
  let metadata;
  let target = {frameId:0};
  if (['position','prepare','destination'].includes(data.type)) {
    const [frame] = await chrome.scripting.executeScript({
      target:{tabId:tab.id},world:'MAIN',
      func:page.site === 'lichess' ? readLichessBoard : readChessBoard,args:[tab.url]
    });
    if (frame?.documentId && page.series) {
      const previous = seriesDocuments.get(tab.id);
      if (previous && previous !== frame.documentId) {
        invalidate(tab.id);
        return false;
      }
      if (data.type === 'position') seriesDocuments.set(tab.id,frame.documentId);
      target = {documentId:frame.documentId};
    }
    metadata = frame?.result;
  }
  return chrome.tabs.sendMessage(tab.id,{...data,pageUrl:tab.url,metadata},target);
}

async function sameDocument(tabId,documentId) {
  if (!documentId || seriesDocuments.get(tabId) !== documentId) return false;
  const [frame] = await chrome.scripting.executeScript({target:{tabId},func:()=>true});
  return frame?.documentId === documentId && seriesDocuments.get(tabId) === documentId;
}
async function activeTab() {
  const [tab] = await chrome.tabs.query({active:true,lastFocusedWindow:true});
  return tab;
}

async function boardOperation({op,tabId,url,data,type,point}) {
  if (op === 'click') {
    // Keep press and release in one round trip, validating the tab for each.
    const mouse = {op:'mouse',tabId,url,point};
    await boardOperation({...mouse,type:'mousePressed'});
    return boardOperation({...mouse,type:'mouseReleased'});
  }
  if (op === 'active') return await activeTab() || null;
  if (op === 'detach') {
    if (tabId === ownedTab) await detach();
    return true;
  }
  if (op === 'board' && data.type === 'stop') {
    return chrome.tabs.sendMessage(tabId,data,{frameId:0});
  }
  const tab = await activeTab();
  const page = chessPage(tab?.url);
  if (!page || tab.id !== tabId) throw Error('Вкладка с доской изменилась.');
  if (url && tab.url !== url) {
    const sameSeries = page.series && page.series === chessPage(url)?.series;
    // History can advance between the tab query and the board read. Poll again
    // without injecting into a stale URL or clearing an ongoing hold.
    if (sameSeries && (op === 'board' || op === 'inject')) return false;
    // Chessground can update history on mouse-down. Complete that exact pair
    // only in the same document. Never start a press at a changed URL.
    const press = pressedMouse;
    if (!sameSeries || op !== 'mouse' || type !== 'mouseReleased' ||
        press?.url !== url || press.x !== point?.x || press.y !== point?.y ||
        !await sameDocument(tabId,press.documentId) || press !== pressedMouse) {
      throw Error('Вкладка с доской изменилась.');
    }
  }
  if (['attach','mouse'].includes(op) && (!page.input || !url)) {
    throw Error('На этой странице ввод отключён.');
  }
  if (op === 'inject') {
    await chrome.scripting.executeScript({target:{tabId},files:['sites.js',page.site+'.js','board.js']});
    return true;
  }
  if (op === 'board') return sendBoard(tab,page,data);
  if (op === 'attach') {
    if (ownedTab === tabId) return true;
    await detach();
    const generation = sessionGeneration;
    await chrome.debugger.attach({tabId},'1.3');
    if (generation !== sessionGeneration) {
      await chrome.debugger.detach({tabId}).catch(() => {});
      throw Error('Подключение отменено.');
    }
    ownedTab = tabId;
    return true;
  }
  if (op === 'mouse' && ownedTab === tabId && ['mousePressed','mouseReleased'].includes(type) &&
      Number.isFinite(point?.x) && Number.isFinite(point?.y)) {
    pressedMouse = type === 'mousePressed' ? {url,x:point.x,y:point.y,documentId:seriesDocuments.get(tabId)} : undefined;
    await chrome.debugger.sendCommand({tabId},'Input.dispatchMouseEvent',{
      type,x:point.x,y:point.y,button:'left',clickCount:1,modifiers:point.modifiers === 2 ? 2 : 0
    });
    return true;
  }
  throw Error('Неизвестная операция.');
}

chrome.runtime.onMessage.addListener((message,sender,reply) => {
  if (sender.id !== chrome.runtime.id) return;
  let task;
  if (message?.target === 'background-chess' && sender.url === runnerURL) {
    task = boardOperation(message);
  } else return;
  task.then(value => reply({ok:true,value}),error => reply({ok:false,error:error.message}));
  return true;
});

function invalidate(tabId) {
  seriesDocuments.delete(tabId);
  if (ownedTab === tabId) void detach();
  chrome.runtime.sendMessage({target:'runner-invalidated',tabId}).catch(() => {});
}
chrome.tabs.onUpdated.addListener((id,change) => {
  const documentId = seriesDocuments.get(id);
  if (change.url) {
    const page = chessPage(change.url);
    if (!page || (documentId && !page.series)) return invalidate(id);
  }
  if (!documentId) {
    if (change.status === 'loading') invalidate(id);
    return;
  }
  // A history update can also report loading. Check the actual top document
  // after navigation even if polling is paused or the tab is in the background.
  if (change.status === 'complete') {
    sameDocument(id,documentId).catch(() => false).then(same => {
      if (!same && seriesDocuments.get(id) === documentId) invalidate(id);
    });
  }
});
chrome.tabs.onRemoved.addListener(invalidate);
chrome.debugger.onDetach.addListener(({tabId},reason) => {
  if (ownedTab !== tabId) return;
  ownedTab = undefined;
  pressedMouse = undefined;
  chrome.runtime.sendMessage({target:'runner-detached',tabId,reason}).catch(() => {});
});

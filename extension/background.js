chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:false}).catch(console.error);

const panelURL = chrome.runtime.getURL('panel.html');
const runnerURL = panelURL + '?runner=1';
let lifecycle = Promise.resolve();
let ownedTab;
let sessionGeneration = 0;
const views = new Set();
let keepRunning = false;

async function detach() {
  sessionGeneration++;
  const tabId = ownedTab;
  ownedTab = undefined;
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

const isLichess = url => url?.startsWith('https://lichess.org/');
async function activeTab() {
  const [tab] = await chrome.tabs.query({active:true,lastFocusedWindow:true});
  return tab;
}

async function boardOperation({op,tabId,data,type,point}) {
  if (op === 'active') return await activeTab() || null;
  if (op === 'detach') {
    if (tabId === ownedTab) await detach();
    return true;
  }
  const tab = await activeTab();
  if (tab?.id !== tabId || !isLichess(tab.url)) throw Error('Вкладка Lichess больше не активна.');
  if (op === 'inject') {
    await chrome.scripting.executeScript({target:{tabId},files:['board.js']});
    return true;
  }
  if (op === 'board') return chrome.tabs.sendMessage(tabId,data);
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
  if (ownedTab === tabId) void detach();
  chrome.runtime.sendMessage({target:'runner-invalidated',tabId}).catch(() => {});
}
chrome.tabs.onUpdated.addListener((id,change) => {
  if (change.status === 'loading') invalidate(id);
});
chrome.tabs.onRemoved.addListener(invalidate);
chrome.debugger.onDetach.addListener(({tabId}) => {
  if (ownedTab !== tabId) return;
  ownedTab = undefined;
  chrome.runtime.sendMessage({target:'runner-detached',tabId}).catch(() => {});
});

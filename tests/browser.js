import {launch} from './chrome.js';
import {writeFile,mkdir,readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {replay} from '../extension/chess-core.js';

const {browser,tab,url} = await launch();
try {
  const panel = await tab();
  const errors = [];
  panel.on(event => {
    if (event.method==='Runtime.exceptionThrown') errors.push(event.params.exceptionDetails);
    if (event.method==='Fetch.requestPaused') {
      errors.push('Unexpected request to Lichess');
      panel.send('Fetch.failRequest',{requestId:event.params.requestId,errorReason:'BlockedByClient'});
    }
  });
  await panel.send('Runtime.enable');
  await panel.send('Fetch.enable',{patterns:[{urlPattern:'https://lichess.org/*'}]});
  await panel.send('Emulation.setDeviceMetricsOverride',{width:350,height:680,deviceScaleFactor:1,mobile:false});
  await panel.go(url);
  const wait = async (target, expr) => {
    for(let i=0;i<70;i++) {
      if(await target.evaluate(expr)) return;
      await delay(120);
    }
    throw Error(expr+'\n'+await panel.evaluate('document.body.innerText')+'\n'+JSON.stringify(errors));
  };
  await wait(panel,'!!document.querySelector("#duration")');
  assert.equal((await panel.evaluate('chrome.sidePanel.getPanelBehavior()')).openPanelOnActionClick,true);
  await panel.evaluate('document.querySelector("#duration").value="400"');
  const site = await tab();
  let fixture;
  site.on(async event => {
    if (event.method==='Fetch.requestPaused') {
      const path = new URL(event.params.request.url).pathname;
      let body=fixture, type='text/html; charset=utf-8';
      if (/^\/(dist|assets)\/[a-zA-Z.-]+\.(js|css)$/.test(path)) {
        body=await readFile('node_modules/@lichess-org/chessground'+path);
        type=path.endsWith('.js')?'text/javascript':'text/css';
      } else if (path==='/chess.js') {
        body=await readFile('extension/vendor/chess.js');
        type='text/javascript';
      }
      site.send('Fetch.fulfillRequest',{requestId:event.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:type}],body:Buffer.from(body).toString('base64')});
    }
  });
  await site.send('Fetch.enable',{patterns:[{urlPattern:'https://lichess.org/*'}]});
  fixture = '<main class="analyse"><div class="analyse__board"><cg-board></cg-board></div><div class="analyse__underboard"><input value="7k/5Q2/6K1/8/8/8/8/8 w - - 0 1"></div></main>';
  await site.go('https://lichess.org/analysis');
  await wait(panel,'document.querySelector("#san").textContent.endsWith("#")');
  await wait(site,'!!document.querySelector("svg[data-key]")');
  console.log('Chrome • mate in 1',await panel.evaluate('document.querySelector("#answer").innerText'));
  assert.equal(await panel.evaluate('document.querySelector("#score").innerText'),'M1');
  await site.evaluate('document.querySelector("input").value="'+replay([]).fen()+'"');
  await wait(panel,'!document.querySelector("#move").hidden && !document.querySelector("#san").textContent.endsWith("#")');
  await mkdir('test-results',{recursive:true});
  async function screenshot(name) {
    await writeFile('test-results/'+name+'.png',Buffer.from((await panel.send('Page.captureScreenshot')).data,'base64'));
  }
  await screenshot('hints');
  await panel.evaluate('document.querySelector("#pause").click()');
  await wait(site,'!document.querySelector("svg[data-key]")');
  await panel.evaluate('document.querySelector("#pause").click()');

  const game = replay(['e4','e5']);
  const names = {p:'pawn',q:'queen',k:'king',r:'rook',b:'bishop',n:'knight'};
  const pieces = game.board().flat().map((p,i) => p ?
    '<piece style="position:absolute;width:50px;height:50px;left:'+((63-i)%8*50)+'px;top:'+Math.floor((63-i)/8)*50+'px" class="'+(p.color==='w'?'white':'black')+' '+names[p.type]+'"></piece>':'').join('');
  fixture = '<script id="page-init-data" type="application/json">'+JSON.stringify({data:{game:{id:'Computer',variant:{key:'standard'},status:{name:'started'}},opponent:{color:'black',ai:3}}})+'</script><main class="round__app"><div class="main-board orientation-black"><cg-board style="position:relative;display:block;width:400px;height:400px">'+pieces+'</cg-board></div><rm6><l4x><kwdb>e4</kwdb><kwdb>e5</kwdb></l4x></rm6></main>';
  await site.go('https://lichess.org/Computer');
  await wait(panel,'document.querySelector("#context").textContent==="Против компьютера" && !document.querySelector("#move").hidden');
  await wait(site,'!!document.querySelector("svg[data-key$=true]")');
  console.log('Chrome • AI',await panel.evaluate('document.querySelector("#answer").innerText'));
  const local={data:{game:{id:'LocalAI2',variant:{key:'standard'},status:{name:'started'}},opponent:{color:'black',ai:2}}};
  fixture = fixture.replace(/<script.*?<\/script>/,'') + '<script id="page-init-data" type="application/json">'+JSON.stringify(local)+'</script>';
  await site.go('https://lichess.org/LocalAI2');
  await wait(site,'!!document.querySelector("svg[data-key$=true]")');
  await site.go('https://lichess.org/AnyBot01');
  await wait(panel,'document.querySelector("#message").textContent.includes("отключены")');
  assert.equal(await site.evaluate('!!document.querySelector("svg[data-key]")'),false);
  assert.deepEqual(errors,[]);
  console.log('Chrome • blocked unverified game, no API requests');

  // Same route, language, orientation, opening move and opponent as the reported case.
  fixture = `<!doctype html><meta charset="utf-8"><title>Ваш ход - Игра Stockfish level 8 • lichess.org</title>
  <link rel="stylesheet" href="/assets/chessground.base.css">
  <main class="round"><div class="main-board" style="width:440px;height:440px"></div>
  <div>Stockfish уровня 8</div><a href="/game/TestAi42/black/analysis#1">Анализировать</a>
  <l4x><kwdb>Nf3</kwdb></l4x><div class="keyboard-move"><input class="ready"></div></main>
  <script type="module">
    import {Chessground} from '/dist/chessground.js';
    import {Chess} from '/chess.js';
    const game = new Chess();
    game.move('Nf3');
    const board = Chessground(document.querySelector('.main-board'),{
      fen:game.fen(),turnColor:'black',orientation:'black',animation:{enabled:false}
    });
    window.played=[];
    // Minimal keyboard form fixture. Chrome dispatches the user's physical key.
    document.querySelector('input').addEventListener('keyup', e=>{
      if(!e.isTrusted || !e.target.value) return;
      const move=game.move(e.target.value);
      window.played.push(move.san);
      board.move(move.from,move.to);
      e.target.value='';
      document.querySelector('l4x').insertAdjacentHTML('beforeend','<kwdb>'+move.san+'</kwdb>');
    });
  </script>`;
  await site.go('https://lichess.org/game/TestAi42XXXX');
  await wait(site,'!!window.played');
  await wait(site,'!!document.querySelector("svg[data-key$=true]")');
  await wait(panel,'document.querySelector("#turn").innerText.toLowerCase()==="ход чёрных"');
  const best = await panel.evaluate('document.querySelector("#san").textContent');
  const key = (type,key,code,modifiers=0) => site.send('Input.dispatchKeyEvent',{type,key,code,modifiers});
  const down = () => key('keyDown','Control','ControlLeft',2);
  const up = () => key('keyUp','Control','ControlLeft');
  await down(); await up();
  assert.deepEqual(await site.evaluate('window.played'),[]);
  await panel.evaluate('document.querySelector("#shortcut").click()');
  await delay(550);
  await screenshot('computer');
  await down(); await key('keyDown','c','KeyC',2); await key('keyUp','c','KeyC',2); await up();
  assert.deepEqual(await site.evaluate('window.played'),[]);
  await down(); await up();
  await wait(site,'window.played.length===1');
  await down(); await up();
  assert.deepEqual(await site.evaluate('window.played'),[best]);
  await wait(panel,'document.querySelector("#message").textContent==="Ход компьютера"');
  assert.deepEqual(errors,[]);
  console.log('Chrome • /game/ route, real Chessground, black after Nf3, Ctrl+C ignored, one Ctrl tap played',best);
} finally { await browser.close(); }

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
  await wait(panel,'document.querySelector("#duration")?.options.length>0');
  assert.equal(await panel.evaluate('document.querySelectorAll("a:not(#keyboardSettings), footer").length'),0);
  assert.equal(await panel.evaluate('chrome.runtime.getManifest().action.default_popup'),'panel.html?popup=1');
  const choose = value => panel.evaluate(`document.querySelector("#duration").value="${value}";document.querySelector("#duration").dispatchEvent(new Event("change"))`);
  const enterLimit = value => panel.evaluate(`document.querySelector("#limit").value="${value}";document.querySelector("#limit").dispatchEvent(new KeyboardEvent("keydown",{key:"Enter"}))`);
  assert.deepEqual(await panel.evaluate('Array.from(document.querySelector("#duration").options, o=>o.value)'),['100','200','400','750','1000','1500','2000','4000','10000','custom']);
  await choose('100');
  const site = await tab();
  let fixture;
  site.on(async event => {
    if (event.method==='Runtime.exceptionThrown') errors.push(event.params.exceptionDetails);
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
  await site.send('Runtime.enable');
  await site.send('Emulation.setDeviceMetricsOverride',{width:900,height:800,deviceScaleFactor:1,mobile:false});
  await site.send('Fetch.enable',{patterns:[{urlPattern:'https://lichess.org/*'}]});
  fixture = '<main class="analyse"><div class="analyse__board"><cg-board></cg-board></div><div class="analyse__underboard"><input value="7k/5Q2/6K1/8/8/8/8/8 w - - 0 1"></div></main>';
  await site.go('https://lichess.org/analysis');
  await wait(panel,'document.querySelector("#san").textContent.endsWith("#")');
  await wait(site,'!!document.querySelector("svg[data-key]")');
  console.log('Chrome • mate in 1',await panel.evaluate('document.querySelector("#answer").innerText'));
  assert.equal(await panel.evaluate('document.querySelector("#score").innerText'),'M1');
  const limitsTop = () => panel.evaluate('document.querySelector(".limits").getBoundingClientRect().top');
  const beforeSearch = await limitsTop();
  await choose('1500');
  await wait(panel,'!document.querySelector("#message").hidden && document.querySelector("#variation").hidden');
  assert.equal(await limitsTop(),beforeSearch,'settings must stay in place while Stockfish searches');
  await wait(panel,'!document.querySelector("#variation").hidden');
  assert.equal(await limitsTop(),beforeSearch,'settings must stay in place after Stockfish finishes');
  await choose('100');
  await site.evaluate('document.querySelector("input").value="'+replay([]).fen()+'"');
  await wait(panel,'!document.querySelector("#move").hidden && !document.querySelector("#san").textContent.endsWith("#")');
  await mkdir('test-results',{recursive:true});
  async function screenshot(name) {
    if (!process.env.SCREENSHOTS) return;
    await writeFile('test-results/'+name+'.png',Buffer.from((await panel.send('Page.captureScreenshot')).data,'base64'));
  }
  await screenshot('hints');
  const switchMode = mode => panel.evaluate(`document.querySelector("input[value='${mode}']").click()`);
  assert.equal(await panel.evaluate('chrome.runtime.getManifest().name'),'Точный ход');
  assert.equal(await panel.evaluate('document.querySelector("#warning")'),null);
  await switchMode('depth');
  assert.deepEqual(await panel.evaluate('Array.from(document.querySelector("#duration").options, o=>o.value)'),['6','10','15','16','17','19','20','21','22','23','28','custom']);
  await choose('10');
  await wait(panel,'!document.querySelector("#move").hidden && document.querySelector("#depth").textContent==="10"');
  await choose('custom');
  await enterLimit('8');
  await wait(panel,'!document.querySelector("#move").hidden && document.querySelector("#depth").textContent==="8"');
  await screenshot('depth');
  console.log('Chrome • target depth reached');
  await enterLimit('2.5');
  assert.equal(await panel.evaluate('document.querySelector("#limit").getAttribute("aria-invalid")'),'true');
  assert.equal(await panel.evaluate('localStorage.depth'),'8');
  await switchMode('time');
  assert.equal(await panel.evaluate('document.querySelector("#duration").value'),'100');
  await choose('custom');
  await enterLimit('0,135');
  await switchMode('depth');
  assert.equal(await panel.evaluate('document.querySelector("#limit").value'),'8');
  await switchMode('time');
  await wait(panel,'!document.querySelector("#move").hidden');
  console.log('Chrome • applied custom time',await panel.evaluate('localStorage.seconds'));
  await panel.send('Page.reload');
  await delay(350);
  await wait(panel,'document.querySelector("#limit")?.value==="0,135" && document.querySelector("#duration").value==="custom" && !document.querySelector("#move").hidden');
  await screenshot('custom');
  await enterLimit('0.2');
  assert.equal(await panel.evaluate('document.querySelector("#limit").value'),'0,2');
  await choose('400');
  await wait(site,'!!document.querySelector("svg[data-key]")');
  console.log('Chrome • 9 presets, depth 8, invalid input, custom decimal and persistence');
  await panel.evaluate('document.querySelector("#pause").click()');
  await wait(site,'!document.querySelector("svg[data-key]")');
  await panel.evaluate('document.querySelector("#pause").click()');

  const game = replay(['e4','e5']);
  const names = {p:'pawn',q:'queen',k:'king',r:'rook',b:'bishop',n:'knight'};
  const pieces = game.board().flat().map((p,i) => p ?
    '<piece style="position:absolute;width:50px;height:50px;left:'+((63-i)%8*50)+'px;top:'+Math.floor((63-i)/8)*50+'px" class="'+(p.color==='w'?'white':'black')+' '+names[p.type]+'"></piece>':'').join('');
  fixture = '<script id="page-init-data" type="application/json">'+JSON.stringify({data:{game:{id:'Computer',variant:{key:'standard'},status:{name:'started'}},player:{color:'white'}}})+'</script><main class="round__app"><div class="main-board orientation-black"><cg-board style="position:relative;display:block;width:400px;height:400px">'+pieces+'</cg-board></div><rm6><l4x><kwdb>e4</kwdb><kwdb>e5</kwdb></l4x></rm6></main>';
  await site.go('https://lichess.org/Computer');
  await wait(panel,'document.querySelector("#context").textContent==="Партия" && !document.querySelector("#move").hidden');
  await wait(site,'!!document.querySelector("svg[data-key$=true]")');
  console.log('Chrome • flipped board',await panel.evaluate('document.querySelector("#answer").innerText'));
  const local={data:{game:{id:'LocalAI2',variant:{key:'standard'},status:{name:'started'}},player:{color:'white'}}};
  fixture = fixture.replace(/<script.*?<\/script>/,'') + '<script id="page-init-data" type="application/json">'+JSON.stringify(local)+'</script>';
  await site.go('https://lichess.org/LocalAI2');
  await wait(site,'!!document.querySelector("svg[data-key$=true]")');
  fixture = fixture.replace(/<script.*?<\/script>/,'').replace('<rm6>', '<a href="/AnyBot01/white/analysis#2"></a><rm6>');
  await site.go('https://lichess.org/AnyBot01');
  await wait(site,'!!document.querySelector("svg[data-key]")');
  assert.deepEqual(errors,[]);
  console.log('Chrome • no opponent metadata, no API requests');

  fixture = `<!doctype html><meta charset="utf-8"><title>Ваш ход • lichess.org</title>
  <link rel="stylesheet" href="/assets/chessground.base.css">
  <main class="round"><div class="main-board" style="width:440px;height:440px"></div>
  <a href="/game/TestAi42/black/analysis#1">Анализировать</a>
  <l4x><kwdb>Nf3</kwdb></l4x></main>
  <script type="module">
    import {Chessground} from '/dist/chessground.js';
    import {Chess} from '/chess.js';
    const game = new Chess();
    game.move('Nf3');
    const board = Chessground(document.querySelector('.main-board'),{
      fen:game.fen(),turnColor:'black',orientation:'black',animation:{enabled:false},
      movable:{color:'black',free:true,events:{after:(from,to)=>{
        if (window.ignoreMove) {
          window.unchanged++;
          board.set({fen:game.fen(),turnColor:'black'});
          return;
        }
        const move=makeMove({from,to});
        if (!window.manual) window.played.push(move);
        window.manual=false;
      }}}
    });
    window.played=[];
    function makeMove(san) {
      const move=game.move(san);
      board.set({fen:game.fen(),turnColor:game.turn()==='w'?'white':'black',movable:{color:'black'}});
      document.querySelector('a').hash='#'+game.history().length;
      document.querySelector('l4x').insertAdjacentHTML('beforeend','<kwdb>'+move.san+'</kwdb>');
      return move.san;
    }
    window.reply=()=>makeMove(game.moves()[0]);

    window.manualMove=()=>game.moves({verbose:true}).find(m=>!m.promotion && m.piece!=='k');
  </script>`;
  await site.go('https://lichess.org/game/TestAi42XXXX');
  await wait(site,'!!window.played');
  await wait(site,'!!document.querySelector("svg[data-key$=true]")');
  await wait(panel,'document.querySelector("#turn").innerText.toLowerCase()==="ход чёрных"');
  const key = (type,key,code,modifiers=0) => site.send('Input.dispatchKeyEvent',{type,key,code,modifiers});
  const down = () => key('keyDown','Control','ControlLeft',2);
  const up = () => key('keyUp','Control','ControlLeft');
  await down(); await up();
  assert.deepEqual(await site.evaluate('window.played'),[]);
  await panel.evaluate(`window.debuggerCalls = {attach:0,detach:0};
    for (const method of Object.keys(window.debuggerCalls)) {
      const original = chrome.debugger[method].bind(chrome.debugger);
      chrome.debugger[method] = (...args) => { window.debuggerCalls[method]++; return original(...args); };
    }`);
  await panel.evaluate('document.querySelector("#shortcut").click()');
  await delay(550);
  await screenshot('computer');
  await down(); await key('keyDown','c','KeyC',2); await key('keyUp','c','KeyC',2); await up();
  assert.deepEqual(await site.evaluate('window.played'),[]);
  await choose('1500');
  await wait(panel,'!document.querySelector("#message").hidden && document.querySelector("#message").textContent.includes("Ищу")');
  await delay(150);
  await down(); await up();
  await wait(panel,'document.querySelector("#playStatus").innerText.includes("один ход после расчёта")');
  await key('keyDown','Escape','Escape'); await key('keyUp','Escape','Escape');
  await wait(site,'!!document.querySelector("svg[data-key]")');
  await delay(500);
  assert.deepEqual(await site.evaluate('window.played'),[]);
  console.log('Chrome • Esc cancels pending tap');
  await choose('1000');
  await wait(panel,'!document.querySelector("#message").hidden && document.querySelector("#message").textContent.includes("Ищу")');
  await down();
  await wait(site,'window.played.length===1');
  const heldBest = await panel.evaluate('document.querySelector("#san").textContent');
  assert.deepEqual(await site.evaluate('window.played'),[heldBest]);
  await wait(panel,'document.querySelector("#message").textContent==="Ход соперника"');
  await site.evaluate('window.reply()');
  await wait(site,'window.played.length===2');
  await wait(panel,'document.querySelector("#message").textContent==="Ход соперника"');
  await up();
  await site.evaluate('window.reply()');
  await wait(site,'!!document.querySelector("svg[data-key]")');
  await delay(700);
  assert.equal(await site.evaluate('window.played.length'),2);
  async function manual(drag) {
    const {from,to} = await site.evaluate('window.manual=true;window.manualMove()');
    const rect = await site.evaluate('document.querySelector("cg-board").getBoundingClientRect().toJSON()');
    const send = async (type,square) => {
      const x = rect.x + (104.5-square.charCodeAt(0))*rect.width/8;
      const y = rect.y + (Number(square[1])-0.5)*rect.height/8;
      await site.send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
    };
    await send('mousePressed',from);
    if (drag) {
      await send('mouseMoved',to);
      await delay(110);
    } else {
      await send('mouseReleased',from);
      await wait(site,'!!document.querySelector("square.selected")?.getClientRects().length');
      const count = await site.evaluate('window.played.length');
      await down(); await delay(450); await up();
      assert.equal(await site.evaluate('window.played.length'),count);
      await send('mousePressed',to);
    }
    await send('mouseReleased',to);
    await wait(site,'window.manual===false');
    await wait(site,'Array.from(document.querySelectorAll("square.selected")).some(el=>!el.getClientRects().length)');
    await wait(panel,'document.querySelector("#message").textContent==="Ход соперника"');
    await site.evaluate('window.reply()');
    await wait(site,'!!document.querySelector("svg[data-key]")');
    console.log('Chrome • manual',drag?'drag':'click',from,to);
  }
  await manual(false);
  await key('keyDown','Control','ControlRight',2); await delay(70); await key('keyUp','Control','ControlRight');
  await wait(site,'window.played.length===3');
  await delay(600);
  assert.equal(await site.evaluate('window.played.length'),3);
  await site.evaluate('window.reply()');
  await wait(panel,'!document.querySelector("#message").hidden && document.querySelector("#message").textContent.includes("Ищу")');
  await down(); await up();
  await wait(panel,'document.querySelector("#playStatus").innerText.includes("один ход после расчёта")');
  await wait(site,'window.played.length===4');
  await wait(panel,'document.querySelector("#message").textContent==="Ход соперника"');
  await down();
  await site.evaluate('window.reply()');
  await wait(panel,'document.querySelector("#message").textContent.includes("Ищу")');
  await up();
  await wait(site,'!!document.querySelector("svg[data-key]")');
  await delay(600);
  assert.equal(await site.evaluate('window.played.length'),4);
  await manual(true);
  await down();
  await wait(site,'window.played.length===5');
  await wait(panel,'document.querySelector("#message").textContent==="Ход соперника"');
  await site.evaluate('window.reply()');
  await wait(site,'window.played.length===6');
  await up();
  await wait(panel,'document.querySelector("#message").textContent==="Ход соперника"');
  await site.evaluate('window.reply()');
  await wait(site,'!!document.querySelector("svg[data-key]")');
  await site.evaluate('window.ignoreMove=true;window.unchanged=0');
  await down();
  await wait(site,'window.unchanged===1');
  assert.equal(await panel.evaluate('document.querySelector("#playStatus").innerText.includes("Ctrl зажат")'),false);
  await delay(1900);
  assert.equal(await site.evaluate('window.unchanged'),1);
  await up();
  assert.deepEqual(errors,[]);
  console.log('Chrome • Ctrl+C ignored, two moves while held, release stops, direct tap and tap during search',await site.evaluate('window.played'));
  assert.deepEqual(await panel.evaluate('window.debuggerCalls'),{attach:1,detach:0});
  await panel.evaluate('document.querySelector("#pause").click()');
  await wait(panel,'window.debuggerCalls.detach===1');
  await panel.evaluate('document.querySelector("#pause").click()');

  const san = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7 Nbd2'.split(' ');
  const page = fixture;
  const fenAt = ply => replay(san.slice(0,ply)).fen();
  const createFixture = (ply, sheet) => page
    .replace("game.move('Nf3');","game.load('"+fenAt(ply)+"');")
    .replace('analysis#1','analysis#'+ply)
    .replace('<l4x><kwdb>Nf3</kwdb></l4x>',sheet);
  const score = '<DV2X>' + san.map((m,i)=>
    (i%2===0 ? '<UkxZ>'+(i/2+1)+'</UkxZ>' : '')+
    '<aux8'+(i===20?' class="bfCf"':'')+'>'+m+'</aux8>').join('')+'</DV2X>';
  fixture = createFixture(21,score);
  await panel.evaluate('localStorage.duration="400"');
  await site.go('https://lichess.org/game/TestAi42XXXX');
  await wait(site,'!!document.querySelector("dv2x") && !!window.played');
  await panel.send('Page.reload');
  await wait(site,'!!document.querySelector("svg[data-key]")');
  await wait(panel,'document.querySelector("#move")?.hidden===false && !document.querySelector("#detail").textContent');
  const legalAt = async ply => {
    const move = await panel.evaluate('document.querySelector("#san").textContent');
    assert.ok(replay(san.slice(0,ply)).moves().includes(move),'illegal move at ply '+ply+': '+move);
  };
  await legalAt(21);
  await screenshot('midgame');
  console.log('Chrome • restarted panel in midgame at ply 21');
  fixture = createFixture(8,score.replace('aux8 class="bfCf"','aux8'));
  await site.go('https://lichess.org/game/TestAi42XXXX');
  await wait(panel,'document.querySelector("#context").textContent==="Просмотр партии" && !document.querySelector("#move").hidden');
  await legalAt(8);
  await down(); await delay(750); await up();
  assert.deepEqual(await site.evaluate('window.played'),[]);
  fixture = createFixture(17,'');
  await site.go('https://lichess.org/game/TestAi42XXXX');
  await wait(panel,'document.querySelector("#detail").textContent.includes("Без истории") && !document.querySelector("#move").hidden');
  await legalAt(17);
  console.log('Chrome • history jump to ply 8, no move submitted, no-list cold start at ply 17');
  const promotionFen = '8/7P/8/8/8/1q6/2k5/K7 w - - 0 1';
  const promotionData = JSON.stringify({game:{id:'TestAi42',variant:'fromPosition',fen:promotionFen},player:{color:'white'}});
  fixture = createFixture(0,'<l4x></l4x>')
    .replace('<main class="round">','<script id="page-init-data" type="application/json">'+promotionData+'</script><main class="round">')
    .replace("game.load('"+fenAt(0)+"')","game.load('"+promotionFen+"')")
    .replaceAll("color:'black'","color:'white'")
    .replace("turnColor:'black'","turnColor:'white'")
    .replace('/black/analysis','/white/analysis')
    .replace('        const move=makeMove({from,to});',`
        if (!board.state.stats.ctrlKey) throw Error('Promotion picker was not requested');
        const menu=document.createElement('div');
        menu.id='promotion-choice';
        menu.style.cssText='position:fixed;inset:30px auto auto 460px;display:grid;z-index:10';
        for(const [role,promotion] of Object.entries({queen:'q',knight:'n',rook:'r',bishop:'b'})) {
          const square=document.createElement('square');
          square.style.cssText='position:relative;display:block;width:40px;height:40px;background:#ddd';
          square.innerHTML='<piece class="'+role+' white"></piece>';
          square.onclick=()=>{window.played.push(makeMove({from,to,promotion}));menu.remove()};
          menu.append(square);
        }
        document.body.append(menu);
        return;`);
  await site.go('https://lichess.org/game/TestAi42XXXX');
  await wait(panel,'!document.querySelector("#move").hidden && /h8=[QRBN]/.test(document.querySelector("#san").textContent)');
  const promotion = await panel.evaluate('document.querySelector("#san").textContent');
  await down(); await up();
  await wait(site,'window.played.length===1');
  assert.deepEqual(await site.evaluate('window.played'),[promotion]);
  assert.equal(await site.evaluate('document.querySelectorAll("input").length'),0);
  console.log('Chrome • board promotion with three clicks',promotion);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }

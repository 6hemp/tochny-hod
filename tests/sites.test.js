import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext, runInContext} from 'node:vm';
import {position, replay, matchBoard} from '../extension/chess-core.js';
import {parseLimit} from '../extension/engine.js';
import {languageOf,translate,decimal} from '../extension/i18n.js';
import '../extension/sites.js';

const source = name => readFileSync('extension/'+name+'.js','utf8');
const bots = 'https://www.chess.com/play/computer';
const study = 'https://www.chess.com/analysis';
const lichess = 'https://lichess.org/game/TestAi42XXXX';
const classes = (...names) => Object.assign(new Set(names),{contains(name){return this.has(name);}});
const noop = () => {};
const hook = {addListener:noop};

test('Every Chess.com route permits board input independently of opponent type',()=>{
  assert.equal(chessPage(lichess).id,'TestAi42');
  assert.equal(chessPage('https://lichess.org/analysis/standard').mode,'analysis');
  assert.ok(chessPage('https://lichess.org/analysis/standard').input);
  assert.equal(chessPage('https://lichess.org/training').mode,'puzzle');
  assert.equal(chessPage('https://lichess.org/training/mateIn2/abc12').mode,'puzzle');
  assert.equal(chessPage('https://lichess.org/study/abc12345').mode,'analysis');
  assert.equal(chessPage('https://lichess.org/practice').mode,'analysis');
  assert.ok(chessPage(lichess).input);
  for (const url of [bots,bots+'?color=black','https://chess.com/ru/play/bots','https://www.chess.com/game/computer/123']) {
    assert.equal(chessPage(url).site,'chesscom');
    assert.equal(chessPage(url).mode,'game');
  }
  assert.equal(chessPage(study+'/game/computer/123').mode,'analysis');
  for (const url of [study,bots,'https://chess.com/game/live/1','https://www.chess.com/play/online',
    'https://www.chess.com/game/daily/2','https://www.chess.com/ru/new-route?a=b#42',
    'https://www.chess.com/puzzles','https://chess.com/']) {
    assert.equal(chessPage(url).site,'chesscom');
    assert.equal(chessPage(url).input,true);
  }
  for (const url of [undefined,'https://chess.com.invalid/play/computer','http://lichess.org/analysis',
    'https://lichess.org@other.com/analysis','http://chess.com/']) assert.equal(chessPage(url),null);
});

function fixture(url=bots) {
  const events = {};
  let listener;
  const board = {
    game:{getFEN:()=>board.fen,getPlayingAs:()=>board.playingAs},
    classList:classes(),clientWidth:640, dataset:{},closest:noop,getAttribute:noop,
    contains:e=>e===board,getBoundingClientRect:()=>({left:0,top:0,width:640,height:640}),
    querySelectorAll:sel=>sel.startsWith('.piece:not') ? board.pieces : []
  };
  function load(game) {
    board.fen = game.fen();
    board.pieces = game.board().flat().filter(Boolean).map(({square,color,type})=>({
      classList:classes('piece',color+type,'square-'+(square.charCodeAt(0)-96)+square[1]),
      closest:noop,matches:()=>false
    }));
  }
  load(position());
  const document = {hidden:false,addEventListener:noop,hasFocus:()=>true,elementFromPoint:()=>board,
    querySelector:s=>s.includes('wc-vertical') ? board.sheet : null,
    querySelectorAll:s=>s.startsWith('wc-chess-board') ? [board] : []};
  const ctx=createContext({
    document,location:{href:url},URL,clearTimeout:noop,setTimeout:noop,performance:{now:()=>ctx.time},time:0,
    window:{getSelection:()=>null,addEventListener:(n,fn)=>events[n]=fn},
    chrome:{runtime:{id:'test',onMessage:{addListener:fn=>listener=fn}}}
  });
  for (const name of ['sites',chessPage(url).site,'board']) runInContext(source(name),ctx);
  function message(type='position',fields={}) {
    let result;
    let resolve;
    const deferred=listener({type,enabled:true,metadata:board.meta ?? {fen:board.fen,color:board.playingAs},...fields},
      {id:'test'},value=>{result=value;resolve?.(value);});
    return deferred ? new Promise(done=>{resolve=done;}) : result;
  }
  function key(name,value='Control') {events[name]({isTrusted:true,key:value});}
  function click({x,y}) {
    let blocked=false;
    events.pointerdown({isTrusted:true,button:0,target:board,clientX:x,clientY:y,
      preventDefault(){blocked=true;},stopImmediatePropagation:noop});
    return !blocked;
  }
  return {board,load,message,ctx,key,click};
}

test('Cold start from a flipped board, player colour, en passant and history',()=>{
  const {board,load,message,ctx}=fixture();
  board.classList.add('flipped');
  board.playingAs='w';
  const game=replay(['e4','a6','e5','d5']);
  load(game);
  const {state}=message();
  assert.equal(state.flipped,true);
  assert.equal(state.color,'w');
  assert.equal(matchBoard(state).fen(),game.fen());
  assert.equal(message('position',{metadata:{fen:position().fen()}}).state.pieces,null);
  const finished=message('position',{metadata:{fen:game.fen(),ended:true}}).state;
  assert.equal(finished.kind,'analysis');
  assert.equal(matchBoard(finished).fen(),game.fen());
  const review = message('position',{metadata:{fen:game.fen(),reviewing:true,ended:true}});
  assert.equal(review.state.reviewing,true);
  ctx.location.href=study;
  const analysis=message().state;
  assert.equal(analysis.kind,'analysis');
  assert.equal(matchBoard(analysis).fen(),game.fen());
  ctx.location.href='https://www.chess.com/game/live/1';
  assert.equal(message().state.kind,'game');
  assert.equal(matchBoard(message().state).fen(),game.fen());
});

test('A dynamically mounted board on an unknown route accepts Ctrl for either side',()=>{
  const {ctx,board,message,key,load}=fixture('https://www.chess.com/ru/new-board?mode=play');
  board.clientWidth=0;
  assert.equal(message().state.kind,'missing');
  board.clientWidth=640;
  for (const line of [['e4'],['e4','e5']]) {
    const game=replay(line);
    load(game);
    const {state}=message();
    assert.equal(state.kind,'analysis');
    assert.equal(matchBoard(state).fen(),game.fen());
    key('keydown');key('keyup');
    assert.equal(message().ready,true);
  }
  ctx.location.href=bots;
  assert.equal(message().state.analyseBothSides,true);
  assert.equal(message().state.kind,'game');
});

test('A FEN-only board can receive a move only while its FEN still matches',()=>{
  const {board,load,message,key,click}=fixture();
  const game=replay(['c4','Nf6','Nc3']);
  load(game);
  const original=board.pieces;
  board.pieces=[];
  board.playingAs='b';
  const move={key:message().key,uci:'e7e5'};
  assert.equal(matchBoard(message().state).fen(),game.fen());
  key('keydown');key('keyup');
  const from=message('prepare',move);
  assert.ok(from);
  click(from);
  board.fen=position().fen();
  assert.equal(message('destination',move),false);
  board.fen=game.fen();
  board.shadowRoot={querySelectorAll:s=>s.startsWith('.piece:not') ? original : []};
  assert.equal(message().state.kind,'game');
  assert.equal(matchBoard(message().state).fen(),game.fen());
});

test('A replacement board with the same position never receives the previous Ctrl request',()=>{
  const {ctx,board,message,key}=fixture(study);
  const move={key:message().key,uci:'e2e4'};
  key('keydown');key('keyup');
  assert.equal(message().ready,true);
  const replacement={...board};
  ctx.document.querySelectorAll=s=>s.startsWith('wc-chess-board')?[replacement]:[];
  assert.equal(message('prepare',move),false);
  assert.equal(message().queued,false);
});

function runnerFixture({ctx,message,click},search,background) {
  const clicks=[];
  const elements=new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id,{classList:{toggle:noop},add:noop,append:noop,
      replaceChildren:noop,removeAttribute:noop,getAttribute:noop});
    return elements.get(id);
  }
  const runner=createContext({
    URLSearchParams,AbortController,location:{search:'?runner=1'},setInterval:noop,setTimeout:fn=>fn(),
    localStorage:{paused:'true',holdCtrl:'true'},window:{addEventListener:noop},
    document:{documentElement:{},body:element('body'),getElementById:element,querySelectorAll:()=>[],createElement:element},
    Option:class {},chessPage,parseLimit,position,matchBoard,languageOf,translate,decimal,
    search,warmEngine:noop,
    chrome:{runtime:{id:'test',onMessage:background?.onMessage ?? hook,sendMessage:async request=>{
      const {op,data,point}=request;
      if (background && op) return {ok:true,value:await background.command(request)};
      if (op==='active') return {ok:true,value:{id:1,url:ctx.location.href,active:true}};
      if (op==='board') return {ok:true,value:message(data.type,data)};
      if (op==='click') {
        clicks.push([point.x,point.y]);
        click(point);
      }
      return {ok:true,value:true};
    }}}
  });
  runInContext(source('panel').replace(/^import .*$/gm,''),runner);
  return {runner,element,clicks};
}

test('Runner starts the engine on a new Chess.com route and during the other side’s turn',async()=>{
  const page=fixture('https://www.chess.com/ru/practice/custom');
  const {ctx,load,board}=page;
  const game=replay(['d4','d5','c4']);
  load(game);
  board.playingAs='w';
  const calls=[];
  const {runner,element}=runnerFixture(page,game=>{calls.push(game.fen());return new Promise(noop);});
  await runInContext('paused=false;sync()',runner);
  assert.equal(element('message').textContent,'Ищу лучший ход…');
  assert.equal(runInContext('playable',runner),true);
  ctx.location.href=bots;
  await runner.sync();
  assert.deepEqual(calls,[game.fen(),game.fen()]);
  assert.equal(runInContext('playable',runner),false);
});

test('Ctrl sends exactly the displayed move on game, analysis and unfamiliar board pages',async()=>{
  for (const url of ['https://www.chess.com/game/live/42',study,'https://chess.com/ru/some-board']) {
    const page=fixture(url);
    const {ctx,key,board}=page;
    board.playingAs='w';
    let overlay;
    ctx.document.createElementNS=()=>({dataset:{},style:{},setAttribute:noop,append:noop,remove:noop});
    ctx.document.documentElement={append(el){overlay=el;el.isConnected=true;}};
    const {runner,clicks}=runnerFixture(page,async()=>({uci:'e2e4'}));
    await runInContext('paused=false;sync()',runner);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(overlay.dataset.key,'e2e4false');
    key('keydown');key('keyup');
    await runner.sync();
    await runner.sync();
    assert.deepEqual(clicks,[[360,520],[360,360]]);
  }
});

test('A search during animation is used only after the board confirms the same FEN',async()=>{
  for (const match of [true,false]) {
    const page=fixture(study);
    const {board,load,ctx}=page;
    const expected=replay(['e4']);
    const actual=match ? expected : replay(['d4']);
    load(expected);
    board.pieces[0].matches=()=>true;
    ctx.document.createElementNS=()=>({dataset:{},style:{},setAttribute:noop,append:noop,remove:noop});
    ctx.document.documentElement={append:noop};
    const calls=[];
    const {runner,clicks}=runnerFixture(page,async(game,limit,signal)=>{
      calls.push({fen:game.fen(),signal});
      return {uci:game.fen()===expected.fen() ? 'e7e5' : 'd7d5'};
    });
    await runInContext('paused=false;sync()',runner);
    await settle();
    assert.equal(calls[0].fen,expected.fen());
    assert.equal(runInContext('candidate',runner),undefined);
    assert.equal(runInContext('arrow',runner),undefined);
    assert.deepEqual(clicks,[]);
    load(actual);
    await runner.sync();
    await settle();
    assert.equal(calls.length,match ? 1 : 2);
    assert.equal(calls[0].signal.aborted,!match);
    assert.equal(runInContext('candidate.uci',runner),match ? 'e7e5' : 'd7d5');
  }
});

test('Move-list fallback reads figurines, history jumps and incomplete animations',()=>{
  const {load,board,message}=fixture();
  const moves=['e4','e5','Nf3','Nc6'];
  load(replay(moves.slice(0,3)));
  board.fen=null;
  const nodes=moves.map((san,i)=>({querySelector:noop,matches:()=>i===2,nodeType:1,dataset:{},
    childNodes:[{nodeType:1,dataset:{figurine:'N'},childNodes:[]}, {nodeType:3,nodeValue:san.slice(-2)}].slice(i<2?1:0)}));
  board.sheet={querySelectorAll:()=>nodes};
  const {state}=message();
  assert.equal(state.reviewing,true);
  assert.equal(matchBoard(state).fen(),replay(moves.slice(0,3)).fen());
  board.pieces.push(board.pieces[0]);
  assert.equal(message().state.pieces,null);
});

test('Tap is queued once, user moves cancel it, hold survives a reply, release stops',()=>{
  const {message,load,key,click,ctx}=fixture();
  const {key:k}=message();
  const tap=()=>{key('keydown');key('keyup');};
  tap();
  assert.equal(message().ready,true);
  click({x:20,y:20});
  assert.equal(message().ready,false);
  tap();
  const first={key:k,uci:'e2e4'};
  const from=message('prepare',first);
  assert.deepEqual({...from},{x:360,y:520});
  click(from);
  const to=message('destination',first);
  assert.deepEqual({...to},{x:360,y:360});
  click(to);
  message('finish',first);
  assert.equal(message().ready,false);
  load(replay(['e4']));
  message();
  key('keydown');
  ctx.time+=400;
  load(replay(['e4','e5']));
  assert.equal(message().ready,true);
  key('keyup');
  assert.equal(message().ready,false);
  tap();
  load(replay(['e4','e5','Nf3']));
  assert.equal(message().queued,false);
  assert.equal(message('prepare',first),false);
});

test('A press just over 300 ms still plays the displayed move between polls',()=>{
  const {message,key,ctx}=fixture();
  const first=message();
  key('keydown');
  ctx.time+=340;
  key('keyup');
  assert.equal(message().ready,true);
  assert.ok(message('prepare',{uci:'e2e4',key:first.key}));
});

test('Releasing Ctrl while connecting the debugger preserves only the first move',()=>{
  const {message,key,ctx,click,load}=fixture();
  const move={key:message().key,uci:'e2e4'};
  key('keydown');
  ctx.time+=350;
  assert.equal(message().ready,true);
  ctx.time+=100;
  key('keyup');
  click(message('prepare',move));
  click(message('destination',move));
  message('finish',move);
  load(replay(['e4','c5']));
  assert.equal(message().ready,false);
});

test('Release after selection completes the pair, but Esc and a changed board cancel it',()=>{
  for (const action of ['release','escape','move']) {
    const {board,ctx,key,click,message,load}=fixture();
    const move={key:message().key,uci:'e2e4'};
    key('keydown');
    ctx.time+=400;
    click(message('prepare',move));
    ctx.getComputedStyle=()=>({visibility:'visible',opacity:'1'});
    const query=board.querySelectorAll;
    board.querySelectorAll=sel=>sel.includes('.hint')?[{getClientRects:()=>[{}]}]:query(sel);
    key('keyup');
    if (action==='escape') key('keydown','Escape');
    if (action==='move') load(replay(['c4']));
    const to=message('destination',move);
    if (action==='release') assert.deepEqual({...to},{x:360,y:360});
    else assert.equal(to,false);
  }
});

function selectedSource(page) {
  const {board,ctx}=page;
  const query=board.querySelectorAll;
  const selected={getClientRects:()=>[{}],getBoundingClientRect:()=>({left:320,top:480,width:80,height:80})};
  ctx.getComputedStyle=()=>({visibility:'visible',opacity:'1'});
  board.querySelectorAll=s=>s.includes('selected')?[selected]:query(s);
  return ()=>{board.querySelectorAll=query;};
}

test('Destination waits for delayed selection only, with cancellation and a frame timeout',async()=>{
  for (const action of ['render','immediate','timeout','escape','move','blur']) {
    const page=lichessFixture('https://lichess.org/analysis');
    const {ctx,key,message,click,load}=page;
    let frame,timeout;
    ctx.requestAnimationFrame=fn=>{frame=fn;};
    ctx.setTimeout=(fn,ms)=>{if(ms===100) timeout=fn;};
    const move={key:message().key,uci:'e2e4'};
    key('keydown');key('keyup');
    click(message('prepare',move));
    if (action==='immediate') selectedSource(page);
    const dest=message('destination',move);
    if (action==='immediate') {
      assert.equal(frame,undefined);
      assert.deepEqual({...dest},{x:360,y:360});
      continue;
    }
    if (action==='render') selectedSource(page);
    if (action==='escape') key('keydown','Escape');
    if (action==='move') load(replay(['d4']));
    if (action==='blur') ctx.document.hasFocus=()=>false;
    if (action==='timeout') timeout();
    for (let i=0;frame && i<3;i++) {
      const callback=frame;
      frame=undefined;
      callback();
    }
    if (action==='render') assert.deepEqual({...await dest},{x:360,y:360});
    else assert.equal(await dest,false);
  }
});

test('A transient animation after the source click does not orphan the selected piece',()=>{
  for (const page of [fixture(study),lichessFixture('https://lichess.org/analysis')]) {
    const {board,key,message,click,ctx}=page;
    const move={key:message().key,uci:'e2e4'};
    key('keydown');ctx.time+=400;
    click(message('prepare',move));
    selectedSource(page);
    board.pieces.push(board.pieces[0]);
    message('finish',move);
    assert.equal(message().state.pieces,null);
    board.pieces.pop();
    assert.equal(message().ready,true);
    assert.equal(message('prepare',move).resume,true);
    assert.deepEqual({...message('destination',move)},{x:360,y:360});
  }
});

test('A missed destination with the original piece still selected can recover under Ctrl or a new tap',()=>{
  for (const mode of ['hold','tap','release','fresh','manual']) {
    for (const page of [fixture(study),lichessFixture('https://lichess.org/analysis')]) {
      const {key,message,click,ctx,load}=page;
      const move={key:message().key,uci:'e2e4'};
      key('keydown');
      if (mode==='tap') key('keyup');
      ctx.time+=400;
      click(message('prepare',move));
      const clear=selectedSource(page);
      click(message('destination',move));
      message('finish',move);
      if (mode==='manual') click({x:10,y:30});
      if (mode==='release' || mode==='fresh') key('keyup');
      assert.equal(message().ready,false);
      ctx.time+=200;
      if (mode==='fresh') {key('keydown');key('keyup');}
      if (mode==='release' || mode==='manual') {
        assert.equal(message().ready,false);
        continue;
      }
      assert.equal(message().ready,true,mode);
      assert.equal(message('prepare',move).resume,true);
      click(message('destination',move));
      message('finish',move);
      clear();
      load(replay(['e4']));
      assert.equal(message().ready,mode==='hold');
    }
  }
});

test('A delayed board update cancels a destination retry, and retries have a hard limit',()=>{
  for (const late of [false,true]) {
    const page=fixture(study);
    const {message,key,click,ctx}=page;
    const move={key:message().key,uci:'e2e4'};
    key('keydown');key('keyup');
    click(message('prepare',move));
    const clear=selectedSource(page);
    for (let attempt=0;attempt<3;attempt++) {
      click(message('destination',move));
      message('finish',move);
      ctx.time+=400;
      assert.equal(message().ready,attempt<2);
      if (late) {
        clear();
        assert.equal(message('prepare',move),false);
        break;
      }
      if (attempt<2) assert.equal(message('prepare',move).resume,true);
    }
    assert.equal(message().ready,false);
  }
});

test('A held Ctrl survives a blank frame on the same game page but a tap never carries over',()=>{
  for (const hold of [true,false]) {
    for (const page of [fixture(bots),lichessFixture(lichess)]) {
      const {board,ctx,key,message,load}=page;
      if (ctx.location.href===lichess) board.meta={};
      message();
      key('keydown');
      if (!hold) key('keyup');
      ctx.time+=350;
      const query=ctx.document.querySelectorAll;
      ctx.document.querySelectorAll=()=>[];
      assert.equal(message().ready,false);
      ctx.document.querySelectorAll=query;
      load(replay(['e4','e5']));
      assert.equal(message().ready,hold);
      if (hold) key('keyup');
      assert.equal(message().ready,false);
    }
  }
});

test('A rejected move can be retried explicitly but holding Ctrl never resends it',()=>{
  const {message,key,ctx,click}=fixture();
  const move={key:message().key,uci:'e2e4'};
  key('keydown');
  ctx.time+=400;
  click(message('prepare',move));
  click(message('destination',move));
  message('finish',move);
  assert.equal(message().ready,false);
  ctx.time+=1900;
  assert.equal(message().ready,false);
  key('keyup');
  assert.equal(message().ready,false);
  key('keydown');key('keyup');
  assert.equal(message().ready,true);
  assert.ok(message('prepare',move));
});

test('Hidden hints do not block Ctrl, and visible selection explains why input is paused',()=>{
  const {board,ctx,key,message}=fixture();
  const query=board.querySelectorAll;
  board.querySelectorAll=sel=>sel.includes('.hint')?[{getClientRects:()=>[{}]}]:query(sel);
  ctx.getComputedStyle=()=>({visibility:'visible',opacity:'1'});
  assert.equal(message().notice,'deselect');
  key('keydown');key('keyup');
  assert.equal(message().ready,false);
  ctx.getComputedStyle=()=>({visibility:'visible',opacity:'0'});
  key('keydown');key('keyup');
  assert.equal(message().ready,true);
});

test('Flipped input uses mirrored coordinates and promotion honours the engine choice',()=>{
  const {board,load,key,message,ctx}=fixture();
  board.classList.add('flipped');
  load(position('7k/8/8/8/8/8/p7/7K b - - 0 1'));
  const {key:k}=message();
  key('keydown');key('keyup');
  const from=message('prepare',{key:k,uci:'a2a1n'});
  assert.deepEqual({...from},{x:600,y:120});
  const selector=ctx.tochnyAdapter.choice({querySelector:s=>s},{state:{color:'b'},uci:'a2a1n'});
  assert.equal(selector,'.promotion-piece.bn');
});

test('Worker picks only the active site, reads displayed FEN, and rejects stale clicks',async()=>{
  const {ctx,board}=fixture();
  let active={id:7,url:bots}, attached=0, clicked=0;
  const scripts=[];
  const chrome={
    runtime:{getURL:name=>'chrome-extension://test/'+name,onConnect:hook,onMessage:hook},
    sidePanel:{setPanelBehavior:async()=>{}},
    tabs:{query:async()=>[active],sendMessage:async(id,data)=>data,onUpdated:hook,onRemoved:hook},
    debugger:{onDetach:hook,attach:async()=>attached++,sendCommand:async()=>clicked++,detach:async()=>{}},
    scripting:{executeScript:async({files,func,args})=>{
      if (files) return scripts.push(files.join(','));
      return [{result:runInContext('('+func.toString()+')',ctx)(...args)}];
    }}
  };
  const worker=createContext({chrome,URL,importScripts:()=>runInContext(source('sites'),worker)});
  runInContext(source('background'),worker);
  const command=(op,args={})=>worker.boardOperation({op,tabId:7,url:bots,...args});
  await command('inject');
  board.playingAs='black';
  const read=await command('board',{data:{type:'position'}});
  assert.equal(read.metadata.color,'b');
  assert.equal(read.metadata.fen,position().fen());
  await command('attach');await command('attach');
  assert.equal(attached,1);
  const mouse={type:'mousePressed',point:{x:1,y:1}};
  await command('mouse',mouse);
  active={id:7,url:study};
  await assert.rejects(command('mouse',mouse));
  await command('attach',{url:study});
  await command('mouse',{...mouse,url:study});
  active={id:7,url:'https://lichess.org/analysis'};
  ctx.location.href=active.url;
  ctx.site={analysis:{node:{fen:position().fen()}}};
  const analysis=await command('board',{url:active.url,data:{type:'position'}});
  assert.equal(analysis.metadata.fen,position().fen());
  await command('attach',{url:active.url});
  active={id:7,url:'https://other.invalid/'};
  await assert.rejects(command('attach',{url:active.url}));
  active={id:7,url:lichess};
  await command('inject',{url:lichess});
  assert.deepEqual(scripts,['sites.js,chesscom.js,board.js','sites.js,lichess.js,board.js']);
  active={id:8,url:bots};
  await assert.rejects(command('mouse',mouse));
  assert.equal(clicked,2);
});
function lichessFixture(url) {
  const page=fixture(url);
  const {ctx,board}=page;
  const roles={k:'king',q:'queen',r:'rook',b:'bishop',n:'knight',p:'pawn'};
  const box=index=>()=>{
    const i=board.flipped?63-index:index;
    return {width:80,height:80,top:Math.floor(i/8)*80,left:(i%8)*80};
  };
  function load(game) {
    board.fen=game.fen();
    board.pieces=game.board().flat().map((p,i)=>p && ({
      classList:classes(p.color==='w'?'white':'black',roles[p.type]),matches:()=>false,getBoundingClientRect:box(i)
    })).filter(Boolean);
  }
  load(position());
  board.closest=sel=>sel==='.orientation-black' && board.flipped ? board :
    sel.startsWith('main,') ? ctx.document : null;
  board.querySelectorAll=sel=>sel.startsWith('piece:not') ? board.pieces :
    sel==='square.move-dest' ? (board.dests || []).map(i=>({getBoundingClientRect:box(i)})) :
    sel.includes('premove') && board.premove ? [{getBoundingClientRect:box(36)}] :
    sel==='square.last-move' ? (board.lastMove || []).map(i=>({getBoundingClientRect:box(i)})) : [];
  const mini={closest:()=>true,getBoundingClientRect:box(0)};
  ctx.getComputedStyle=()=>({visibility:'visible'});
  Object.assign(ctx.document,{
    title:'Ваш ход',getElementById:()=>board.init,
    querySelector:s=>s.startsWith('.puzzle__feedback') ? board.marker : null,
    querySelectorAll:s=>s==='cg-board'?[mini,board]:s.startsWith('.analyse__underboard') && board.input?[{value:board.input}]:[],
    createElementNS:()=>({dataset:{},style:{},setAttribute:noop,append:noop,remove:noop})
  });
  board.parentElement={append:el=>{board.arrow=el;el.isConnected=true;}};
  return {...page,load};
}

test('Lichess still reads a game and can recover an analysis position from the FEN field',()=>{
  const {ctx,board,message,load}=lichessFixture(lichess);
  const game=replay(['e4','c5']);
  load(game);
  board.meta={};
  const {state}=message();
  assert.equal(state.kind,'game');
  assert.equal(state.id,'TestAi42');
  assert.equal(state.pieces,game.fen().split(' ')[0]);
  assert.equal(matchBoard(state).turn(),'w');
  ctx.location.href='https://lichess.org/analysis';
  board.input=game.fen();
  assert.equal(message().state.fen,game.fen());
});

test('Lichess analysis follows the displayed node, not orientation, for both colours with Ctrl',async()=>{
  const page=lichessFixture('https://lichess.org/analysis');
  const {board,load,key}=page;
  board.flipped=true;
  const {runner,clicks,element}=runnerFixture(page,async game=>({uci:game.turn()==='w'?'e2e4':'c7c5'}));
  await runInContext('paused=false;sync()',runner);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(element('turn').textContent,'Ход белых');
  assert.equal(board.arrow.dataset.key,'e2e4true');
  key('keydown');key('keyup');
  await runner.sync();
  assert.deepEqual(clicks,[[280,120],[280,280]]);
  load(replay(['e4']));
  await runner.sync();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(element('turn').textContent,'Ход чёрных');
  assert.equal(board.arrow.dataset.key,'c7c5true');
  key('keydown');key('keyup');
  await runner.sync();
  assert.deepEqual(clicks.slice(2),[[440,520],[440,360]]);
});

test('A held Ctrl continues through analysis hash changes and stops on release',async()=>{
  const page=lichessFixture('https://lichess.org/analysis#0');
  const {ctx,key,load}=page;
  const {runner,clicks}=runnerFixture(page,async game=>({uci:game.turn()==='w'?'e2e4':'c7c5'}));
  await runInContext('paused=false;sync()',runner);
  await new Promise(resolve=>setImmediate(resolve));
  key('keydown');
  ctx.time+=400;
  await runner.sync();
  assert.equal(clicks.length,2);
  load(replay(['e4']));
  ctx.location.href='https://lichess.org/analysis#1';
  await runner.sync();
  await new Promise(resolve=>setImmediate(resolve));
  await runner.sync();
  assert.equal(clicks.length,4);
  key('keyup');
  load(replay(['e4','c5']));
  await runner.sync();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(clicks.length,4);
});

const settle = () => new Promise(resolve=>setImmediate(resolve));

// Run the real board script, runner and service worker together. The simulated
// page changes history during the destination press, before mouseReleased.
function lichessSession(page,search,onMove=noop) {
  const {ctx,click,message}=page;
  let updated,notify,detached,failAttach=false,documentId='doc-1';
  const actions=[], connections=[];
  const chrome={
    runtime:{id:'test',getURL:name=>'chrome-extension://test/'+name,onConnect:hook,onMessage:hook,
      sendMessage:async msg=>notify(msg,{id:'test'})},
    sidePanel:{setPanelBehavior:async()=>{}},
    tabs:{query:async()=>[{id:1,active:true,url:ctx.location.href}],
      sendMessage:async(id,data,target)=>{
        if (target.documentId && target.documentId!==documentId) throw Error('Wrong document');
        return message(data.type,data);
      },
      onUpdated:{addListener:fn=>updated=fn},onRemoved:hook},
    debugger:{onDetach:{addListener:fn=>detached=fn},attach:async()=>{
      connections.push('attach');
      if (failAttach) {
        failAttach=false;
        throw Error('Temporary debugger failure');
      }
    },detach:async()=>connections.push('detach'),
      sendCommand:async(_,method,event)=>{
        actions.push(event.type);
        if (event.type==='mousePressed') {
          click(event);
          if (actions.length%4===3) onMove((actions.length+1)/4);
        }
      }},
    scripting:{executeScript:async({func,args=[]})=>[{
      documentId,result:runInContext('('+func.toString()+')',ctx)(...args)
    }]}
  };
  const worker=createContext({chrome,URL,importScripts:()=>runInContext(source('sites'),worker)});
  runInContext(source('background'),worker);
  const command=request=>worker.boardOperation(request);
  const {runner,element}=runnerFixture(page,search,{onMessage:{addListener:fn=>notify=fn},command});
  function enableEvents() {
    ctx.MutationObserver=class {
      constructor(fn){this.fn=fn;}
      observe(){ctx.changed=this.fn;}
      disconnect(){ctx.changed=noop;}
    };
    ctx.chrome.runtime.sendMessage=async msg=>notify(msg,{id:'test',tab:{id:1},frameId:0});
  }
  function change(url,reload=false) {
    ctx.location.href=url;
    updated(1,{status:'loading'});
    updated(1,{url});
    if (reload) documentId='doc-2';
    updated(1,{status:'complete'});
  }
  async function poll() {
    await runner.sync();
    await settle();
  }
  runner.now=()=>ctx.time;
  runInContext('paused=false;Date.now=now',runner);
  return {change,poll,actions,connections,command,element,runner,enableEvents,
    failOnce:()=>{failAttach=true;},detach:reason=>detached({tabId:1},reason)};
}

test('A tap and a held Ctrl react to board changes even during a click, without another poll',async()=>{
  const page=lichessFixture('https://lichess.org/analysis');
  const {ctx,board,key,load}=page;
  ctx.site={analysis:{node:{fen:board.fen}}};
  const moves=['e2e4','e7e5','g1f3','b8c6'];
  let count=0,hold;
  ctx.setTimeout=(fn,ms)=>{if(ms===301) hold=fn;};
  const session=lichessSession(page,async()=>({uci:moves[count++]}),ply=>{
    ctx.time+=100;
    load(replay(moves.slice(0,ply)));
    ctx.site.analysis.node.fen=board.fen;
    if (ply===3) key('keyup');
    ctx.changed();
  });
  session.enableEvents();
  await session.poll();
  key('keydown');key('keyup');
  await settle();
  assert.equal(session.actions.length,4);
  assert.equal(count,2);
  key('keydown');
  ctx.time+=301;
  hold();
  await settle();
  assert.equal(session.actions.length,12);
  assert.equal(count,4);
  assert.deepEqual(session.connections,['attach']);
});

test('One Ctrl hold plays six alternating analysis plies with one debugger attachment until real reload',async()=>{
  const base='https://lichess.org/analysis';
  const page=lichessFixture(base);
  const {ctx,board,key,load}=page;
  ctx.site={analysis:{node:{fen:board.fen}}};
  const line=['e2e4','c7c5','g1f3','d7d6','d2d4','c5d4','f3d4'];
  const turns=[];
  const session=lichessSession(page,async game=>{
    turns.push(game.turn());
    return {uci:line[turns.length-1]};
  },ply=>{
    load(replay(line.slice(0,ply)));
    ctx.site.analysis.node.fen=board.fen;
    session.change(base+'/standard/'+board.fen.replaceAll(' ','_')+'#'+ply);
  });
  const {poll,connections,actions,command}=session;
  await poll();
  key('keydown');
  ctx.time+=400;
  for (let ply=1;ply<=6;ply++) {
    await poll();
    assert.equal(actions.length,ply*4);
    assert.deepEqual(actions.slice(-4),['mousePressed','mouseReleased','mousePressed','mouseReleased']);
    assert.deepEqual(connections,['attach']);
  }
  key('keyup');
  await poll();
  await poll();
  assert.deepEqual(turns,['w','b','w','b','w','b','w']);
  assert.equal(actions.length,24);
  const stale={tabId:1,url:base,point:{x:1,y:1},op:'mouse'};
  await assert.rejects(command({...stale,type:'mousePressed'}));
  await assert.rejects(command({...stale,type:'mouseReleased'}));
  assert.equal(await command({op:'board',tabId:1,url:base,data:{type:'position'}}),false);
  assert.deepEqual(connections,['attach']);
  session.change(ctx.location.href,true);
  await settle();
  assert.deepEqual(connections,['attach','detach']);
});

test('Held Ctrl follows an instant puzzle reply and a replaced training board, even across a blank frame',async()=>{
  const base='https://lichess.org/training/';
  const page=lichessFixture(base+'first');
  const {ctx,board,key,load,message}=page;
  const query=ctx.document.querySelectorAll;
  let missing=false;
  ctx.document.querySelectorAll=s=>missing && s==='cg-board'?[]:query(s);
  const moves=['e2e4','g1f3','d7d5'];
  const turns=[];
  const session=lichessSession(page,async game=>{
    turns.push(game.turn());
    return {uci:moves[turns.length-1]};
  },ply=>{
    if (ply===1) {
      load(replay(['e4','e5']));
      board.lastMove=[12,28];
    }
    if (ply===2) {
      session.change(base+'next');
      missing=true;
    }
  });
  await session.poll();
  key('keydown');
  ctx.time+=400;
  await session.poll();
  await session.poll();
  assert.equal(session.actions.length,8);
  await session.poll();
  assert.equal(message().ready,false);
  missing=false;
  board.pieces=[];
  await session.poll();
  assert.equal(session.actions.length,8);
  board.flipped=true;
  load(replay(['d4']));
  board.lastMove=[51,35];
  await session.poll();
  assert.deepEqual(turns,['w','w','b']);
  assert.equal(session.actions.length,12);
  assert.deepEqual(session.connections,['attach']);
  key('keyup');
  await session.poll();
  assert.equal(session.actions.length,12);
});

test('A training transition honours Ctrl release, Esc, loss of focus and a change of mode',()=>{
  for (const action of ['release','escape','blur','mode','disabled']) {
    const {ctx,key,message}=lichessFixture('https://lichess.org/training/first');
    message();
    key('keydown');
    ctx.time+=400;
    assert.equal(message().ready,true);
    ctx.location.href='https://lichess.org/training/next';
    const query=ctx.document.querySelectorAll;
    ctx.document.querySelectorAll=()=>[];
    assert.equal(message().holding,true);
    if (action==='release') key('keyup');
    if (action==='escape') key('keydown','Escape');
    if (action==='blur') ctx.document.hasFocus=()=>false;
    if (action==='mode') ctx.location.href='https://lichess.org/analysis';
    if (action==='disabled') message('position',{enabled:false});
    ctx.document.querySelectorAll=query;
    assert.equal(message().ready,false);
    ctx.document.hasFocus=()=>true;
    assert.equal(message().holding,false);
  }
});

test('Lichess training uses the pre-puzzle PGN, updates on the next task and ignores stale requests',()=>{
  const {board,load,key,message,ctx}=lichessFixture('https://lichess.org/training');
  board.meta={};
  board.flipped=true;
  board.init={textContent:JSON.stringify({data:{game:{pgn:'1. e4 a6 2. e5 d5'}}})};
  const game=replay(['e4','a6','e5','d5']);
  load(game);
  const first=message();
  assert.ok(first.state.puzzle && first.state.freeMoves);
  assert.equal(matchBoard(first.state).fen(),game.fen());
  key('keydown');key('keyup');
  assert.equal(message().ready,true);
  ctx.location.href='https://lichess.org/training/another';
  load(replay(['c4','e5','Nc3']));
  board.marker={classList:classes('king','black')};
  board.flipped=false;
  assert.equal(message('prepare',{uci:'e5d6',key:first.key}),false);
  const second=message();
  assert.equal(second.queued,false);
  assert.equal(matchBoard(second.state).turn(),'b');
});

test('Custom Lichess position uses its actual turn and rights without an open FEN tab',()=>{
  const game=replay(['e4','a6','e5','d5']);
  const page=lichessFixture('https://lichess.org/analysis/standard/'+game.fen().replaceAll(' ','_'));
  page.load(game);
  page.board.meta={};
  assert.equal(matchBoard(page.message().state).fen(),game.fen());
  page.ctx.location.href='https://lichess.org/editor';
  page.board.input=game.fen();
  assert.equal(page.message().state.freeMoves,false);
});

test('Chessground last move works without FEN or a score sheet and mismatched analysis data cannot be played',()=>{
  const {board,load,message}=lichessFixture('https://lichess.org/study/abc12345');
  board.meta={};
  board.flipped=true;
  load(replay(['e4','e5','Nf3']));
  board.lastMove=[62,45];
  const {state}=message();
  assert.equal(matchBoard(state).turn(),'b');
  assert.equal(state.freeMoves,true);
  board.meta={fen:position().fen()};
  assert.equal(message().state.pieces,null);
  board.meta={variant:'atomic',fen:board.fen};
  assert.equal(message().state.kind,'variant');
});

test('Overlay follows the board, ignores pointer events and disappears on a new position',()=>{
  const {ctx,load,message,board}=fixture();
  let overlay;
  ctx.document.createElementNS=()=>({dataset:{},style:{},setAttribute:noop,append:noop,
    remove(){this.isConnected=false;}});
  ctx.document.documentElement={append(el){overlay=el;el.isConnected=true;}};
  const fields={key:message().key,arrow:'e2e4'};
  message('position',fields);
  assert.match(overlay.style.cssText,/pointer-events:none/);
  assert.equal(overlay.style.width,'640px');
  board.getBoundingClientRect=()=>({left:35,top:18,width:400,height:400});
  message('position',fields);
  assert.equal(overlay.style.left,'35px');
  assert.equal(overlay.style.height,'400px');
  load(replay(['e4']));
  message('position',fields);
  assert.equal(overlay.isConnected,false);
});

test('Unexpected debugger loss reconnects during the same hold, cancellation waits for re-enable',async()=>{
  const page=lichessFixture('https://lichess.org/analysis');
  const {ctx,key,load,board}=page;
  ctx.site={analysis:{node:{fen:board.fen}}};
  const session=lichessSession(page,async game=>({uci:game.turn()==='w'?'e2e4':'c7c5'}));
  const {poll,connections,actions,element,detach}=session;
  await poll();
  key('keydown');
  ctx.time+=400;
  await poll();
  assert.equal(actions.length,4);
  detach('target_closed');
  await settle();
  assert.equal(element('shortcut').checked,true);
  assert.deepEqual(connections,['attach']);
  load(replay(['e4']));
  ctx.site.analysis.node.fen=board.fen;
  await poll();
  assert.deepEqual(connections,['attach','attach']);
  assert.equal(actions.length,8);
  detach('canceled_by_user');
  await settle();
  assert.equal(element('shortcut').checked,false);
  load(replay(['e4','c5']));
  ctx.site.analysis.node.fen=board.fen;
  await poll();
  assert.equal(actions.length,8);
  key('keyup');
  element('shortcut').checked=true;
  element('shortcut').onchange();
  await settle();
  assert.equal(actions.length,8);
  key('keydown');key('keyup');
  await poll();
  assert.equal(actions.length,12);
  assert.deepEqual(connections,['attach','attach','attach']);
});

test('Failed attach keeps a tap pending with backoff and never repeats a completed move',async()=>{
  const page=lichessFixture('https://lichess.org/analysis');
  const {ctx,key}=page;
  const {failOnce,poll,actions,connections,element}=lichessSession(page,async()=>({uci:'e2e4'}));
  await poll();
  failOnce();
  key('keydown');key('keyup');
  await poll();
  assert.equal(element('shortcut').checked,true);
  await poll();
  assert.deepEqual(connections,['attach']);
  ctx.time+=500;
  await poll();
  await poll();
  assert.deepEqual(connections,['attach','attach']);
  assert.equal(actions.length,4);
});

test('A tap or hold during animation binds once on the same board, including live Lichess',()=>{
  for (const url of [lichess,'https://lichess.org/analysis',bots]) {
    for (const tap of [true,false]) {
      const {key,load,ctx,message,board}=url===bots?fixture(url):lichessFixture(url);
      if (url===lichess) board.meta={};
      message();
      board.pieces.push(board.pieces[0]);
      assert.equal(message().state.pieces,null);
      key('keydown');
      if (tap) key('keyup');
      ctx.time+=400;
      assert.equal(message().ready,false);
      load(replay(['d4','d5']));
      assert.equal(message().ready,true);
      if (!tap) key('keyup');
      assert.equal(message().queued,true);
      load(replay(['d4','d5','c4']));
      assert.equal(message().ready,false);
    }
  }
});

test('Live Ctrl release before polling, interrupted selection and manual cancellation',()=>{
  const {board,ctx,key,message,click}=lichessFixture(lichess);
  board.meta={};
  const move={key:message().key,uci:'e2e4'};
  key('keydown');ctx.time+=350;key('keyup');
  click(message('prepare',move));
  const original=board.querySelectorAll;
  const selected={getClientRects:()=>[{}],getBoundingClientRect:()=>({left:320,top:480,width:80,height:80})};
  board.querySelectorAll=s=>s.startsWith('square.selected')?[selected]:original(s);
  board.dests=[36];
  message('finish',move);
  assert.equal(message().ready,true);
  assert.equal(message('prepare',move).resume,true);
  assert.deepEqual({...message('destination',move)},{x:360,y:360});
  key('keydown','Escape');
  assert.equal(message('destination',move),false);
  assert.equal(message().ready,false);
});

test('Live Lichess refuses premoves before selection, after selection and at dispatch',()=>{
  const page=lichessFixture(lichess);
  const {board,ctx,key,message,click}=page;
  const move={key:message().key,uci:'e2e4'};
  assert.equal(message().state.kind,'game'); // Even with a separate analysis FEN.
  key('keydown');ctx.time+=350;
  board.premove=true;
  assert.equal(message('prepare',move),false);
  board.premove=false;
  assert.ok(click(message('prepare',move)));
  selectedSource(page);
  assert.equal(message('destination',move),false);
  board.dests=[44]; // e3 is legal, e4 is not marked.
  assert.equal(message('destination',move),false);
  board.dests=[36];
  board.premove=true;
  assert.equal(message('destination',move),false);
  board.premove=false;
  const to=message('destination',move);
  assert.ok(to);
  board.premove=true;
  assert.equal(click(to),false);
  board.premove=false;
  assert.equal(message().ready,true);
  assert.equal(message('prepare',move).resume,true);
  const retry=message('destination',move);
  ctx.document.title='Ход соперника';
  assert.equal(click(retry),false);
  assert.equal(message().ready,false);
});

test('A changed Lichess suggestion releases only the extension’s own unfinished selection',()=>{
  const page=lichessFixture(lichess);
  const {key,message,click,ctx}=page;
  const move={key:message().key,uci:'e2e4'};
  key('keydown');ctx.time+=350;
  const from=message('prepare',move);
  click(from);
  const clear=selectedSource(page);
  message('finish',move);
  move.uci='g1f3';
  const release=message('prepare',move);
  assert.deepEqual({...release},{...from});
  assert.ok(click(release));
  assert.equal(message('destination',move),false);
  clear();
  assert.equal(message().ready,true);
  assert.deepEqual({...message('prepare',move)},{x:520,y:600});
});

test('Black can castle on a flipped Lichess board only via the marked square',()=>{
  const {board,ctx,key,message,click,load}=lichessFixture(lichess);
  board.flipped=true;
  load(position('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1'));
  const move={key:message().key,uci:'e8g8'};
  key('keydown');ctx.time+=350;
  const from=message('prepare',move);
  assert.deepEqual({...from},{x:280,y:600});
  assert.ok(click(from));
  const query=board.querySelectorAll;
  const selected={getClientRects:()=>[{}],getBoundingClientRect:()=>({left:240,top:560,width:80,height:80})};
  board.querySelectorAll=s=>s.startsWith('square.selected')?[selected]:query(s);
  assert.equal(message('destination',move),false);
  message('finish',move);
  assert.equal(message().notice,'needLegalMoves');
  board.dests=[7];
  assert.equal(message('prepare',move).resume,true);
  const to=message('destination',move);
  assert.deepEqual({...to},{x:40,y:600});
  board.dests=[6]; // The previous coordinates are no longer legal.
  assert.equal(click(to),false);
  assert.equal(message('prepare',move).resume,true);
  assert.deepEqual({...message('destination',move)},{x:120,y:600});
});

test('Live Lichess requires the actual reply even with a stale title, a capture and a new Ctrl press',()=>{
  const page=lichessFixture(lichess);
  const {board,ctx,key,message,click,load}=page;
  const game=replay(['e4','d5']);
  load(game);
  const move={key:message().key,uci:'e4d5'};
  key('keydown');ctx.time+=400;
  click(message('prepare',move));
  const query=board.querySelectorAll;
  const selected={getClientRects:()=>[{}],getBoundingClientRect:()=>({left:320,top:320,width:80,height:80})};
  board.querySelectorAll=s=>s.startsWith('square.selected')?[selected]:query(s);
  board.dests=[27];
  assert.ok(click(message('destination',move)));
  message('finish',move);
  board.querySelectorAll=query;
  game.move('exd5');load(game);
  assert.equal(message().ready,false);
  key('keyup');key('keydown');ctx.time+=500;
  assert.equal(message().ready,false);
  game.move('Nf6');load(game);
  board.lastMove=[36,27]; // The previous highlight still shows White's pawn.
  assert.equal(message().ready,false);
  board.lastMove=[6,21];
  assert.equal(message().ready,true);
});

test('Lichess sees a recapture by an identical pawn even between two snapshots',()=>{
  for (const skip of [false,true]) {
    const page=lichessFixture(lichess);
    const {board,ctx,key,message,click,load}=page;
    const game=replay(['e4','d5','exd5','c6']);
    load(game);
    const move={key:message().key,uci:'d5c6'};
    key('keydown');ctx.time+=350;
    assert.ok(click(message('prepare',move)));
    const query=board.querySelectorAll;
    const selected={getClientRects:()=>[{}],getBoundingClientRect:()=>({left:240,top:240,width:80,height:80})};
    board.querySelectorAll=s=>s.startsWith('square.selected')?[selected]:query(s);
    board.dests=[18];
    assert.ok(click(message('destination',move)));
    message('finish',move);
    board.querySelectorAll=query;
    game.move('dxc6');load(game);
    if (!skip) {
      ctx.time+=2000;
      assert.equal(message().ready,false);
    }
    game.move('bxc6');load(game);
    assert.equal(message().ready,true);
    key('keyup');
    assert.equal(message().ready,false);
  }
});

test('A live Lichess hold recovers a lost move with or without the original selection',()=>{
  for (const keepSelected of [false,true]) {
    const page=lichessFixture(lichess);
    const {board,ctx,key,message,click,load}=page;
    const move={key:message().key,uci:'e2e4'};
    key('keydown');ctx.time+=350;
    let clear;
    for (let attempt=0;attempt<5;attempt++) {
      assert.equal(message().ready,true,'attempt '+attempt);
      const source=message('prepare',move);
      if (attempt && keepSelected) assert.ok(source.resume);
      else {
        assert.ok(click(source));
        clear=selectedSource(page);
        board.dests=[36];
      }
      assert.ok(click(message('destination',move)));
      message('finish',move);
      if (!keepSelected) clear();
      assert.equal(message().ready,false);
      ctx.time+=5000;
    }
    if (keepSelected) clear();
    load(replay(['e4']));
    assert.equal(message().ready,false);
    ctx.time+=6000;
    assert.equal(message().ready,false);
    load(replay(['e4','c5']));
    assert.equal(message().ready,true);
    key('keyup');
    assert.equal(message().ready,false);
  }
});

test('Live recovery respects manual input, release, late moves and the premove guard',()=>{
  for (const action of ['release','escape','manual','late','premove','tap','disabled','releaseAfterSource']) {
    const page=lichessFixture(lichess);
    const {board,ctx,key,message,click,load}=page;
    const move={key:message().key,uci:'e2e4'};
    key('keydown');
    if (action==='tap') key('keyup');
    ctx.time+=350;
    click(message('prepare',move));
    const clear=selectedSource(page);
    board.dests=[36];
    click(message('destination',move));
    message('finish',move);
    clear();
    if (action==='release') key('keyup');
    if (action==='escape') key('keydown','Escape');
    if (action==='manual') click({x:15,y:25});
    if (action==='late') load(replay(['e4']));
    if (action==='premove') board.premove=true;
    if (action==='disabled') message('position',{enabled:false});
    ctx.time+=2000;
    if (action==='releaseAfterSource') {
      assert.ok(message().ready);
      click(message('prepare',move));
      selectedSource(page);
      key('keyup');
      assert.equal(message('destination',move),false);
    }
    assert.equal(message().ready,false,action);
    assert.equal(message('prepare',move),false,action);
  }
});

test('A delayed live heartbeat suspends clicks until a fresh snapshot and preserves only an uninterrupted hold',()=>{
  for (const action of ['hold','release','stop','escape','disabled','tap']) {
    const page=lichessFixture(lichess);
    const {ctx,key,message}=page;
    let expire;
    ctx.setTimeout=(fn,ms)=>{if(ms===1800) expire=fn;};
    const move={key:message().key,uci:'e2e4'};
    key('keydown');
    if (action==='tap') key('keyup');
    ctx.time+=1900;
    expire();
    assert.equal(message('prepare',move),false);
    if (action==='release') key('keyup');
    if (action==='escape') key('keydown','Escape');
    if (action==='stop') message('stop',move);
    if (action==='disabled') message('position',{enabled:false});
    assert.equal(message().ready,action==='hold',action);
  }
});

test('A transient Lichess board read failure invalidates the search without releasing Ctrl',async()=>{
  const page=lichessFixture(lichess);
  const {ctx,key,message,load,board}=page;
  let blocked=false;
  page.message=(type,data)=>{
    if (blocked && type==='position') throw Error('Temporary read failure');
    return message(type,data);
  };
  const session=lichessSession(page,async()=>({uci:'e2e4'}));
  await session.poll();
  key('keydown');ctx.time+=350;
  blocked=true;
  await session.poll();
  assert.equal(session.actions.length,0);
  blocked=false;
  load(replay(['e4']));
  board.lastMove=[52,36];
  await session.poll();
  assert.equal(message().holding,true);
  assert.equal(session.actions.length,0);
  key('keyup');
});

test('A live hold recovers two ignored pairs via timed wakes alone, then waits for the real reply',async()=>{
  const page=lichessFixture(lichess);
  const {ctx,board,key,click,load}=page;
  const timers=new Map();
  ctx.setTimeout=(fn,ms)=>{timers.set(ms,fn);};
  let clear,attempts=0;
  page.click=point=>{
    assert.ok(click(point));
    if (!clear) {
      clear=selectedSource(page);
      board.dests=[36];
    } else {
      clear();clear=undefined;
      board.dests=[];
      if (++attempts===3) {
        load(replay(['e4']));
        ctx.changed();
      }
    }
  };
  const session=lichessSession(page,async()=>({uci:'e2e4'}));
  session.enableEvents();
  await session.poll();
  key('keydown');
  for (const [ms,count] of [[301,1],[500,2],[1000,3],[2000,3]]) {
    ctx.time+=ms;
    timers.get(ms)();
    await settle();
    assert.equal(attempts,count);
  }
  assert.equal(session.actions.length,12);
  assert.deepEqual(session.connections,['attach']);
  key('keyup');
});

test('Lichess holds Ctrl through 16 replies, transient review and a dropped debugger event',async()=>{
  const page=lichessFixture(lichess);
  const {board,ctx,key,load}=page;
  const game=position();
  const lines='e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7 Nbd2 Bb7 Bc2 Re8 Nf1 Bf8 Ng3 g6 a4 c5 d5 c4'.split(' ');
  let selected,miss=true,played=0,review=false;
  const query=board.querySelectorAll;
  board.querySelectorAll=s=>s.startsWith('square.selected') && selected ? [selected] : query(s);
  const documentQuery=ctx.document.querySelectorAll;
  ctx.document.querySelectorAll=s=>s.startsWith('button.repeatable') && review ?
    [{dataset:{}},{dataset:{}},{disabled:false,dataset:{ply:String(game.history().length+1)}}] : documentQuery(s);
  const index=s=>(8-Number(s[1]))*8+s.charCodeAt(0)-97;
  const click=page.click;
  page.click=point=>{
    if (miss) {miss=false;return;}
    assert.equal(game.turn(),'w');
    const move=position(game.fen()).move(lines[played*2]);
    const i=index(selected ? move.to : move.from);
    assert.deepEqual([point.x,point.y],[i%8*80+40,Math.floor(i/8)*80+40]);
    assert.ok(click(point));
    if (!selected) {
      board.dests=[index(move.to)];
      selected={getClientRects:()=>[{}],getBoundingClientRect:()=>({left:point.x-40,top:point.y-40,width:80,height:80})};
    } else {
      selected=undefined;
      board.dests=[];
      game.move(lines[played*2]);played++;
      load(game);
    }
  };
  const session=lichessSession(page,async g=>{
    assert.equal(g.turn(),'w');
    const move=position(g.fen()).move(lines[played*2]);
    return {uci:move.from+move.to};
  });
  await session.poll();
  key('keydown');ctx.time+=400;
  await session.poll(); // Chrome acknowledged the press but it never reached the page.
  ctx.time+=500;
  for (let i=0;i<16;i++) {
    await session.poll();
    assert.equal(played,i+1);
    const events=session.actions.length;
    await session.poll();
    ctx.time+=200;
    await session.poll();
    assert.equal(session.actions.length,events);
    if (i===15) break;
    game.move(lines[2*i+1]);load(game);
    review=true;
    await session.poll();
    review=false;
    ctx.time+=150;
  }
  key('keyup');
  assert.deepEqual(session.connections,['attach','detach','attach']);
});

test('A skipped intermediate position retains castling and en passant after a fast reply',async()=>{
  const page=lichessFixture('https://lichess.org/training/fast');
  const {ctx,load,key,board}=page;
  load(replay(['e4','a6']));
  board.init={textContent:JSON.stringify({data:{game:{pgn:'1. e4 a6'}}})};
  const seen=[];
  const session=lichessSession(page,async game=>{
    seen.push(game.fen());
    return {uci:seen.length===1?'e4e5':'e5d6'};
  },ply=>{
    if (ply===1) load(replay(['e4','a6','e5','d5']));
  });
  await session.poll();
  key('keydown');
  ctx.time+=400;
  await session.poll();
  await session.poll();
  assert.equal(seen[1],replay(['e4','a6','e5','d5']).fen());
  assert.equal(session.actions.length,8);
});

test('Visible Lichess score sheets supply rights on analysis, training and game pages without FEN',()=>{
  for (const url of ['https://lichess.org/analysis','https://lichess.org/training/abc12',lichess]) {
    const {board,ctx,message,load}=lichessFixture(url);
    const game=replay(['e4','a6','e5','d5']);
    load(game);
    board.meta={};
    const nodes=['1. e4','a6','2.e5','d5!','exd6'].map((textContent,i)=>({
      textContent,querySelector:noop,matches:s=>s.includes('.active') && i===3
    }));
    const list={children:nodes,querySelectorAll:()=>nodes};
    ctx.document.querySelector=s=>s.startsWith('.areplay,') || s.startsWith('dv2x,') ? list : null;
    const {state}=message();
    assert.deepEqual([...state.moves],['e4','a6','e5','d5']);
    const restored=matchBoard(state);
    assert.equal(restored.fen(),game.fen());
    assert.ok(!restored.approximate);
    assert.ok(restored.moves().includes('exd6'));
    assert.equal(restored.getCastlingRights('w').k,true);
  }
});

test('Chess.com reads SAN and figurines in a shadow move list when no FEN is available',()=>{
  const {board,message,load}=fixture(study);
  const game=replay(['e4','e5','Nf3','Nc6','Bc4','Nf6']);
  load(game);
  board.fen=null;
  const nodes=['1.e4','e5','♘f3','♞c6','♗c4','♞f6!'].map(san=>({
    dataset:{san},querySelector:noop,matches:()=>false
  }));
  board.sheet={shadowRoot:{querySelectorAll:()=>nodes}};
  const restored=matchBoard(message().state);
  assert.equal(restored.fen(),game.fen());
  assert.ok(restored.moves().includes('O-O'));
});

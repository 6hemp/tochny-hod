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
  assert.ok(!chessPage('https://lichess.org/analysis/standard').input);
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
  for (const name of ['sites','chesscom','board']) runInContext(source(name),ctx);
  function message(type='position',fields={}) {
    let result;
    listener({type,enabled:true,metadata:{fen:board.fen,color:board.playingAs},...fields},
      {id:'test'},value=>result=value);
    return result;
  }
  function key(name,value='Control') {events[name]({isTrusted:true,key:value});}
  function click({x,y}) {events.pointerdown({isTrusted:true,button:0,target:board,clientX:x,clientY:y});}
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
  board.shadowRoot={querySelectorAll:()=>original};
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

function runnerFixture({ctx,message,click},search) {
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
    search,
    chrome:{runtime:{onMessage:hook,sendMessage:async({op,data,type,point})=>{
      if (op==='active') return {ok:true,value:{id:1,url:ctx.location.href,active:true}};
      if (op==='board') return {ok:true,value:message(data.type,data)};
      if (op==='mouse' && type==='mousePressed') {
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
  await assert.rejects(command('attach',{url:active.url}));
  active={id:7,url:lichess};
  await command('inject',{url:lichess});
  assert.deepEqual(scripts,['sites.js,chesscom.js,board.js','sites.js,lichess.js,board.js']);
  active={id:8,url:bots};
  await assert.rejects(command('mouse',mouse));
  assert.equal(clicked,2);
});
test('The Lichess adapter still reads Chessground and its analysis board',()=>{
  const game=replay(['e4','c5']);
  const roles={k:'king',q:'queen',r:'rook',b:'bishop',n:'knight',p:'pawn'};
  const pieces=game.board().flat().filter(Boolean).map(({color,type,square})=>({
    classList:classes(color==='w'?'white':'black',roles[type]),matches:()=>false,
    getBoundingClientRect:()=>({width:50,top:(8-Number(square[1]))*50,left:(square.charCodeAt(0)-97)*50})
  }));
  const board={closest:noop,querySelectorAll:s=>s.startsWith('piece')?pieces:[],
    getBoundingClientRect:()=>({width:400,height:400,left:0,top:0})};
  const root={querySelector:s=>s.includes('cg-board')?board:null,querySelectorAll:()=>[]};
  const document={title:'Ваш ход',querySelector:s=>s.startsWith('.')?root:null,
    getElementById:noop,querySelectorAll:()=>[{value:game.fen()}]};
  const ctx=createContext({URL,location:{href:lichess},document});
  for (const name of ['sites','lichess']) runInContext(source(name),ctx);
  const state=ctx.tochnyAdapter.snapshot();
  assert.equal(state.kind,'game');
  assert.equal(state.id,'TestAi42');
  assert.equal(state.pieces,game.fen().split(' ')[0]);
  assert.equal(matchBoard(state).turn(),'w');
  ctx.location.href='https://lichess.org/analysis';
  assert.equal(ctx.tochnyAdapter.snapshot().fen,game.fen());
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

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {gameId,events,runBot} from '../extension/bot.js';
import {position,matchBoard,verifyGame,replay,moveInfo,scoreText} from '../extension/chess-core.js';

const id = 'aBC34567';
const ai = {id,variant:'standard',players:{white:{},black:{aiLevel:4}},status:'started',moves:'e4'};
test('Only built-in AI games are eligible for hints', () => {
  assert.equal(verifyGame(ai,id).color,'w');
  for(const black of [{user:{title:'BOT'}},{user:{name:'Stockfish'},aiLevel:4},{aiLevel:9},{}]) {
    assert.throws(()=>verifyGame({...ai,players:{black}},id));
  }
  for(const invalid of [{variant:'chess960'},{id:'invalid'},{status:'mate'}]) {
    assert.throws(()=>verifyGame({...ai,...invalid},id));
  }
});
test('Stale positions and mismatched game IDs never get hints', () => {
  const verified=verifyGame(ai,id);
  const state={kind:'ai',id,pieces:replay(['e4','e5']).fen().split(' ')[0],moves:['e4']};
  assert.equal(matchBoard(state,verified),null);
  const recovered=matchBoard(state,verified,replay(['e4']));
  assert.equal(recovered.turn(),'w');
  assert.equal(matchBoard({...state,id:'00000000'},verified,recovered),null);
  assert.equal(matchBoard({...state,moves:['e4','e5']},verified).fen(),recovered.fen());
});
test('Special moves, PV and scores from White’s perspective',()=>{
  const game=replay(['e4','e5','Nf3','Nc6','Bc4','Nf6']);
  assert.equal(moveInfo(game,'e1g1').san,'O-O');
  assert.equal(moveInfo(replay(['e4','a6','e5','d5']),'e5d6').san,'exd6');
  assert.equal(moveInfo(position('7k/P7/8/8/8/8/8/7K w - - 0 1'),'a7a8q').san,'a8=Q+');
  assert.equal(moveInfo(position(),'e2e4',['e2e4','e7e5','g1f3']).line,'e4  e5  Nf3');
  assert.equal(scoreText({unit:'cp',value:125},'b'),'-1,25');
  assert.equal(scoreText({unit:'mate',value:-3},'b'),'M3');
  assert.throws(()=>moveInfo(position(),'e2e5'));
  assert.throws(()=>position('7k/8/8/8/8/8/8/7K w K - 0 1'));
  assert.throws(()=>position('7k/8/8/8/8/8/8/7K w - - 0 1\ngo infinite'));
});
test('Game link parser strips private player identifier',()=>{
  assert.equal(gameId('https://lichess.org/'+id+'zzzz'),id);
  assert.equal(gameId('https://lichess.org/'+id+'/black#2'),id);
  assert.equal(gameId('https://example.org/'+id),undefined);
});
test('Streaming handles blank keepalives and split JSON',async()=>{
  const input=new ReadableStream({start(c){
    for (const s of ['\n{"a":','1}\r\n\n{"b":2}']) c.enqueue(new TextEncoder().encode(s));
    c.close();
  }});
  const result=[];
  for await (const event of events(input)) result.push(event);
  assert.deepEqual(result,[{a:1},{b:2}]);
});

const full = {type:'gameFull',id,white:{id:'mybot'},black:{id:'rival'},variant:{key:'standard'},initialFen:'startpos',state:{type:'gameState',moves:'',status:'started',wtime:30000}};
function harness({account={title:'BOT',id:'mybot'},initial=full,think,failMove=false}={}) {
  const controller = new AbortController();
  const posts=[],reports=[];
  let push;
  const body=new ReadableStream({start(c){
    push=e=>c.enqueue(new TextEncoder().encode(JSON.stringify(e)+'\n'));
    push(initial);
  }});
  async function request(url,opts) {
    assert.equal(opts.headers.Authorization,'Bearer test');
    assert.equal(opts.credentials,'omit');
    if(url.endsWith('/account')) return Response.json(account);
    if(url.endsWith('/stream/'+id)) {
      opts.signal.addEventListener('abort',()=>{ try {push({type:'close'});} catch {} });
      return new Response(body);
    }
    assert.equal(opts.method,'POST');
    posts.push(url);
    return new Response('{}',{status:failMove ? 400:200});
  }
  const done=runBot({id,token:'test',signal:controller.signal,request,
    update:s=>reports.push(s),search:think || (async()=>({uci:'e2e4'}))});
  return {push,posts,reports,done,controller};
}
test('Only a verified participating BOT can submit a move',async()=>{
  for(const settings of [{account:{id:'mybot'}},{account:{id:'stranger',title:'BOT'}},{initial:{...full,id:'wrong'}}]){
    const h=harness(settings);
    await assert.rejects(h.done);
    assert.deepEqual(h.posts,[]);
  }
});
test('Bot submits one move, skips duplicate events and waits on the opponent turn',async()=>{
  const h=harness();
  await delay(15);
  h.push(full.state);
  h.push({...full.state,moves:'e2e4'});
  h.push({...full.state,moves:'e2e4',status:'resign'});
  await h.done;
  assert.deepEqual(h.posts,['https://lichess.org/api/bot/game/'+id+'/move/e2e4']);
  assert.ok(h.reports.at(-1).done);
});
test('Game over and manual stop cancel pending moves',async()=>{
  for (const manual of [true,false]) {
    const h=harness({think:async()=>{await delay(35);return {uci:'e2e4'};}});
    await delay(5);
    if(manual) { h.controller.abort(); await assert.rejects(h.done); }
    else { h.push({...full.state,status:'mate'}); await h.done; }
    await delay(40);
    assert.deepEqual(h.posts,[]);
  }
});
test('Move rejection stops the bot',async()=>{
  await assert.rejects(harness({failMove:true}).done,/400/);
});
test('Bundled engine matches upstream 19.0.2',async()=>{
  for (const [ext,hash] of Object.entries({js:'Lsuod1DcTb1HCFwZdWEJgPDO26h+urLkepH0O6XDQEw=',wasm:'7k8RW9stMsrflsraEEoFtewlfXrW9XWCGQtJvHHwlt4='})) {
    const bytes=await readFile('extension/vendor/stockfish-19-lite-single.'+ext);
    assert.equal(createHash('sha256').update(bytes).digest('base64'),hash);
  }
});

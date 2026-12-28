import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {position,matchBoard,replay,moveInfo,scoreText} from '../extension/chess-core.js';
import {parseLimit,search,warmEngine} from '../extension/engine.js';

test('Stockfish stays warm and drains a stopped search before the next position', async t=>{
  const original=globalThis.Worker;
  const workers=[],commands=[];
  globalThis.Worker=class {
    constructor(){workers.push(this);}
    postMessage(command){commands.push(command);}
    emit(data){this.onmessage({data});}
    terminate(){}
  };
  t.after(()=>{
    workers.at(-1)?.onerror();
    if (original) globalThis.Worker=original;
    else delete globalThis.Worker;
  });
  warmEngine();
  const engine=workers[0], limit={milliseconds:100};
  const first=new AbortController();
  const stale=search(position(),limit,first.signal);
  first.abort();
  await assert.rejects(stale,{name:'AbortError'});
  const active=new AbortController();
  const old=search(position(),limit,active.signal);
  engine.emit('uciok');
  engine.emit('readyok');
  assert.deepEqual(commands,['uci','isready','position fen '+position().fen(),'go movetime 100']);
  active.abort();
  await assert.rejects(old,{name:'AbortError'});
  const next=search(replay(['e4']),limit,new AbortController().signal);
  assert.equal(commands.at(-1),'stop');
  engine.emit('info depth 22 score cp 999 pv e2e4');
  engine.emit('bestmove e2e4');
  assert.equal(commands.at(-2),'position fen '+replay(['e4']).fen());
  engine.emit('bestmove e7e5');
  const result=await next;
  assert.equal(result.uci,'e7e5');
  assert.equal(result.depth,0);
  const third=search(position(),{milliseconds:60000,depth:8},new AbortController().signal);
  assert.equal(commands.at(-1),'go movetime 60000 depth 8');
  engine.emit('bestmove d2d4');
  assert.equal((await third).uci,'d2d4');
  assert.equal(workers.length,1);
});

test('Time accepts seconds in either locale and rejects malformed limits',()=>{
  for (const [seconds,ms] of [['0,01',10],['.1',100],['0.75',750],[' 1,235 ',1235],['120',120000]]) {
    assert.deepEqual(parseLimit('custom',seconds),{milliseconds:ms});
  }
  for (const value of ['','0','0,001','121','-1','1e1','0.0012','4\ngo infinite','NaN']) {
    assert.equal(parseLimit('custom',value),null);
  }
  assert.deepEqual(parseLimit('depth','12'),{depth:12,milliseconds:60000});
  for (const value of ['','31','2.1','-1','0','1,5']) assert.equal(parseLimit('depth',value),null);
});

const id = 'aBC34567';
test('Recover a board with no player or opponent metadata', () => {
  const state={kind:'game',id,pieces:replay(['e4','e5']).fen().split(' ')[0],moves:['e4']};
  assert.equal(matchBoard(state),null);
  const recovered=matchBoard(state,replay(['e4']));
  assert.equal(recovered.turn(),'w');
  assert.equal(matchBoard({...state,moves:['e4','e5']}).fen(),recovered.fen());
});
test('Stale FEN and incomplete notation cannot override the visible board', () => {
  const game = replay(['e4','e5','Nf3','Nc6']);
  const state = {kind:'game',pieces:game.fen().split(' ')[0],ply:4,
    initialFen:position().fen(),moves:['d4'],initialMoves:['e2e4','e7e5','g1f3','b8c6']};
  assert.equal(matchBoard(state).fen(),game.fen());
  assert.equal(matchBoard({...state,ply:undefined,initialMoves:[],yourTurn:false,color:'b'}).turn(),'w');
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
const midgame = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7'.split(' ');
test('Cold start from an arbitrary board without move text',()=>{
  const game = replay(midgame);
  const state = {kind:'game',color:'w',id,pieces:game.fen().split(' ')[0],ply:midgame.length,moves:[]};
  const restored = matchBoard(state);
  assert.equal(restored.fen().split(' ')[0],state.pieces);
  assert.equal(restored.turn(),'w');
  assert.equal(restored.moveNumber(),11);
  assert.ok(restored.approximate);
  assert.equal(matchBoard({...state,ply:undefined,yourTurn:true}).turn(),'w');
  assert.equal(matchBoard({...state,ply:undefined}),null);
});
test('Nonsequential jumps use the selected ply, even if a different position was cached',()=>{
  let previous;
  for (const ply of [19,5,16,0,9,20,1,13]) {
    const game = replay(midgame.slice(0,ply));
    previous=matchBoard({kind:'game',color:'w',id,ply,moves:midgame,pieces:game.fen().split(' ')[0]},previous);
    assert.equal(previous.fen(),game.fen());
  }
});
test('Exact position keeps castling and en passant without a move list',()=>{
  const game=replay(['e4','a6','e5','d5']);
  const state={kind:'game',color:'w',id,ply:4,pieces:game.fen().split(' ')[0],fen:game.fen()};
  const restored=matchBoard(state);
  assert.equal(restored.fen(),game.fen());
  assert.equal(moveInfo(restored,'e5d6').san,'exd6');
  assert.equal(restored.getCastlingRights('w').k,true);
});
test('A partial list continues the recorded opening or a custom start, without assuming extra rights',()=>{
  const start=replay(['e4','a6']);
  const game=replay(['e5','d5'],start.fen());
  const state={kind:'game',pieces:game.fen().split(' ')[0],ply:4,moves:['e5','d5'],offset:2};
  assert.equal(matchBoard({...state,initialMoves:['e4','a6']}).fen(),game.fen());
  assert.equal(matchBoard({...state,startFen:start.fen()}).fen(),game.fen());
  assert.ok(matchBoard({...state,initialMoves:['d4','h6']}).approximate);
  const noRights=start.fen().replace('KQkq','-');
  assert.equal(matchBoard({...state,startFen:noRights}).getCastlingRights('w').k,false);
});
test('Bundled engine matches upstream 19.0.2',async()=>{
  for (const [ext,hash] of Object.entries({js:'Lsuod1DcTb1HCFwZdWEJgPDO26h+urLkepH0O6XDQEw=',wasm:'7k8RW9stMsrflsraEEoFtewlfXrW9XWCGQtJvHHwlt4='})) {
    const bytes=await readFile('extension/vendor/stockfish-19-lite-single.'+ext);
    assert.equal(createHash('sha256').update(bytes).digest('base64'),hash);
  }
});

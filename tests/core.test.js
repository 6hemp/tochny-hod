import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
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
const midgame = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7'.split(' ');
test('Cold start from an arbitrary board without move text',()=>{
  const game = replay(midgame);
  const state = {kind:'ai',id,pieces:game.fen().split(' ')[0],ply:midgame.length,moves:[]};
  const verified = verifyGame(ai,id);
  const restored = matchBoard(state,verified);
  assert.equal(restored.fen().split(' ')[0],state.pieces);
  assert.equal(restored.turn(),'w');
  assert.equal(restored.moveNumber(),11);
  assert.ok(restored.approximate);
  assert.equal(matchBoard({...state,ply:undefined,yourTurn:true},verified).turn(),'w');
  assert.equal(matchBoard({...state,ply:undefined},verified),null);
});
test('Nonsequential jumps use the selected ply, even if a different position was cached',()=>{
  let previous;
  for (const ply of [19,5,16,0,9,20,1,13]) {
    const game = replay(midgame.slice(0,ply));
    previous=matchBoard({kind:'ai',id,ply,moves:midgame,pieces:game.fen().split(' ')[0]},verifyGame(ai,id),previous);
    assert.equal(previous.fen(),game.fen());
  }
});
test('Exact position keeps castling and en passant without a move list',()=>{
  const game=replay(['e4','a6','e5','d5']);
  const state={kind:'ai',id,ply:4,pieces:game.fen().split(' ')[0],fen:game.fen()};
  const restored=matchBoard(state,verifyGame(ai,id));
  assert.equal(restored.fen(),game.fen());
  assert.equal(moveInfo(restored,'e5d6').san,'exd6');
  assert.equal(restored.getCastlingRights('w').k,true);
});
test('Bundled engine matches upstream 19.0.2',async()=>{
  for (const [ext,hash] of Object.entries({js:'Lsuod1DcTb1HCFwZdWEJgPDO26h+urLkepH0O6XDQEw=',wasm:'7k8RW9stMsrflsraEEoFtewlfXrW9XWCGQtJvHHwlt4='})) {
    const bytes=await readFile('extension/vendor/stockfish-19-lite-single.'+ext);
    assert.equal(createHash('sha256').update(bytes).digest('base64'),hash);
  }
});

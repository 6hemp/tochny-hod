import {launch} from './chrome.js';
import {writeFile,mkdir} from 'node:fs/promises';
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
      const {requestId,request} = event.params;
      const id = request.url.split('/').pop().split('?')[0];
      const game = {id, variant:'standard', status:'started', players:{white:{},black:id==='Computer'?{aiLevel:3}:{user:{title:'BOT'}}}};
      panel.send('Fetch.fulfillRequest',{requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(game)).toString('base64')});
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
  site.on(event => {
    if (event.method==='Fetch.requestPaused') {
      site.send('Fetch.fulfillRequest',{requestId:event.params.requestId,responseCode:200,responseHeaders:[{name:'Content-Type',value:'text/html; charset=utf-8'}],body:Buffer.from(fixture).toString('base64')});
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
  fixture = '<main class="round__app"><div class="main-board orientation-black"><cg-board style="position:relative;display:block;width:400px;height:400px">'+pieces+'</cg-board></div><rm6><l4x><kwdb>e4</kwdb><kwdb>e5</kwdb></l4x></rm6></main>';
  await site.go('https://lichess.org/Computer');
  await wait(panel,'document.querySelector("#context").textContent==="Против компьютера" && !document.querySelector("#move").hidden');
  await wait(site,'!!document.querySelector("svg[data-key$=true]")');
  console.log('Chrome • AI',await panel.evaluate('document.querySelector("#answer").innerText'));
  const local={data:{game:{id:'LocalAI2',variant:{key:'standard'},status:{name:'started'}},opponent:{color:'black',ai:2}}};
  fixture += '<script id="page-init-data" type="application/json">'+JSON.stringify(local)+'</script>';
  await site.go('https://lichess.org/LocalAI2');
  await wait(site,'!!document.querySelector("svg[data-key$=true]")');
  await site.go('https://lichess.org/AnyBot01');
  await wait(panel,'document.querySelector("#detail").innerText.includes("отключены")');
  assert.equal(await site.evaluate('!!document.querySelector("svg[data-key]")'),false);
  await panel.evaluate('document.querySelector("#botTab").click()');
  await wait(panel,'document.querySelector("#game").value==="AnyBot01"');
  await screenshot('bot');
  assert.deepEqual(errors,[]);
  console.log('Chrome • game against a BOT account blocked, no runtime errors');
} finally { await browser.close(); }
